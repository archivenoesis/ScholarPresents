import { assetUrl, endOf } from '/shared/timeline.mjs'

// One decode per source for all of its trims, visits and undo steps.
export class Waveforms {
  cache=new Map()
  levels(id,c) {
    return this.cache.get(c.file?assetUrl(id,c.file):'studio://local/video/'+id)
  }
  clips=[]
  constructor(scroll) {
    this.scroll=scroll
    this.worker=new Worker(new URL('./waveform.mjs',import.meta.url),{type:'module'})
    this.worker.onmessage=({data})=>{
      this.cache.set(data.url,data)
      this.draw()
    }
    this.onScroll=()=>this.draw()
    scroll.addEventListener('scroll',this.onScroll)
  }
  close() {
    this.scroll.removeEventListener('scroll',this.onScroll)
    this.worker.terminate()
  }
  reset(width,length) {
    this.pixels=width/length
    this.clips=[]
  }
  add(node,id,c,part=c,volume) {
    const url=c.file?assetUrl(id,c.file):'studio://local/video/'+id
    if(!this.cache.has(url)) {
      this.cache.set(url,null)
      this.worker.postMessage(url)
    }
    const canvas=document.createElement('canvas')
    canvas.height=54
    canvas.dataset.waveform='loading'
    node.append(canvas)
    this.clips.push({url,canvas,c,part,volume})
  }
  draw() {
    const left=this.scroll.scrollLeft,width=this.scroll.clientWidth
    if(!width || !this.pixels) return
    for(const clip of this.clips) {
      const {canvas,c,part,volume,url}=clip
      const data=this.cache.get(url)
      if(!data) continue
      if(data.error) {
        canvas.dataset.waveform='unavailable'
        canvas.title='Could not read the narration waveform'
        continue
      }
      // Draw a window with overscan so a highly zoomed hour-long take
      // never allocates a canvas as wide as the entire timeline.
      const x=left-c.start*this.pixels,total=Math.ceil(c.length*this.pixels)
      if(x>total || x+width<0) continue
      if(clip.from<=Math.max(0,x) && clip.to>=Math.min(total,x+width)) continue
      const from=clip.from=Math.max(0,Math.floor(x-width/2))
      const to=clip.to=Math.min(total,Math.ceil(x+width*1.5))
      canvas.width=to-from
      // A CSS height alone scales the intrinsic width with lane height.
      // Keep each waveform pixel aligned to one horizontal ruler pixel.
      canvas.style.width=canvas.width+'px'
      canvas.style.left=from+'px'
      const {rate,peaks}=data
      const ctx=canvas.getContext('2d')
      ctx.fillStyle='#238a76'
      const step=this.pixels<200?1:3
      for(let px=from;px<to;px+=step) {
        const a=Math.max(part.start,c.start+px/this.pixels)
        const b=Math.min(endOf(part),c.start+(px+step)/this.pixels)
        if(b<=a) continue
        const first=Math.floor((a-part.start+part.offset)*rate)
        const last=Math.min(peaks.length,Math.ceil((b-part.start+part.offset)*rate))
        let level=0
        for(let i=first;i<last;i++) level=Math.max(level,peaks[i])
        const h=Math.max(2,Math.round(51*Math.sqrt(level/128)*c.gain*volume))
        ctx.fillRect(px-from,(54-h)/2,Math.min(2,step),h)
      }
      canvas.dataset.waveform='decoded'
    }
  }
}
