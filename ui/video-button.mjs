import { timecode } from '/shared/model.mjs'

const clock=seconds=>timecode(seconds).replace(/^00:/,'')

// These are ordinary controls over the canvas. Neither the recording nor
// the offline renderer renders the controls into a video frame.
export function videoButton(parent,activate) {
  const anchor=document.createElement('div'),button=document.createElement('button')
  anchor.className='videoButtonAnchor'
  button.className='videoButton'
  button.onpointerdown=e=>e.stopPropagation()
  button.onkeydown=e=>{if(e.key===' ') e.stopPropagation()}
  button.onclick=activate
  anchor.append(button)
  parent.append(anchor)
  let previous='',timer,elapsed,total,fill
  return {
    anchor,
    // Studio uses native media events. The editor has a separate timeline.
    time(position,duration,ended) {
      if(!timer) {
        timer=document.createElement('div')
        timer.className='videoTimer'
        const track=document.createElement('span')
        track.className='videoTrack'
        fill=document.createElement('span')
        track.append(fill)
        elapsed=document.createElement('span')
        elapsed.className='videoElapsed'
        total=document.createElement('span')
        total.className='videoTotal'
        timer.append(button,elapsed,track,total)
        anchor.append(timer)
      }
      const known=Number.isFinite(duration) && duration>0
      const current=clock(ended && known?duration:position)
      const end=known?clock(duration):'--:--'
      if(elapsed.textContent!==current) elapsed.textContent=current
      if(total.textContent!==end) total.textContent=end
      fill.style.transform='scaleX('+(known?ended?1:Math.min(1,position/duration):0)+')'
    },
    position({x,y,width,height}) {
      Object.assign(anchor.style,{left:x*100+'%',top:y*100+'%',width:width*100+'%',height:height*100+'%'})
    },
    state(name,playing,ended=false,disabled=false) {
      const action=playing?'Pause':ended?'Replay':'Play'
      const title=action+' '+name
      if(title!==previous) {
        previous=title
        labelButton(button,playing?'Pause':ended?'RotateCcw':'Play')
        button.title=title
        button.setAttribute('aria-label',title)
        button.classList.toggle('playing',playing)
      }
      button.disabled=disabled
    }
  }
}
function labelButton(button,icon) {
  button.replaceChildren(lucide.createElement(lucide.icons[icon]))
}
