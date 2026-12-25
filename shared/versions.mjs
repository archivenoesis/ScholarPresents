import { key, endOf, duration, ripple, sourceTime, newEdit } from './timeline.mjs'

export const slotOf=clip=>clip.slot || clip.id
export const sourceOf=(take,clip)=>take.versions?.[slotOf(clip)]?.items.find(v=>v.uid===clip.version)
export const layerData=(take,clip)=>clip.version ? sourceOf(take,clip)?.layers ?? take.versions?.[clip.version]?.layers : take.layers
export const slideFile=c=>c.version?c.version+(c.session?'-'+(c.sourceSlide??c.slide):'')+'.png':'slide-'+(c.sourceSlide??c.slide)+'.png'
export const isVoice=c=>!c.file || c.narration
export const activeTake=clip=>clip.variant || clip.version || 'original'

// A saved duplicate owns an independent set of edits. Its immutable camera
// and narration files can be shared with the source take.
export function duplicateTake(edit,clip,group) {
  const uid=key(),snapshot=structuredClone(clip)
  delete snapshot.variant
  const item={uid,created:new Date().toISOString(),saved:true,number:++group.counter,
    snapshot,duration:clip.length,audio:structuredClone(originalOf(edit,clip).audio)}
  group.items.push(item)
  return item
}
export function neededByCopy(group,uid) {
  return uid!=='original' && group.items.some(item=>item.snapshot &&
    (item.snapshot.version===uid || item.audio.some(c=>c.version===uid)))
}

// The original may be a trimmed part of a visit. Preserve its exact narration
// offsets, gaps and levels separately from the normal undo stack.
export function originalOf(edit,clip) {
  const audio=edit.audio.filter(isVoice).flatMap(c=>{
    const start=Math.max(c.start,clip.start),end=Math.min(endOf(c),endOf(clip))
    if(end<=start) return []
    return [{...c,start:start-clip.start,offset:sourceTime(c,start),length:end-start}]
  })
  return {uid:'original',duration:clip.length,offset:clip.offset,jumps:clip.jumps,audio,media:clip.media,mediaStart:clip.mediaStart}
}

// Store a long recording's camera events and waveform once. Each slide gets
// its own history slot and source offset into the same pair of WebM files.
export function appendSession(take,edit,session) {
  const {uid,created,layers,duration:limit}=session
  const from=duration(edit)
  const {video}=newEdit(session,[])
  take.versions??={}
  take.versions[uid]={items:[],layers}
  for(const clip of video) {
    const slot=clip.id
    const item={uid,created,number:1,duration:clip.length,offset:clip.offset,limit,session:true,media:clip.media}
    take.versions[slot]={items:[item],counter:1}
    const start=from+clip.start
    edit.video.push({...clip,start,slot,version:uid,session:true})
    edit.audio.push({id:key(),slot,start,offset:clip.offset,length:clip.length,limit,gain:1,fade:0,
      file:uid+'.webm',version:uid,narration:true})
  }
  return edit.video[edit.video.length-video.length]
}

export function useVersion(edit,clip,item,append=false) {
  const from=append?duration(edit):clip.start
  const to=append?from:endOf(clip)
  const delta=item.duration-(to-from)
  const id=append?key():clip.id
  const slot=append?id:slotOf(clip)
  const original=item.uid==='original'
  const replacement={...clip,id,slot,start:from,version:original?null:item.uid,offset:item.offset||0,length:item.duration}
  delete replacement.variant
  if(item.jumps) replacement.jumps=item.jumps
  else delete replacement.jumps
  if(!original) {
    for(const prop of ['camera','cameraShape','cameraFit','hideCamera','borderWidth','borderColor']) delete replacement[prop]
  }
  if(item.session) replacement.session=true
  else delete replacement.session
  const media=original || item.session?item.media:item.layers?.media?.[clip.slide]
  if(media?.length) {
    replacement.media=media
    replacement.mediaStart=original?item.mediaStart:item.offset||0
  } else {
    delete replacement.media
    delete replacement.mediaStart
  }
  if(item.snapshot) {
    for(const prop of Object.keys(replacement)) delete replacement[prop]
    Object.assign(replacement,structuredClone(item.snapshot),{id,slot,start:from,variant:item.uid})
  }
  const preserved=[...edit.overlays,...edit.audio.filter(c=>!isVoice(c))]
  edit.overlays=[]
  edit.audio=edit.audio.filter(isVoice)
  ripple(edit,from,to,replacement)
  // Independent overlays and imported sounds retain their timing within the
  // visit. Later material follows the new boundary, including short retakes.
  for(const c of preserved) {
    if(c.start>=to) c.start+=delta
    else if(c.start>=from) {
      c.start=Math.min(c.start,from+item.duration-Math.min(.04,item.duration))
      c.length=Math.min(c.length,from+item.duration-c.start)
    } else if(endOf(c)>from && delta<0) c.length=Math.max(.01,c.length+Math.max(delta,from-endOf(c)))
    if(c.type) edit.overlays.push(c)
    else edit.audio.push(c)
  }
  const audio=original || item.snapshot?item.audio:[{slot,offset:item.offset||0,start:0,length:item.duration,limit:item.limit||item.duration,gain:1,fade:0,
    file:item.uid+'.webm',version:item.uid,narration:true}]
  for(const part of audio) edit.audio.push({...part,id:key(),start:from+part.start})
  edit.audio.sort((a,b)=>a.start-b.start)
  return replacement
}

export function references(edit,slot,uid) {
  return edit.video.some(c=>slotOf(c)===slot && (activeTake(c)===uid || (c.version||'original')===uid))
    || (uid!=='original' && edit.audio.some(c=>c.version===uid && (!c.slot || c.slot===slot)))
}
