import {test} from 'node:test'
import assert from 'node:assert/strict'
import {assignScript} from '../shared/scripts.mjs'
import {newEdit,scene,audioParts,duration,splitTrack} from '../shared/timeline.mjs'
import {slotOf,originalOf,layerData,useVersion,references,appendSession,slideFile} from '../shared/versions.mjs'
import {scheduleHistory,removeHistory,expired} from '../shared/retention.mjs'
import {archiveTimers} from '../desktop/history.cjs'
import {setTimeout as delay} from 'node:timers/promises'

const sample=()=>({duration:10,cuts:[],markers:[{time:0,slide:1},{time:3,slide:2},{time:7,slide:3}],layers:{camera:[]}})
test('an inactive recording expires on disk, but reopening cancels its background timer',async()=>{
  const current=newEdit(sample()),clip=current.video[0],slot=slotOf(clip)
  clip.version='new'
  const data={id:'take-2026-1234abcd',edit:{past:[],future:[],current},
    versions:{[slot]:{items:[{uid:'original',expiresAt:1},{uid:'new'},{uid:'saved',saved:true}]}}}
  const writes=[]
  const timers=archiveTimers(async()=>structuredClone(data),async stored=>writes.push(stored))
  timers.watch('library',data)
  await timers.stop('library',data.id)
  await delay(15)
  assert.equal(writes.length,0)
  timers.watch('library',data)
  await delay(30)
  await timers.stop('library',data.id)
  assert.equal(writes.length,1)
  assert.deepEqual(writes[0].versions[slot].items.map(v=>v.uid),['new','saved'])
})
test('only unused, unbookmarked takes expire after three hours in history',()=>{
  const edit=newEdit(sample()),clip=edit.video[0],slot=slotOf(clip)
  const original=originalOf(edit,clip),old={uid:'old',created:1},saved={uid:'keep',saved:true,expiresAt:2}
  const versions={[slot]:{items:[original,old,saved],counter:2}}
  const now=9e8,deadline=now+10800000
  assert.deepEqual(scheduleHistory(versions,edit,now),{next:deadline,changed:true})
  assert.equal(original.expiresAt,undefined)
  assert.equal(saved.expiresAt,undefined)
  assert.equal(scheduleHistory(versions,edit,now+50).changed,false)
  assert.equal(expired(old,deadline-1),false)
  assert.equal(expired(old,deadline),true)
  const past=structuredClone(edit)
  past.video[0].version='old'
  const result=removeHistory(versions,{past:[past,edit],future:[past]},edit,(_,v)=>expired(v,deadline))
  assert.deepEqual(result.versions[slot].items,[original,saved])
  assert.deepEqual([...result.assets],['old'])
  assert.deepEqual(result.history,{past:[edit],future:[]})
  scheduleHistory(versions,past,deadline)
  assert.equal(old.expiresAt,undefined)
  assert.equal(original.expiresAt,deadline+10800000)
  saved.saved=false
  scheduleHistory(versions,past,deadline+123)
  assert.equal(saved.expiresAt,deadline+123+10800000)
})
test('keep shared session media through other visits and detached narration',()=>{
  const take=sample(),edit=newEdit(take)
  const first=appendSession(take,edit,{...sample(),uid:'session'})
  edit.video=edit.video.filter(v=>v.version!=='session')
  edit.audio=edit.audio.filter(v=>v.version!=='session' || v.slot===first.slot)
  const history={past:[],future:[]}
  const result=removeHistory(take.versions,history,edit,()=>true)
  assert.equal(result.assets.size,0)
  assert.ok(result.versions.session.layers)
  assert.equal(result.versions[first.slot].items.length,1)
  edit.audio=edit.audio.filter(v=>v.version!=='session')
  const last=removeHistory(result.versions,history,edit,()=>true)
  assert.deepEqual([...last.assets],['session'])
  assert.equal(last.versions.session,undefined)
})
test('slide script text is assigned by heading and unmatched sections are skipped',()=>{
  const result=assignScript('Preface\r\n## Slide 2\r\nWelcome\r\n[Slide 1]\r\nSlide 2 explains the result.\r\nSlide 3\r\nSlide 10: End',3)
  assert.deepEqual(result.matches,[{number:1,text:'Slide 2 explains the result.'},{number:2,text:'Welcome'}])
  assert.deepEqual(result.skipped,[3,10])
  assert.throws(()=>assignScript('Slide 1\nA\nSlide 1\nB',1),/twice/)
  assert.throws(()=>assignScript('One\n\nTwo',3),/paragraph/)
  assert.equal(assignScript('One\n\nTwo',2).matches[1].text,'Two')
})
test('a shorter retake shifts subsequent slides, preserves overlay timing and restores narration',()=>{
  const take=sample(), edit=newEdit(take), c=edit.video[1]
  edit.overlays.push({type:'image',start:3,length:2},{type:'image',start:8,length:1})
  const original=originalOf(edit,c), retake={uid:'new',duration:2,layers:{camera:[]}}
  const slot=slotOf(c)
  take.versions={[slot]:{items:[original,retake]}}
  const changed=useVersion(edit,c,retake)
  assert.equal(duration(edit),8)
  assert.equal(layerData(take,changed),retake.layers)
  assert.deepEqual(edit.overlays.map(o=>o.start),[3,6])
  assert.equal(edit.video[2].start,5)
  assert.equal(edit.audio[1].file,'new.webm')
  edit.mute=true
  assert.equal(audioParts(edit).length,0)
  useVersion(edit,edit.video[1],original)
  assert.deepEqual(edit.video.map(v=>v.start),[0,3,7])
  assert.deepEqual(edit.audio.map(a=>[a.offset,a.length]),[[0,3],[3,4],[7,3]])
  assert(!references(edit,slot,'new'))
})
test('a split take stays protected while any part still needs the source',()=>{
  const edit=newEdit(sample())
  const c=useVersion(edit,edit.video[0],{uid:'second',duration:4},true)
  assert.equal(c.start,10)
  assert.equal(duration(edit),14)
  splitTrack(edit.video,12)
  edit.video.splice(3,1)
  edit.audio=[]
  assert(references(edit,slotOf(c),'second'))
})
test('rerecording one appended visit leaves other visits and shared audio offsets intact',()=>{
  const take=sample(), edit=newEdit(take), session={...sample(),uid:'session'}
  session.markers[2].slide=1
  session.layers.media={1:[{file:'video.webm'}]}
  appendSession(take,edit,session)
  const [first,middle,last]=edit.video.slice(-3)
  assert.deepEqual([first,middle,last].map(slideFile),['session-1.png','session-2.png','session-1.png'])
  assert.equal(last.mediaStart,7)
  assert.notEqual(first.slot,last.slot)
  const group=take.versions[last.slot]
  const replacement={uid:'retake',duration:1,layers:{camera:[]}}
  group.items.push(replacement)
  const changed=useVersion(edit,last,replacement)
  assert.equal(slideFile(changed),'retake.png')
  assert(!references(edit,last.slot,session.uid))
  assert(references(edit,first.slot,session.uid))
  const restored=useVersion(edit,changed,group.items[0])
  assert.equal(slideFile(restored),'session-1.png')
  assert.equal(layerData(take,restored),session.layers)
  assert.equal(restored.mediaStart,7)
  assert.deepEqual(edit.audio.slice(-3).map(c=>[c.start,c.offset,c.length]),[[10,0,3],[13,3,4],[17,7,3]])
})
test('the join between two imported clips has its own transition',()=>{
  const take=sample(),edit=newEdit(take)
  edit.video=[{start:0,length:3,offset:0,file:'one.webm',transition:'wipe'},{start:3,length:1,offset:2,file:'two.webm'}]
  const s=scene(edit,take,2.8)
  assert(Math.abs(s.mix-.5)<.001)
  assert.equal(s.effect,'wipe')
  assert.equal(s.next.file,'two.webm')
  assert.equal(scene(edit,take,3).mix,0)
})
