import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import updates from '../desktop/updates.cjs'

const asset=name=>({name,size:4200,state:'uploaded'})
const release=()=>updates.releaseInfo({
  tag_name:updates.prefix+'v8.0.0',assets:[asset(updates.installer),asset(updates.feed)]
})
const file={url:updates.installer,size:4200,sha512:Buffer.alloc(64).toString('base64')}
const valid={isUpdateAvailable:true,updateInfo:{version:'8.0.0',files:[file]}}
test('only accept a matching version, platform filename, digest and file size',()=>{
  updates.validateFeed(valid,release())
  for(const change of [{version:'9.0.0'},{packages:{}},{files:[file,file]},{files:[]},
    ...[{url:'https://example.invalid/file'},{size:0},{sha512:''}].map(bad=>({files:[{...file,...bad}]}))]) {
    assert.throws(()=>updates.validateFeed({...valid,updateInfo:{...valid.updateInfo,...change}},release()))
  }
  assert.throws(()=>updates.validateFeed({...valid,isUpdateAvailable:false},release()))
})

test('recording blocks updates, repeated clicks cannot download twice, and a staged update survives a recheck',
  {skip:!updates.feed},async t=>{
    let busy=true,installs=0,downloads=0
    const native=Object.assign(new EventEmitter(),{
      setFeedURL(){},async checkForUpdates(){return valid},
      async downloadUpdate(){downloads++},quitAndInstall(silent,restart){assert(silent && restart);installs++}
    })
    t.mock.method(updates,'createUpdater',()=>native)
    t.mock.method(updates,'checkUpdates',async()=>release())
    const control=updates.controller({notify(){},packaged:true,blocked:()=>busy})
    assert.equal(await control.check(),undefined)
    busy=false
    await control.check()
    assert.throws(()=>control.link('installer'))
    assert.throws(()=>control.install())
    const pending=control.download()
    await assert.rejects(control.download())
    assert.equal((await pending).status,'ready')
    assert.equal((await control.check()).status,'ready')
    busy=true
    assert.throws(()=>control.install())
    busy=false
    control.install()
    assert.throws(()=>control.install())
    assert.equal(installs,1)
    assert.equal(downloads,1)
  })

test('a failed download never enables restart and checking again can recover',{skip:!updates.feed},async t=>{
  const native=Object.assign(new EventEmitter(),{
    setFeedURL(){},async checkForUpdates(){return valid},
    async downloadUpdate(){throw Error('bad checksum')}
  })
  t.mock.method(updates,'createUpdater',()=>native)
  t.mock.method(updates,'checkUpdates',async()=>release())
  const control=updates.controller({notify(){},packaged:true,blocked:()=>false})
  await control.check()
  assert.equal((await control.download()).status,'error')
  assert.throws(()=>control.install())
  assert.equal((await control.check()).canDownload,true)
})
