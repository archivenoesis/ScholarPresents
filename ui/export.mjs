import {
  Input, UrlSource, ALL_FORMATS, Output, WebMOutputFormat, StreamTarget,
  VideoSampleSink, AudioSampleSink, CanvasSource, AudioSample, AudioSampleSource
} from '/vendor/media.mjs'
import { assetUrl, duration, scene, endOf, audioParts, fadeAt } from '/shared/timeline.mjs'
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

async function render(take,edit,output,canvas) {
  const ctx=canvas.getContext('2d',{alpha:false})
  const images=new Map(), streams=new Map()
  const total=duration(edit)
  let previous=-1, progress=-1
  for (let f=0;f/FPS<total;f++) {
    const t=f/FPS, s=scene(edit,take,t), items=plan(s,!!take.layers)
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
          bitmap=await createImageBitmap(await response.blob())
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
    await output.add(t,Math.min(1/FPS,total-t),s.index===previous ? undefined : {keyFrame:true})
    previous=s.index
    const percent=Math.floor(t/total*100)
    if (progress!==percent) {progress=percent;postMessage({progress:percent/100})}
  }
  for (const stream of streams.values()) await stream.close()
  for (const bitmap of images.values()) bitmap.close()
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
      this.data=new Float32Array(sample.allocationSize(options)/4)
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

async function mix(take,edit,output) {
  const parts=audioParts(edit).sort((a,b)=>a.start-b.start)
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
  }
  for (const track of active) await track.close()
  output.close()
}

let acknowledge
async function encode({take,edit,height=720}) {
  const target=new StreamTarget(new WritableStream({
    write:({position,data})=>new Promise(resolve=>{
      acknowledge=resolve
      const bytes=data.slice()
      postMessage({position,bytes},[bytes.buffer])
    })
  }),{chunked:true,chunkSize:524288})
  const result=new Output({format:new WebMOutputFormat(),target})
  const canvas=new OffscreenCanvas(height*16/9,height)
  const video=new CanvasSource(canvas,{codec:'vp8',bitrate:({540:2300000,720:4500000,1080:9000000})[height],keyFrameInterval:1,latencyMode:'realtime'})
  const audio=new AudioSampleSource({codec:'opus',bitrate:128000})
  result.addVideoTrack(video,{frameRate:FPS})
  result.addAudioTrack(audio)
  await result.start()
  await Promise.all([render(take,edit,video,canvas),mix(take,edit,audio)])
  await result.finalize()
  postMessage({done:true})
}
self.onmessage=({data})=>{
  if (data.written) acknowledge()
  else encode(data).catch(error=>postMessage({error:error.message || String(error)}))
}
