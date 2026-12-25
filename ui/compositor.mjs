import { slideFile } from '/shared/versions.mjs'
import { recordedItems } from '/shared/slide-steps.mjs'
import { cameraOutline, strokeCamera } from '/shared/model.mjs'
import { fillHeight } from '/shared/camera-fit.mjs'
import { overlayBox, sourceTime, fadeAt, mediaAt } from '/shared/timeline.mjs'

// A render plan contains only visible media. Both the preview and export worker
// use the same source coordinates, crop, opacity, fades and transition timing.
function addSlideItems(items,clip,time,prefix,playback,still=false) {
  for(const item of recordedItems(clip,time,playback)) {
    const image=item.type==='image'
    const cue=image?{time:0,still:true}:mediaAt(item,clip,time,playback)
    items.push({slot:prefix+item.file,file:item.file,image,time:cue.time,still:still || cue.still})
  }
}

export function plan(s, layered) {
  const items=[]
  if (s.clip.file) items.push({slot:'base',file:s.clip.file,time:s.source})
  else if (!layered && !s.clip.version) items.push({slot:'base',file:null,time:s.source})
  else {
    items.push({slot:'base',file:slideFile(s.clip),image:true})
    addSlideItems(items,s.clip,s.source,'page-',s.playback)
    if (s.camera) items.push({slot:'camera',file:s.clip.version?s.clip.version+'.cam.webm':'camera.webm',time:s.source})
  }
  if (s.mix>0) {
    if(s.next.slide && (layered || s.next.version)) items.push({slot:'next',file:slideFile(s.next),image:true})
    else items.push({slot:'next',file:s.next.file||null,time:s.next.offset+Math.min(.025,(s.next.jumps?.[0].at??s.next.length)/2),still:true})
    addSlideItems(items,s.next,s.next.offset,'incoming-',s.incoming,true)
  }
  for (const layer of s.layers) items.push({slot:layer.id,file:layer.file,image:layer.type==='image',time:sourceTime(layer,s.t)})
  return items
}

function draw(c,source,x,y,w,h) {
  if (!source) return
  if (source.draw) source.draw(c,x,y,w,h)
  else c.drawImage(source,x,y,w,h)
}

function drawItems(ctx,clip,images,prefix,time,playback) {
  const {width,height}=ctx.canvas
  for(const item of recordedItems(clip,time,playback)) {
    const b=overlayBox(item)
    ctx.globalAlpha=item.alpha??1
    draw(ctx,images[prefix+item.file],b.x*width,b.y*height,b.width*width,b.height*height)
    ctx.globalAlpha=1
  }
}

// Only transitions need fully assembled pages. Reuse the two surfaces so
// transparent images dissolve with their slide as one picture.
const pages=new Map()
function page(ctx,clip,base,images,prefix,time,playback) {
  if(!clip.media?.length) return base
  const {width,height}=ctx.canvas
  let buffer=pages.get(prefix)
  if(!buffer || buffer.width!==width || buffer.height!==height) {
    buffer=new OffscreenCanvas(width,height)
    pages.set(prefix,buffer)
  }
  const layer=buffer.getContext('2d',{alpha:false})
  draw(layer,base,0,0,width,height)
  drawItems(layer,clip,images,prefix,time,playback)
  return buffer
}

export function compose(c,s,images) {
  const {width:w,height:h}=c.canvas
  const changing=images.next && s.mix>0
  const base=changing?page(c,s.clip,images.base,images,'page-',s.source,s.playback):images.base
  c.fillStyle='#12121e'
  c.fillRect(0,0,w,h)
  if (s.clip.file) {
    const width=Math.min(w,h*s.clip.aspect), height=width/s.clip.aspect
    c.globalAlpha=fadeAt(s.clip,s.t)
    draw(c,base,(w-width)/2,(h-height)/2,width,height)
    c.globalAlpha=1
  } else draw(c,base,0,0,w,h)
  if (!changing && s.clip.media) drawItems(c,s.clip,images,'page-',s.source,s.playback)
  if (changing) {
    const incoming=page(c,s.next,images.next,images,'incoming-',s.next.offset,s.incoming)
    const x=s.mix*s.mix*(3-2*s.mix)
    c.save()
    if (s.effect==='wipe') {
      c.beginPath(); c.rect(0,0,x*w,h); c.clip()
    } else if (s.effect==='push') {
      draw(c,base,-x*w,0,w,h)
      c.translate((1-x)*w,0)
    } else c.globalAlpha=x
    if(s.next.file) {
      const width=Math.min(w,h*s.next.aspect), height=width/s.next.aspect
      const x=(w-width)/2,y=(h-height)/2
      if(x>0) {c.fillRect(0,0,x,h);c.fillRect(w-x,0,x,h)}
      if(y>0) {c.fillRect(0,0,w,y);c.fillRect(0,h-y,w,y)}
      draw(c,incoming,x,y,width,height)
    } else draw(c,incoming,0,0,w,h)
    c.restore()
  }
  if (s.camera && images.camera) {
    const box=s.camera, width=box.width*w,height=box.height*h
    c.save()
    if(s.next?.file && s.mix>0) c.globalAlpha=1-s.mix
    c.translate(box.x*w+width/2,box.y*h+height/2)
    if (box.mirror) c.scale(-1,1)
    cameraOutline(c,box.shape,width,height,w)
    c.clip()
    const dh=fillHeight(width,height,box.pictureRatio)
    draw(c,images.camera,-dh*2/3,-dh/2,dh*4/3,dh)
    strokeCamera(c,box)
    c.restore()
  }
  for (const layer of s.layers) {
    const box=overlayBox(layer)
    c.globalAlpha=layer.opacity*fadeAt(layer,s.t)
    draw(c,images[layer.id],box.x*w,box.y*h,box.width*w,box.height*h)
  }
  c.globalAlpha=1
}
