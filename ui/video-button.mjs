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
  let previous=''
  return {
    anchor,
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
