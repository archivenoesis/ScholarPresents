import test from 'node:test'
import assert from 'node:assert/strict'
import { newEdit, ripple, duration, key, visitMarkers, scene, trim, splitTrack, mergeTrack, laneRows,
  detachAudio, audioParts, overlayBox, fadeAt, silence, sourceSpans, mediaAt } from '../shared/timeline.mjs'
import { originalOf, useVersion } from '../shared/versions.mjs'

test('merge reverses a split from either side on each editable track',()=>{
  for(const data of [{slide:3,version:'v',slot:'keep'},{file:'voice.webm',gain:.7},
      {type:'image',file:'image.png',opacity:.8}]) {
    for(const side of [0,1]) {
      const original={id:'origin',start:1,length:6,offset:2,...data}
      const list=[{...original}]
      splitTrack(list,3)
      assert.equal(mergeTrack(list,list[side].id,3).id,'origin')
      assert.deepEqual(list,[original])
    }
  }
})
test('merge uses the nearest split and never fills a cut, loses edits or removes a distinct history',()=>{
  const list=[{id:'one',slide:1,start:0,length:6,offset:0}]
  splitTrack(list,2)
  splitTrack(list,4)
  mergeTrack(list,list[1].id,3.9)
  assert.deepEqual(list.map(c=>c.length),[2,4])
  const right=list[1]
  assert.throws(()=>mergeTrack(list,'one',2,{[right.id]:{items:[]}}),/Merge needs/)
  for(const change of [{start:2.5},{offset:1},{slide:2},{hideCamera:true},{cameraShape:'oval'}]) {
    const parts=[list[0],{...right,...change}]
    assert.throws(()=>mergeTrack(parts,'one',2),/Merge needs/)
    assert.equal(parts.length,2)
  }
  for(const track of ['audio','overlays']) {
    const parts=[{id:'one',start:0,offset:0,length:1,file:'clip.webm'},
      {id:'two',start:1,offset:2,length:1,file:'clip.webm'}]
    assert.throws(()=>mergeTrack(parts,'one',1,null,track),/continuous/)
  }
})

const take={duration:10,cuts:[],markers:[{slide:1,time:0},{slide:2,time:4},{slide:1,time:6}],
  layers:{camera:[
    {time:0,visible:true,x:.7,y:.5,width:.2,circle:true,mirror:false},
    {time:2,visible:false},
    {time:5,visible:true,x:.1,y:.1,width:.2,circle:false,mirror:true}
  ]}}
const insert=()=>({id:key(),name:'demo.mp4',file:'asset.mp4',offset:0,length:2,limit:2,audio:true,gain:.6,fade:0})

test('merging a middle cut keeps camera, slide playback and narration on the retained footage',()=>{
  const edit=newEdit(take)
  const item={file:'demo.webm',type:'video',limit:10}
  edit.video[0].media=[item]
  ripple(edit,1,2.5)
  const audio=structuredClone(edit.audio)
  const c=mergeTrack(edit.video,edit.video[1].id,1)
  assert.equal(edit.video.length,3)
  assert.equal(duration(edit),8.5)
  assert.equal(c.length,2.5)
  assert.deepEqual(edit.audio,audio)
  assert(scene(edit,take,.99).camera)
  const at=scene(edit,take,1)
  assert.equal(at.source,2.5)
  assert.equal(at.camera,null)
  assert.equal(mediaAt(item,c,at.source).time,2.5)
  assert.equal(visitMarkers(edit)[1].time,2.5)
  const original=originalOf(edit,c)
  const retake=useVersion(edit,c,{uid:'new',duration:3})
  assert(!retake.jumps)
  useVersion(edit,retake,original)
  assert.equal(scene(edit,take,1).source,2.5)
  assert.equal(edit.audio[1].offset,2.5)
})

