import { Input, ALL_FORMATS, UrlSource, AudioSampleSink } from '/vendor/media.mjs'
import { assetUrl, duration, endOf, fadeAt } from '/shared/timeline.mjs'

export const RATE=48000
const mediaURL=(id,file)=>file ? assetUrl(id,file) : 'studio://local/video/'+id
const openInput=url=>new Input({source:new UrlSource(url),formats:ALL_FORMATS})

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

export async function* mixedAudio(take,edit,parts) {
  const total=Math.round(duration(edit)*RATE)
  const active=new Set()
  let cursor=0
  try {
    for (let frame=0;frame<total;frame+=9600) {
      const length=Math.min(9600,total-frame)
      const data=new Float32Array(length*2)
      while (cursor<parts.length && parts[cursor].start<(frame+length)/RATE) active.add(new PCM(take.id,parts[cursor++]))
      for (const track of active) {
        await track.mix(data,frame)
        if (endOf(track.clip)<=(frame+length)/RATE+.00001) { await track.close(); active.delete(track) }
      }
      for (let i=0;i<data.length;i++) data[i]=Math.max(-1,Math.min(1,data[i]))
      yield {frame,length,data}
    }
  } finally {
    for(const track of active) await track.close()
  }
}
