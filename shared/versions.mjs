import { key, endOf, duration, ripple, sourceTime } from './timeline.mjs'

export const slotOf=clip=>clip.slot || clip.id
export const sourceOf=(take,clip)=>take.versions?.[slotOf(clip)]?.items.find(v=>v.uid===clip.version)
export const layerData=(take,clip)=>clip.version ? sourceOf(take,clip)?.layers : take.layers
export const slideFile=c=>c.version?c.version+'.png':'slide-'+c.slide+'.png'
export const isVoice=c=>!c.file || c.narration

// The original may be a trimmed part of a visit. Preserve its exact narration
// offsets, gaps and levels separately from the normal undo stack.
export function originalOf(edit,clip) {
  const audio=edit.audio.filter(isVoice).flatMap(c=>{
    const start=Math.max(c.start,clip.start),end=Math.min(endOf(c),endOf(clip))
    if(end<=start) return []
    return [{...c,start:start-clip.start,offset:sourceTime(c,start),length:end-start}]
  })
  return {uid:'original',duration:clip.length,offset:clip.offset,audio,media:clip.media,mediaStart:clip.mediaStart}
}

export function useVersion(edit,clip,item,append=false) {
  const from=append?duration(edit):clip.start
  const to=append?from:endOf(clip)
  const delta=item.duration-(to-from)
  const id=append?key():clip.id
  const slot=append?id:slotOf(clip)
  const original=item.uid==='original'
  const replacement={...clip,id,slot,start:from,version:original?null:item.uid,offset:item.offset||0,length:item.duration}
  if(!original) {delete replacement.camera;delete replacement.hideCamera}
  const media=original?item.media:item.layers?.media?.[clip.slide]
  if(media?.length) {
    replacement.media=media
    replacement.mediaStart=original?item.mediaStart:0
  } else {
    delete replacement.media
    delete replacement.mediaStart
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
  const audio=original?item.audio:[{offset:0,start:0,length:item.duration,limit:item.duration,gain:1,fade:0,
    file:item.uid+'.webm',version:item.uid,narration:true}]
  for(const part of audio) edit.audio.push({...part,id:key(),start:from+part.start})
  edit.audio.sort((a,b)=>a.start-b.start)
  return replacement
}

export function references(edit,slot,uid) {
  return edit.video.some(c=>slotOf(c)===slot && (c.version||'original')===uid)
    || (uid!=='original' && edit.audio.some(c=>c.version===uid))
}
