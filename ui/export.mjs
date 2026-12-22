import {
  Input, UrlSource, ALL_FORMATS, Output, WebMOutputFormat, StreamTarget,
  VideoSampleSink, AudioSampleSink, AudioSample, AudioSampleSource,
  EncodedPacket, EncodedPacketSink, EncodedVideoPacketSource, EncodedAudioPacketSource
} from '/vendor/media.mjs'
import { assetUrl, duration, scene, endOf, fadeAt } from '/shared/timeline.mjs'
import { videoRanges, frameEnd, soundPlan } from '/shared/export-plan.mjs'
import { compose, plan } from './compositor.mjs'

const RATE=48000, FPS=24
const mediaURL=(id,file)=>file ? assetUrl(id,file) : 'studio://local/video/'+id
const openInput=url=>new Input({source:new UrlSource(url),formats:ALL_FORMATS})

// Pull a single decoded frame ahead. Skip to a new decoder only after a cut
// or source change. No array of decoded frames accumulates during a long talk.
class Frames {
  constructor(url) { this.url=url; this.input=openInput(url) }
  async at(time) {
    if (!this.iterator) {
      const track=await this.input.getPrimaryVideoTrack()
      const sink=new VideoSampleSink(track)
      this.current=await sink.getSample(time)
      this.iterator=sink.samples(this.current ? this.current.timestamp+.000001 : time)
      this.next=(await this.iterator.next()).value
    }
    while (this.next && this.next.timestamp<=time+.00001) {
      this.current?.close()
      this.current=this.next
      this.next=(await this.iterator.next()).value
    }
    this.time=time
    return this.current || this.next
  }
  async close() {
    this.current?.close()
    this.next?.close()
    await this.iterator?.return()
    this.input.dispose()
  }
}

// Interleave original VP8 packets and newly rendered frames in one track.
// Every handoff starts with a keyframe, so no prediction crosses an edit.
// Keep a few frames in flight, draining fully only at a handoff.
class Encoder {
  constructor(canvas,output,small) {
    this.canvas=canvas
    this.output=output
    this.small=small
    this.packets=[]
    this.queued=0
    this.encoder=new VideoEncoder({
      output:(chunk,meta)=>this.packets.push([EncodedPacket.fromEncodedChunk(chunk),meta]),
      error:error=>{this.error=error;this.wake?.()}
    })
    this.encoder.ondequeue=()=>this.wake?.()
    const {width,height}=canvas
    // A fixed VP9 quantizer lets still slides use very few bits without
    // imposing a low bitrate ceiling on text, motion or detailed frames.
    this.encoder.configure(small
      ? {codec:'vp09.00.40.08',width,height,framerate:FPS,latencyMode:'quality',bitrateMode:'quantizer'}
      : {codec:'vp8',width,height,framerate:FPS,latencyMode:'realtime',
          bitrate:({540:2300000,720:4500000,1080:9000000})[height]})
  }
  async add(t,end,keyFrame) {
    while(this.encoder.encodeQueueSize>=5 && !this.error) {
      await new Promise(resolve=>{this.wake=resolve})
      this.wake=null
    }
    if(this.error) throw this.error
    const timestamp=Math.round(t*1e6)
    const frame=new VideoFrame(this.canvas,{timestamp,duration:Math.max(1,Math.round(end*1e6)-timestamp)})
    try {this.encoder.encode(frame,this.small?{keyFrame,vp9:{quantizer:19}}:{keyFrame})}
    finally {frame.close()}
    this.queued++
    if(this.packets.length) await this.writePackets()
  }
  async writePackets() {
    const ready=this.packets
    this.packets=[]
    for(const [packet,meta] of ready) await this.output.add(packet,meta)
  }
  async flush() {
    if(!this.queued) return
    if(this.error) throw this.error
    await this.encoder.flush()
    await this.writePackets()
    this.queued=0
  }
  close() {if(this.encoder.state!=='closed') this.encoder.close()}
}

