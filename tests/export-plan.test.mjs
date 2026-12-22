import {test} from 'node:test'
import assert from 'node:assert/strict'
import {newEdit,ripple,scene,splitTrack,mergeTrack} from '../shared/timeline.mjs'
import {frameEnd,soundPlan,videoRanges} from '../shared/export-plan.mjs'

const sample=()=>({duration:8,cuts:[],markers:[{slide:1,time:0},{slide:2,time:4}],
  layers:{camera:[{time:0,visible:false},{time:.3,visible:true,x:.1,y:.1,width:.2}]}})

test('a single merged video still starts a new source range at each cut',()=>{
  const take=sample(),edit=newEdit(take)
  ripple(edit,1,2)
  const c=mergeTrack(edit.video,edit.video[1].id,1)
  edit.transition='wipe'
  edit.seconds=.5
  edit.overlays.push({type:'image',start:.75,length:.5})
  assert.deepEqual([...videoRanges(edit,take)].filter(r=>r.clip===c).map(r=>[r.from,r.to,r.offset,r.copy]),[
    [0,.75,0,true],[.75,1,.75,false],[1,1.25,2,false],[1.25,2.5,2.25,true],[2.5,3,3.5,false]
  ])
  assert(!soundPlan(edit,take).copy)
  assert.deepEqual(soundPlan(edit,take).parts.map(c=>[c.start,c.offset,c.length]),[[0,0,1],[1,2,6]])
})

test('only overlay and transition intervals need fresh pictures on an unchanged slide',()=>{
  const take=sample(),edit=newEdit(take)
  edit.video[0].transition='wipe'
  edit.video[0].seconds=.5
  edit.overlays.push({type:'image',start:1,length:.75},{type:'video',start:1.5,length:.5})
  const ranges=[...videoRanges(edit,take)]
  assert.deepEqual(ranges.map(r=>[r.from,r.to,r.copy,r.still]),[
    [0,1,true,true],[1,1.5,false,true],[1.5,1.75,false,false],[1.75,2,false,false],
    [2,3.5,true,true],[3.5,4,false,false],[4,8,true,true]
  ])
})

test('copying respects cuts, retake sources, camera overrides, legacy media and imports',()=>{
  const take=sample(),edit=newEdit(take)
  ripple(edit,.5,1.75)
  const ranges=()=>[...videoRanges(edit,take)]
  assert.deepEqual(ranges().map(r=>[r.from,r.to,r.offset]),[[0,.5,0],[.5,2.75,1.75],[2.75,6.75,4]])
  const clip=edit.video[1]
  clip.version='retake'
  take.versions={[clip.id]:{items:[{uid:'retake',layers:take.layers}]}}
  assert.equal(ranges()[1].file,'retake.webm')
  assert(ranges()[1].copy)
  clip.camera={x:.5,y:.5,width:.25}
  assert(!ranges()[1].copy)
  edit.hideCamera=true
  assert(!ranges().some(r=>r.copy))
  edit.hideCamera=false
  edit.video[0].file='import.mp4'
  assert(!ranges()[0].copy)
  delete take.layers
  assert(!ranges()[2].copy)
})

test('held frames end at camera changes, animation ticks, and exact range boundaries',()=>{
  const take=sample(),edit=newEdit(take)
  const end=(t,next)=>frameEnd(t,[...videoRanges(edit,take)][0],scene(edit,take,t),take,24,next)
  assert.equal(end(0),.3)
  assert.equal(end(.3,.32),.3+1/24)
  assert.equal(end(.3,.39),.3+3/24)
  assert.equal(end(3.99),4)
  edit.video[0].media=[{type:'video'}]
  assert.equal(end(0),1/24)
  edit.video[0].media=[]
  edit.overlays=[{type:'image',fade:.2,start:0,length:1}]
  assert.equal(end(0),1/24)
})

test('untouched Opus survives a visual edit or split but audio edits require mixing',()=>{
  const take=sample(),edit=newEdit(take)
  splitTrack(edit.audio,2)
  edit.camera={x:.2,y:.4,width:.2}
  assert(soundPlan(edit,take).copy)
  assert.equal(soundPlan(edit,take).parts.length,1)
  assert.equal(edit.audio[0].length,2)
  for(const patch of [{mute:true},{voiceSyncMs:-100},{voiceSyncMs:50},{volume:.3}]) {
    assert(!soundPlan({...edit,...patch},take).copy)
  }
  edit.audio[0].fade=.2
  assert(!soundPlan(edit,take).copy)
  edit.audio[0].fade=0
  edit.audio.push({file:'music.webm',start:.5,length:3,gain:1,offset:0})
  assert(!soundPlan(edit,take).copy)
  ripple(edit,1,2)
  assert(!soundPlan(edit,take).copy)
})

test('shape-only edits preserve camera motion, size and the scope of the edit',()=>{
  const take=sample(),edit=newEdit(take)
  take.layers.camera.push({time:2,visible:true,x:.6,y:.4,width:.15,shape:'circle'})
  edit.video[0].cameraShape='hexagon'
  const early=scene(edit,take,1).camera,late=scene(edit,take,3).camera
  assert.deepEqual([early.shape,early.x,early.width],['hexagon',.1,.2])
  assert.deepEqual([late.shape,late.x,late.width],['hexagon',.6,.15])
  assert.equal(scene(edit,take,5).camera.shape,'circle')
  assert.deepEqual([...videoRanges(edit,take)].map(r=>r.copy),[false,true])
  edit.cameraShape='diamond'
  assert.equal(scene(edit,take,5).camera.shape,'diamond')
  assert(![...videoRanges(edit,take)].some(r=>r.copy))
})
