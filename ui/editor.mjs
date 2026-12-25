import { $, label, during, notify, problem } from './common.mjs'
import { timecode, clamp, cameraBox, shapes, shapeOf } from '/shared/model.mjs'
import { key, newEdit, prepareSlideTracks, endOf, contains, scene, ripple, splitTrack, mergeTrack, trim, overlayBox, assetUrl, detachAudio, laneRows, indexAt, silence, narrationWindows, sourceSpans } from '/shared/timeline.mjs'
import { exportTake, inspectMedia } from './media.mjs'
import { shutDown } from './devices.mjs'
import { prepareSlide } from './slide-media.mjs'
import { openDeck } from './decks.mjs'
import { layerData,slotOf,slideFile,isVoice,originalOf,useVersion,references,appendSession } from '/shared/versions.mjs'
import { videoButton } from './video-button.mjs'
import { Preview } from './preview.mjs'
import { getStepGroups } from './project-state.mjs'
import { Waveforms } from './waveform-view.mjs'
import { shapePicker } from './shape-picker.mjs'
import { borderControls } from './camera-border.mjs'
import { fitChoices } from '/shared/camera-fit.mjs'
import { scheduleHistory, removeHistory, expired } from '/shared/retention.mjs'
import { notesFor } from './notes.mjs'
import { cleanNarration, findPauses } from './audio-tools.mjs'
import { openCaptions } from './captions.mjs'
import { recordNarration } from './dub.mjs'
import { takeName, compareTakes } from './compare.mjs'
import { activeTake, duplicateTake, neededByCopy } from '/shared/versions.mjs'

function tools() {
  return {take,edit,preview,waves,mutate,clearRange:()=>{first=last=null}}
}

const fmt=t=>timecode(t,true)
const tracks=['video','camera','overlays','audio']
const current=()=>scene(edit,take,preview.time)
const selected=()=>track==='camera' ? null : edit[track].find(c=>c.id===selectedId)
const pct=t=>t/preview.length*100+'%'
let take, edit, preview, history, track='video', selectedId, scope='all'
let lastIndex=-1, playing=false, first=null,last=null, saveQueue=Promise.resolve(), revision=0
let drag, before, waves, timelineDrag=false, zoom=1, timelineWidth=1
const create=(tag,cls,text)=>{
  const el=document.createElement(tag)
  if(cls) el.className=cls
  if(text!=null) el.textContent=text
  return el
}

function mode(editing) {
  $('studio').hidden=editing
  $('editor').hidden=!editing
  $('studioTab').classList.toggle('chosen',!editing)
  $('editorTab').classList.toggle('chosen',editing)
  $('open').hidden=editing
  $('export').hidden=$('exportQuality').hidden=$('exportMode').hidden=$('markerOption').hidden=!editing
  if(editing) {
    shutDown()
    if (preview) {preview.request();notesFor(take.notesKey || take.id,current().clip.slide)}
  } else {
    preview?.pause()
    notesFor($('deckName').dataset.key,Number($('position').textContent.split(' ')[1])||1)
  }
}
export function showStudio(){mode(false)}
$('studioTab').onclick=showStudio
$('editorTab').onclick=()=>mode(true)

let expiryTimer
function scheduleExpiry() {
  clearTimeout(expiryTimer)
  const {next,changed}=scheduleHistory(take.versions,edit)
  if(Number.isFinite(next)) expiryTimer=setTimeout(expireTakes,clamp(next-Date.now(),0,10800000))
  return changed
}
function expireTakes() {
  if(!take) return
  if(before || $('removeTake').open || $('compare').open || $('busy').open || $('saveState').textContent==='Save failed') {
    expiryTimer=setTimeout(expireTakes,5000)
    return
  }
  const now=Date.now()
  const result=removeHistory(take.versions,history,edit,(_,item)=>expired(item,now))
  if(result) {
    applyRemoval(result)
    if($('takeHistory').open) showHistory()
  } else scheduleExpiry()
}
function applyRemoval(result) {
  const previous={versions:take.versions,history}
  take.versions=result.versions
  history=result.history
  save(result.assets,previous)
  $('undo').disabled=!history.past.length
  $('redo').disabled=!history.future.length
  if(track==='video') inspector()
}
function save(discard,previous) {
  scheduleExpiry()
  const rev=++revision, id=take.id
  const snapshot=structuredClone({...history,current:edit})
  const versions=structuredClone(take.versions)
  $('saveState').textContent='Saving…'
  saveQueue=saveQueue.then(async()=>{
    await studio.updateEdit(id,snapshot,versions)
    if(rev===revision) label('saveState','Check','Saved locally')
    for(const uid of discard??[]) {
      try {await studio.discardVersion(id,uid)} catch(error) {problem(error)}
    }
  }).catch(error=>{
    if(previous && rev===revision && take?.id===id) {
      take.versions=previous.versions
      history=previous.history
      refresh()
      if($('takeHistory').open) showHistory()
    }
    $('saveState').textContent='Save failed'
    problem(error)
  })
}

function restoreCursor() {
  if(track==='camera') return
  if(!selected()) selectedId=edit[track].find(c=>contains(c,preview.time))?.id ?? edit[track][0]?.id
}
function commit(prior) {
  if(!prior || JSON.stringify(prior)===JSON.stringify(edit)) { preview.change(edit);return }
  history={past:[...history.past.slice(-29),prior],future:[]}
  edit.changed=true
  save()
  refresh()
}
function mutate(fn) {
  preview.pause()
  const original=structuredClone(edit)
  try { fn() } catch(error) { edit=original;notify(error.message);return }
  commit(original)
}
function beginGesture() {
  preview.pause()
  before??=structuredClone(edit)
}
function finishGesture() {
  const saved=before
  before=null
  commit(saved)
}
function undo(redo=false) {
  const from=redo?'future':'past', to=redo?'past':'future'
  if(!history[from].length) return
  preview.pause()
  const entry=history[from].at(-1)
  history={[from]:history[from].slice(0,-1),[to]:[...history[to],edit]}
  edit=structuredClone(entry)
  first=last=null
  save(); refresh()
}
$('undo').onclick=()=>undo()
$('redo').onclick=()=>undo(true)

export async function prepareSwitch() {
  preview?.pause()
  await saveQueue
  if(take && $('saveState').textContent==='Save failed') throw Error('Resolve the recording save error before switching projects.')
}

