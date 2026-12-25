import { VideoSample, MediaStreamAudioTrackSource, Output, StreamTarget, WebMOutputFormat,
  VideoSampleSource, Input, UrlSource, ALL_FORMATS } from '/vendor/media.mjs'
import { SessionClock, mark } from '/shared/model.mjs'
import { assetUrl, duration, visitMarkers } from '/shared/timeline.mjs'
import { cameraState, captureCamera, level } from './devices.mjs'

const videoConfig = { codec:'vp8',bitrate:4000000,keyFrameInterval:1,latencyMode:'realtime' }
function outputFor(camera) {
  const target = new StreamTarget(new WritableStream({
    write: ({position,data}) => studio.write(position,data,camera)
  }))
  return new Output({format:new WebMOutputFormat(),target})
}
const fps = 24

class Capture {
  constructor(canvas,camera=false) {
    this.canvas=canvas
    this.output=outputFor(camera)
    const bitrate=(camera?{360:800000,480:1250000,720:2700000,1080:5000000}:{540:2200000,720:4000000,1080:8500000})[canvas.height]
    this.video=new VideoSampleSource({...videoConfig,bitrate})
    this.output.addVideoTrack(this.video)
  }
  push(time,keyFrame) {
    const pending = this.flush(time)
    this.held = new VideoSample(this.canvas,{timestamp:time})
    this.keyFrame = keyFrame
    return pending
  }
  flush(end) {
    const sample=this.held
    if (!sample) return
    this.held=null
    sample.setDuration(end-sample.timestamp)
    return this.video.add(sample,this.keyFrame ? {keyFrame:true}:undefined).finally(()=>sample.close())
  }
}

async function storeSlide(n, canvas, step=false) {
  const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/png'))
  if (!blob) throw Error('Could not save slide '+n)
  return studio.slide(n,new Uint8Array(await blob.arrayBuffer()),step)
}

export class Recording {
  markers=[]
  pending=new Set()
  slides=new Set()
  layers={ camera:[], peaks:[] }
  last=-1
  constructor(canvas, audioTrack, onError, height, media) {
    this.media=media
    this.layers.height=canvas.height
    this.layers.cameraHeight=height
    this.main=new Capture(canvas)
    this.camera=new Capture(new OffscreenCanvas(height*4/3,height),true)
    this.ctx=this.camera.canvas.getContext('2d',{alpha:false})
    this.audio=new MediaStreamAudioTrackSource(audioTrack,{codec:'opus',bitrate:128000},{timestampBase:'zero'})
    this.main.output.addAudioTrack(this.audio)
    this.onError=error=>{this.failure=error; onError(error)}
    this.audio.errorPromise.catch(this.onError)
  }
  async start(name, index, slide, notesKey, parent, append=false) {
    this.copyMedia=!parent || append
    await studio.begin(name,notesKey,parent,append)
    try {
      await Promise.all([this.main.output.start(),this.camera.output.start()])
      this.clock=new SessionClock()
      this.frame(index,slide,true)
    } catch (error) { await this.cancel(); throw error }
  }
  get paused(){ return this.clock.pausedAt!==null }
  track(promise) {
    if (!promise) return
    this.pending.add(promise)
    promise.catch(this.onError).finally(()=>this.pending.delete(promise))
  }
  // A seek can be smaller than the normal playback drift tolerance, and
  // changes the displayed frame even when the slide video is paused.
  seeks=new Map()
  frame(index,slide,force=false) {
    if (this.paused || this.stopped) return
    const t=this.last<0 ? 0 : Math.round(this.clock.elapsed*1000)/1000
    if (t<=this.last) return
    const bucket=Math.floor(t*20)
    if (bucket>=this.layers.peaks.length) {
      while (this.layers.peaks.length<bucket) this.layers.peaks.push(0)
      this.layers.peaks.push(level())
    }
    const pose=cameraState(), lastPose=this.layers.camera.at(-1)
    const switched=lastPose?.visible!==pose.visible
    const changed=index!==this.markers.at(-1)?.slide
    if(changed) {
      this.animated=this.media.items().some(item=>item.type==='video')
      this.steps=this.media.items().filter(item=>item.step)
    }
    const states=this.animated?this.media.playback():null
    const controlChange=states?.some(state=>state.playing!==this.layers.playback?.[state.file]?.at(-1)?.playing)
    const local=changed?0:t-this.markers.at(-1).time
    const cue=this.media.stepCue()
    const clicked=cue && (changed || cue!==this.lastCue)
    const stepMotion=cue ? clicked || t-this.cueTime<=cue.fade+.08 :
      this.steps.some(({step})=>local>=step.at && local<=step.at+step.fade+.08)
    const motion=pose.visible || stepMotion || states?.some(state=>state.playing || this.seeks.get(state.file)!==state.seekVersion)
    if (!force && !changed && !switched && !controlChange && !clicked &&
        (t-this.last<(motion ? .035 : .5) || this.pending.size>=5)) return
    this.last=t
    if(clicked) {
      this.layers.playback??={}
      this.layers.playback.steps??=[]
      this.layers.playback.steps.push({time:t,...cue})
      this.lastCue=cue
      this.cueTime=t
    }
    if (changed) {
      mark(this.markers,index,t)
      if (!this.slides.has(index)) {
        this.slides.add(index)
        this.track(storeSlide(index,slide))
        const items=this.media.items()
        if(items.length) {
          this.layers.media??={}
          this.layers.media[index]=structuredClone(items)
          if(this.copyMedia) for(const [i,item] of items.entries()) {
            if(item.step) {
              const saved=this.layers.media[index][i]
              this.track(storeSlide(index,this.media.source(item),true).then(file=>{saved.file=file}))
            } else this.track(studio.copySlideMedia(item.file))
          }
        }
      }
    }
    if(this.animated) {
      this.layers.playback??={}
      for(const {file,playing,position,seekVersion} of states) {
        const events=this.layers.playback[file]??=[]
        const last=events.at(-1)
        const predicted=last && last.position+(last.playing?t-last.time:0)
        if(changed || !last || playing!==last.playing || this.seeks.get(file)!==seekVersion || Math.abs(predicted-position)>.12)
          events.push({time:t,position,playing})
        this.seeks.set(file,seekVersion)
      }
    }
    if (switched || (pose.visible && Object.keys(pose).some(k=>lastPose[k]!==pose[k]))) {
      this.layers.camera.push({time:t,...pose})
    }
    this.track(this.main.push(t,changed))
    if (pose.visible || switched) {
      captureCamera(this.ctx,pose.visible)
      this.track(this.camera.push(t,switched || changed))
    }
  }
  toggle(index,slide) {
    if (this.paused) {
      this.clock.resume()
      this.audio.resume()
      this.frame(index,slide,true)
    } else { this.clock.pause();this.audio.pause() }
  }
  async stop() {
    this.stopped=true
    this.audio.close()
    const end=Math.max(this.clock.elapsed,this.last+1/fps)
    await Promise.all([...this.pending,this.main.flush(end),this.camera.flush(end)])
    if (this.failure) throw this.failure
    await Promise.all([this.main.output.finalize(),this.camera.output.finalize()])
    return studio.finish(end,this.markers,false,this.layers)
  }
  async cancel() {
    if (this.cancelled) return
    this.cancelled=this.stopped=true
    for (const source of [this.camera,this.main]) {
      source.held?.close()
      await source.output.cancel().catch(()=>{})
    }
    await studio.abort()
  }
}

