import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { newEdit, duration, ripple, cameraAt, sourceTime } from '../shared/timeline.mjs'
import { videoRanges } from '../shared/export-plan.mjs'
import { captionsFor, srt, pauses, shorten, replaceNarration } from '../shared/speech.mjs'
import { duplicateTake, useVersion, activeTake, originalOf } from '../shared/versions.mjs'
import { removeHistory, scheduleHistory } from '../shared/retention.mjs'
import { detectPicture, fillHeight, pictureRatio } from '../shared/camera-fit.mjs'
import { cameraBorder } from '../shared/model.mjs'
import { storageReport } from '../desktop/storage.cjs'
import { captionModel, modelFile } from '../desktop/caption-model.cjs'

const take={cuts:[],duration:12,markers:[{slide:1,time:0},{slide:2,time:4},{slide:3,time:8}],
  layers:{camera:[{time:0,x:.3,y:.4,width:.2,visible:true,shape:'circle'}]}}

test('a microphone retake replaces only the selected slide narration, even across trims',()=>{
  const edit=newEdit(take),video=structuredClone(edit.video)
  const detached={file:'detached.mp4',start:2,offset:0,length:8,gain:1}
  edit.audio=[{id:'voice',start:0,offset:1,length:12,gain:.5},detached]
  replaceNarration(edit,edit.video[1],'mic.webm')
  assert.deepEqual(edit.video,video)
  assert(edit.audio.includes(detached))
  assert.deepEqual(edit.audio.filter(c=>c!==detached).map(c=>[c.file,c.start,c.length,c.offset,c.gain]),
    [[undefined,0,4,1,.5],['mic.webm',4,4,0,1],[undefined,8,4,9,.5]])
})

test('pause shortening keeps one slide, trims the matching sound and moves later captions',()=>{
  const edit=newEdit(take)
  edit.captions=[{start:6,end:7,text:'Later'}]
  const levels={rate:10,peaks:new Uint8Array(120).fill(5)}
  levels.peaks.fill(0,10,30)
  const gaps=pauses(edit,null,()=>levels,1,1)
  assert.equal(gaps.length,1)
  shorten(edit,gaps)
  assert.equal(edit.video.length,3)
  assert.equal(duration(edit),10.3)
  assert(Math.abs(sourceTime(edit.video[0],1.5)-3.2)<.0001)
  assert.equal(edit.captions[0].start,4.3)
  assert.equal(edit.audio.length,4)
  assert.equal(edit.audio[1].offset,2.85)
})

test('pause review excludes muted narration, overlapping sound and other selected clips',()=>{
  const edit=newEdit(take)
  const data={rate:10,peaks:new Uint8Array(120)}
  edit.audio[0].gain=0
  edit.audio.push({file:'sound.webm',offset:0,start:5,length:2,gain:1})
  assert.deepEqual(pauses(edit,null,()=>data,1,0).map(g=>g.slide),[3])
  assert.deepEqual(pauses(edit,edit.audio[1].id,()=>data,1,0),[])
  assert.equal(pauses(edit,null,()=>null,1,0),null)
})

test('SRT keeps Unicode, hours and milliseconds, and timeline edits split or drop cues',()=>{
  const rows=captionsFor([{start:3601.059,end:3604.001,text:'  大家好  '}],4000)
  assert.equal(srt(rows),'1\r\n01:00:01,059 --> 01:00:04,001\r\n大家好\r\n')
  assert.throws(()=>captionsFor([{start:2,end:1,text:'hello'}],12))
  assert.throws(()=>captionsFor([{start:'',end:1,text:'hello'}],12))
  const edit=newEdit(take)
  edit.captions=[{start:1,end:4,text:'Hi'},{start:5,end:6,text:'Skip'}]
  ripple(edit,5,6)
  ripple(edit,2,2,{file:'cutaway.webm',length:3,offset:0})
  assert.deepEqual(edit.captions,[{start:1,end:2,text:'Hi'},{start:5,end:7,text:'Hi'}])
})