export function clearEditor() {
  clearTimeout(expiryTimer)
  waves?.close()
  waves=null
  preview?.close()
  preview=take=edit=history=selectedId=null
  lastIndex=-1
  first=last=drag=before=null
  playing=false
  label('play','Play')
  const player=$('player')
  delete player.dataset.take
  player.dataset.ready='false'
  previewButtons.clear()
  player.getContext('2d').clearRect(0,0,player.width,player.height)
  for(const id of ['properties','markers','editorVideoControls',...tracks.map(t=>t+'Lane')]) $(id).replaceChildren()
  $('takeName').textContent=''
  $('editorTab').disabled=true
  $('editorTab').title='Record a take or open a recording to edit'
}

export function showEditor(project) {
  waves?.close()
  waves=new Waveforms($('scroll'))
  preview?.close()
  take=project
  $('exportQuality').value=project.layers?.height || 720
  $('exportMode').value='fast'
  const groups=getStepGroups(take.notesKey)
  history=project.edit ? {past:project.edit.past,future:project.edit.future} :
    {past:project.cuts.map((_,i)=>newEdit(project,project.cuts.slice(0,i),groups)).slice(-30),future:[]}
  edit=project.edit?.current ?? newEdit(take,take.cuts,groups)
  if(project.edit) for(const snapshot of [edit,...history.past,...history.future]) prepareSlideTracks(snapshot,take,groups)
  preview=new Preview(project,update)
  preview.change(edit)
  mode(true)
  first=last=before=drag=null
  scope='all';track='video';selectedId=edit.video[0].id
  zoom=1;$('zoom').value=1;$('scroll').scrollLeft=0
  $('editorTab').disabled=false
  $('editorTab').title='Edit recording'
  $('takeName').textContent=project.name
  label('saveState','Check','Saved locally')
  if(scheduleExpiry()) save()
  refresh()
}

function refresh() {
  preview.change(edit)
  lastIndex=-1
  restoreCursor()
  $('undo').disabled=!history.past.length
  $('redo').disabled=!history.future.length
  $('remaining').textContent='Export length  '+fmt(preview.length)
  renderMarkers()
  renderTimeline()
  inspector()
  update(current())
}

function seek(t,follow=true) {
  preview.seek(t)
  if(follow && (track==='video' || track==='audio')) {
    const target=edit[track].find(c=>contains(c,preview.time))
    if(target && target.id!==selectedId) select(track,target.id)
  }
  update(current())
}
export function playPause() {
  if(!preview) return
  if(preview.running) {preview.pause();seek(preview.time)}
  else preview.play()
}
$('checkUpdates').addEventListener('click',()=>preview?.pause())
$('play').onclick=playPause
$('back').onclick=()=>seek(preview.time-1/24)
$('forward').onclick=()=>seek(preview.time+1/24)

// Imported clips and picture-in-picture videos play in timeline context.
const previewButtons=new Map()
function videoTransport(s) {
  const visible=s.layers.filter(item=>item.type==='video')
  if(s.clip.file) visible.unshift(s.clip)
  for(const [id,b] of previewButtons) {
    if(!visible.some(item=>item.id===id)) {b.anchor.remove();previewButtons.delete(id)}
  }
  for(const item of visible) {
    let b=previewButtons.get(item.id)
    if(!b) {
      b=videoButton($('editorVideoControls'),playPause)
      previewButtons.set(item.id,b)
    }
    const main=item===s.clip
    if(b.item!==item || b.x!==item.x || b.y!==item.y || b.w!==item.width) {
      const width=Math.min(1,item.aspect*9/16),height=width*16/9/item.aspect
      b.position(main?{x:(1-width)/2,y:(1-height)/2,width,height}:overlayBox(item))
      Object.assign(b,{item,x:item.x,y:item.y,w:item.width})
    }
    b.state('timeline · '+item.name,preview.running)
  }
}
function update(s) {
  videoTransport(s)
  const line=$('captionLine')
  const textAtTime=edit.captions?.find(c=>c.start<=s.t && s.t<c.end)?.text||''
  if(line.textContent!==textAtTime) line.textContent=textAtTime
  line.hidden=!textAtTime
  if(playing!==preview.running) {
    playing=preview.running
    label('play',playing?'Pause':'Play')
  }
  if(lastIndex!==s.index) {
    $('markers').children[lastIndex]?.classList.remove('chosen')
    const row=$('markers').children[s.index]
    row?.classList.add('chosen')
    if(playing) row?.scrollIntoView({block:'nearest'})
    lastIndex=s.index
    if(!$('editor').hidden) notesFor(take.notesKey || take.id,s.clip.slide)
    if(track==='camera' && !drag && !before) inspector()
  }
  const text=fmt(preview.time)
  if($('playhead').dataset.time!==text || $('playhead').dataset.total!==String(preview.length)) {
    $('playhead').dataset.time=text
    $('playhead').dataset.total=preview.length
    $('playhead').replaceChildren(text,create('span','', ' / '+fmt(preview.length)))
  }
  const x=timelineWidth*preview.time/preview.length
  $('needle').style.transform='translateX('+Math.min(x,timelineWidth-2)+'px)'
  const scroller=$('scroll')
  if(playing && (x>scroller.scrollLeft+scroller.clientWidth || x<scroller.scrollLeft)) scroller.scrollLeft=Math.max(0,x-60)
  const layer=track==='overlays' && selected()
  const box=track==='camera'?s.camera:layer&&contains(layer,s.t)?overlayBox(layer):null
  $('transformBox').hidden=!box || playing
  if(box && !playing) Object.assign($('transformBox').style,{
    left:box.x*100+'%',top:box.y*100+'%',width:box.width*100+'%',height:box.height*100+'%'
  })
}

function select(which,id) {
  track=which
  selectedId=which==='camera' ? 'camera-'+current().clip.id :
    id || edit[which].find(c=>contains(c,preview.time))?.id || edit[which][0]?.id
  highlight()
  inspector()
  update(current())
}
function highlight() {
  for(const name of tracks) {
    $(name+'Tab').classList.toggle('chosen',track===name)
    document.querySelector('[data-track="'+name+'"]').classList.toggle('chosen',name===track)
  }
  document.querySelectorAll('.clip').forEach(node=>node.classList.toggle('selected',node.dataset.key===selectedId))
  $('remove').disabled=!selected() || track==='camera' || (track==='video' && edit.video.length===1)
  $('split').disabled=track==='camera' || !selected()
  $('merge').disabled=$('split').disabled || edit[track].length<2
}
for(const which of tracks) {
  $(which+'Tab').onclick=()=>select(which)
  document.querySelector('[data-track="'+which+'"]').onclick=()=>select(which)
}

