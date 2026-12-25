import { $, label, during, problem } from './common.mjs'
import { timecode, clamp } from '/shared/model.mjs'
import { openDeck } from './decks.mjs'
import { audioTrack, composite, devicesReady, updateMeter } from './devices.mjs'
import { slideMedia,disposeSlide } from './slide-media.mjs'
import { Recording } from './media.mjs'
import { showEditor, showStudio, playPause } from './editor.mjs'
import { scriptDeck } from './scripts.mjs'
import { notesFor } from './notes.mjs'
import { configureLeadIn, playLeadIn } from './lead-in.mjs'
import { animationControls } from './animations.mjs'
import { frameLists } from './slide-frames.mjs'

import './updates.mjs'
import './storage.mjs'
import { countdown } from './countdown.mjs'
import { setupHome } from './projects.mjs'
import './audio-recorder.mjs'

lucide.createIcons()
const canvas = $('canvas')
const c = canvas.getContext('2d', { alpha: false })
let deck, slide, index = 1, requested = 1, recording, retake
let lastPainted, pageRequest=0
const media=slideMedia(()=>{lastPainted=null;paint()})
const lists=frameLists(media,go)
const configureAnimations=animationControls(media,()=>index,async()=>{
  pageRequest++
  requested=index
  lists.refresh()
  display(index,slide,await media.prepare(index))
  for(let n=1;n<=deck.count;n++) media.thumbnail(n)
})
$('checkUpdates').addEventListener('click',()=>media.hide())
const quality=$('quality')
quality.value=localStorage.recordHeight || '720'
function resizeCanvas() {
  canvas.width=Number(quality.value)*16/9
  canvas.height=Number(quality.value)
}
resizeCanvas()
quality.onchange=async()=>{
  const old=canvas.height
  try {
    const image=retake?.image?null:await deck.slide(index,Number(quality.value)*16/9)
    if(image) slide=image
    localStorage.recordHeight=quality.value
    resizeCanvas()
    if(image && deck.groups) display(index,image,await media.prepare(index),media.frame)
    lastPainted=null
    paint()
  } catch(error) {quality.value=old;problem(error)}
}
function exitRetake(result) {
  const {finish}=retake
  retake=null
  media.restoreDeck()
  navigation()
  lastPainted=null
  document.body.classList.remove('retaking','appending')
  $('takeBar').hidden=true
  $('deckName').textContent=deck?.name||''
  $('record').disabled=!deck
  $('studioTab').disabled=false
  $('home').disabled=false
  $('editorTab').disabled=false
  $('editorTab').click()
  finish(result)
  if(slide && slide.width!==canvas.width) go(index)
}
$('cancelRetake').onclick=()=>exitRetake()
window.addEventListener('record-clip',async({detail})=>{
  if(detail.append) {
    if(!deck || detail.take.notesKey!==deck.notesKey) {
      try {
        const file=detail.take.notesKey==='example'
          ? {name:'Beyond the Horizon',pdf:await (await fetch('/vendor/sample.pdf')).arrayBuffer()}
          : await studio.openDeck()
        if(!file) return
        if(detail.take.notesKey && file.notesKey!==detail.take.notesKey) {
          if(file.rangeId) await studio.releaseDeck(file.rangeId)
          throw Error('Choose the source deck for '+detail.take.name+'.')
        }
        await load(file,detail.take.notesKey==='example')
      } catch(error) {problem(error);return}
    }
    await go(1)
  }
  retake=detail
  $('record').disabled=false
  pageRequest++
  if(!detail.append) media.show(detail.bundle,detail.clip.slide,detail.image)
  navigation()
  lastPainted=null
  focusMode(false)
  showStudio()
  document.body.classList.add(detail.append?'appending':'retaking')
  $('studioTab').disabled=$('editorTab').disabled=true
  $('home').disabled=true
  $('takeBar').hidden=false
  $('deckName').textContent=detail.take.name
  $('takeMode').textContent=detail.append?'Record more':'Rerecord slide '+detail.clip.slide
  $('takeHint').textContent=detail.append?'Choose any slide to append.':'Only this slide will change.'
  configureLeadIn(detail)
  notesFor(detail.take.notesKey||detail.take.id,detail.append?index:detail.clip.slide)
  paint()
})