// Find an independently decodable start. A cut between two keyframes
// only needs rendering up to the next keyframe, usually under a second.
class RecordedVideo {
  async start(url,range,canvas) {
    if(url!==this.url) {
      this.close()
      this.url=url
      this.input=openInput(url)
      const track=await this.input.getPrimaryVideoTrack()
      if(!track || await track.getCodec()!=='vp8' || await track.getRotation()!==0 ||
          await track.getDisplayHeight()!==canvas.height || await track.getDisplayWidth()!==canvas.width) return
      const decoderConfig=await track.getDecoderConfig()
      if(!decoderConfig) return
      this.meta={decoderConfig}
      this.sink=new EncodedPacketSink(track)
    }
    if(!this.sink) return
    const {offset,from,to}=range
    let first=await this.sink.getKeyPacket(offset+.0005)
    if(!first) first=await this.sink.getFirstKeyPacket()
    else if(first.timestamp<offset-.00051) first=await this.sink.getNextKeyPacket(first)
    if(!first || first.timestamp>=offset+(to-from)-.0005) return
    const time=first.timestamp-offset<.00051?from:from+first.timestamp-offset
    return {first,time}
  }
  async copy(output,range,start,progress) {
    const {from,to,offset}=range
    let initial=true
    for await(const packet of this.sink.packets(start.first)) {
      const t=initial?start.time:from+packet.timestamp-offset
      if(t>=to-.0005) break
      if(initial && packet.type!=='key') throw Error('Cannot start this recording between keyframes.')
      await output.add(packet.clone({timestamp:t,duration:Math.min(packet.duration,to-t)}),initial?this.meta:undefined)
      initial=false
      await progress(t)
    }
  }
  close() {
    this.input?.dispose()
    this.sink=null
  }
}

async function render(take,edit,output,canvas,progress,small) {
  const ctx=canvas.getContext('2d',{alpha:false})
  const images=new Map(), streams=new Map()
  const original=new RecordedVideo()
  let encoder,lastKey=-Infinity
  async function draw(s) {
    const items=plan(s,!!take.layers)
    const sources={}
    for (const [slot,stream] of streams) {
      const part=items.find(i=>i.slot===slot && !i.image)
      if (!part || stream.url!==mediaURL(take.id,part.file) || part.time<stream.time || part.time>stream.time+.6) {
        await stream.close()
        streams.delete(slot)
      }
    }
    for (const item of items) {
      const url=mediaURL(take.id,item.file)
      if (item.image) {
        let bitmap=images.get(url)
        if (!bitmap) {
          const response=await fetch(url)
          if (!response.ok) throw Error('A slide or overlay is missing. Restore the recording’s .assets folder.')
          const blob=await response.blob()
          // Scale each full-slide background once rather than on every
          // webcam frame. Overlays keep their native aspect and resolution.
          bitmap=item.slot==='base' || item.slot==='next'
            ? await createImageBitmap(blob,{resizeWidth:canvas.width,resizeHeight:canvas.height,resizeQuality:'high'})
            : await createImageBitmap(blob)
        }
        images.delete(url); images.set(url,bitmap)
        sources[item.slot]=bitmap
      } else {
        if (!streams.has(item.slot)) streams.set(item.slot,new Frames(url))
        sources[item.slot]=await streams.get(item.slot).at(item.time)
      }
    }
    compose(ctx,s,sources)
    while (images.size>Math.max(6,items.length)) {
      const first=images.keys().next().value
      images.get(first).close(); images.delete(first)
    }
  }
  try {
    for(const range of videoRanges(edit,take)) {
      const start=!small && range.copy && await original.start(mediaURL(take.id,range.file),range,canvas)
      const stop=start?start.time:range.to
      let key=!small || range.from===range.clip.start
      for(let t=range.from;t<stop-.000001;) {
        const s=scene(edit,take,t)
        await draw(s)
        encoder??=new Encoder(canvas,output,small)
        let end=Math.min(stop,frameEnd(t,range,s,take,FPS,streams.get('camera')?.next?.timestamp))
        if(Math.round(stop*1000)===Math.round(end*1000)) end=stop
        if(small && t-lastKey>=8) key=true
        await encoder.add(t,end,key)
        if(key) lastKey=t
        key=!small && Math.floor(end)>Math.floor(t)
        t=end
        await progress(t)
      }
      if(start) {
        await encoder?.flush()
        await original.copy(output,range,start,progress)
      }
    }
    await encoder?.flush()
  } finally {
    original.close()
    encoder?.close()
    for(const stream of streams.values()) await stream.close()
    for(const bitmap of images.values()) bitmap.close()
  }
  output.close()
}