function renderMarkers() {
  const list=$('markers')
  list.replaceChildren()
  $('visits').textContent=new Set(edit.video.map(c=>c.slide).filter(Boolean)).size
  for(const clip of edit.video) {
    const row=create('button','marker')
    if(clip.slide && layerData(take,clip)) {
      const img=create('img')
      img.loading='lazy';img.decoding='async'
      img.src=assetUrl(take.id,slideFile(clip))
      row.append(img)
    } else {
      const poster=create('div','poster')
      poster.append(lucide.createElement(lucide.icons.Film))
      row.append(poster)
    }
    const info=create('div')
    info.append(create('strong','',clip.slide?'Slide '+clip.slide:clip.name),create('span','',fmt(clip.start)))
    row.append(info)
    row.onclick=()=>{
      seek(clip.start,false)
      select('video',clip.id)
      $('scroll').scrollLeft=timelineWidth*clip.start/preview.length-$('scroll').clientWidth/3
    }
    list.append(row)
  }
}

function showRange() {
  const valid=first!=null && last!=null && last-first>=.04
  $('cut').disabled=!valid
  $('in').classList.toggle('chosen',first!=null)
  $('out').classList.toggle('chosen',last!=null)
  $('selection').hidden=!valid
  $('clear').hidden=first==null && last==null
  if(valid) Object.assign($('selection').style,{left:pct(first),width:pct(last-first)})
  $('instruction').textContent=$('clear').hidden ?
    'Drag the ruler to scrub. Drag clip edges to trim. Video trims close the gap on every track.' :
    'Range   '+(first==null?'…':fmt(first))+'  –  '+(last==null?'…':fmt(last))+(valid?'   ·   Cut removes this time from all tracks.':'')
}
$('in').onclick=()=>{preview.pause();first=preview.time;showRange()}
$('out').onclick=()=>{preview.pause();last=preview.time;showRange()}
$('clear').onclick=()=>{first=last=null;showRange()}
function cut(a,b) {
  mutate(()=>{ripple(edit,a,b);preview.time=a;first=last=null})
}
$('cut').onclick=()=>cut(first,last)
$('remove').onclick=()=>{
  const c=selected()
  if(!c) return
  if(track==='video') return cut(c.start,endOf(c))
  mutate(()=>{edit[track]=edit[track].filter(item=>item.id!==selectedId)})
}
$('split').onclick=()=>mutate(()=>{
  const i=edit[track].findIndex(c=>c.id===selectedId)
  const parts=[edit[track][i]]
  if(!splitTrack(parts,preview.time)) throw Error('Place the playhead inside the selected clip to split it.')
  edit[track].splice(i,1,...parts)
  selectedId=parts[1].id
})
$('merge').onclick=()=>mutate(()=>{
  selectedId=mergeTrack(edit[track],selectedId,preview.time,track==='video'?take.versions:null,track).id
})
function block(which,c,title,part) {
  const node=create('div','clip')
  node.style.left=pct(c.start)
  node.style.width=pct(c.length)
  node.dataset.track=which
  node.dataset.key=c.id
  node.title=title+'  ·  '+fmt(c.start)+' – '+fmt(endOf(c))
  if(which==='video') {
    if(!c.slide) node.classList.add('insert')
    else if(layerData(take,c) && c.length/preview.length*timelineWidth>105) {
      const img=create('img');img.loading='lazy';img.src=assetUrl(take.id,slideFile(c))
      node.append(img)
    }
  }
  if(which==='audio' && isVoice(c)) waves.add(node,take.id,c,part,edit.mute?0:edit.volume)
  else node.append(create('b','',title))
  if(which!=='camera' && c.length/preview.length*timelineWidth>22) node.append(create('i','trim left'),create('i','trim right'))
  if(which==='audio' && !isVoice(c)) node.classList.add('external')
  if(which==='audio' && (!c.gain || (isVoice(c) && (edit.mute || !edit.volume)))) node.classList.add('muted')
  $(which+'Lane').append(node)
  return node
}
function cameraStrips(c,states) {
  const end=c.offset+c.length
  let firstOn=null
  for(let j=indexAt(states,c.offset,'time');j<states.length && states[j].time<end;j++) {
    const from=Math.max(c.offset,states[j].time), to=Math.min(end,states[j+1]?.time??end)
    if(!states[j].visible || from>=to) continue
    firstOn??=from
    if(!states[j+1]?.visible || to>=end) {
      const strip=block('camera',{...c,start:c.start+firstOn-c.offset,length:to-firstOn},'Camera')
      strip.dataset.key='camera-'+c.id
      strip.classList.toggle('muted',c.hideCamera ?? edit.hideCamera)
      firstOn=null
    }
  }
}
function audioTitle(c) {
  if(!isVoice(c)) return c.name||'Audio'
  const shot=edit.video[indexAt(edit.video,c.start+.00001)]
  return shot?.slide && endOf(c)<=endOf(shot)+.00001?'Slide '+shot.slide+' · Narration':'Narration'
}
function renderTimeline() {
  const total=preview.length
  $('timeline').style.width=zoom*100+'%'
  timelineWidth=$('timeline').clientWidth
  waves.reset(timelineWidth,total)
  $('zoomValue').textContent=zoom+'×'
  $('zoom').setAttribute('aria-valuetext',zoom+' times')
  $('minus').disabled=zoom===1
  $('plus').disabled=zoom===Number($('zoom').max)
  for(const name of tracks) $(name+'Lane').replaceChildren()
  $('ruler').replaceChildren()
  const n=Math.max(1,Math.floor(timelineWidth/95))
  for(let i=0;i<n;i++) {
    const stamp=create('span','',fmt(i*total/n))
    stamp.style.left=i/n*100+'%'
    $('ruler').append(stamp)
  }
  $('cameraLane').dataset.empty=take.layers?'No camera footage':'Camera merged in original'
  $('overlaysLane').dataset.empty='Add an image or video overlay'
  $('audioLane').dataset.empty='No narration'
  for(const [i,c] of edit.video.entries()) {
    const node=block('video',c,c.slide?'Slide '+c.slide:c.name)
    const following=edit.video[i+1]
    if(following && (c.transition??edit.transition)!=='none') {
      const blend=create('span','transition')
      blend.style.width=Math.min(80,(c.seconds??edit.seconds)/c.length*100)+'%'
      node.append(blend)
    }
    if(following) {
      const join=create('button','join')
      join.style.left=pct(endOf(c))
      join.title='Transition between clips '+(i+1)+' and '+(i+2)
      join.setAttribute('aria-label',join.title)
      join.classList.toggle('applied',(c.transition??edit.transition)!=='none')
      join.append(lucide.createElement(lucide.icons.ArrowRightLeft))
      join.onpointerdown=e=>e.stopPropagation()
      join.onclick=()=>pickJoin(join,c,i)
      $('videoLane').append(join)
    }
    if(!c.slide) continue
    const states=layerData(take,c)?.camera || []
    for(const span of sourceSpans(c)) cameraStrips(span,states)
  }
  const windows=narrationWindows(edit)
  for(const group of ['overlays','audio']) {
    const {rows,count}=laneRows(edit[group])
    document.querySelector('.tracks').style.setProperty('--'+group+'-rows',Math.min(2,count))
    for(const c of edit[group]) {
      const node=block(group,c,group==='audio'?audioTitle(c):c.name,windows.get(c.id))
      node.style.setProperty('--rows',count)
      node.style.setProperty('--row',rows.get(c.id))
    }
  }
  waves.draw()
  showRange()
  highlight()
}
new ResizeObserver(()=>{
  if(preview && !$('editor').hidden) { renderTimeline();update(current()) }
}).observe($('scroll'))
function changeZoom(value,pointer) {
  if(!preview || timelineDrag) return
  const scroller=$('scroll')
  const anchor=pointer===undefined?preview.time/preview.length:(scroller.scrollLeft+pointer)/timelineWidth
  zoom=clamp(Math.round(value*4)/4,1,Number($('zoom').max))
  $('zoom').value=zoom
  renderTimeline()
  scroller.scrollLeft=anchor*timelineWidth-(pointer??scroller.clientWidth/2)
  waves.draw()
  update(current())
}
$('zoom').oninput=()=>changeZoom(+$('zoom').value)
$('minus').onclick=()=>changeZoom(zoom/2)
$('plus').onclick=()=>changeZoom(zoom*2)
$('fit').onclick=()=>changeZoom(1)
$('scroll').addEventListener('wheel',e=>{
  const scroller=$('scroll')
  if(!preview || !e.deltaY) return
  if(e.ctrlKey || e.metaKey) {
    e.preventDefault()
    const step=Math.max(.25,zoom*.15)
    changeZoom(zoom-Math.sign(e.deltaY)*step,e.clientX-scroller.getBoundingClientRect().left)
  } else if(!e.deltaX && zoom>1) {
    e.preventDefault()
    scroller.scrollLeft+=e.deltaY*(e.deltaMode===1?32:e.deltaMode===2?scroller.clientWidth:1)
  }
},{passive:false})

