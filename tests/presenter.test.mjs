import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import path from 'node:path'
import recordings from '../desktop/recordings.cjs'
import { mediaAt } from '../shared/timeline.mjs'

const id='take-20261221T044512011_a21c4f23'
const item={file:'clip.webm',manual:true,limit:5}
const cues={[item.file]:[
  {time:0,position:0,playing:false},
  {time:2,position:0,playing:true},
  {time:4,position:2,playing:false},
  {time:6,position:2,playing:true},
  {time:11,position:0,playing:true},
  {time:15,position:0,playing:false}
]}

test('manual start, pause, resume, end and replay follow the recording clock',()=>{
  const sample=t=>mediaAt(item,{mediaStart:0},t,cues)
  assert.deepEqual(sample(1),{time:0,still:true})
  assert.deepEqual(sample(3),{time:1,still:false})
  assert.deepEqual(sample(5),{time:2,still:true})
  assert.deepEqual(sample(7),{time:3,still:false})
  assert.deepEqual(sample(10),{time:4.999,still:true})
  assert.deepEqual(sample(11.5),{time:.5,still:false})
})
test('new visits do not inherit a previous play and older automatic clips still play',()=>{
  assert.deepEqual(mediaAt(item,{mediaStart:14},14.1,cues),{time:0,still:true})
  assert.deepEqual(mediaAt(item,{mediaStart:15},16,cues),{time:0,still:true})
  assert.deepEqual(mediaAt({...item,manual:false},{mediaStart:10},12),{time:2,still:false})
})
test('recycling rejects path components and unexpected files',async()=>{
  for(const name of ['../'+id,id+'.webm',id+'/foo','C:/'+id,'',undefined]){
    await assert.rejects(recordings.recycleRecording('test-results',name,()=>assert.fail()),/Invalid recording/)
  }
  await fs.mkdir('test-results',{recursive:true})
  const dir=await fs.mkdtemp(path.resolve('test-results','recycle-'))
  for(const ext of ['.scholar.json','.assets','.webm']) await fs.writeFile(path.join(dir,id+ext),'fixture')
  await assert.rejects(recordings.recycleRecording(dir,id,()=>assert.fail()),/Unexpected recording file/)
  assert.equal((await fs.readdir(dir)).length,3)
})
test('legacy projects without assets recycle together while a similarly named export stays',async()=>{
  await fs.mkdir('test-results',{recursive:true})
  const dir=await fs.mkdtemp(path.resolve('test-results','legacy-'))
  for(const ext of ['.webm','.scholar.json','-export.webm']) await fs.writeFile(path.join(dir,id+ext),'fixture')
  let group
  await recordings.recycleRecording(dir,id,async target=>{group=target})
  assert.equal(path.dirname(group),dir)
  assert.deepEqual((await fs.readdir(group)).sort(),[id+'.scholar.json',id+'.webm'])
  assert.equal(await fs.readFile(path.join(dir,id+'-export.webm'),'utf8'),'fixture')
})
