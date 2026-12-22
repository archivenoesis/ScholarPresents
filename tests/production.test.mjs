import {test} from 'node:test'
import assert from 'node:assert/strict'
import {assignScript} from '../shared/scripts.mjs'
import {newEdit,scene,audioParts,duration,splitTrack} from '../shared/timeline.mjs'
import {slotOf,originalOf,layerData,useVersion,references,appendSession,slideFile} from '../shared/versions.mjs'

const sample=()=>({duration:10,cuts:[],markers:[{time:0,slide:1},{time:3,slide:2},{time:7,slide:3}],layers:{camera:[]}})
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