function paint() {
  if ((!slide && !retake?.image) || $('studio').hidden) return
  const image=retake?.image || slide
  // A static slide only needs repainting when its source or camera changes.
  const withCamera=!$('overlay').hidden
  if(withCamera || media.playing || lastPainted!==image) {
    c.drawImage(image,0,0,canvas.width,canvas.height)
    media.draw(c)
    lastPainted=withCamera?null:image
  }
  if(withCamera) composite(c)
  if (recording) {
    recording.frame(retake?.clip?.slide || index,retake?.image || slide)
    const time=timecode(recording.clock.elapsed)
    if($('timer').textContent!==time) $('timer').textContent=time
  }
}
setInterval(() => {
  updateMeter()
  if (recording || media.playing || !$('overlay').hidden) paint()
}, 1000 / 24)
$('cam').addEventListener('click', paint)
new MutationObserver(paint).observe($('overlay'), { attributes: true, attributeFilter: ['hidden'] })
new MutationObserver(()=>{if($('studio').hidden) media.hide();else paint()}).observe($('studio'), { attributes: true, attributeFilter: ['hidden'] })

function navigation() {
  const single=!!retake?.image
  const count=media.frameCount,frame=media.frame
  const before=frame>0,after=frame+1<count
  $('position').textContent=single?'Slide '+retake.clip.slide:deck?'Slide '+index+' of '+deck.count:''
  $('framePosition').hidden=!count
  $('framePosition').textContent=count?'Frame '+(frame+1)+' of '+count:''
  $('prev').disabled=!before && (single || index<=1)
  $('next').disabled=!after && (single || index>=deck?.count)
  for(const [id,name,arrow] of [['prev',before?'Previous frame':'Previous slide','←'],['next',after?'Next frame':'Next slide','→']]) {
    $(id).title=name+' ('+arrow+')'
    $(id).setAttribute('aria-label',name)
  }
  canvas.classList.toggle('clickSteps',!!count)
  if(!single) lists.highlight(index)
}

function display(n, image, bundle,target=0) {
  media.show(bundle,n,image,target)
  lastPainted=null
  index = n
  slide = image
  notesFor(deck.notesKey,n)
  paint()
  $('thumbs').querySelector('.thumb[aria-current]')?.removeAttribute('aria-current')
  const item = $('thumbs').children[n-1].querySelector('.thumb')
  item.setAttribute('aria-current', 'true')
  item.scrollIntoView({ block: 'nearest' })
  navigation()
  if (n < deck.count) deck.slide(n+1,canvas.width).catch(() => {})
}

function reveal(target,animate=false) {
  if(!media.frameCount) return
  media.chooseFrame(target,animate)
  lastPainted=null
  paint()
  navigation()
}
function advance(direction) {
  if(requested!==index && media.frames(requested)) return
  const target=media.frame+direction
  if(requested===index && target>=0 && target<media.frameCount) return reveal(target,true)
  if(!retake?.image && requested+direction>=1 && requested+direction<=deck?.count)
    go(requested+direction,direction<0?-1:0)
}
async function go(n,frame) {
  if (!deck || retake?.image) return
  const current = deck
  requested = clamp(n, 1, current.count)
  const target = requested,request=++pageRequest
  if(target===index && slide.width===canvas.width) {
    if(frame!=null) reveal(frame<0?media.frameCount-1:frame)
    return
  }
  try {
    const image=await current.slide(target,canvas.width)
    if(request!==pageRequest) return
    const bundle=await media.prepare(target,frame)
    if(current===deck && request===pageRequest) display(target,image,bundle,frame)
    else disposeSlide(bundle)
  } catch (error) {
    if (current === deck && target === requested) { requested = index; problem(error) }
  }
}

