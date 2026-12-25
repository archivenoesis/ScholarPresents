import test from 'node:test'
import assert from 'node:assert/strict'
import {newEdit,prepareSlideTracks,visitMarkers,mergeTrack,audioParts,duration} from '../shared/timeline.mjs'
import {visibleItems,stepImage,recordedItems} from '../shared/slide-steps.mjs'
import {slideFile} from '../shared/versions.mjs'
import {soundPlan} from '../shared/export-plan.mjs'

const groups=[[1,2,3],[4,5,6],[7,8]].map(g=>g.map((page,i)=>({page,at:i,fade:.25})))
const recording={layers:{camera:[]},cuts:[],duration:9,markers:[0,2,3,5,6,7,8].map((time,i)=>({time,slide:i+1}))}

test('on-click images wait indefinitely, fade only on command and follow the source clock on each visit',()=>{
  const media=['a','b','c'].map((name,i)=>({...stepImage(name,i,.2),manual:true}))
  media.push({type:'image',file:'overlay'})
  const playback={steps:[
    {time:0,frame:0,fade:0},{time:4,frame:1,fade:.2},{time:5,frame:2,fade:0},
    {time:6,frame:1,fade:0},{time:8,frame:0,fade:0},{time:9,frame:2,fade:0}
  ]}
  const at=(t,start=0)=>recordedItems({media,mediaStart:start},t,playback)
  assert.equal(at(3.9)[0].file,'a')
  assert.deepEqual(at(4.1).map(i=>i.file),['a','b','overlay'])
  assert(Math.abs(at(4.1)[1].alpha-.5)<.00001)
  assert.equal(at(5)[0].file,'c')
  assert.equal(at(6)[0].file,'b')
  assert.equal(at(7.9,7)[0].file,'a')
  assert.equal(at(8.1,8)[0].file,'a')
  assert.equal(at(12,8)[0].file,'c')
})

test('a recording made before step detection keeps every image and its actual cue time',()=>{
  const edit=newEdit(recording,[],groups)
  assert.deepEqual(edit.video.map(c=>c.slide),[1,2,3])
  assert.deepEqual(edit.audio.map(c=>[c.offset,c.start,c.length]),[[0,0,5],[5,5,3],[8,8,1]])
  assert.deepEqual(visitMarkers(edit),[{slide:1,time:0},{slide:2,time:5},{slide:3,time:8}])
  assert.equal(duration(edit),recording.duration)
  assert.equal(slideFile(edit.video[2]),'slide-7.png')
  const next=edit.video[1]
  assert.equal(visibleItems(next.media,7.2-next.mediaStart)[0].file,'slide-6.png')
  assert.equal(visibleItems(edit.video[0].media,1.9)[0].file,'slide-1.png')
  assert.equal(visibleItems(edit.video[0].media,2)[0].file,'slide-2.png')
  assert(soundPlan(edit,recording).copy)
  const saved=structuredClone(edit)
  prepareSlideTracks(saved,recording,groups)
  assert.deepEqual(saved,edit)
})

test('new visits stay independent, and a step fade sits below ordinary media',()=>{
  const items=[stepImage('a',0),stepImage('b',1,.5),{type:'image',file:'overlay'}]
  const take={...recording,layers:{groupedSlides:true,media:{1:items}},markers:[{slide:1,time:0},{slide:2,time:4},{slide:1,time:6}]}
  const edit=newEdit(take,[],groups)
  assert.equal(edit.video.length,3)
  assert.equal(edit.audio.length,3)
  assert.equal(edit.video[2].mediaStart,6)
  assert.deepEqual(visibleItems(items,1.25).map(i=>[i.file,i.alpha??1]),[['a',1],['b',.5],['overlay',1]])
  assert.deepEqual(visibleItems(items,8).map(i=>i.file),['b','overlay'])
  edit.audio[1].gain=0
  assert.deepEqual(audioParts(edit).map(c=>c.start),[0,6])
})

test('previously saved narration can be edited by slide without splitting detached sound or resetting later merges',()=>{
  const edit=newEdit(recording,[],groups)
  delete edit.slideAudio
  const external={id:'music',file:'external.webm',start:0,offset:0,length:9,gain:.5,fade:0}
  const fade={id:'fade',start:0,offset:0,length:9,gain:.5,fade:.2}
  edit.audio=[{id:'voice',start:0,offset:0,length:9,gain:.7,fade:0},external,fade]
  prepareSlideTracks(edit,recording,groups)
  assert.equal(edit.audio.length,5)
  assert.deepEqual(edit.audio.slice(0,3).map(c=>c.gain),[.7,.7,.7])
  assert.deepEqual(edit.audio.slice(-2),[external,fade])
  mergeTrack(edit.audio,'voice',5,null,'audio')
  prepareSlideTracks(edit,recording,groups)
  assert.equal(edit.audio[0].length,8)
})
