import { timecode } from '/shared/model.mjs'

const clock=seconds=>timecode(seconds).replace(/^00:/,'')

// These are ordinary controls over the canvas. Neither the recording nor
// the offline renderer renders the controls into a video frame.
export function videoButton(parent,activate,seek) {
  const anchor=document.createElement('div'),button=document.createElement('button')
  anchor.className='videoButtonAnchor'
  button.className='videoButton'
  button.onpointerdown=e=>e.stopPropagation()
  button.onkeydown=e=>{if(e.key===' ') e.stopPropagation()}
  button.onclick=activate
  anchor.append(button)
  parent.append(anchor)
  let previous='',timer,elapsed,total,track
  return {
    anchor,
    // Studio uses native media events. The editor has a separate timeline.
    time(position,duration,ended) {
      if(!timer) {
        timer=document.createElement('div')
        timer.className='videoTimer'
        track=document.createElement('input')
        track.type='range'
        track.min='0'
        track.step='any'
        track.className='videoTrack'
        track.setAttribute('aria-label','Seek in '+seek.name)
        track.title='Click or drag to seek'
        track.onpointerdown=e=>e.stopPropagation()
        track.oninput=()=>seek.to(track.valueAsNumber,false)
        track.onchange=()=>seek.to(track.valueAsNumber,true)
        track.onkeydown=e=>{
          if(e.key===' ') {
            e.preventDefault()
            if(!e.repeat) activate()
          }
          if(e.key==='Escape' || e.key==='f') return
          e.stopPropagation()
        }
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
      track.disabled=button.disabled || !known
      if(!known) return
      if(track.max!==String(duration)) track.max=String(duration)
      const value=ended?duration:Math.min(duration,position)
      track.value=String(value)
      track.style.setProperty('--played',value/duration*100+'%')
      track.setAttribute('aria-valuetext',current+' of '+end)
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
