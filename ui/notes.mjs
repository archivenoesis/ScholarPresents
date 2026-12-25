import { $, notify, label } from './common.mjs'
import { getNote, setNote } from './project-state.mjs'

// This panel is a sibling of the preview. Its contents never enter a video
// frame, media import, project manifest or export worker.
const host=$('notes'),button=$('notesButton'),panel=$('notePanel'),field=$('scriptText')
let pinned=false, timer, noteKey
const rail=$('scriptRail'),body=$('scriptBody')
const scrollButton=$('scrollScript'),speed=$('scriptSpeed')
let scrollFrame,lastTime,remainder=0
speed.value=localStorage.scriptSpeed||25
speed.oninput=()=>{
  $('speedValue').value=speed.value
  speed.title=speed.value+' pixels per second'
  speed.setAttribute('aria-valuetext',speed.title)
  localStorage.scriptSpeed=speed.value
}
speed.oninput()
function scrolling(active) {
  cancelAnimationFrame(scrollFrame)
  scrollButton.setAttribute('aria-pressed',String(active))
  scrollButton.title=active?'Pause scrolling':'Auto-scroll script'
  label('scrollScript',active?'Pause':'Play')
  if(active) {
    lastTime=performance.now()
    scrollFrame=requestAnimationFrame(step)
  }
}
function step(now) {
  const elapsed=Math.max(0,Math.min(.1,(now-lastTime)/1000))
  lastTime=now
  if(!field.getClientRects().length) return scrolling(false)
  if($('status').hidden || $('status').textContent!=='Paused') {
    remainder+=elapsed*Number(speed.value)
    const pixels=Math.floor(remainder)
    remainder-=pixels
    if(pixels) field.scrollTop+=pixels
  }
  scrollFrame=requestAnimationFrame(step)
}
$('prompter').onpointerdown=()=>{if(!panel.hidden) pin()}
scrollButton.onclick=()=>scrolling(scrollButton.getAttribute('aria-pressed')!=='true')
$('scriptTop').onclick=()=>{field.scrollTop=0;remainder=0}
let size=Number(localStorage.scriptFont)||17
const expanded={studio:localStorage.scriptOpen==='true',editor:false}
function textSize(next) {
  size=Math.max(13,Math.min(32,next))
  rail.style.setProperty('--script-size',size+'px')
  panel.style.setProperty('--script-size',size+'px')
  $('smallerScript').disabled=size<=13
  $('largerScript').disabled=size>=32
}
textSize(size)
for(const [id,step] of [['smallerScript',-2],['largerScript',2]]) $(id).onclick=()=>{
  textSize(size+step)
  try {localStorage.scriptFont=size} catch {}
}

