import { $,label,during,notify,problem } from './common.mjs'
import { clamp } from '/shared/model.mjs'
import { assetUrl,overlayBox } from '/shared/timeline.mjs'
import { resizeItem } from '/shared/placement.mjs'
import { inspectAsset } from './media.mjs'
import { videoButton } from './video-button.mjs'
import { slideSound } from './devices.mjs'
import { stepImage,visibleItems } from '/shared/slide-steps.mjs'

const frame=$('frame'),box=$('mediaBox'),tools=$('slideTools')
import {getMedia,setMedia} from './project-state.mjs'
const deckUrl=(deck,file)=>'studio://local/slide-media/'+deck+'/'+file
const isVideo=item=>item.type==='video'

async function loadSource(item,url) {
  if(!isVideo(item)) {
    const image=new Image()
    image.src=url
    await image.decode()
    return image
  }
  const video=document.createElement('video')
  video.preload='auto'
  video.muted=!item.sound
  video.playsInline=true
  await new Promise((resolve,reject)=>{
    video.onloadeddata=resolve
    video.onerror=()=>reject(Error('Could not play '+item.name+'. Try a VP8 or VP9 WebM video.'))
    video.src=url
  })
  video.onloadeddata=video.onerror=null
  // Read duration only on a visit. A recording snapshots this value for
  // frame-accurate playback in the editor and export worker.
  if(item.embedded) item.limit=Number.isFinite(video.duration)?video.duration:86400
  if(item.animation) {
    const aspect=video.videoWidth/video.videoHeight
    const width=Math.min(1,aspect*9/16),height=width*16/9/aspect
    Object.assign(item,{aspect,width,height,x:(1-width)/2,y:(1-height)/2})
  }
  return video
}

function release(source) {
  if(source instanceof HTMLVideoElement) {
    source.pause()
    source.heldFrame?.close()
    source.mix?.disconnect()
    source.onplay=source.onpause=source.onended=source.onseeked=source.ontimeupdate=source.ondurationchange=null
    source.removeAttribute('src')
    source.load()
  }
}

function seekAndWait(node,time) {
  return new Promise((resolve,reject)=>{
    const controller=new AbortController()
    const done=ok=>{
      controller.abort()
      clearTimeout(limit)
      if(ok) resolve()
      else reject(Error('Could not load the requested video frame.'))
    }
    const limit=setTimeout(()=>done(false),8000)
    node.addEventListener('seeked',()=>done(true),{signal:controller.signal})
    node.addEventListener('error',()=>done(false),{signal:controller.signal})
    node.currentTime=time
  })
}

export function disposeSlide(bundle) {
  for(const source of bundle.sources.values()) release(source)
}

// Decode the current slide only. A slide is switched in atomically once all
// its first frames are ready, so a slow file cannot flash the previous page.
export async function prepareSlide(items,deck,project) {
  const sources=new Map()
  const results=await Promise.allSettled(items.map(async item=>{
    const url=project?assetUrl(project,item.file):deckUrl(deck,item.file)
    sources.set(item.file,await loadSource(item,url))
  }))
  const failure=results.find(r=>r.status==='rejected')
  if(failure) {
    disposeSlide({sources})
    throw failure.reason
  }
  return {items,sources,project}
}

