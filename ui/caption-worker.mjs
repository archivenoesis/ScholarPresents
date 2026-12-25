import { env, pipeline } from '/vendor/speech/transformers.min.js'
import { mixedAudio } from './mix.mjs'
import { audioParts, duration } from '/shared/timeline.mjs'
import { isVoice } from '/shared/versions.mjs'

env.allowRemoteModels=false
env.allowLocalModels=true
env.localModelPath='studio://local/models/'
env.useBrowserCache=false
Object.assign(env.backends.onnx.wasm,{
  numThreads:1,proxy:false,wasmPaths:'studio://local/vendor/speech/'
})

async function transcribe({take,edit,language}) {
  const parts=audioParts(edit).filter(isVoice).sort((a,b)=>a.start-b.start)
  if(!parts.length) throw Error('Unmute or add narration first.')
  const recognize=await pipeline('automatic-speech-recognition','whisper-tiny',{
    device:'wasm',dtype:'q8',local_files_only:true
  })
  const rate=16000,limit=duration(edit),rows=[]
  const buffer=new Float32Array(rate*26)
  let written=0,offset=0
  async function flush(final=false) {
    if(!written) return
    let end=written
    // Start a new window near a quiet point to avoid splitting words.
    if(!final) {
      let best=Infinity
      for(let i=written;i>=written-3*rate;i-=1600) {
        let power=0
        for(let k=i-1600;k<i;k++) power+=buffer[k]*buffer[k]
        if(power<best) {end=i;best=power}
      }
    }
    const audio=buffer.slice(0,end)
    if(audio.some(v=>Math.abs(v)>.003)) {
      const result=await recognize(audio,{task:'transcribe',return_timestamps:true,
        ...(language?{language:language.toLowerCase()}:{})})
      for(const chunk of result.chunks||[]) {
        const text=chunk.text.trim(),[a,b]=chunk.timestamp
        const start=Math.max(0,offset/rate+(a??0))
        const finish=Math.min(limit,(offset+end)/rate,offset/rate+(b??end/rate))
        if(text && finish-start>.01) rows.push({text,start,end:finish})
      }
    }
    buffer.copyWithin(0,end,written)
    written-=end
    offset+=end
    postMessage({progress:Math.min(100,Math.round(offset/rate/limit*100))})
  }
  postMessage({progress:0})
  for await(const {data} of mixedAudio(take,edit,parts)) {
    // Six interleaved 48 kHz values make one 16 kHz mono sample.
    for(let i=0;i+5<data.length;i+=6) {
      buffer[written++]=(data[i]+data[i+1]+data[i+2]+data[i+3]+data[i+4]+data[i+5])/6
      if(written===buffer.length) await flush()
    }
  }
  await flush(true)
  postMessage({rows})
}
self.onmessage=({data})=>transcribe(data).catch(error=>postMessage({error:error.message||String(error)}))
