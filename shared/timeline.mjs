import { layerData, isVoice } from './versions.mjs'
import { groupRecordedSteps } from './slide-steps.mjs'
import { pictureRatio } from './camera-fit.mjs'
import { clamp, cameraBox, cameraBorder, keptRanges, shapeOf } from './model.mjs'

export const key = () => crypto.randomUUID()
export const endOf = clip => clip.start + clip.length
export const duration = edit => endOf(edit.video.at(-1))

// A retake cues the preceding slide (including any splits left by cuts).
// Record more cues the whole edited tail, even across short slides.
export function leadInRange(edit,clip,seconds) {
  if(![3,5,10].includes(seconds)) return null
  const end=clip ? clip.start : duration(edit)
  if(end<=0) return null
  let start=Math.max(0,end-seconds)
  if(clip) {
    let i=edit.video.findIndex(c=>c.id===clip.id)-1
    if(i<0) return null
    const previous=edit.video[i]
    while(i>0 && previous.slide && edit.video[i-1].slide===previous.slide) i--
    start=Math.max(start,edit.video[i].start)
  }
  return start<end ? {start,end} : null
}
export const contains = (c,t) => c.start <= t && endOf(c) > t
export const assetUrl = (id, file) => 'studio://local/assets/' + id + '/' + file

// A merged video stays one editable clip. Each jump is a position relative
// to its start and the absolute source time to resume there.
export function sourceTime(c,t) {
  const local=Math.max(0,t-c.start)
  if(!c.jumps?.length || local+1e-9<c.jumps[0].at) return c.offset+local
  const jump=c.jumps[indexAt(c.jumps,local+1e-9,'at')]
  return jump.offset+Math.max(0,local-jump.at)
}

// Decoders and camera strips need one continuous stretch at a time.
export function sourceSpans(clip) {
  if(!clip.jumps) return [clip]
  const {jumps,...base}=clip
  const starts=[{at:0,offset:clip.offset},...jumps]
  return starts.map(({at,offset},i)=>({...base,start:clip.start+at,offset,
    length:(starts[i+1]?.at??clip.length)-at}))
}

// All media times refer to the immutable original source, including split clips.
export function newEdit(take, cuts = take.cuts, groups) {
  const video = [], audio = []
  for (const range of keptRanges(cuts,take.duration).ranges) {
    const { start, end, offset } = range
    audio.push({ id:key(), start:offset, length:end-start, offset:start, limit:take.duration, gain:1, fade:0 })
    take.markers.forEach((m,i) => {
      const a = Math.max(start,m.time), b = Math.min(end,take.markers[i+1]?.time ?? take.duration)
      if (b>a) {
        const clip={id:key(),slide:m.slide,start:offset+(a-start),length:b-a,offset:a}
        const media=take.layers?.media?.[m.slide]
        if(media?.length) Object.assign(clip,{media,mediaStart:m.time})
        video.push(clip)
      }
    })
  }
  const edit={video,audio,overlays:[],camera:null,hideCamera:false,mute:false,volume:1,transition:'none',seconds:.4}
  return prepareSlideTracks(edit,take,groups)
}

// Split references to the original audio, never the recording itself. Run
// once per snapshot so an intentional merge survives undo and reopening.
export function prepareSlideTracks(edit,take,groups) {
  groupRecordedSteps(edit,groups,take)
  if(edit.slideAudio) return edit
  const edges=visitMarkers(edit).map(m=>m.time)
  edit.audio=edit.audio.flatMap(c=>{
    // Retakes and appended sessions already have their own clips. Leave
    // imported audio and existing fades spanning a slide change intact.
    if(c.file || c.fade || c.jumps) return [c]
    const parts=[]
    let start=c.start
    for(const edge of edges) {
      if(edge<=start+.00001) continue
      if(edge>=endOf(c)-.00001) break
      parts.push({...c,id:parts.length?key():c.id,start,offset:c.offset+(start-c.start),length:edge-start})
      start=edge
    }
    if(!parts.length) return [c]
    parts.push({...c,id:key(),start,offset:c.offset+(start-c.start),length:endOf(c)-start})
    return parts
  })
  edit.slideAudio=true
  return edit
}

export function visitMarkers(edit) {
  const result = []
  let previous
  for (const clip of edit.video) {
    if (clip.slide && clip.slide !== previous) result.push({slide:clip.slide,time:clip.start})
    previous = clip.slide
  }
  return result
}

export function indexAt(list, t, field = 'start') {
  let lo = 0, hi = list.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (list[mid][field] <= t) lo = mid+1
    else hi = mid
  }
  return Math.max(0, lo-1)
}

export function splitTrack(list, t) {
  const i = list.findIndex(c => c.start+.00001<t && endOf(c)>t+.00001)
  if (i<0) return false
  const c = list[i], head = t-c.start
  const left={...c,length:head},right={...c,id:key(),start:t,offset:sourceTime(c,t),length:c.length-head}
  if(c.jumps) {
    left.jumps=c.jumps.filter(j=>j.at<head-1e-9)
    right.jumps=c.jumps.filter(j=>j.at>head+1e-9).map(j=>({...j,at:j.at-head}))
    if(!left.jumps.length) delete left.jumps
    if(!right.jumps.length) delete right.jumps
  }
  list.splice(i,1,left,right)
  return true
}