let thumbObserver
function thumbnails(current) {
  // Keep a small buffer around the visible strip. Jumping to the final
  // slide shouldn't require rasterizing every preceding page.
  const root=$('thumbs'),pending=new Set()
  let running=false
  async function paintVisible() {
    if(running) return
    running=true
    while(current===deck && pending.size) {
      const button=pending.values().next().value
      pending.delete(button)
      observer.unobserve(button)
      const preview=button.querySelector('canvas'),n=Number(button.dataset.page)
      try {
        const image=await current.thumbnail(n,canvas.width)
        if(current!==deck) break
        preview.getContext('2d').drawImage(image,0,0,320,180)
        media.thumbnail(n)
      } catch {preview.title='Preview unavailable'}
      await new Promise(requestAnimationFrame)
    }
    running=false
  }
  const observer=thumbObserver=new IntersectionObserver(entries=>{
    for(const entry of entries) {
      if(entry.isIntersecting) pending.add(entry.target)
      else pending.delete(entry.target)
    }
    paintVisible()
  },{root,rootMargin:'180px 0px'})
  for(const button of root.querySelectorAll('.thumb')) observer.observe(button)
}

async function load(file, sample = false, switchProject) {
  if (!file) return
  const current = file.empty?null:await openDeck(file)
  let first
  try {
    if(current) first = await current.slide(1,canvas.width)
    if(switchProject) {
      const groups=await switchProject(current?.count||0)
      if(groups && current) {
        current.groupSteps(groups)
        first=await current.slide(1,canvas.width)
      }
    }
  } catch (error) { await current?.close(); throw error }
  focusMode(false)
  pageRequest++
  thumbObserver?.disconnect()
  lists.collapse()
  deck?.close()
  deck = current
  configureAnimations(file.powerPoint?file.notesKey:null,deck)
  document.body.classList.toggle('blank',!deck)
  if(!deck) {
    requested=index=1
    slide=lastPainted=null
    c.clearRect(0,0,canvas.width,canvas.height)
    media.clear()
    $('blankName').textContent=file.name
    $('blankHint').textContent=file.notesKey?'This project is empty. Import a deck to start recording.':'Choose a PowerPoint, PDF or HTML deck to create a project.'
    $('deckName').textContent=file.name
    $('deckName').dataset.key=file.notesKey||''
    $('position').textContent=''
    $('thumbs').replaceChildren()
    $('count').textContent='0'
    $('record').disabled=$('addSlideMedia').disabled=true
    showStudio()
    notesFor('',0)
    return
  }
  deck.name=file.name
  deck.notesKey=file.notesKey || 'example'
  media.setDeck(deck.notesKey)
  scriptDeck(deck.notesKey,deck.count,()=>index)
  $('deckName').dataset.key=deck.notesKey
  $('deckName').textContent = file.name
  $('sample').hidden = !sample
  $('count').textContent = deck.count
  $('thumbs').replaceChildren()
  for (let n=1; n<=deck.count; n++) {
    const button = document.createElement('button')
    button.className = 'thumb'
    button.dataset.page=n
    button.setAttribute('aria-label', 'Slide ' + n)
    const number = document.createElement('span')
    number.textContent = n
    const thumb = document.createElement('canvas')
    thumb.width = 320
    thumb.height = 180
    button.append(number, thumb)
    button.onclick = () => go(n,0)
    const entry=document.createElement('div')
    entry.className='slideEntry'
    entry.append(button)
    $('thumbs').append(entry)
  }
  lists.refresh()
  requested = 1
  showStudio()
  display(1,first,await media.prepare(1))
  $('addSlideMedia').disabled=false
  thumbnails(deck)
  $('record').disabled = false
}

setupHome(load,()=>media.hide())
$('prev').onclick = () => advance(-1)
$('next').onclick = () => advance(1)
let slideClick
canvas.onpointerdown=e=>{
  slideClick=media.clickToAdvance && $('mediaBox').hidden ? {x:e.clientX,y:e.clientY} : null
}
canvas.onclick=e=>{
  if(!slideClick || !$('mediaBox').hidden || !media.clickToAdvance) return
  if(Math.hypot(e.clientX-slideClick.x,e.clientY-slideClick.y)<6) advance(1)
  slideClick=null
}
$('motionPreview').addEventListener('click',navigation)
let nativeFullScreen=false
function syncPresentation() {
  media.present(nativeFullScreen || !!document.fullscreenElement || document.body.classList.contains('focus'))
}
studio.onFullScreen(on=>{nativeFullScreen=on;syncPresentation()})
studio.isFullScreen().then(on=>{nativeFullScreen=on;syncPresentation()})
document.addEventListener('fullscreenchange',syncPresentation)
function focusMode(on) {
  document.body.classList.toggle('focus', on)
  syncPresentation()
  label('focus', on ? 'Minimize' : 'Maximize')
  $('focus').setAttribute('aria-pressed',String(on))
  $('focus').title=on?'Exit focus mode to edit slide media (F)':'Focus mode · lock slide media (F)'
}
$('focus').onclick = () => focusMode(!document.body.classList.contains('focus'))