export function slideMedia(repaint) {
  let deck, pages={}, number=1, saved, selected, live=false, paused=false
  let presenting=false,playSession=0
  const editable=()=>!presenting && !live
  let active={items:[],sources:new Map()}
  const buttons=new Map()
  const resume=new Set()
  const source=item=>active.sources.get(item.file)
  let animations={},stops={},onClick=false
  let stepDeck,started=null,held=0
  function frames(n) {
    if(!onClick) return
    const group=stepDeck?.groups[n-1]
    if(group?.length>1) return group
    const times=stops[n]
    if(animations[n] && Array.isArray(times) && times.length>1 &&
        times.every((t,i)=>Number.isFinite(t) && t>(times[i-1]??0))) return times
  }
  const elapsed=()=>held+(started==null?0:(performance.now()-started)/1000)
  function restartSteps() {
    if(active.cue) return
    held=0
    started=active.items[0]?.step?performance.now():null
  }
  function holdSteps() {
    held=elapsed()
    started=null
  }
  // Keep the original PowerPoint media available when motion is disabled.
  const list=n=>{
    const items=pages[n] || []
    if(!animations[n]) return items
    const times=frames(n)
    const motion={file:animations[n],type:'video',name:'PowerPoint animation',animation:true,
      embedded:true,manual:!!times,stops:times,audio:false,sound:false,gain:1}
    return [motion,...items.filter(item=>!item.embedded)]
  }
  const layers=()=>active.items.filter(item=>!item.animation)
  const videoNodes=()=>active.items.filter(isVideo).map(source)

  function thumbnail(n=number) {
    const button=$('thumbs').children[n-1]?.querySelector('.thumb')
    if(!button || saved) return
    const items=list(n).filter(item=>!item.stops)
    button.classList.toggle('hasMedia',!!items.length)
    button.dataset.media=items.length+(items.length===1?' item':' items')
    if(n!==number) return
    const preview=button.querySelector('canvas')
    const ctx=preview.getContext('2d')
    // Reuse the clean slide visible behind the camera, never the captured frame.
    if(active.slide) {
      ctx.drawImage(active.slide,0,0,preview.width,preview.height)
      draw(ctx,true)
    }
  }

  function updateTime(item,node) {
    const duration=Number.isFinite(node.duration)?node.duration:item.embedded?null:item.limit
    buttons.get(item)?.time(node.pendingSeek??node.currentTime,duration,node.ended && node.pendingSeek==null)
  }
  function seek(item,position,commit=false) {
    const node=source(item)
    if(!node || (paused && !item.stops) || (commit && node.pendingSeek==null)) return
    // Coalesce drag events while the decoder is busy. On release, send
    // the final target immediately instead of waiting for an older one.
    if(node.seeking && !commit && !item.stops) node.pendingSeek=position
    else {
      node.pendingSeek=null
      // Hold just the movie frame so the live camera can keep moving.
      if(!node.heldFrame && node.readyState>=2) {
        node.heldFrame=new VideoFrame(node)
        node.heldPosition=node.currentTime
      }
      node.currentTime=position
    }
    updateTime(item,node)
  }
  function inlineState(item) {
    const node=source(item)
    if(!node) return
    buttons.get(item)?.state(item.name,!node.paused,node.ended,paused)
    updateTime(item,node)
    if(selected===item) buttonState()
  }
  function inlineButtons() {
    buttons.clear()
    $('videoControls').replaceChildren()
    for(const item of active.items) {
      if(!isVideo(item) || item.animation) continue
      const b=videoButton($('videoControls'),()=>{
        if(editable()) select(item)
        toggleVideo(item)
      },{name:item.name,to:(position,commit)=>seek(item,position,commit)})
      buttons.set(item,b)
      b.position(overlayBox(item))
      inlineState(item)
    }
  }

  function updateButtons() {
    $('editSlideMedia').hidden=!editable() || !layers().length
    $('addSlideMedia').hidden=presenting
  }

  function persist() {
    updateButtons()
    if(active.project) return true
    if(animations[number]) pages[number]=[...(pages[number]||[]).filter(i=>i.embedded),...layers()]
    else if(layers().length) pages[number]=layers()
    else delete pages[number]
    thumbnail()
    try {
      setMedia(deck,pages)
      return true
    } catch {
      notify('Unable to save this slide layout. Check available storage.')
      return false
    }
  }

  function draw(ctx,poster=false) {
    const {width,height}=ctx.canvas
    const time=elapsed()
    const items=poster && active.count?layers():visibleItems(active.items,time,active.cue)
    for(const item of items) {
      const node=source(item)
      if(item.stops && !node.paused && !node.seeking && node.currentTime>=item.stops[active.frame]) {
        node.pause()
        // A slow paint must not leave the next build on screen.
        if(node.currentTime-item.stops[active.frame]>.1) seek(item,item.stops[active.frame])
      }
      if(isVideo(item) && !node.heldFrame && node.readyState<2) continue
      const b=overlayBox(item)
      ctx.globalAlpha=item.alpha??1
      ctx.drawImage(node.heldFrame??node,b.x*width,b.y*height,b.width*width,b.height*height)
      ctx.globalAlpha=1
    }
    if(poster) return
    const last=active.items.findLast(item=>item.step)?.step
    if(started!=null && last && time>=(active.cue?.fade??last.at+last.fade)) holdSteps()
  }

  function place() {
    if(!selected) return
    const b=overlayBox(selected)
    buttons.get(selected)?.position(b)
    Object.assign(box.style,{left:b.x*100+'%',top:b.y*100+'%',width:b.width*100+'%',height:b.height*100+'%'})
    const w=frame.clientWidth,h=frame.clientHeight
    const tw=tools.offsetWidth,th=tools.offsetHeight
    const top=b.y*h-th-12,bottom=(b.y+b.height)*h+12
    tools.style.left=clamp((b.x+b.width/2)*w-tw/2,4,w-tw-4)+'px'
    tools.style.top=(top>=4?top:bottom+th<=h-4?bottom:clamp(b.y*h+12,4,h-th-4))+'px'
  }
  new ResizeObserver(place).observe(frame)

  function buttonState() {
    if(!selected || !isVideo(selected)) return
    const playing=!source(selected).paused
    const sound=!!selected.sound
    $('videoTrigger').textContent=selected.manual?'On click':'Auto'
    $('videoTrigger').setAttribute('aria-pressed',String(!!selected.manual))
    $('videoTrigger').title=selected.manual?'Start on click during recording. Click to start automatically.':'Start automatically during recording. Click to wait for the play button.'
    label('slidePlay',playing?'Pause':'Play')
    $('slidePlay').title=playing?'Pause preview':'Preview from here'
    label('slideSound',sound?'Volume2':'VolumeX')
    $('slideSound').title=sound?'Mute video in recording':'Include sound in recording'
    $('slideSound').setAttribute('aria-pressed',String(sound))
  }

  function select(item,keepPlaying=false) {
    if(item && !editable()) return
    if(!keepPlaying && selected && selected!==item && isVideo(selected)) {
      playSession++
      source(selected).pause()
    }
    selected=item
    box.hidden=tools.hidden=!item
    if(!item) return
    const layer=$('slideLayer')
    layer.replaceChildren()
    for(const [i,c] of layers().entries()) layer.add(new Option((i+1)+' · '+c.name,c.file))
    layer.value=item.file
    $('videoTrigger').hidden=$('slidePlay').hidden=!isVideo(item)
    $('slideSound').hidden=!item.audio
    $('slideFront').hidden=layers().length===1
    $('slideFront').disabled=item===active.items.at(-1)
    buttonState()
    place()
    box.focus({preventScroll:true})
  }

  function bind(item,node) {
    if(!isVideo(item)) return
    node.onplay=node.onpause=()=>inlineState(item)
    node.ontimeupdate=node.ondurationchange=()=>updateTime(item,node)
    node.onended=()=>{inlineState(item);repaint()}
    node.onseeked=()=>{
      if(node.seeking) return
      node.heldFrame?.close()
      node.heldFrame=null
      if(source(item)!==node) return
      const next=node.pendingSeek
      node.pendingSeek=null
      node.seekVersion=(node.seekVersion||0)+1
      inlineState(item)
      repaint()
      if(next!=null && next!==node.currentTime) seek(item,next)
    }
  }

  async function play(item) {
    const node=source(item),session=playSession
    try {
      if(item.sound && !node.mix) node.mix=await slideSound(node)
      else if(node.mix?.context.state==='suspended') await node.mix.context.resume()
      if(source(item)!==node || session!==playSession || paused) return
      await node.play()
    } catch(error) {
      if(error.name!=='AbortError') problem(error)
    }
    buttonState()
  }

  function chooseFrame(index,animate=false) {
    if(!active.count) return
    const previous=active.frame
    active.frame=clamp(index,0,active.count-1)
    const item=active.items[0]
    const forward=animate && !paused && active.frame===previous+1
    if(item.step) {
      const fade=forward?active.items[active.frame].step.fade:0
      held=0
      started=fade?performance.now():null
      active.cue={frame:active.frame,fade}
    } else {
      const node=source(item)
      node.pause()
      resume.delete(item)
      const to=item.stops[forward?previous:active.frame]
      if(node.seeking || Math.abs(node.currentTime-to)>.08) seek(item,to)
      if(forward) play(item)
    }
  }
  function startVideos() {
    restartSteps()
    for(const item of active.items) if(isVideo(item) && (!item.manual || item.stops)) play(item)
  }
  function playAnimation() {
    restartSteps()
    const motion=active.items.find(item=>item.animation && isVideo(item))
    if(motion && !motion.manual) {
      source(motion).currentTime=0
      play(motion)
    } else if(motion?.stops && active.frame===0 && source(motion).currentTime<motion.stops[0]) {
      play(motion)
    }
  }
  function silence() {
    holdSteps()
    playSession++
    for(const node of videoNodes()) {
      node.pendingSeek=null
      node.pause()
    }
  }

  function show(bundle,n,image,target=0) {
    select(null)
    if(bundle.project) {
      silence()
      saved={active,number}
    } else disposeSlide(active)
    active=bundle
    held=0
    started=null
    number=n
    active.slide=image
    active.frame=0
    const first=active.items[0]
    if(first?.step && first.manual) {
      active.count=active.items.filter(item=>item.step).length
      active.cue={frame:0,fade:0}
    } else active.count=first?.stops?.length||0
    updateButtons()
    for(const item of active.items) bind(item,source(item))
    inlineButtons()
    resume.clear()
    if(live && paused) for(const item of active.items) if(isVideo(item) && (!item.manual || item.stops)) resume.add(item)
    if(live && !paused) startVideos()
    if(!live && presenting) playAnimation()
    if(target) chooseFrame(target<0?active.count-1:target)
    thumbnail()
  }

  $('addSlideMedia').onclick=()=>during('Adding media to this slide…',async()=>{
    if(!editable()) return
    const entry=active.project?await studio.importMedia(active.project,false):await studio.addSlideMedia(deck)
    if(!entry) return
    const url=active.project?assetUrl(active.project,entry.file):deckUrl(deck,entry.file)
    let item,node
    try {
      item=await inspectAsset(entry,url)
      node=await loadSource(item,url)
    } catch(error) {
      if(!active.project) await studio.removeSlideMedia(deck,entry.file).catch(()=>{})
      throw error
    }
    const width=Math.min(.36,.5*item.aspect*9/16)
    const offset=(active.items.length%4)*.04
    Object.assign(item,overlayBox({...item,width,x:(1-width)/2+offset,y:(1-width*16/9/item.aspect)/2+offset}))
    active.items.push(item)
    active.sources.set(item.file,node)
    bind(item,node)
    inlineButtons()
    persist()
    repaint()
    select(item)
  })

  $('editSlideMedia').onclick=()=>select(layers().at(-1))
  $('slideLayer').onchange=e=>select(active.items.find(c=>c.file===e.target.value))
  $('doneMedia').onclick=()=>select(null)
  function toggleVideo(item) {
    if(paused) return
    const node=source(item)
    if(node.paused) play(item)
    else node.pause()
    inlineState(item)
  }
  $('slidePlay').onclick=()=>toggleVideo(selected)
  $('videoTrigger').onclick=()=>{
    selected.manual=!selected.manual
    buttonState()
    persist()
    place()
  }
  $('slideSound').onclick=()=>{
    selected.sound=!selected.sound
    source(selected).muted=!selected.sound
    buttonState()
    persist()
  }
  $('slideFront').onclick=()=>{
    active.items=active.items.filter(item=>item!==selected).concat(selected)
    inlineButtons()
    persist()
    select(selected)
    repaint()
  }
  $('removeMedia').onclick=()=>{
    const item=selected
    select(null)
    active.items=active.items.filter(c=>c!==item)
    release(source(item))
    active.sources.delete(item.file)
    inlineButtons()
    if(persist() && !active.project) studio.removeSlideMedia(deck,item.file).catch(problem)
    repaint()
  }

  frame.addEventListener('pointerdown',e=>{
    if(!editable() || e.button!==0 || e.target.closest('#slideTools,#overlay')) return
    const rect=frame.getBoundingClientRect()
    const x=(e.clientX-rect.left)/rect.width,y=(e.clientY-rect.top)/rect.height
    const item=box.contains(e.target)?selected:layers().findLast(c=>x>=c.x && x<=c.x+c.width && y>=c.y && y<=c.y+c.height)
    select(item)
    if(!item) return
    e.preventDefault()
    const start={...item},corner=e.target.dataset.corner
    box.setPointerCapture(e.pointerId)
    box.onpointermove=ev=>{
      if(!editable() || selected!==item) return
      const dx=(ev.clientX-e.clientX)/rect.width,dy=(ev.clientY-e.clientY)/rect.height
      Object.assign(item,corner?resizeItem(start,corner,dx,dy):overlayBox({...start,x:start.x+dx,y:start.y+dy}))
      place()
      repaint()
    }
    box.onlostpointercapture=()=>{
      box.onpointermove=box.onlostpointercapture=null
      persist()
    }
  })
  document.addEventListener('keydown',e=>{
    if(!editable() || !selected || e.ctrlKey || e.metaKey || e.target.matches('input,textarea,select') ||
        document.querySelector('dialog[open]')) return
    if(e.key==='Escape') return select(null)
    if(e.key==='Delete') return $('removeMedia').click()
    const step=e.shiftKey ? .03 : .005
    const delta={ArrowLeft:[-step,0,0],ArrowRight:[step,0,0],ArrowUp:[0,-step,0],ArrowDown:[0,step,0],
      '+':[0,0,.02], '=':[0,0,.02],'-':[0,0,-.02]}[e.key]
    if(!delta) return
    e.preventDefault()
    e.stopImmediatePropagation()
    Object.assign(selected,overlayBox({...selected,x:selected.x+delta[0],y:selected.y+delta[1],width:selected.width+delta[2]}))
    place()
    repaint()
    persist()
  })

  return {
    setAnimations(state,steps) {
      animations=(state?.mode==='auto' && state.timedFiles) || state?.files || {}
      stops=state?.stops||{}
      stepDeck=steps
      onClick=!!state && state.mode!=='auto' && (!!steps || Object.keys(stops).length>0)
    },
    frames,
    // Decode thumbnails only for an expanded list. Seeking this separate,
    // muted video never disturbs the presentation or its recorded timing.
    async *framePreviews(n) {
      const group=frames(n),current=stepDeck
      if(current) {
        for(const {page} of group) yield await current.frame(page,160)
        return
      }
      const video=await loadSource({type:'video'},deckUrl(deck,animations[n]))
      try {
        for(const time of group) {
          await seekAndWait(video,time)
          yield video
        }
      } finally {release(video)}
    },
    get frameCount(){return active.count||0},
    get frame(){return active.frame||0},
    get clickToAdvance(){return !!active.count || (onClick && !active.project && (presenting || live))},
    stepCue:()=>active.cue,
    chooseFrame,
    playAnimation() {
      if(active.count) chooseFrame(0)
      else playAnimation()
      repaint()
    },
    present(on) {
      if(!live && on && !presenting) playAnimation()
      presenting=on
      if(on) select(null,true)
      updateButtons()
    },
    clear() {
      select(null)
      silence()
      disposeSlide(active)
      active={items:[],sources:new Map()}
      pages={}
      resume.clear()
      inlineButtons()
    },
    setDeck(key) {
      deck=key
      try {pages=getMedia(deck)} catch {pages={}}
    },
    async prepare(n,target=0) {
      const current=stepDeck,frames=current?.groups?.[n-1]
      let bundle
      try {bundle=await prepareSlide(list(n),deck)}
      catch {
        // A missing local media file must not prevent the deck from opening.
        notify(list(n).some(item=>item.embedded)
          ?'Slide '+n+' has unavailable media. For unsupported PowerPoint video, use Add media with H.264 MP4 or WebM.'
          :'Slide '+n+' has unavailable media. Reinsert the missing files before recording.')
        const valid=await Promise.all(list(n).map(item=>prepareSlide([item],deck).catch(()=>null)))
        bundle={items:valid.flatMap(v=>v?.items||[]),sources:new Map(valid.flatMap(v=>v?[...v.sources]:[]))}
      }
      // Decode the destination before replacing the previous slide. This
      // prevents a flash of frame one on a backward or direct jump.
      const motion=bundle.items[0]
      if(target && motion?.stops) {
        try {await seekAndWait(bundle.sources.get(motion.file),motion.stops.at(target))}
        catch(error) {disposeSlide(bundle);throw error}
      }
      if(frames?.length>1) {
        const images=[]
        try {
          for(const {page,at,fade} of frames) {
            const item=stepImage('step-'+page,at,fade)
            item.manual=onClick
            bundle.sources.set(item.file,await current.frame(page,$('canvas').width))
            images.push(item)
          }
          bundle.items=[...images,...bundle.items]
        } catch(error) {disposeSlide(bundle);throw error}
      }
      return bundle
    },
    show,thumbnail,draw,
    items:()=>active.items,
    source,
    playback:()=>active.items.filter(isVideo).map(item=>{
      const node=source(item)
      return {file:item.file,playing:!node.paused && !node.heldFrame,
        position:node.heldFrame?node.heldPosition:node.currentTime,seekVersion:node.seekVersion||0}
    }),
    get playing(){return started!=null || active.items.some(item=>isVideo(item) && !source(item).paused)},
    hide(){select(null);silence()},
    restoreDeck() {
      if(!saved) return
      select(null)
      disposeSlide(active)
      active=saved.active
      number=saved.number
      started=null
      held=active.cue?.fade||0
      saved=null
      inlineButtons()
      updateButtons()
    },
    async rewind() {
      select(null)
      silence()
      held=0
      active.frame=0
      if(active.cue) active.cue={frame:0,fade:0}
      await Promise.all(videoNodes().filter(node=>node.currentTime>0 || node.ended)
        .map(node=>seekAndWait(node,0)))
      repaint()
    },
    start() { live=true;paused=false;updateButtons();startVideos() },
    pause(value) {
      paused=value
      if(paused) {
        resume.clear()
        for(const item of active.items) if(isVideo(item) && !source(item).paused) resume.add(item)
        silence()
      } else {
        if(active.items[0]?.step && (!active.cue || held<active.cue.fade)) started=performance.now()
        for(const item of resume) play(item)
        resume.clear()
      }
      for(const item of buttons.keys()) inlineState(item)
    },
    stop() {silence();live=paused=false;resume.clear();inlineButtons();updateButtons()}
  }
}