test('multiple merged cuts survive saving, splitting at and around a join, and further trims',()=>{
  const edit=newEdit(take)
  ripple(edit,2,3)
  ripple(edit,.5,1)
  mergeTrack(edit.video,edit.video[2].id,1.5)
  mergeTrack(edit.video,edit.video[0].id,.5)
  const original=JSON.parse(JSON.stringify(edit.video[0]))
  assert.deepEqual(sourceSpans(original).map(c=>[c.start,c.offset,c.length]),[[0,0,.5],[.5,1,1],[1.5,3,1]])
  for(const t of [.25,.5,1,1.5,2]) {
    const list=[structuredClone(original)]
    splitTrack(list,t)
    assert.deepEqual(mergeTrack(list,list[1].id,t),original)
  }
  ripple(edit,.25,1.75)
  assert.equal(scene(edit,take,.25).source,3.25)
  mergeTrack(edit.video,edit.video[0].id,.25)
  ripple(edit,0,.5)
  assert.equal(scene(edit,take,0).source,3.5)
  assert(!edit.video[0].jumps)
})

test('merging an inserted video skips removed sound even after detaching',()=>{
  const edit=newEdit(take)
  ripple(edit,4,4,insert())
  ripple(edit,4.5,5.5)
  const c=mergeTrack(edit.video,edit.video[1].id,4.5)
  assert.equal(scene(edit,take,4.5).source,1.5)
  const audio=()=>audioParts(edit).filter(a=>a.file).map(a=>[a.start,a.offset,a.length])
  const kept=[[4,0,.5],[4.5,1.5,.5]]
  assert.deepEqual(audio(),kept)
  c.fade=.2
  assert.equal(fadeAt(audioParts(edit).filter(a=>a.file)[1],4.5),1)
  detachAudio(edit,c)
  assert.deepEqual(audio(),kept)
})

test('inserting a video pauses all original sources and remaps later markers',()=>{
  const edit=newEdit(take)
  edit.overlays.push({start:1,length:7,id:key(),offset:0})
  ripple(edit,3,3,insert())
  assert.equal(duration(edit),12)
  assert.deepEqual(edit.audio.map(c=>[c.start,c.length,c.offset]),[[0,3,0],[5,1,3],[6,2,4],[8,4,6]])
  assert.deepEqual(edit.overlays.map(c=>[c.start,c.length,c.offset]),[[1,2,0],[5,5,2]])
  assert.equal(scene(edit,take,3).clip.name,'demo.mp4')
  assert.equal(scene(edit,take,5).source,3)
  assert.deepEqual(visitMarkers(edit).map(m=>m.time),[0,5,6,8])
  ripple(edit,3,5)
  assert.deepEqual(visitMarkers(edit),take.markers)
  assert.equal(duration(edit),10)
})

test('a ripple cut inside an insert trims only the removed interval',()=>{
  const edit=newEdit(take)
  ripple(edit,4,4,insert())
  ripple(edit,4.25,5.75)
  assert.equal(duration(edit),10.5)
  assert.equal(scene(edit,take,4.25).source,1.75)
  assert.equal(scene(edit,take,4.5).source,4)
  assert.throws(()=>ripple(edit,0,10.5))
})

test('camera follows recorded visibility and the correct source after trims',()=>{
  const edit=newEdit(take)
  edit.camera={x:1,y:-2,width:.4,circle:true,mirror:true}
  assert.equal(scene(edit,take,0).camera.x,.6)
  assert.equal(scene(edit,take,2).camera,null)
  ripple(edit,1,5)
  assert.equal(scene(edit,take,1).camera.mirror,true)
  edit.video[1].hideCamera=true
  assert.equal(scene(edit,take,1).camera,null)
})

test('audio edits operate on source offsets independent of video',()=>{
  const edit=newEdit(take)
  assert.deepEqual(edit.audio.map(c=>[c.start,c.length]),[[0,4],[4,2],[6,4]])
  splitTrack(edit.audio,2)
  trim(edit.audio[1],'left',1,10)
  assert.equal(edit.audio[1].offset,3)
  assert.equal(edit.audio[1].start,3)
  trim(edit.audio[1],'right',-.25,10)
  trim(edit.audio[1],'move',2,10)
  assert.equal(edit.audio[1].start,5)
  assert.equal(edit.audio[1].length,.75)
  assert.equal(duration(edit),10)
  assert.deepEqual(visitMarkers(edit),take.markers)
})

