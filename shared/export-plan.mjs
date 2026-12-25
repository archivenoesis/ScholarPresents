import {audioParts,duration,endOf,indexAt,sourceTime} from './timeline.mjs'
import {layerData} from './versions.mjs'

// Recordings have an already composited VP8 track, in addition to the
// separate editable sources. Only reuse it where it represents the edit.
export function* videoRanges(edit,take) {
  for(const [i,clip] of edit.video.entries()) {
    const end=endOf(clip)
    const blend=i<edit.video.length-1 && (clip.transition??edit.transition)!=='none'
      ? Math.min(clip.seconds??edit.seconds,clip.length*.8):0
    const transition=end-blend
    const edges=new Set([clip.start,end,transition])
    for(const jump of clip.jumps||[]) edges.add(clip.start+jump.at)
    const overlays=edit.overlays.filter(c=>endOf(c)>clip.start && c.start<end)
    for(const c of overlays) {
      edges.add(Math.max(c.start,clip.start))
      edges.add(Math.min(endOf(c),end))
    }
    const points=[...edges].sort((a,b)=>a-b)
    const recording=clip.slide && !clip.file && layerData(take,clip)
    const original=recording && !(clip.camera??edit.camera) && !(clip.cameraShape??edit.cameraShape)
      && (clip.borderWidth??edit.borderWidth)==null && (clip.borderColor??edit.borderColor)==null
      && !(clip.cameraFit??edit.cameraFit)
      && !(clip.hideCamera??edit.hideCamera)
    for(let j=1;j<points.length;j++) {
      const from=points[j-1],to=points[j]
      if(to-from<.000001) continue
      const active=overlays.filter(c=>c.start<to && endOf(c)>from)
      const copy=!!original && to<=transition && !active.length
      // A still picture can be held until the next visual change. Keep
      // moving layers and both sides of every transition at full cadence.
      const still=!!recording && to<=transition && !clip.media?.some(m=>m.type==='video'||m.step)
        && active.every(c=>c.type==='image' && !c.fade)
      yield {clip,from,to,copy,still,offset:sourceTime(clip,from),
        file:clip.version?clip.version+'.webm':null}
    }
  }
}

export function frameEnd(t,range,scene,take,fps,nextCamera) {
  if(!range.still) return Math.min(t+1/fps,range.to)
  const camera=layerData(take,range.clip)?.camera
  let until=Math.min(range.to,t+1)
  if(scene.camera && nextCamera!=null) {
    // Only skip ticks which would show exactly the same decoded image.
    const ticks=Math.max(1,Math.ceil((nextCamera-scene.source-.00001)*fps))
    until=Math.min(until,t+ticks/fps)
  }
  if(camera?.length) {
    const event=camera[indexAt(camera,scene.source+.00001,'time')+1]
    if(event) until=Math.min(until,t+event.time-scene.source)
  }
  return until
}

// Keep the source Opus packets only for a complete, unmodified soundtrack.
// Contiguous splits and repeated slide visits need just one audio decoder.
export function soundPlan(edit,take) {
  const parts=[]
  for(const c of audioParts(edit).sort((a,b)=>a.start-b.start)) {
    const prev=parts.at(-1)
    if(prev && !prev.fade && !c.fade && prev.volume===c.volume && prev.file===c.file &&
        Math.abs(endOf(prev)-c.start)<.000001 && Math.abs(prev.offset+prev.length-c.offset)<.000001) {
      prev.length+=c.length
    } else parts.push(c)
  }
  const first=parts[0]
  const copy=!!take.layers && parts.length===1 && !first.file && !first.fade && first.volume===1 &&
    !first.start && !first.offset && Math.abs(first.length-take.duration)<.000001 &&
    Math.abs(duration(edit)-take.duration)<.000001
  return {parts,copy}
}
