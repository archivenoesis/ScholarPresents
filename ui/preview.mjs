import { slideFile, isVoice } from '/shared/versions.mjs'
import { scene, assetUrl, audioParts, fadeAt, contains, sourceTime, duration, endOf } from '/shared/timeline.mjs'
import { plan, compose } from './compositor.mjs'
import { $, notify } from './common.mjs'

export class Preview {
  time=0
  running=false
  media=new Map()
  pictures=new Map()
  dirty=true
  frame=0
  constructor(take, onUpdate, canvas=$('player')) {
    this.take=take
    this.onUpdate=onUpdate
    this.canvas=canvas
    this.ctx=this.canvas.getContext('2d',{alpha:false,desynchronized:true})
    this.canvas.dataset.take=take.id
    this.canvas.dataset.ready='false'
  }
  change(edit) {
    this.edit=edit
    this.length=duration(edit)
    this.sound=audioParts(edit)
    this.clock=null
    // Reuse one audio decoder through consecutive splits of the same
    // recording, including a session appended as individual slides.
    const voices=new Map()
    for(const c of this.sound) {
      c.audioKey='audio-'+c.id
      if(!isVoice(c)) continue
      const previous=voices.get(c.file)
      if(previous && endOf(previous)<=c.start+.00001) c.audioKey=previous.audioKey
      voices.set(c.file,c)
    }
    this.time=Math.min(this.length,this.time)
    this.request()
  }
  loadImage(file) {
    let image=this.pictures.get(file)
    if (!image) {
      image=new Image()
      image.decoding='async'
      image.onload=()=>this.request()
      image.onerror=()=>notify('A project image is missing. Restore the .assets folder.')
      image.src=assetUrl(this.take.id,file)
    }
    this.pictures.delete(file)
    this.pictures.set(file,image)
    return image
  }
  element(key,file,audio=false) {
    let node=this.media.get(key)
    if (!node) {
      node=document.createElement(audio?'audio':'video')
      node.preload='auto'
      node.muted=!audio
      node.playsInline=true
      node.src=file ? assetUrl(this.take.id,file) : '/video/'+this.take.id
      node.onloadeddata=node.onseeked=()=>this.request()
      node.onerror=()=>notify('A project video or audio source is missing or unsupported.')
      this.media.set(key,node)
    }
    node.used=true
    return node
  }
  followVideo(node,time,still=false,sourceOffset) {
    // A muted camera decoder can start before the audio device has even
    // played a sample. Hold its first frame until narration advances.
    const moving=this.running && !still && !this.waitingForAudio
    const t=Math.min(time,Number.isFinite(node.duration)?Math.max(0,node.duration-.002):time)
    const drift=node.currentTime-t
    if(node.readyState>=1 && !node.seeking) {
      // Even a short cut can be smaller than normal playback drift.
      const cut=sourceOffset!=null && Math.abs(node.timelineOffset-sourceOffset)>.00001
      node.timelineOffset=sourceOffset
      if(Math.abs(drift)>(moving && !cut ? .12 : .001)) node.currentTime=t
      // Correct small differences on the muted picture only. Repeated
      // seeks here cause jumps, and must never interrupt narration.
      const base=this.clock?.node.playbackRate || 1
      const rate=moving && Math.abs(drift)<.12
        ? base*Math.max(.88,Math.min(1.12,1-4*drift)):1
      if(Math.abs(node.playbackRate-rate)>.008) node.playbackRate=rate
    }
    if (moving && node.paused && !node.ended) node.play().catch(()=>{})
    else if (!moving && !node.paused) node.pause()
    return node.readyState>=2 ? node : null
  }
  followAudio(node,clip,time,preload=false) {
    const moving=this.running && !preload
    const offset=clip.offset-clip.start
    const cut=node.timelineOffset==null || Math.abs(node.timelineOffset-offset)>.00001
    node.timelineOffset=offset
    const volume=this.silent?0:Math.min(1,clip.volume*fadeAt(clip,time))
    if(node.volume!==volume) node.volume=volume
    // Seeking flushes decoded audio. Only reposition for an edit or an
    // explicit transport change, never to chase an animation frame.
    if(!moving || cut || (node.paused && !node.ended)) {
      const t=Math.min(sourceTime(clip,time),Number.isFinite(node.duration)?node.duration:Infinity)
      if(Math.abs(node.currentTime-t)>.001) node.currentTime=t
    }
    if(!moving) {
      if(!node.paused) node.pause()
      return
    }
    if(node.paused && !node.ended && !node.error) node.play().catch(()=>{})
    if(!node.error && !node.ended && (!this.clock || (isVoice(clip) && !isVoice(this.clock.clip)))) {
      this.clock={node,clip}
    }
  }
  advance(now) {
    // Audio output latency can exceed the video drift tolerance. Follow
    // its actual playback position, with wall time for gaps and mute.
    const clock=this.clock
    const previous=this.time
    if(this.epoch==null) {
      this.epoch=now-this.time*1000
      return
    }
    if(clock && !clock.node.error && !clock.node.ended && !clock.node.paused) {
      const {node,clip}=clock
      if(!node.seeking && node.readyState>=2) {
        this.time=Math.max(this.time,Math.min(endOf(clip),clip.start+node.currentTime-clip.offset))
      }
      this.epoch=now-this.time*1000
    } else {
      this.time=(now-this.epoch)/1000
    }
    this.time=Math.min(this.time,this.length)
    if(this.time>previous) this.waitingForAudio=false
  }
  request() {
    if (this.closed) return
    this.dirty=true
    if (!this.frame) this.frame=requestAnimationFrame(this.tick)
  }
  tick=now=>{
    this.frame=0
    if (this.closed) return
    if (this.running) {
      this.advance(performance.now())
      if(this.time>=this.until) {
        this.time=this.until
        this.pause()
        if(this.onEnd) return this.onEnd()
      }
      if (this.running) this.frame=requestAnimationFrame(this.tick)
    }
    if (this.running && !this.dirty && now-this.lastDraw<30) return
    this.lastDraw=now
    this.dirty=false
    const s=scene(this.edit,this.take,this.time)
    const images={}
    let loaded=true
    for (const node of this.media.values()) node.used=false
    const oldClock=this.clock
    this.clock=null
    // scene() holds the last video frame just before the timeline end.
    // Audio stops at the actual end, even if the source has a longer tail.
    for (const c of this.sound) {
      if (this.time>=this.length || !contains(c,this.time)) continue
      this.followAudio(this.element(c.audioKey,c.file,true),c,this.time)
    }
    if(!this.clock) this.waitingForAudio=false
    else if(this.clock.node!==oldClock?.node || this.clock.node.seeking) this.waitingForAudio=true
    for (const item of plan(s,!!this.take.layers)) {
      if (item.image) {
        const img=this.loadImage(item.file)
        if (img.naturalWidth) images[item.slot]=img
        else loaded=false
      } else {
        const key=item.slot==='camera'||item.slot==='base'||(item.slot==='next' && item.file!==s.clip.file && item.file) ? (item.file||'base') : item.slot
        const node=this.element(key,item.file)
        const recorded=item.slot==='camera' || item.slot==='base' || item.slot.startsWith('page-')
        const video=this.followVideo(node,item.time,item.still,recorded?s.source-s.t:undefined)
        if (!node.seeking && video) images[item.slot]=video
        else loaded=false
      }
    }
    if (s.next?.slide && (this.take.layers || s.next.version)) this.loadImage(slideFile(s.next))
    if (s.next?.file && s.next.file!==s.clip.file && s.next.start-s.t<1 && !s.mix) {
      this.followVideo(this.element(s.next.file,s.next.file),s.next.offset,true)
      if (s.next.audio) this.followAudio(this.element('audio-'+s.next.id,s.next.file,true),{...s.next,volume:0},s.next.start,true)
    }
    for (const [key,node] of this.media) {
      if (!node.used) {
        node.pause()
        node.timelineOffset=null
        if (this.media.size>6) { this.release(node);this.media.delete(key) }
      }
    }
    while (this.pictures.size>Math.max(8,s.layers.length+(s.clip.media?.length||0)+(s.next?.media?.length||0)+4)) this.pictures.delete(this.pictures.keys().next().value)
    if (loaded) {
      compose(this.ctx,s,images)
      this.canvas.dataset.ready='true'
    }
    this.onUpdate(s)
  }
  seek(time) {
    this.pause()
    this.time=Math.max(0,Math.min(time,this.length))
    this.request()
  }
  play(until=this.length, onEnd) {
    this.until=Math.min(until,this.length)
    this.onEnd=onEnd
    if (!onEnd && until===this.length && this.time>=this.length-.005) this.time=0
    // A clip that reached its natural end stays ended until repositioned,
    // even when the previous paused frame used the same timeline offset.
    for(const node of this.media.values()) node.timelineOffset=null
    this.epoch=null
    this.running=true
    this.request()
  }
  pause() {
    if (!this.running) return
    this.running=false
    this.clock=null
    for (const node of this.media.values()) node.pause()
    this.request()
  }
  release(node) {
    node.onloadeddata=node.onseeked=node.onerror=null
    node.pause()
    node.removeAttribute('src')
    node.load()
  }
  close() {
    this.closed=true
    cancelAnimationFrame(this.frame)
    for (const node of this.media.values()) this.release(node)
    this.media.clear();this.pictures.clear()
  }
}