function beginDrag(e,move,finish) {
  const element=e.currentTarget
  element.setPointerCapture(e.pointerId)
  timelineDrag=element===$('timeline')
  const scroller=$('scroll')
  const {left,right}=scroller.getBoundingClientRect()
  let lastEvent,frame
  function slide() {
    const x=lastEvent.clientX
    const speed=clamp(x-right+26,0,24)-clamp(left+26-x,0,24)
    const prior=scroller.scrollLeft
    scroller.scrollLeft+=speed
    if(prior!==scroller.scrollLeft) {
      move(lastEvent)
      frame=requestAnimationFrame(slide)
    } else frame=null
  }
  element.onpointermove=ev=>{
    lastEvent=ev
    move(ev)
    if(timelineDrag && zoom>1 && !frame) frame=requestAnimationFrame(slide)
  }
  element.onlostpointercapture=()=>{
    timelineDrag=false
    cancelAnimationFrame(frame)
    element.onpointermove=element.onlostpointercapture=null
    finish()
  }
  e.preventDefault()
}
$('timeline').onpointerdown=e=>{
  if(e.button!==0) return
  const bounds=$('timeline').getBoundingClientRect()
  const initial=$('scroll').scrollLeft
  const at=x=>clamp((x-bounds.left+$('scroll').scrollLeft-initial)/bounds.width,0,1)*preview.length
  const node=e.target.closest('.clip')
  const kind=node?.dataset.track
  const t=at(e.clientX)
  if(!node || e.target.closest('#ruler')) {
    seek(t,false)
    beginDrag(e,ev=>seek(at(ev.clientX),false),()=>seek(preview.time))
    return
  }
  const edge=e.target.classList.contains('trim')?(e.target.classList.contains('left')?'left':'right'):'move'
  if(kind==='video' && edge!=='move') {
    const shot=edit.video.find(c=>c.id===node.dataset.key)
    const left=edge==='left'
    const anchor=left ? shot.start : endOf(shot)
    const prior=[first,last]
    let limit=anchor
    preview.pause()
    beginDrag(e,ev=>{
      const delta=at(ev.clientX)-t
      limit=left ? clamp(anchor+delta,shot.start,endOf(shot)-.05) : clamp(anchor+delta,shot.start+.05,endOf(shot))
      first=Math.min(anchor,limit);last=Math.max(anchor,limit)
      preview.seek(limit)
      showRange()
    },()=>{
      if(Math.abs(limit-anchor)>.04) cut(first,last)
      else { [first,last]=prior; showRange() }
    })
    return
  }
  if(kind==='camera' || kind==='video') {
    seek(t,false); select(kind,node.dataset.key)
    return
  }
  seek(t,false)
  select(kind,node.dataset.key)
  const clip=selected(), original={...clip}
  beginDrag(e,ev=>{
    if(Math.abs(e.clientX-ev.clientX)<2 && !before) return
    beginGesture()
    Object.assign(clip,original)
    trim(clip,edge,at(ev.clientX)-t,preview.length)
    if(kind==='audio') {
      // Narration clips can slide into gaps but must not cross each other.
      const list=edit.audio.filter(c=>isVoice(clip)?isVoice(c):c.file===clip.file), i=list.indexOf(clip)
      const min=i===0?0:endOf(list[i-1]),max=list[i+1]?.start??preview.length
      if(edge==='move') clip.start=clamp(clip.start,min,max-clip.length)
      if(edge==='left' && clip.start<min) trim(clip,'left',min-clip.start,preview.length)
      if(edge==='right') clip.length=Math.min(clip.length,max-clip.start)
    }
    node.style.left=pct(clip.start);node.style.width=pct(clip.length)
    if(kind==='audio') preview.change(edit)
    preview.seek(edge==='right'?endOf(clip)-.015:clip.start)
  },finishGesture)
}

