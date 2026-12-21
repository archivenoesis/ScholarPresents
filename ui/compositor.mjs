import { slideFile } from '/shared/versions.mjs'
import { radius } from '/shared/model.mjs'
import { overlayBox, sourceTime, fadeAt } from '/shared/timeline.mjs'

// A render plan contains only visible media. Both the preview and export worker
// use the same source coordinates, crop, opacity, fades and transition timing.
export function plan(s, layered) {
  const items=[]
  if (s.clip.file) items.push({slot:'base',file:s.clip.file,time:s.source})
  else if (!layered && !s.clip.version) items.push({slot:'base',file:null,time:s.source})
  else {
    items.push({slot:'base',file:slideFile(s.clip),image:true})
    if (s.camera) items.push({slot:'camera',file:s.clip.version?s.clip.version+'.cam.webm':'camera.webm',time:s.source})
  }
  if (s.mix>0) {
    if(s.next.slide && (layered || s.next.version)) items.push({slot:'next',file:slideFile(s.next),image:true})
    else items.push({slot:'next',file:s.next.file||null,time:s.next.offset+Math.min(.025,s.next.length/2),still:true})
  }
  for (const layer of s.layers) items.push({slot:layer.id,file:layer.file,image:layer.type==='image',time:sourceTime(layer,s.t)})
  return items
}

function draw(c,source,x,y,w,h) {
  if (!source) return
  if (source.draw) source.draw(c,x,y,w,h)
  else c.drawImage(source,x,y,w,h)
}

export function compose(c,s,images) {
  const {width:w,height:h}=c.canvas
  const base=images.base
  c.fillStyle='#12121e'
  c.fillRect(0,0,w,h)
  if (s.clip.file) {
    const width=Math.min(w,h*s.clip.aspect), height=width/s.clip.aspect
    c.globalAlpha=fadeAt(s.clip,s.t)
    draw(c,base,(w-width)/2,(h-height)/2,width,height)
    c.globalAlpha=1
  } else draw(c,base,0,0,w,h)
  if (images.next && s.mix>0) {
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
      draw(c,images.next,x,y,width,height)
    } else draw(c,images.next,0,0,w,h)
    c.restore()
  }
  if (s.camera && images.camera) {
    const box=s.camera, width=box.width*w,height=box.height*h
    c.save()
    if(s.next?.file && s.mix>0) c.globalAlpha=1-s.mix
    c.translate(box.x*w+width/2,box.y*h+height/2)
    if (box.mirror) c.scale(-1,1)
    c.beginPath()
    c.roundRect(-width/2,-height/2,width,height,radius(box.shape,width,w))
    c.clip()
    draw(c,images.camera,-height*2/3,-height/2,height*4/3,height)
    c.strokeStyle='white';c.lineWidth=7*w/1280;c.stroke()
    c.restore()
  }
  for (const layer of s.layers) {
    const box=overlayBox(layer)
    c.globalAlpha=layer.opacity*fadeAt(layer,s.t)
    draw(c,images[layer.id],box.x*w,box.y*h,box.width*w,box.height*h)
  }
  c.globalAlpha=1
}
