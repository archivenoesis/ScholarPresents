import {notify} from './common.mjs'

// New projects live entirely in the project folder. Older standalone
// recordings still use their existing deck-keyed browser storage.
let current, state, queued=false, dirty=false
let pending=Promise.resolve()
const noteKey=(id,n)=>JSON.stringify(['speaker-notes',id,n])
export function selectState(id,saved,embedded) {
  current=id
  state=saved||{notes:{},media:{}}
  if(!id) return
  if(!saved) {
    const media=localStorage.getItem('slide-items:'+id)
    if(media) state.media=JSON.parse(media)
    for(const k of Object.keys(localStorage)) {
      if(k.startsWith('["speaker-notes","'+id+'",')) state.notes[JSON.parse(k)[2]]=localStorage.getItem(k)
    }
    if(media || Object.keys(state.notes).length) schedule()
  }
  if(embedded && !state.embeddedVideos) {
    for(const [n,videos] of Object.entries(embedded.media)) {
      state.media[n]=[...videos,...(state.media[n]||[])]
    }
    // A deliberately removed video must stay removed on the next launch.
    state.embeddedVideos=true
    schedule()
  }
  if(embedded && state.stepGroups===undefined) {
    state.stepGroups=embedded.groups||null
    if(embedded.groups) {
      const notes={},media={}
      for(const [i,frames] of embedded.groups.entries()) {
        const text=frames.map(f=>state.notes[f.page]).filter(Boolean)
        const items=frames.flatMap(f=>state.media[f.page]||[])
        if(text.length) notes[i+1]=[...new Set(text)].join('\n\n')
        if(items.length) media[i+1]=items
      }
      Object.assign(state,{notes,media})
    }
    schedule()
  }
  return state.stepGroups
}
export function getStepGroups(id) {
  return id && id===current ? state.stepGroups : null
}
function schedule() {
  dirty=true
  if(queued) return
  queued=true
  queueMicrotask(()=>{
    queued=false
    pending=studio.saveSlides(current,state)
    dirty=false
    const sent=pending
    sent.catch(()=>{
      if(sent===pending) dirty=true
      notify('Could not save the project script or media. Check free space and folder permissions.')
    })
  })
}
export async function flushState() {
  if(dirty) schedule()
  await Promise.resolve()
  await pending
}
export function getNote(id,n) {
  return id && id===current ? state.notes[n]||'' : localStorage.getItem(noteKey(id,n))||''
}
export function setNote(id,n,value) {
  if(id && id===current) {
    if(value) state.notes[n]=value
    else delete state.notes[n]
    schedule()
  } else if(value) localStorage.setItem(noteKey(id,n),value)
  else localStorage.removeItem(noteKey(id,n))
}
export function getMedia(id) {
  return id && id===current ? structuredClone(state.media) : JSON.parse(localStorage.getItem('slide-items:'+id)||'{}')
}
export function getAnimations(id) {
  return id && id===current ? state.animations : null
}
export function saveAnimations(id,animations) {
  if(!id || id!==current) throw Error('Open a PowerPoint project first.')
  state.animations=animations
  schedule()
}
export function setMedia(id,items) {
  if(id && id===current) {
    state.media=structuredClone(items)
    schedule()
  } else localStorage.setItem('slide-items:'+id,JSON.stringify(items))
}