function cameraTarget() {return scope==='all'?edit:current().clip}
function positionLayer(pose) {
  if(track==='camera') {
    const target=cameraTarget()
    if(scope==='all') for(const c of edit.video) delete c.camera
    target.camera={...cameraBox(pose,shapeOf(pose)),shape:shapeOf(pose),circle:shapeOf(pose)==='circle',mirror:pose.mirror}
  } else if(selected()) Object.assign(selected(),overlayBox(pose))
  preview.request()
}
function dragBox(e) {
  const original=track==='camera'?current().camera:{...selected()}
  if(!original) return
  const bounds=$('player').getBoundingClientRect()
  const sizing=$('resizeGrip').contains(e.target)
  beginDrag(e,ev=>{
    beginGesture()
    const dx=(ev.clientX-e.clientX)/bounds.width,dy=(ev.clientY-e.clientY)/bounds.height
    positionLayer(sizing ? {...original,width:original.width+dx} : {...original,x:original.x+dx,y:original.y+dy})
    update(current())
  },finishGesture)
}
$('transformBox').onpointerdown=dragBox
$('player').onpointerdown=e=>{
  if(preview.running) return playPause()
  const s=current(), bounds=$('player').getBoundingClientRect()
  const x=(e.clientX-bounds.left)/bounds.width, y=(e.clientY-bounds.top)/bounds.height
  const hit=b=>b && x>=b.x && x<=b.x+b.width && y>=b.y && y<=b.y+b.height
  const layer=s.layers.findLast(c=>hit(overlayBox(c)))
  if(layer) select('overlays',layer.id)
  else if(hit(s.camera)) select('camera')
  else return select('video',s.clip.id)
  dragBox(e)
}


// A slot identifies one timeline visit. Its archived sources live outside
// the capped undo stack and survive reopening and subsequent replacements.
function historyFor(c) {return take.versions?.[slotOf(c)]}
function choices(c) {
  return historyFor(c)?.items ?? [originalOf(edit,c)]
}
function recordAnother(append=false) {
  const clip=selected()
  preview.pause()
  during(append?'Opening the presentation…':'Loading the clean slide…',async()=>{
    await saveQueue
    if(append) {
      const finish=session=>{
        if(!session) return
        mutate(()=>{
          const added=appendSession(take,edit,session)
          preview.time=added.start
          selectedId=added.id
          track='video'
          first=last=null
        })
        notify('Recording added to the end.')
      }
      window.dispatchEvent(new CustomEvent('record-clip',{detail:{take,edit,finish,append}}))
      return
    }
    let image
    if(layerData(take,clip)) {
      const source=new Image()
      source.src=assetUrl(take.id,slideFile(clip))
      await source.decode()
      image=document.createElement('canvas')
      image.width=source.naturalWidth;image.height=source.naturalHeight
      image.getContext('2d').drawImage(source,0,0)
    } else {
      const file=await studio.openDeck()
      if(!file) return
      const deck=await openDeck(file)
      try { image=await deck.slide(clip.slide,1920) } finally { await deck.close() }
    }
    const finish=item=>{
      if(!item) return
      mutate(()=>{
        const original=originalOf(edit,clip)
        const replacement=useVersion(edit,clip,item)
        const slot=slotOf(replacement)
        take.versions??={}
        const group=take.versions[slot]??={items:[original],counter:0}
        item.number=++group.counter
        group.items.push(item)
        preview.time=replacement.start
        selectedId=replacement.id
        track='video'
        first=last=null
      })
      notify('New take selected. Your earlier recording is in Take history.')
    }
    const bundle=await prepareSlide(structuredClone(clip.media||[]),null,take.id)
    window.dispatchEvent(new CustomEvent('record-clip',{detail:{take,edit,clip,image,finish,append,bundle}}))
  })
}

function showHistory() {
  const clip=selected(),slot=slotOf(clip),list=$('historyList')
  preview.pause()
  $('historyTitle').textContent='Slide '+clip.slide+' takes'
  list.replaceChildren()
  const useItem=item=>{
    $('takeHistory').close()
    mutate(()=>{
      useVersion(edit,clip,item)
      preview.time=clip.start
      first=last=null
    })
  }
  $('duplicate').onclick=()=>{
    take.versions??={}
    const group=take.versions[slot]??={items:[originalOf(edit,clip)],counter:0}
    duplicateTake(edit,clip,group)
    save()
    inspector()
    showHistory()
  }
  $('compareTakes').disabled=choices(clip).length<2
  $('compareTakes').onclick=()=>compareTakes(tools(),clip,choices(clip),useItem)
  for(const [index,item] of choices(clip).entries()) {
    const active=activeTake(clip)===item.uid
    const row=create('div','info takeRow')
    const info=create('div','takeLabel')
    const name=takeName(item)
    info.append(create('strong','',name),create('small','',fmt(item.duration)+' · '+new Date(item.created||take.created).toLocaleString()))
    if(item.saved) info.append(create('small','keepStatus','Saved'))
    else if(item.expiresAt) {
      const time=new Date(item.expiresAt).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})
      info.append(create('small','','Expires at '+time))
    }
    const use=create('button',active?'chosen':'outline',active?'In use':'Use take')
    use.disabled=active
    use.onclick=()=>useItem(item)
    const keep=create('button','keepTake')
    keep.append(lucide.createElement(lucide.icons.Bookmark))
    keep.setAttribute('aria-pressed',!!item.saved)
    keep.title=item.saved?'Remove save mark':'Save indefinitely'
    keep.setAttribute('aria-label',(item.saved?'Unsave ':'Save ')+name)
    keep.onclick=()=>{
      take.versions??={}
      take.versions[slot]??={items:[item],counter:0}
      item.saved=!item.saved
      save()
      showHistory()
      list.children[index]?.querySelector('.keepTake').focus()
    }
    const del=create('button','square','')
    del.append(lucide.createElement(lucide.icons.Trash2))
    del.disabled=active || references(edit,slot,item.uid) || neededByCopy(historyFor(clip),item.uid)
    del.title=del.disabled?'This source is in use':'Delete from history'
    del.setAttribute('aria-label','Remove '+name)
    del.onclick=()=>{
      $('removeMessage').textContent=(item.snapshot?'This removes the saved copy of your slide edits.':item.uid==='original' || item.session?
        'This removes the original from this slide’s history. The full original WebM is kept for other slides.':
        'This permanently deletes the archived take, including its camera and narration.')+' Undo steps that refer to it will also be removed.'
      $('confirmRemove').onclick=async()=>{
        $('removeTake').close()
        $('takeHistory').close()
        const result=removeHistory(take.versions,history,edit,(s,v)=>s===slot && v===item)
        if(result) applyRemoval(result)
      }
      $('removeTake').showModal()
    }
    row.append(info,use,keep,del)
    list.append(row)
  }
  if(!$('takeHistory').open) $('takeHistory').showModal()
}
$('historyClose').onclick=()=>$('takeHistory').close()
$('keepTake').onclick=()=>$('removeTake').close()