function openScript(value) {
  if(value && !panel.hidden) dismiss()
  const mode=$('editor').hidden?'studio':'editor'
  expanded[mode]=value
  $('toggleScript').setAttribute('aria-expanded',String(value))
  rail.classList.toggle('expanded',value)
  $('scriptBody').hidden=!value
  if(mode==='studio') {
    try {localStorage.scriptOpen=String(value)} catch {}
  }
}
$('toggleScript').onclick=()=>openScript(body.hidden)
const opacity=$('noteOpacity')
opacity.value=localStorage.noteOpacity||'78'
opacity.oninput=()=>{
  panel.style.setProperty('--paper',opacity.value+'%')
  try {localStorage.noteOpacity=opacity.value} catch {}
}
opacity.oninput()
let position
try { position=JSON.parse(localStorage.notePosition||'null') } catch {}
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi))
function place(bounds) {
  const anchor=button.getBoundingClientRect()
  const width=clamp(bounds?.width||348,268,innerWidth-16)
  const height=clamp(bounds?.height||292,154,innerHeight-16)
  const left=clamp(bounds?.left??anchor.right-width,8,innerWidth-width-8)
  const top=clamp(bounds?.top??anchor.bottom+6,8,innerHeight-height-8)
  Object.assign(panel.style,{width:width+'px',height:height+'px',left:left+'px',top:top+'px'})
  return {width,height,left,top}
}
function pin() {
  pinned=true
  button.setAttribute('aria-pressed','true')
}
function adjust(e) {
  if(e.button!==0 || e.target.closest('button')) return
  e.preventDefault()
  pin()
  const el=e.currentTarget, resize=el.id==='noteResize'
  const {left,top,width,height}=panel.getBoundingClientRect()
  el.setPointerCapture(e.pointerId)
  el.onpointermove=ev=>{
    const dx=ev.clientX-e.clientX,dy=ev.clientY-e.clientY
    position=place(resize?
      {left,top,width:Math.min(width+dx,innerWidth-left-8),height:Math.min(height+dy,innerHeight-top-8)}:
      {left:left+dx,top:top+dy,width,height})
  }
  el.onlostpointercapture=()=>{
    el.onpointermove=el.onlostpointercapture=null
    if(position) localStorage.notePosition=JSON.stringify(position)
  }
}
$('noteDrag').onpointerdown=$('noteResize').onpointerdown=adjust
opacity.onpointerdown=pin
$('resetNote').onclick=()=>{
  pin()
  position=null
  localStorage.removeItem('notePosition')
  place()
}
function moveScript(container) {
  const scroll=field.scrollTop
  container.children[0].after(field,$('prompter'))
  field.scrollTop=scroll
}
function show() {
  if(!noteKey) return
  clearTimeout(timer)
  if(panel.hidden) {
    body.hidden=true
    rail.classList.remove('expanded')
    $('toggleScript').setAttribute('aria-expanded','false')
    panel.hidden=false
    moveScript(panel)
    button.querySelector('span').textContent='Dock script'
  }
  place(position)
  button.setAttribute('aria-expanded','true')
}
function hide() {
  if(panel.hidden || pinned || field===document.activeElement) return
  panel.hidden=true
  openScript(expanded[$('editor').hidden?'studio':'editor'])
  moveScript(body)
  button.querySelector('span').textContent='Float script'
  button.setAttribute('aria-expanded','false')
}
function dismiss() {
  pinned=false
  field.blur()
  button.setAttribute('aria-pressed','false')
  hide()
}
button.onpointerenter=()=>{if(body.hidden) show()}
panel.onpointerenter=()=>clearTimeout(timer)
host.onpointerleave=()=>{clearTimeout(timer);timer=setTimeout(hide,250)}
button.onclick=()=>{
  if(pinned) return openScript(true)
  pin();show()
}
$('closeNote').onclick=dismiss
field.onfocus=()=>{if(!panel.hidden) pin()}
field.onkeydown=e=>{ e.stopPropagation();if(e.key==='Escape') dismiss() }
field.oninput=()=>{
  if(!noteKey) return
  try {
    const [,id,n]=JSON.parse(noteKey)
    setNote(id,n,field.value)
    button.classList.toggle('filled',!!field.value)
  } catch { notify('Could not save this note on this device.') }
}
window.addEventListener('resize',()=>{if(!panel.hidden)show()})
export {getNote as readNote,setNote as writeNote}
export function notesFor(name,number,reload=false) {
  const slot=$('editor').hidden?$('studioNotes'):$('editNotes')
  if(host.parentElement!==slot) { dismiss();slot.append(host) }
  const studio=$('editor').hidden
  const side=studio?$('slideRail'):document.querySelector('#editor .shots')
  if(rail.parentElement!==side) {
    side.prepend(rail)
    openScript(expanded[studio?'studio':'editor'])
  } else if(!noteKey) openScript(expanded[studio?'studio':'editor'])
  rail.hidden=!number
  if(!number) { dismiss();host.hidden=true;noteKey=null;field.value='';return }
  $('scriptSlide').textContent='Slide '+number
  if(reload) openScript(true)
  host.hidden=false
  const key=JSON.stringify(['speaker-notes',name,number])
  if(reload || key!==noteKey) {
    noteKey=key
    $('noteTitle').textContent='Slide '+number+' script'
    field.value=getNote(name,number)
    button.classList.toggle('filled',!!field.value)
    field.scrollTop=0
  }
}