test('detaching an insert preserves one audible source when narration is muted',()=>{
  const edit=newEdit(take)
  ripple(edit,4,4,insert())
  edit.mute=true
  const c=edit.video[1]
  assert.equal(audioParts(edit).length,1)
  const track=detachAudio(edit,c)
  assert.equal(c.audio,false)
  assert.equal(audioParts(edit).length,1)
  assert.equal(audioParts(edit)[0].volume,.6)
  track.fade=.4
  assert(Math.abs(fadeAt(track,4.2)-.5)<1e-6)
  assert.equal(fadeAt(track,5),1)
  assert.equal(fadeAt(track,6),0)
  assert.throws(()=>detachAudio(edit,c))
})

test('transitions stay within the outgoing clip and legacy cuts reopen',()=>{
  const edit=newEdit(take)
  edit.transition='dissolve'
  edit.seconds=1
  assert.equal(scene(edit,take,3).mix,0)
  assert.equal(scene(edit,take,3.5).mix,.5)
  assert.equal(scene(edit,take,4).clip.slide,2)
  const old={...take,layers:undefined,cuts:[[4,6]]}
  const timeline=newEdit(old)
  assert.equal(duration(timeline),8)
  assert.equal(scene(timeline,old,1).camera,null)
  assert.deepEqual(visitMarkers(timeline),[{slide:1,time:0}])
})

test('overlay dimensions and lanes remain valid for portrait and landscape clips',()=>{
  for (const aspect of [.3,1,16/9,3]) {
    const box=overlayBox({aspect,x:.95,y:-1,width:1})
    assert(box.y===0 && box.x>=0 && box.x+box.width<=1 && box.height<=1)
    assert(Math.abs(box.width*16/(box.height*9)-aspect)<1e-6)
  }
  const {count,rows}=laneRows([{id:'a',start:0,length:2},{id:'b',start:1,length:4},{id:'c',start:2,length:1}])
  assert.equal(count,2)
  assert.equal(rows.get('a'),rows.get('c'))
})

test('silencing an interval preserves picture timing and splits overlapping audio',()=>{
  const edit=newEdit(take)
  edit.audio.push({...insert(),start:1})
  silence(edit,1.25,2)
  assert.equal(edit.audio.filter(c=>!c.gain).length,2)
  assert.equal(audioParts(edit).length,6)
  assert.equal(duration(edit),10)
  assert.deepEqual(visitMarkers(edit),take.markers)
})

test('voice sync advances and delays speech without modifying source clips or shifting inserted audio',()=>{
  const edit=newEdit(take)
  const added={...insert(),start:2}
  edit.audio.push(added)
  const original=structuredClone(edit.audio)
  edit.voiceSyncMs=-150
  let [speech,,,external]=audioParts(edit)
  assert.equal(speech.offset,.15)
  assert.equal(speech.start,0)
  assert.equal(speech.length,4)
  assert(Math.abs(audioParts(edit)[2].length-3.85)<.00001)
  assert.equal(external.start,2)
  assert.equal(external.offset,0)
  edit.voiceSyncMs=150
  ;[speech]=audioParts(edit)
  assert.equal(speech.start,.15)
  assert.equal(speech.offset,0)
  assert.equal(speech.length,3.85)
  edit.voiceSyncMs=0
  assert.deepEqual(edit.audio,original)
  assert.equal(audioParts(edit)[0].length,4)
  assert.equal(duration(edit),10)
})

test('continuous splits stay gapless and voice timing respects silent ranges and retake boundaries',()=>{
  const edit=newEdit(take)
  splitTrack(edit.audio,2)
  silence(edit,4,5)
  edit.audio.push({file:'later.webm',narration:true,id:key(),start:10,offset:0,length:2,gain:1})
  edit.voiceSyncMs=-100
  const [first,second,third,,retake]=audioParts(edit)
  assert.equal(first.length,2)
  assert.equal(second.offset,2.1)
  assert.equal(second.offset+second.length,4)
  assert.equal(third.offset,5.1)
  assert.equal(retake.offset,.1)
  assert.equal(retake.start,10)
  edit.voiceSyncMs=100
  const delayed=audioParts(edit)
  assert.equal(delayed[0].start+delayed[0].length,delayed[1].start)
  assert.equal(delayed[2].start,5.1)
  assert.equal(delayed[4].start,10.1)
})