// Join at the nearest compatible edge, so Split followed by Merge works
// from either half, including when there are several cuts in one source.
export function mergeTrack(list,id,time,versions,track) {
  const clip=list.find(item=>item.id===id)
  if(!clip) throw Error('Select one of the split clips first.')
  const video=track ? track==='video' : !!clip.slide || (clip.file && clip.audio!=null && clip.x==null)
  const settings=({id,start,offset,length,jumps,...rest})=>JSON.stringify(rest)
  const candidates=[]
  for(const other of list) {
    if(other===clip) continue
    const [left,right]=other.start<clip.start?[other,clip]:[clip,other]
    if(Math.abs(endOf(left)-right.start)>.00001) continue
    if(settings(left)!==settings(right)) continue
    const gap=right.offset-sourceTime(left,endOf(left))
    if(gap<-.00001 || (!video && gap>.00001)) continue
    // Deleting an independent slot would orphan its bookmarked history.
    if(!right.slot && versions?.[right.id]) continue
    candidates.push({left,right,gap,distance:Math.abs(time-right.start)})
  }
  candidates.sort((a,b)=>a.distance-b.distance)
  if(!candidates.length) throw Error(video
    ? 'Merge needs touching pieces from the same slide take or inserted video with matching settings.'
    : 'Merge needs touching pieces with matching settings and continuous source time.')
  const {left,right,gap}=candidates[0]
  const jumps=[...(left.jumps||[])]
  if(gap>.00001) jumps.push({at:left.length,offset:right.offset})
  for(const jump of right.jumps||[]) jumps.push({...jump,at:left.length+jump.at})
  if(jumps.length) left.jumps=jumps
  left.length=endOf(right)-left.start
  list.splice(list.indexOf(right),1)
  return left
}

function splitAll(list,t) {
  return list.flatMap(c => {
    const parts = [c]
    splitTrack(parts,t)
    return parts
  })
}

export function ripple(edit, from, to, insert = null) {
  const change = (insert?.length || 0) - (to-from)
  if (duration(edit)+change < .1) throw Error('Keep at least 0.1 seconds of video.')
  if(edit.captions) {
    edit.captions=edit.captions.flatMap(c=>{
      if(c.end<=from) return [c]
      if(c.start>=to) return [{...c,start:c.start+change,end:c.end+change}]
      if(!insert && c.start<from && c.end>to) return [{...c,end:c.end+change}]
      const parts=[]
      if(c.start<from) parts.push({...c,end:from})
      if(c.end>to) parts.push({...c,start:to+change,end:c.end+change})
      return parts
    }).filter(c=>c.end-c.start>=.001)
  }
  for (const track of ['video','audio','overlays']) {
    const keep = splitAll(splitAll(edit[track],from),to)
      .filter(c => c.start<from-.00001 || c.start>=to-.00001)
    for (const c of keep) if (c.start >= to-.00001) c.start += change
    edit[track] = keep
  }
  if (insert) edit.video.push({...insert,start:from})
  edit.video.sort((a,b)=>a.start-b.start)
  // Remove floating-point gaps at adjacent video boundaries.
  let cursor = 0
  for (const c of edit.video) { c.start=cursor; cursor += c.length }
}

export function trim(clip, kind, delta, total) {
  const min = Math.min(.04,clip.length)
  if (kind==='left') {
    const d = clamp(delta, -Math.min(clip.start,clip.offset),clip.length-min)
    clip.start+=d; clip.offset+=d; clip.length-=d
  } else if (kind==='right') {
    clip.length=clamp(clip.length+delta,min,Math.min(total-clip.start,clip.limit-clip.offset))
  } else clip.start=clamp(clip.start+delta,0,total-clip.length)
}

export function overlayBox(clip) {
  const ratio = 16/9 / clip.aspect
  const width = clamp(clip.width,Math.min(.04,1/ratio),Math.min(1,1/ratio))
  const height = width*ratio
  return {width,height,x:clamp(clip.x,0,1-width),y:clamp(clip.y,0,1-height)}
}

export function cameraAt(take, edit, clip, time) {
  const events = layerData(take,clip)?.camera
  if (!events?.length || !clip.slide || (clip.hideCamera ?? edit.hideCamera)) return null
  const original = events[indexAt(events,sourceTime(clip,time)+.00001,'time')]
  if (!original.visible) return null
  const pose = clip.camera ?? edit.camera ?? original
  const shape=clip.cameraShape ?? edit.cameraShape ?? shapeOf(pose)
  const border=cameraBorder(clip.borderWidth??edit.borderWidth??original.borderWidth,
    clip.borderColor??edit.borderColor??original.borderColor)
  const fit=clip.cameraFit??edit.cameraFit
  return { ...cameraBox(pose,shape),shape,circle:shape==='circle',mirror:pose.mirror,...border,
    pictureRatio:pictureRatio(fit,original.pictureRatio,original.nativeRatio) }
}

