// Step images are full-slide backgrounds. Show at most the two images
// involved in a fade, then draw ordinary media in its original layer order.
export const stepImage=(file,at,fade=0)=>({
  type:'image',animation:true,step:{at,fade},file,x:0,y:0,width:1,height:1,aspect:16/9
})

export function visibleItems(items,time,cue) {
  if(!items?.[0]?.step) return items||[]
  const manual=items[0].manual
  const index=manual?cue?.frame??0:Math.max(0,items.findLastIndex(item=>item.step && item.step.at<=time))
  const current=items[index]
  const elapsed=time-(manual?cue?.time??0:current.step.at)
  const fade=manual?cue?.fade:current.step.fade
  const visible=index>0 && elapsed<fade
    ? [items[index-1],{...current,alpha:elapsed/fade}]
    : [current]
  return visible.concat(items.filter(item=>!item.step))
}

// A recording can visit the same slide more than once. Look up its last
// click in source time so trims, jumps and restored takes retain their cues.
export function recordedItems(clip,time,playback) {
  const start=clip.mediaStart||0
  if(!clip.media?.[0]?.step || !clip.media[0].manual) return visibleItems(clip.media,time-start)
  const cue=playback?.steps?.findLast(e=>e.time<=time+.00001 && e.time>=start-.00001)
  return visibleItems(clip.media,time,cue)
}

// Older recordings of a step deck stored each reveal as a separate page.
// Keep the original image files and real recorded timing. Combine consecutive
// pages of a build only where doing so preserves cuts and individual takes.
export function groupRecordedSteps(edit,groups,take) {
  if(!groups || take.layers?.groupedSlides || edit.groupedSlides) return
  const byPage=new Map()
  groups.forEach((frames,i)=>frames.forEach(f=>byPage.set(f.page,i+1)))
  const video=[]
  let previous
  for(const c of edit.video) {
    const slide=byPage.get(c.slide)
    if(!slide) {video.push(c);previous=null;continue}
    const simple=take.layers && !c.version && !c.slot && !take.versions?.[c.id] &&
      !c.media?.length && !c.jumps && !c.camera && !c.cameraShape && c.hideCamera==null &&
      !c.transition && c.seconds==null
    const last=video.at(-1)
    const file='slide-'+c.slide+'.png'
    if(simple && previous && slide===last.slide && c.slide>previous.slide &&
       Math.abs(last.offset+last.length-c.offset)<.00001 && Math.abs(last.start+last.length-c.start)<.00001) {
      last.media??=[stepImage('slide-'+last.sourceSlide+'.png',0)]
      last.mediaStart=last.offset
      last.media.push(stepImage(file,c.offset-last.offset))
      last.length+=c.length
    } else {
      video.push({...c,sourceSlide:c.slide,slide})
    }
    previous=simple?c:null
  }
  edit.video=video
  edit.groupedSlides=true
}