const effects=[['none','Cut'],['dissolve','Dissolve'],['wipe','Wipe'],['push','Push']]
function pickJoin(anchor,clip,i) {
  preview.pause()
  const panel=$('joinPicker')
  const pos=anchor.getBoundingClientRect()
  let effect=clip.transition??edit.transition
  const group=$('joinEffects')
  group.replaceChildren()
  const mark=()=>{for(const el of group.children) el.classList.toggle('chosen',el.dataset.effect===effect)}
  for(const [type,name] of effects) {
    const button=create('button','effect',name)
    button.dataset.effect=type
    button.onclick=()=>{effect=type;mark()}
    group.append(button)
  }
  mark()
  $('joinTitle').textContent='Transition · Clip '+(i+1)+' to '+(i+2)
  $('joinTime').value=clip.seconds??edit.seconds
  $('joinTime').oninput=()=>{ $('joinSeconds').textContent=$('joinTime').value+' s' }
  $('joinTime').oninput()
  const apply=play=>{
    panel.close()
    track='video';selectedId=clip.id
    mutate(()=>{clip.transition=effect;clip.seconds=Number($('joinTime').value)})
    if(play) {
      preview.seek(Math.max(clip.start,endOf(clip)-clip.seconds-.25))
      preview.play()
    }
  }
  $('joinApply').onclick=()=>apply(false)
  $('joinPreview').onclick=()=>apply(true)
  $('joinClose').onclick=()=>panel.close()
  panel.showModal()
  panel.style.left=clamp(pos.left+pos.width/2-panel.offsetWidth/2,12,innerWidth-panel.offsetWidth-12)+'px'
  panel.style.top=Math.max(15,pos.top-panel.offsetHeight-8)+'px'
}