export function fadeAt(clip,t) {
  if (!clip.fade) return 1
  const span=clip.fadeWindow??clip
  return clamp(Math.min(t-span.start,endOf(span)-t)/Math.min(clip.fade,span.length/2),0,1)
}

// The recording clock excludes whole-session pauses. Individual slide videos
// can instead wait, resume or replay independently on every visit.
export function mediaAt(item,clip,time,playback) {
  const start=clip.mediaStart||0
  const events=playback?.[item.file]
  const cue=events?.length?events[indexAt(events,time+.00001,'time')]:null
  const event=cue && cue.time>=start-.00001 && cue.time<=time+.00001?cue:null
  const playing=event?event.playing:!item.manual
  const local=event?(event.position+(playing?time-event.time:0)):playing?time-start:0
  const end=Math.max(0,item.limit-.001)
  return {time:clamp(local,0,end),still:!playing || local>=end}
}

export function scene(edit,take,time) {
  const t = clamp(time,0,Math.max(0,duration(edit)-.00001))
  const index = indexAt(edit.video,t)
  const clip = edit.video[index], next = edit.video[index+1]
  const effect = clip.transition ?? edit.transition
  const fade = effect==='none' || !next
    ? 0 : Math.min(clip.seconds ?? edit.seconds,clip.length*.8)
  const mix = fade ? clamp(1-(endOf(clip)-t)/fade,0,1) : 0
  const camera = cameraAt(take,edit,clip,t)
  const layers = edit.overlays.filter(layer=>contains(layer,t))
  const playback=clip.media?layerData(take,clip)?.playback:null
  const incoming=mix && next?.media?layerData(take,next)?.playback:null
  return { t,clip,index,next,effect,mix,camera,layers,source:sourceTime(clip,t),playback,incoming }
}

// Keep a timing correction separate from the editable source clips. A
// split within continuous speech must not create a new gap. Bound groups
// at cuts, muted ranges and retakes so removed audio cannot reappear.
export function narrationWindows(edit) {
  const shift=clamp(edit.voiceSyncMs||0,-500,500)/1000
  const windows=new Map()
  if(!shift) return windows
  const clips=edit.audio.filter(isVoice).sort((a,b)=>a.start-b.start)
  for(let i=0;i<clips.length;) {
    const first=clips[i]
    let j=i+1
    while(j<clips.length) {
      const a=clips[j-1],b=clips[j]
      if(a.file!==b.file || !!a.gain!==!!b.gain ||
         Math.abs(endOf(a)-b.start)>.00001 || Math.abs(a.offset+a.length-b.offset)>.00001) break
      j++
    }
    const from=first.start+shift,to=endOf(clips[j-1])+shift
    for(;i<j;i++) {
      const c=clips[i]
      const start=Math.max(c.start,from),end=Math.min(endOf(c),to)
      windows.set(c.id,{...c,start,length:Math.max(0,end-start),offset:Math.max(0,c.offset+start-c.start-shift)})
    }
  }
  return windows
}

export function audioParts(edit) {
  const windows=narrationWindows(edit)
  return [
    ...edit.audio.map(c=>({...(windows.get(c.id)??c),volume:!isVoice(c) ? c.gain : edit.mute ? 0 : edit.volume*c.gain})),
    ...[...edit.video,...edit.overlays].filter(c=>c.file && c.audio).flatMap(c=>
      sourceSpans(c).map(part=>c.jumps && c.fade ? {...part,volume:c.gain,fadeWindow:c} : {...part,volume:c.gain}))
  ].filter(c=>c.volume>0 && c.length>0)
}

export function detachAudio(edit,clip) {
  if (!clip.audio) throw Error('This clip has no attached audio.')
  const parts=sourceSpans(clip).map(({start,offset,length})=>({
    id:key(),file:clip.file,name:clip.name,start,offset,length,limit:clip.limit,gain:clip.gain,fade:clip.fade
  }))
  clip.audio=false
  edit.audio.push(...parts)
  return parts[0]
}

export function silence(edit,from,to) {
  edit.audio=splitAll(splitAll(edit.audio,from),to)
  for (const c of edit.audio) {
    if (c.start>=from-.00001 && endOf(c)<=to+.00001) c.gain=0
  }
}

// Give overlapping clips separate hit targets while reusing rows in empty gaps.
export function laneRows(clips) {
  const ends=[], rows=new Map()
  for (const c of [...clips].sort((a,b)=>a.start-b.start)) {
    let i=ends.findIndex(t=>t<=c.start+.00001)
    if (i<0) i=ends.length
    ends[i]=endOf(c)
    rows.set(c.id,i)
  }
  return {rows,count:Math.max(1,ends.length)}
}
