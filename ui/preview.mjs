import { slideFile } from '/shared/versions.mjs'
import { scene, assetUrl, audioParts, fadeAt, contains, sourceTime, duration } from '/shared/timeline.mjs'
import { plan, compose } from './compositor.mjs'
import { $, notify } from './common.mjs'

export class Preview {
  time=0
  running=false
  media=new Map()
  pictures=new Map()
  dirty=true
  frame=0
  constructor(take, onUpdate) {
    this.take=take
    this.onUpdate=onUpdate
    this.canvas=$('player')
    this.ctx=this.canvas.getContext('2d',{alpha:false,desynchronized:true})
    this.canvas.dataset.take=take.id
    this.canvas.dataset.ready='false'
  }
  change(edit) {
    this.edit=edit
    this.length=duration(edit)
    this.sound=audioParts(edit)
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
  follow(node,time,gain=0,still=false) {
    const moving=this.running && !still
    const t=Math.min(time,Number.isFinite(node.duration)?Math.max(0,node.duration-.002):time)
    if (!node.muted) node.volume=Math.min(1,gain)
    if (node.readyState>=1 && Math.abs(node.currentTime-t)>(moving ? .065 : .001) && !node.seeking) {
      node.currentTime=t
    }
    if (moving && node.paused && !node.ended) node.play().catch(()=>{})
    else if (!moving && !node.paused) node.pause()
    return node.readyState>=2 ? node : null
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
      this.time=Math.min(this.length,(performance.now()-this.epoch)/1000)
      if (this.time>=this.length) this.pause()
      if (this.running) this.frame=requestAnimationFrame(this.tick)
    }
    if (this.running && !this.dirty && now-this.lastDraw<30) return
    this.lastDraw=now
    this.dirty=false
    const s=scene(this.edit,this.take,this.time)
    const images={}
    let loaded=true
    for (const node of this.media.values()) node.used=false
    for (const item of plan(s,!!this.take.layers)) {
      if (item.image) {
        const img=this.loadImage(item.file)
        if (img.naturalWidth) images[item.slot]=img
        else loaded=false
      } else {
        const key=item.slot==='camera'||item.slot==='base'||(item.slot==='next' && item.file!==s.clip.file && item.file) ? (item.file||'base') : item.slot
        const node=this.element(key,item.file)
        const video=this.follow(node,item.time,0,item.still)
        if (!node.seeking && video) images[item.slot]=video
        else loaded=false
      }
    }
    for (const c of this.sound) {
      if (!contains(c,s.t)) continue
      const node=this.element('audio-'+(c.file ? c.id : 'original'),c.file,true)
      this.follow(node,sourceTime(c,s.t),c.volume*fadeAt(c,s.t))
    }
    if (s.next?.slide && (this.take.layers || s.next.version)) this.loadImage(slideFile(s.next))
    if (s.next?.file && s.next.file!==s.clip.file && s.next.start-s.t<1 && !s.mix) {
      this.follow(this.element(s.next.file,s.next.file),s.next.offset,0,true)
      if (s.next.audio) this.follow(this.element('audio-'+s.next.id,s.next.file,true),s.next.offset,0,true)
    }
    for (const [key,node] of this.media) {
      if (!node.used) {
        node.pause()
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
  play() {
    if (this.time>=this.length-.005) this.time=0
    this.epoch=performance.now()-this.time*1000
    this.running=true
    this.request()
  }
  pause() {
    if (!this.running) return
    this.running=false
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