function inspector() {
  const panel=$('properties')
  panel.replaceChildren()
  const add=(tag,str)=>panel.append(create(tag,'',str))
  const action=(text,run,id)=>{
    const button=create('button','outline',text)
    button.id=id; button.onclick=run; panel.append(button)
  }
  const range=(name,id,value,max,step,unit,apply,min=0)=>{
    const label=create('label','',name)
    const slider=create('input')
    Object.assign(slider,{type:'range',min,max,step,value,id})
    const out=create('output','',value+unit)
    slider.oninput=()=>{
      beginGesture()
      out.textContent=slider.value+unit
      apply(+slider.value)
      preview.change(edit)
    }
    slider.onchange=finishGesture
    label.append(out,slider);panel.append(label)
  }
  const check=(name,id,value,apply)=>{
    const label=create('label')
    const input=create('input')
    Object.assign(input,{id,type:'checkbox',checked:!!value})
    input.onchange=()=>mutate(()=>apply(input.checked))
    label.append(input,name)
    panel.append(label)
  }
  const choice=(name,id,values,currentValue,apply)=>{
    const label=create('label','',name)
    const input=create('select')
    input.id=id
    for(const [value,text] of values) input.add(new Option(text,value))
    input.value=currentValue
    input.onchange=()=>apply(input.value)
    label.append(input);panel.append(label)
    return input
  }
  const gain=(name,c)=>range(name,'gain',Math.round(100*c.gain),100,1,'%',v=>selected().gain=v/100)
  const separate=()=>action('Detach audio',()=>mutate(()=>{
    const sound=detachAudio(edit,selected())
    track='audio';selectedId=sound.id
  }),'detach')
  const fade=c=>range('Fade in & out','fade',c.fade||0,Math.min(2,Math.floor(c.length*10)/20),.05,' s',v=>selected().fade=v)
  const c=selected()
  if(track==='video') {
    add('h3',c?.slide?'Slide '+c.slide:'Inserted video')
    if(!c) return
    add('p',(c.name?c.name+' · ':'')+fmt(c.start)+' – '+fmt(endOf(c)))
    if(c.jumps) add('p','Merged from '+(c.jumps.length+1)+' sections. Playback skips the cut footage.')
    if(!c.slide) {
      if(c.audio) gain('Video volume',c)
      fade(c)
      if(c.audio) separate()
      add('p','Split this clip and delete a piece to trim the insert.')
    } else {
      action('Rerecord slide',()=>recordAnother(),'rerecord')
      action('Rerecord audio only',()=>recordNarration(tools(),c),'redub')
    }
    action('Record more',()=>recordAnother(true),'recordMore')
    $('recordMore').title='Record across the whole deck and add the recording at the end'
    if(c.slide) {
      action('Take history ('+choices(c).length+')',showHistory,'historyButton')
      if(!layerData(take,c)) add('p','Choose the original deck to record this slide again.')
    }
    choice('Preview added videos','insertLead',[['0','Off'],['3','From 3 s before'],['5','From 5 s before'],['10','From 10 s before']],
      localStorage.insertLead||'0',v=>{localStorage.insertLead=v})
    if(edit.video.length<2) return
    add('h4','Transition')
    const group=create('div','effects')
    for(const [type,name] of effects) {
      const btn=create('button','effect',name)
      btn.dataset.effect=type
      btn.classList.toggle('chosen',(c.transition??edit.transition)===type)
      btn.onclick=()=>mutate(()=>{
        if(scope==='all') {
          edit.transition=type
          for(const shot of edit.video) delete shot.transition
        } else selected().transition=type
      })
      group.append(btn)
    }
    panel.append(group)
    range('Duration','duration',c.seconds??edit.seconds,1.5,.05,' s',v=>{
      if(scope==='all') { edit.seconds=v;for(const shot of edit.video) delete shot.seconds }
      else selected().seconds=v
    },.1)
    choice('Apply to','effectScope',[['all','All joins'],['one','End of this clip']],scope,v=>{scope=v;inspector()})
    action('Preview transition',()=>{
      const from=edit.video.find((shot,i)=>edit.video[i+1] && (scope==='all' || shot===c))
      if(!from) return notify('Choose a clip with another clip after it.')
      preview.seek(Math.max(from.start,endOf(from)-(from.seconds??edit.seconds)-.3))
      preview.play()
    },'testTransition')
  } else if(track==='camera') {
    add('h3','Camera')
    if(!current().clip.slide) return add('p','Select a recorded slide to edit the camera.')
    const layers=layerData(take,current().clip)
    if(!layers) return add('p','The camera is part of this older recording. New recordings preserve the slide behind it.')
    if(!layers.camera.some(e=>e.visible)) return add('p','The camera was off for this recording.')
    choice('Apply to','cameraScope',[['all','Whole recording'],['one','This clip']],scope,v=>{scope=v;inspector()})
    check('Hide camera','hideCamera',cameraTarget().hideCamera ?? edit.hideCamera,v=>{
      cameraTarget().hideCamera=v
      if(scope==='all') for(const shot of edit.video) delete shot.hideCamera
    })
    const pose=current().camera
    if(!pose) return add('p','Choose a point with visible camera footage to change its position.')
    range('Size','cameraSize',Math.round(pose.width*100),52,.5,'%',v=>positionLayer({...pose,width:v/100}),9.5)
    shapePicker(choice('Shape','editShape',shapes,shapeOf(pose),v=>mutate(()=>{
      // Shape changes keep the camera's recorded motion and per-clip size.
      cameraTarget().cameraShape=v
      if(scope==='all') for(const shot of edit.video) delete shot.cameraShape
    })))
    choice('Camera fit','editFit',[['recorded','As recorded'],...fitChoices],
      cameraTarget().cameraFit??edit.cameraFit??'recorded',value=>mutate(()=>{
        if(scope==='all') for(const shot of edit.video) delete shot.cameraFit
        if(value==='recorded' && (scope==='all' || !edit.cameraFit)) delete cameraTarget().cameraFit
        else cameraTarget().cameraFit=value
      }))
    panel.append(borderControls('edit',pose,(key,value)=>{
      beginGesture()
      cameraTarget()[key]=value
      if(scope==='all') for(const shot of edit.video) delete shot[key]
      preview.request()
    },finishGesture))
    action('Restore recorded border',()=>mutate(()=>{
      for(const key of ['borderColor','borderWidth']) {
        delete cameraTarget()[key]
        if(scope==='all') for(const shot of edit.video) delete shot[key]
      }
    }),'resetBorder')
    check('Mirror camera','editMirror',pose.mirror,v=>positionLayer({...pose,mirror:v}))
    action('Restore recorded position',()=>mutate(()=>{
      delete cameraTarget().camera
      delete cameraTarget().cameraShape
      if(scope==='all') for(const shot of edit.video) {delete shot.camera;delete shot.cameraShape}
    }),'resetCamera')
    add('p','Drag the camera in the preview to move it. Drag the corner to resize.')
  } else if(track==='audio') {
    add('h3',c?audioTitle(c):'Audio')
    action('Clean up narration',()=>cleanNarration(tools(),c),'cleanVoice')
    action('Find long pauses',()=>findPauses(tools(),c),'findPauses')
    action('Captions & SRT',()=>openCaptions(tools()),'editCaptions')
    if(c) {
      gain('Clip volume',c)
      fade(c)
      action(c.gain?'Mute this clip':'Unmute this clip',()=>mutate(()=>{
        if(c.gain) {c.previousGain=c.gain;c.gain=0}
        else {c.gain=c.previousGain||1;delete c.previousGain}
      }),'muteClip')
      action('Silence selected range',()=>mutate(()=>{
        if(first==null || last==null || last<=first) throw Error('Set the range start and end first.')
        silence(edit,first,last)
        first=last=null
      }),'silence')
      add('p','Trim, split or delete this audio clip without changing the video.')
      add('hr')
    }
    add('h4','Whole recording')
    check('Mute all narration','mute',edit.mute,v=>edit.mute=v)
    range('Narration volume','volume',Math.round(edit.volume*100),100,1,'%',v=>edit.volume=v/100)
    const sync=edit.voiceSyncMs||0
    const syncLabel=create('label','','Voice sync')
    const describe=ms=>ms?Math.abs(ms)+' ms '+(ms<0?'earlier':'later'):'Original'
    const value=create('output','',describe(sync))
    const slider=create('input')
    Object.assign(slider,{type:'range',min:-500,max:500,step:10,value:sync,id:'voiceSync'})
    slider.setAttribute('aria-label','Voice sync')
    slider.setAttribute('aria-valuetext',describe(sync))
    slider.oninput=()=>{
      value.textContent=describe(+slider.value)
      slider.setAttribute('aria-valuetext',value.textContent)
    }
    const adjust=ms=>{
      const playing=preview.running
      mutate(()=>{edit.voiceSyncMs=clamp(ms,-500,500)})
      if(playing) preview.play()
    }
    slider.onchange=()=>{
      adjust(+slider.value)
      $('voiceSync').focus({preventScroll:true})
    }
    syncLabel.append(value,slider)
    panel.append(syncLabel)
    const row=create('div','syncActions')
    for(const [name,ms] of [['Earlier',sync-50],['Reset',0],['Later',sync+50]]) {
      const button=create('button','outline',name)
      button.disabled=clamp(ms,-500,500)===sync
      button.onclick=()=>adjust(ms)
      row.append(button)
    }
    panel.append(row)
    add('p','Voice late? Choose Earlier. Each click shifts narration by 50 ms in preview and export. Check the edges of cuts.')
  } else {
    add('h3','Overlay')
    if(!c) {
      add('p','Place a transparent logo, image or picture-in-picture video at the playhead.')
      action('Add overlay',()=>$('addOverlay').click(),'firstOverlay')
      return
    }
    choice('Layer','layerChoice',edit.overlays.map(layer=>[layer.id,layer.name]),c.id,v=>{
      const item=edit.overlays.find(x=>x.id===v)
      seek(item.start,false);select('overlays',item.id)
    })
    range('Size','overlaySize',Math.round(c.width*100),Math.min(100,Math.floor(c.aspect*9/16*100)),1,'%',v=>positionLayer({...c,width:v/100}),4)
    range('Opacity','opacity',Math.round(c.opacity*100),100,1,'%',v=>selected().opacity=v/100)
    if(c.audio) gain('Video volume',c)
    fade(c)
    if(c.audio) separate()
    action('Bring to front',()=>mutate(()=>{const chosen=selected(); edit.overlays=edit.overlays.filter(o=>o!==chosen).concat(chosen)}),'front')
    add('p','Drag the overlay in the preview. Drag its timeline clip or trim either end.')
  }
}

