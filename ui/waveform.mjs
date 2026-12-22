import { Input, UrlSource, ALL_FORMATS, AudioSampleSink } from '/vendor/media.mjs'

// Keep only 5 ms peaks. Packet timestamps use the same source clock as
// the export mixer, including silent gaps and encoder pre-roll.
const rate=200
async function analyse(url) {
  const input=new Input({source:new UrlSource(url),formats:ALL_FORMATS})
  try {
    const track=await input.getPrimaryAudioTrack()
    if(!track) return new Uint8Array()
    let peaks=new Uint8Array(rate*60),pcm=new Float32Array(0),used=0
    const options={planeIndex:0,format:'f32'}
    for await(const sample of new AudioSampleSink(track).samples()) {
      try {
        const {timestamp,sampleRate,numberOfChannels:channels,numberOfFrames:frames}=sample
        const size=sample.allocationSize(options)/4
        if(pcm.length<size) pcm=new Float32Array(size)
        sample.copyTo(pcm,options)
        const start=Math.round(timestamp*sampleRate)
        const end=Math.ceil((start+frames)*rate/sampleRate)
        if(end>rate*86400) throw Error('Invalid recording timestamp')
        if(end>peaks.length) {
          const larger=new Uint8Array(Math.max(end,peaks.length*2))
          larger.set(peaks)
          peaks=larger
        }
        used=Math.max(used,end)
        for(let i=Math.max(0,-start);i<frames;) {
          const bin=Math.floor((start+i)*rate/sampleRate)
          const next=Math.min(frames,Math.ceil((bin+1)*sampleRate/rate)-start)
          let peak=0
          for(let j=i*channels;j<next*channels;j++) peak=Math.max(peak,Math.abs(pcm[j]))
          peaks[bin]=Math.max(peaks[bin],Math.min(128,Math.round(128*peak)))
          i=next
        }
      } finally {sample.close()}
    }
    return peaks.subarray(0,used)
  } finally {input.dispose()}
}

// Don't open a decoder for every retake simultaneously.
let pending=Promise.resolve()
self.onmessage=({data:url})=>{
  pending=pending.then(async()=>{
    try {
      const peaks=await analyse(url)
      postMessage({url,peaks,rate},[peaks.buffer])
    } catch {postMessage({url,error:true})}
  })
}
