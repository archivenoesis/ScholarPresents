import { $, notify } from './common.mjs'

// This panel is a sibling of the preview. Its contents never enter a video
// frame, media import, project manifest or export worker.
const host=$('notes'),button=$('notesButton'),panel=$('notePanel'),field=$('noteText')
let pinned=false, timer, noteKey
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
function show() {
  if(!noteKey) return
  clearTimeout(timer)
  panel.hidden=false
  place(position)
  button.setAttribute('aria-expanded','true')
}
function hide() {
  if(pinned || field===document.activeElement) return
  panel.hidden=true
  button.setAttribute('aria-expanded','false')
}
function dismiss() {
  pinned=false
  field.blur()
  button.setAttribute('aria-pressed','false')
  hide()
}
button.onpointerenter=show
panel.onpointerenter=()=>clearTimeout(timer)
host.onpointerleave=()=>{clearTimeout(timer);timer=setTimeout(hide,250)}
button.onclick=()=>{
  if(pinned) return dismiss()
  pin();show()
}
$('closeNote').onclick=dismiss
field.onfocus=pin
field.onkeydown=e=>{ e.stopPropagation();if(e.key==='Escape') dismiss() }
field.oninput=()=>{
  try {
    if(field.value) localStorage.setItem(noteKey,field.value)
    else localStorage.removeItem(noteKey)
    button.classList.toggle('filled',!!field.value)
  } catch { notify('Could not save this note on this device.') }
}
window.addEventListener('resize',()=>{if(!panel.hidden)show()})
export function readNote(key,n) { return localStorage.getItem(JSON.stringify(['speaker-notes',key,n])) || '' }
export function writeNote(key,n,value) {
  const k=JSON.stringify(['speaker-notes',key,n])
  if(value) localStorage.setItem(k,value)
  else localStorage.removeItem(k)
}
export function notesFor(name,number,reload=false) {
  const slot=$('editor').hidden?$('studioNotes'):$('editNotes')
  if(host.parentElement!==slot) { dismiss();slot.append(host) }
  if(!number) { dismiss();host.hidden=true;return }
  host.hidden=false
  const key=JSON.stringify(['speaker-notes',name,number])
  if(reload || key!==noteKey) {
    noteKey=key
    $('noteTitle').textContent='Slide '+number+' notes'
    field.value=localStorage.getItem(noteKey) || ''
    button.classList.toggle('filled',!!field.value)
    field.scrollTop=0
  }
}