function addMedia(insert,append=false) {
  preview.pause()
  during(insert?'Opening video…':'Opening overlay…',async()=>{
    const media=await inspectMedia(take.id,insert)
    if(!media) return
    const id=key()
    mutate(()=>{
      const at=append?preview.length:preview.time
      const item={...media,id,start:at,offset:0,length:media.limit,fade:0}
      first=last=null
      if(insert) {
        ripple(edit,at,at,item)
        preview.time=at
        track='video'
      } else {
        const start=at>=preview.length-.04?0:at
        const length=Math.min(media.type==='image'?5:media.limit,preview.length-start)
        const layer={...item,start,length,x:.06,y:.09,width:.3,opacity:1}
        Object.assign(layer,overlayBox(layer))
        edit.overlays.push(layer)
        preview.time=start
        track='overlays'
      }
      selectedId=id
    })
    const seconds=Number(localStorage.insertLead)
    if(insert && selectedId===id && [3,5,10].includes(seconds)) {
      const clip=selected()
      preview.seek(Math.max(0,clip.start-seconds))
      preview.play(Math.min(clip.start+3,endOf(clip)))
    }
  })
}
$('addOverlay').onclick=()=>addMedia(false)
$('insertVideo').onclick=()=>addMedia(true)
$('appendVideo').onclick=()=>addMedia(true,true)

document.addEventListener('keydown',e=>{
  if($('editor').hidden || document.querySelector('dialog[open]') || e.target.matches('input,select,textarea')) return
  if(e.ctrlKey || e.metaKey) {
    if(['z','y'].includes(e.key.toLowerCase())) { e.preventDefault(); undo(e.shiftKey || e.key.toLowerCase()==='y') }
    return
  }
  const id={ArrowLeft:'back',ArrowRight:'forward',s:'split',m:'merge',i:'in',o:'out',Escape:'clear',Delete:'remove'}[e.key]
  if(id) { e.preventDefault(); $(id).click() }
  if(e.key==='Home') seek(0)
  if(e.key==='End') seek(preview.length)
})
$('export').onclick=()=>{
  preview.pause()
  during('Choose where to save the video…',async()=>{
    await saveQueue
    const controller=new AbortController()
    $('cancelExport').onclick=()=>controller.abort()
    try {
      const file=await exportTake(take,edit,edit.changed,controller.signal,fraction=>{
        $('cancelExport').hidden=fraction==null
        $('message').textContent=fraction==='mp4'?'Converting to MP4…':fraction==null?'Copying original video…':'Exporting video… '+Math.floor(fraction*100)+'%'
      },Number($('exportQuality').value),$('exportMode').value,$('exportMarkers').checked)
      if(file) notify('Exported '+file.video+(file.markers?' and '+file.markers:'')+'.')
    } finally { $('cancelExport').hidden=true }
  })
}
const libraryDate=item=>new Date(item.created).toLocaleString()+'  ·  '+fmt(item.duration)
const confirmDelete=$('deleteRecording')
let deleting=false

function askToDelete(item,row) {
  $('deleteName').textContent=item.name
  $('deleteDate').textContent=libraryDate(item)
  $('deleteError').hidden=true
  $('confirmDelete').onclick=async()=>{
    if(deleting) return
    deleting=$('keepRecording').disabled=$('confirmDelete').disabled=true
    const currentTake=take?.id===item.id
    const editing=!$('editor').hidden
    try {
      await saveQueue
      if(currentTake) preview.close()
      await studio.deleteRecording(item.id)
      if(currentTake) {
        clearEditor()
        if(editing) showStudio()
      }
      row.remove()
      if(!$('list').children.length) $('list').textContent='Record a presentation to see it here.'
      confirmDelete.close()
      $('libraryStatus').textContent='Recording moved to the Recycle Bin.'
    } catch(error) {
      if(currentTake && preview?.closed) {
        preview=new Preview(take,update)
        preview.change(edit)
        if(editing) refresh()
      }
      $('deleteError').hidden=false
      $('deleteError').textContent=error.message.replace(/^Error invoking remote method '[^']+': Error: /,'')
    } finally {
      deleting=$('keepRecording').disabled=$('confirmDelete').disabled=false
    }
  }
  confirmDelete.showModal()
}
confirmDelete.oncancel=e=>{if(deleting) e.preventDefault()}
$('keepRecording').onclick=()=>confirmDelete.close()
$('library').onclick = async () => {
  preview?.pause()
  $('list').replaceChildren()
  $('libraryStatus').textContent='Loading recordings…'
  $('takes').showModal()
  await saveQueue
  try {
    const takes = await studio.recordings()
    $('list').replaceChildren()
    $('libraryStatus').textContent=''
    if (!takes.length) $('list').textContent = 'Record a presentation to see it here.'
    for (const item of takes) {
      const row=create('div','libraryRow')
      const button=create('button','openRecording')
      button.append(create('strong','',item.name),create('small','',libraryDate(item)))
      button.onclick = () => {
        $('takes').close()
        during('Opening recording…', async () => showEditor(await studio.load(item.id)))
      }
      const remove=create('button','square deleteRecording')
      remove.append(lucide.createElement(lucide.icons.Trash2))
      remove.title='Delete entire recording'
      remove.setAttribute('aria-label','Delete recording '+item.name+' '+libraryDate(item))
      remove.onclick=()=>askToDelete(item,row)
      row.append(button,remove)
      $('list').append(row)
    }
  } catch (error) { $('takes').close();problem(error) }
}
$('reveal').onclick = () => studio.reveal()
$('close').onclick = () => $('takes').close()
