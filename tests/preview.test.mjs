import {test} from 'node:test'
import assert from 'node:assert/strict'
import updates from '../desktop/updates.cjs'
import {resizeItem} from '../shared/placement.mjs'
import {newEdit,overlayBox,ripple,leadInRange} from '../shared/timeline.mjs'

test('lead-in stops at the retake or append boundary and respects cuts',()=>{
  const edit={video:[{id:'a',slide:1,start:0,length:12},{id:'b',slide:2,start:12,length:3},
    {id:'c',slide:2,start:15,length:1},{id:'d',slide:3,start:16,length:2}]}
  const [a,b,,d]=edit.video
  assert.equal(leadInRange(edit,a,3),null)
  assert.equal(leadInRange(edit,b,0),null)
  assert.deepEqual(leadInRange(edit,b,10),{start:2,end:12})
  assert.deepEqual(leadInRange(edit,d,5),{start:12,end:16})
  assert.deepEqual(leadInRange(edit,d,3),{start:13,end:16})
  for(const seconds of [3,5,10]) assert.deepEqual(leadInRange(edit,null,seconds),{start:18-seconds,end:18})
  assert.deepEqual(leadInRange({video:[{...a,length:2}]},null,5),{start:0,end:2})
})

const stable=tag=>({tag_name:updates.prefix+tag,assets:[{name:updates.installer,size:100,state:'uploaded'}]})
test('compare numeric versions and prefer a matching stable release over a preview',()=>{
  assert.equal(updates.releaseInfo(stable('v0.10.1'),'0.9.9').status,'available')
  assert.equal(updates.releaseInfo(stable('v1.0.0'),'1.0.0-preview.1').status,'available')
  assert.equal(updates.releaseInfo(stable('0.3.0'),'0.3.0').status,'current')
  assert.equal(updates.releaseInfo(stable('v0.3.0'),'0.4.0-preview.1').status,'ahead')
})
test('only offer the platform asset on a verified stable tag',()=>{
  const candidate=stable('v1.2.3')
  candidate.assets[0].browser_download_url='https://invalid.example/'
  assert.equal(updates.updateLink(updates.releaseInfo(candidate,'1.0.0'),'installer'),
    'https://github.com/archivenoesis/ScholarPresents/releases/download/'+updates.prefix+'v1.2.3/'+updates.installer)
  for(const bad of [{...candidate,draft:true},{...candidate,prerelease:true},stable('../foo'),stable('v2.0.0-dev')])
    assert.throws(()=>updates.releaseInfo(bad))
  for(const info of [updates.releaseInfo({...candidate,assets:[]},'1.0.0'),updates.releaseInfo(candidate,'2.0.0')])
    assert.throws(()=>updates.updateLink(info,'installer'))
})
test('manual checks handle missing releases and rate limits',async()=>{
  await assert.rejects(updates.checkUpdates(async()=>({status:404})),/No public/)
  await assert.rejects(updates.checkUpdates(async()=>({status:429})),/limiting/)
})
test('all four handles preserve aspect, the opposite corner and the frame bounds',()=>{
  for(const aspect of [.4,1,16/9,3]) {
    const item={aspect,...overlayBox({x:.2,y:.15,width:.15,aspect})}
    for(const corner of ['ne','se','nw','sw']) for(const d of [-2,-.1,.04,2]) {
      const r=resizeItem(item,corner,d,d*.8)
      const right=corner.endsWith('w'),bottom=corner.startsWith('n')
      assert(r.x>=0 && r.y>=0 && r.x+r.width<=1.000001 && r.y+r.height<=1.000001)
      assert(Math.abs(r.width*16/r.height/9-aspect)<.000001)
      assert(Math.abs(r.x-item.x+(right?r.width-item.width:0))<.000001)
      assert(Math.abs(r.y-item.y+(bottom?r.height-item.height:0))<.000001)
    }
  }
})
test('a visit restarts its video, while a trim keeps the elapsed media time',()=>{
  const take={duration:9,markers:[{slide:1,time:0},{slide:2,time:3},{slide:1,time:5}],cuts:[],
    layers:{media:{1:[{type:'video',file:'item.webm'}]}}}
  const edit=newEdit(take)
  assert(!edit.video[1].media)
  assert.equal(edit.video[2].mediaStart,5)
  ripple(edit,5,6.5)
  const last=edit.video.at(-1)
  assert.equal(last.offset-last.mediaStart,1.5)
  assert.equal(last.media[0].file,'item.webm')
})