export async function inspectMedia(id,insert) {
  const entry=await studio.importMedia(id,insert)
  if (!entry) return
  return inspectAsset(entry,assetUrl(id,entry.file))
}

export async function inspectAsset(entry,url) {
  if (entry.type==='image') {
    const image=new Image()
    image.src=url
    await image.decode()
    return {...entry,aspect:image.naturalWidth/image.naturalHeight,limit:86400}
  }
  const input=new Input({source:new UrlSource(url),formats:ALL_FORMATS})
  try {
    const [video,audio]=await Promise.all([input.getPrimaryVideoTrack(),input.getPrimaryAudioTrack()])
    if (!video || !await video.canDecode() || (audio && !await audio.canDecode())) throw Error()
    const limit=await input.computeDuration()
    if (!Number.isFinite(limit) || limit<.05) throw Error()
    return {...entry,aspect:await video.getDisplayWidth()/await video.getDisplayHeight(),limit,audio:!!audio,gain:1}
  } catch { throw Error('This video cannot be decoded. Try a WebM with VP8 or VP9 video and Opus audio.') }
  finally { input.dispose() }
}

export async function exportTake(take, edit, changed, signal, progress, height, mode='fast', markers=false) {
  const mp4=mode==='mp4'
  if (!await studio.beginExport(mp4?'mp4':'webm')) return
  const cancel=()=>studio.cancelProcessing()
  signal.addEventListener('abort',cancel)
  let worker
  try {
    const sourceHeight=take.layers?.height || 720
    height=height || sourceHeight
    if (mode!=='small' && !changed && !take.cuts.length && height===sourceHeight) {
      progress(mp4?'mp4':null)
      return await studio.finish(take.duration,markers?visitMarkers(edit):null,true)
    }
    progress(0)
    worker=new Worker(new URL('./export.mjs',import.meta.url),{type:'module'})
    await new Promise((resolve,reject)=>{
      signal.onabort=()=>reject(signal.reason)
      worker.onerror=e=>reject(Error(e.message || 'The export worker stopped.'))
      worker.onmessage=async ({data})=>{
        if (data.error) return reject(Error(data.error))
        if (data.done) return resolve()
        if (data.progress!=null) return progress(data.progress)
        try {
          await studio.write(data.position,data.bytes)
          if (!signal.aborted) worker.postMessage({written:true})
        } catch(error) { reject(error) }
      }
      // Send only active camera events. Archived waveforms and deleted
      // timeline visits are never needed in the encoder.
      const versions={}
      for(const clip of edit.video) {
        if(!clip.version) continue
        const slot=clip.slot||clip.id
        const item=take.versions[slot].items.find(v=>v.uid===clip.version)
        const group=versions[slot]??={items:[]}
        const layers=item.layers || take.versions[item.uid].layers
        if(!group.items.some(v=>v.uid===item.uid)) group.items.push({uid:item.uid,layers:{camera:layers.camera,playback:layers.playback}})
      }
      worker.postMessage({take:{id:take.id,duration:take.duration,versions,layers:take.layers && {camera:take.layers.camera,playback:take.layers.playback}},edit,height,mode})
    })
    signal.throwIfAborted()
    if(mp4) progress('mp4')
    return await studio.finish(duration(edit),markers?visitMarkers(edit):null)
  } catch(error) {
    await studio.abort()
    if (!signal.aborted) throw error
  } finally { worker?.terminate(); signal.onabort=null;signal.removeEventListener('abort',cancel) }
}