test('a duplicate preserves clip edits and protects its source after switching away',()=>{
  const edit=newEdit(take),first=edit.video[0]
  const group={items:[originalOf(edit,first)],counter:1}
  const version={uid:crypto.randomUUID(),duration:4,layers:take.layers}
  group.items.push(version)
  useVersion(edit,first,version)
  edit.video[0].borderColor='#121212'
  const copy=duplicateTake(edit,edit.video[0],group)
  edit.video[0].borderColor='#000000'
  useVersion(edit,edit.video[0],group.items[0])
  const groups={[first.id]:group}
  scheduleHistory(groups,edit)
  assert.equal(version.expiresAt,undefined)
  assert.equal(removeHistory(groups,{past:[],future:[]},edit,(_,i)=>i===version),null)
  useVersion(edit,edit.video[0],copy)
  assert.equal(activeTake(edit.video[0]),copy.uid)
  assert.equal(edit.video[0].version,version.uid)
  assert.equal(edit.video[0].borderColor,'#121212')
  assert.equal(edit.audio[0].file,version.uid+'.webm')
})

test('legacy borders retain their appearance and styling overrides force rendering, including zero weight',()=>{
  const edit=newEdit(take),first=edit.video[0]
  assert.equal(cameraAt(take,edit,first,1).borderWidth,3.5)
  assert.deepEqual(cameraBorder(28,'invalid'),{borderWidth:18,borderColor:'#ffffff'})
  assert([...videoRanges(edit,take)].every(c=>c.copy))
  for(const change of [{borderWidth:0},{borderColor:'#006699'},{cameraFit:'portrait'}]) {
    edit.video[0]={...first,...change}
    assert.deepEqual([...videoRanges(edit,take)].map(c=>c.copy),[false,true,true])
  }
  edit.borderColor='#123456'
  assert.equal(cameraAt(take,edit,edit.video[0],1).borderColor,edit.borderColor)
  assert.equal(cameraAt(take,edit,edit.video[0],1).pictureRatio,9/16)
})

test('portrait fit ignores a blackout or one dark edge and preserves native portrait proportions',()=>{
  const w=160,h=90,data=new Uint8Array(w*h*4)
  assert.equal(detectPicture(data,w,h,16/9),null)
  function paint(from,to) {
    for(let x=from;x<to;x++) for(let y=0;y<h;y++) data[(y*w+x)*4]=235
  }
  paint(55,105)
  const ratio=detectPicture(data,w,h,16/9)
  assert(ratio>.49 && ratio<9/16)
  assert(fillHeight(120,120,ratio)>210)
  paint(0,55)
  assert.equal(detectPicture(data,w,h,16/9),4/3)
  assert.equal(pictureRatio('auto',undefined,9/16),9/16)
  assert.equal(pictureRatio('portrait',undefined,9/20),9/20)
  assert.equal(fillHeight(120,120,4/3),120)
})

test('storage counts shared assets once and the model checker rejects unknown and incomplete files',async t=>{
  const root=await mkdtemp(path.join(os.tmpdir(),'scholar-usage-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const id='take-2026T0000_abcdef12',uid=crypto.randomUUID()
  const assets=path.join(root,id+'.assets')
  await mkdir(assets)
  await mkdir(path.join(root,'slide-media'))
  await writeFile(path.join(root,'slide-media','a.mp4'),'test')
  await writeFile(path.join(assets,uid+'.webm'),'abc')
  await writeFile(path.join(root,id+'.webm'),'audio')
  const data={edit:{current:{}},versions:{a:{items:[{uid}]},b:{items:[{uid}]}}}
  await writeFile(path.join(root,id+'.scholar.json'),JSON.stringify(data))
  const result=await storageReport(root)
  assert.equal(result.unused,1)
  assert.equal(result.sizes.recordings,5)
  assert.equal(result.sizes.media,4)
  assert.equal(result.sizes.history,3)
  assert.equal(modelFile(root,'../other'),null)
  assert.equal(await captionModel(root,false),false)
})