function controls() {
  const live = !!recording, paused = recording?.paused
  $('leadSeconds').disabled=live
  $('countChoice').hidden=live
  $('animations').disabled=live
  $('open').disabled = $('library').disabled = live
  $('home').disabled=live || !!retake

  $('editorTab').disabled = live || !!retake || !$('player').dataset.take
  $('checkUpdates').disabled=$('addSlideMedia').disabled=quality.disabled=$('cameraQuality').disabled=$('scriptButton').disabled=$('cancelRetake').disabled=live
  $('pause').hidden = $('status').hidden = !live
  $('status').textContent = paused ? 'Paused' : 'Recording'
  label('record', live ? 'Square' : 'Circle', live ? 'Stop recording' : 'Start recording')
  label('pause', paused ? 'Play' : 'Pause', paused ? 'Resume' : 'Pause')
  if (!live) $('timer').textContent = '00:00:00'
}

$('pause').onclick = () => {
  if (!recording) return
  recording.toggle(retake?.clip?.slide || index,retake?.image || slide)
  media.pause(recording.paused)
  controls()
}
$('record').onclick = () => {
  if (recording) {
    media.stop()
    const take = recording
    recording = null
    return during('Saving your recording…', async () => {
      try {
        const project = await take.stop()
        focusMode(false)
        if(retake) exitRetake(project)
        else showEditor(project)
      } catch (error) {
        await take.cancel()
        throw error
      } finally { controls() }
    })
  }
  return during('Starting recorder…', async () => {
    await devicesReady()
    await media.rewind()
    navigation()
    if(!await countdown(retake && retake.clip?.start!==0 && +$('leadSeconds').value)) return
    if(retake && !await playLeadIn(retake)) return
    const take = new Recording(canvas, await audioTrack(), async error => {
      if (recording !== take) return
      recording = null
      media.stop()
      await take.cancel()
      controls()
      problem(error)
    },Number($('cameraQuality').value),media)
    if(deck?.groups) take.layers.groupedSlides=true
    paint()
    await take.start(deck?.name||retake.take.name,retake?.clip?.slide || index,retake?.image || slide,deck?.notesKey||retake?.take.notesKey,retake?.take.id,retake?.append)
    recording = take
    media.start()
    controls()
  })
}

document.addEventListener('keydown', event => {
  if(!deck && !retake) return
  if (event.ctrlKey || event.altKey || event.metaKey || document.querySelector('dialog[open]') ||
      event.target.matches('input:not(.videoTrack), select, textarea')) return
  const key = event.key
  if ($('studio').hidden) {
    if (key === ' ') { event.preventDefault(); playPause() }
    return
  }
  if (['ArrowRight','ArrowLeft','ArrowDown','ArrowUp','PageDown','PageUp','Home','End'].includes(key)) {
    event.preventDefault()
    if(key==='Home') go(1,0)
    else if(key==='End' && deck) go(deck.count,-1)
    else advance(key==='ArrowRight' || key==='ArrowDown' || key==='PageDown'?1:-1)
  }
  if (key===' ' && !recording && media.frameCount && !event.target.closest('button:focus-visible')) {
    event.preventDefault()
    if(!event.repeat) advance(1)
  }
  if (key === 'f' && !retake) $('focus').click()
  if (key === 'Escape') focusMode(false)
  if (key === ' ' && recording && !event.repeat) { event.preventDefault(); $('pause').click() }
})

$('home').click()