// Convert each active source into small interleaved stereo blocks. All tracks
// use one integer output sample clock, even for edits between codec packets.
class PCM {
  constructor(id,clip) {
    this.input=openInput(mediaURL(id,clip.file))
    this.clip=clip
  }
  async advance() {
    const {value:sample}=await this.iterator.next()
    if (!sample) { this.data=null; return }
    try {
      const options={planeIndex:0,format:'f32'}
      const size=sample.allocationSize(options)/4
      if(!this.data || this.data.length!==size) this.data=new Float32Array(size)
      sample.copyTo(this.data,options)
      this.channels=sample.numberOfChannels
      this.rate=sample.sampleRate
      this.time=sample.timestamp
      this.end=sample.timestamp+sample.duration
    } finally { sample.close() }
  }
  async mix(data,frame) {
    const c=this.clip
    if (!this.iterator) {
      const track=await this.input.getPrimaryAudioTrack()
      if (!track) throw Error('Missing audio for '+(c.name || 'narration'))
      this.iterator=new AudioSampleSink(track).samples(Math.max(0,c.offset-.2),c.offset+c.length)
      await this.advance()
    }
    for (let i=0;i<data.length/2;i++) {
      const t=(frame+i)/RATE
      if (t<c.start || t>=endOf(c)) continue
      const local=c.offset+t-c.start
      while (this.data && local>=this.end) await this.advance()
      if (!this.data || local<this.time) continue
      const pos=(local-this.time)*this.rate
      const a=Math.min(Math.floor(pos)*this.channels,this.data.length-this.channels)
      const b=Math.min(a+this.channels,this.data.length-this.channels)
      const gain=c.volume*fadeAt(c,t)
      for (let j=0;j<2;j++) {
        const k=j%this.channels
        data[i*2+j]+=gain*(this.data[a+k]+(this.data[b+k]-this.data[a+k])*(pos-Math.floor(pos)))
      }
    }
  }
  async close() { await this.iterator?.return(); this.input.dispose() }
}

async function mix(take,edit,output,parts,progress) {
  const total=Math.round(duration(edit)*RATE)
  const active=new Set()
  let cursor=0
  for (let frame=0;frame<total;frame+=9600) {
    const length=Math.min(9600,total-frame)
    const data=new Float32Array(length*2)
    while (cursor<parts.length && parts[cursor].start<(frame+length)/RATE) active.add(new PCM(take.id,parts[cursor++]))
    for (const track of active) {
      await track.mix(data,frame)
      if (endOf(track.clip)<=(frame+length)/RATE+.00001) { await track.close(); active.delete(track) }
    }
    for (let i=0;i<data.length;i++) data[i]=Math.max(-1,Math.min(1,data[i]))
    const sample=new AudioSample({format:'f32',sampleRate:RATE,numberOfChannels:2,data,timestamp:frame/RATE})
    try { await output.add(sample) } finally { sample.close() }
    await progress((frame+length)/RATE)
  }
  for (const track of active) await track.close()
  output.close()
}

let acknowledge
async function copyAudio(input,track,output,progress) {
  try {
    const sink=new EncodedPacketSink(track)
    let meta={decoderConfig:await track.getDecoderConfig()}
    for await(const packet of sink.packets()) {
      await output.add(packet,meta)
      meta=undefined
      await progress(packet.timestamp+packet.duration)
    }
    output.close()
  } finally {input.dispose()}
}

async function encode({take,edit,height=720,mode}) {
  const target=new StreamTarget(new WritableStream({
    write:({position,data})=>new Promise(resolve=>{
      acknowledge=resolve
      const bytes=data.slice()
      postMessage({position,bytes},[bytes.buffer])
    })
  }),{chunked:true,chunkSize:524288})
  const result=new Output({format:new WebMOutputFormat(),target})
  const canvas=new OffscreenCanvas(height*16/9,height)
  const small=mode==='small'
  const video=new EncodedVideoPacketSource(small?'vp9':'vp8')
  const sound=soundPlan(edit,take)
  const source=sound.copy && openInput(mediaURL(take.id))
  const track=source && await source.getPrimaryAudioTrack()
  const keepAudio=track && await track.getCodec()==='opus'
  if(source && !keepAudio) source.dispose()
  const audio=keepAudio?new EncodedAudioPacketSource('opus'):new AudioSampleSource({codec:'opus',bitrate:128000})
  // Preserve exact recording timestamps and variable-duration stills.
  result.addVideoTrack(video)
  result.addAudioTrack(audio)
  await result.start()
  // A copied track can run far ahead of a rendered one. Limit the
  // muxer's pending data to a few seconds, even for long presentations.
  const total=duration(edit),times=[0,0],waiting=[null,null]
  let last=0
  const report=i=>time=>{
    times[i]=time
    const percent=Math.min(99,Math.floor(Math.min(...times)/total*100))
    if(percent>last) {last=percent;postMessage({progress:percent/100})}
    const other=1-i
    if(waiting[other] && times[other]<=time+2) {
      waiting[other]()
      waiting[other]=null
    }
    if(time!==Infinity && time>times[other]+2) return new Promise(resolve=>{waiting[i]=resolve})
  }
  const picture=report(0),soundtrack=report(1)
  await Promise.all([
    render(take,edit,video,canvas,picture,small).then(()=>picture(Infinity)),
    (keepAudio?copyAudio(source,track,audio,soundtrack):mix(take,edit,audio,sound.parts,soundtrack)).then(()=>soundtrack(Infinity))
  ])
  await result.finalize()
  postMessage({done:true})
}
self.onmessage=({data})=>{
  if (data.written) acknowledge()
  else encode(data).catch(error=>postMessage({error:error.message || String(error)}))
}
