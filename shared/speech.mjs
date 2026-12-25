import { endOf, key, splitTrack, ripple, mergeTrack, audioParts } from './timeline.mjs'
import { isVoice } from './versions.mjs'

// Keep audio independent of the video cut list, including detached sounds.
export function replaceNarration(edit,clip,file) {
  const voice=edit.audio.filter(isVoice)
  const other=edit.audio.filter(c=>!isVoice(c))
  for(const time of [clip.start,endOf(clip)]) while(splitTrack(voice,time)) {}
  const part={id:key(),file,narration:true,start:clip.start,offset:0,length:clip.length,limit:clip.length,gain:1,fade:0}
  edit.audio=[...other,...voice.filter(c=>c.start<clip.start-.00001 || c.start>=endOf(clip)-.00001),part]
    .sort((a,b)=>a.start-b.start)
  return part
}

// Scan only audible narration, at the same source offsets as playback.
// Never suggest a cut through another active sound or across a slide edge.
export function pauses(edit,selected,levels,minimum,threshold) {
  const audible=audioParts(edit)
  const gaps=[]
  for(const part of audible) {
    if(!isVoice(part) || (selected && selected!==part.id)) continue
    const data=levels(part)
    if(!data) return null
    if(data.error) throw Error('Could not decode a narration clip.')
    const {rate,peaks}=data
    for(const clip of edit.video) {
      if(!clip.slide) continue
      const start=Math.max(part.start,clip.start),end=Math.min(endOf(part),endOf(clip))
      if(end-start<minimum) continue
      const base=part.start-part.offset
      const last=Math.min(peaks.length,Math.floor((end-base)*rate+.00001))
      let from
      for(let i=Math.max(0,Math.ceil((start-base)*rate-.00001));i<=last;i++) {
        if(i!==last && peaks[i]<=threshold) { from??=i;continue }
        if(from!=null && (i-from)/rate>=minimum) {
          const a=base+from/rate,b=base+i/rate
          if(!audible.some(c=>c!==part && c.start<b-.00001 && endOf(c)>a+.00001)) {
            gaps.push({start:a,end:b,slide:clip.slide,from:a+.15,to:b-.15})
          }
        }
        from=null
      }
    }
  }
  return gaps.sort((a,b)=>a.start-b.start)
}

export function shorten(edit,gaps,versions) {
  for(const {from,to} of [...gaps].reverse()) {
    const clip=edit.video.find(c=>c.start<from && endOf(c)>to)
    if(!clip || to<=from) throw Error('Scan for pauses again before shortening.')
    ripple(edit,from,to)
    mergeTrack(edit.video,clip.id,from,versions,'video')
  }
}

export function captionsFor(rows,duration) {
  const result=[]
  for(const {start,end,text} of rows) {
    const a=Math.round(start*1000),b=Math.round(end*1000)
    if(!Number.isFinite(a+b) || start==='' || end==='' || a<0 || b<=a || b>Math.round(duration*1000))
      throw Error('Use start and end times within the recording, with the end after the start.')
    const clean=text.trim().replace(/\r?\n\s*\n/g,'\n')
    if(!clean) throw Error('Enter caption text or remove the empty row.')
    result.push({start:a/1000,end:b/1000,text:clean})
  }
  return result.sort((a,b)=>a.start-b.start)
}

function stamp(time) {
  const ms=Math.round(time*1000)
  const pad=(n,length=2)=>String(Math.floor(n)).padStart(length,'0')
  return pad(ms/3600000)+':'+pad(ms/60000%60)+':'+pad(ms/1000%60)+','+pad(ms%1000,3)
}
export function srt(rows) {
  return rows.map(({start,end,text},i)=>
    [i+1,stamp(start)+' --> '+stamp(end),text.replace(/\r?\n/g,'\r\n'),''].join('\r\n')).join('\r\n')
}
