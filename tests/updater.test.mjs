import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import updates from '../desktop/updates.cjs'
import releaseIndex from '../tools/release-index.cjs'

const asset=name=>({name,size:4200,state:'uploaded'})
const indexUrl='https://archivenoesis.github.io/ScholarPresents/updates.json'
const platformRelease=(platform,version='8.0.0')=>{
  const {prefix,installer,feed}=updates.platforms[platform]
  return {tag_name:prefix+'v'+version,assets:[installer,feed].filter(Boolean).map(asset)}
}
const releases=Object.keys(updates.platforms).map(p=>platformRelease(p))
const index=releaseIndex(releases,'v8.0.0')

test('the deployment reads paginated release metadata and fails on a GitHub error',async()=>{
  const paths=[]
  const published=await releaseIndex.publishedIndex(async url=>{
    paths.push(url.split('/releases')[1])
    if(url.endsWith('/latest')) return Response.json(releases[0])
    if(url.endsWith('page=1')) return Response.json([releases[0],...Array(99).fill({draft:true})])
    return Response.json(releases.slice(1))
  })
  assert.deepEqual(paths,['/latest','?per_page=100&page=1','?per_page=100&page=2'])
  assert.deepEqual(published,index)
  await assert.rejects(releaseIndex.publishedIndex(async()=>new Response(null,{status:503})),/HTTP 503/)
})

test('the site pins Windows latest, selects stable platform tags and publishes only file metadata',()=>{
  const list=[...releases,platformRelease('win32','9.0.0'),platformRelease('linux','8.2.0'),
    {...platformRelease('linux','8.10.0'),body:'notes',assets:[asset('other'),...releases[1].assets]},
    {...platformRelease('darwin','9.0.0'),draft:true},
    {...platformRelease('darwin','9.0.1'),prerelease:true},platformRelease('darwin','10.0.0-rc')]
  assert.deepEqual(releaseIndex(list,'v8.0.0'),[
    platformRelease('win32'),platformRelease('linux','8.10.0'),platformRelease('darwin')])
  assert.throws(()=>releaseIndex(list,'v7.9.9'),/No public/)
  assert.throws(()=>releaseIndex([{...releases[0],assets:[asset(updates.platforms.win32.installer)]},
    ...releases.slice(1)],'v8.0.0'),/Missing latest.yml/)
})

test('a normal check reads only the site index and never contacts the release API or downloads an asset',async()=>{
  const urls=[]
  const info=await updates.createChecker()(async(url,options)=>{
    urls.push(url)
    assert.equal(options.credentials,'omit')
    assert.equal(options.redirect,'error')
    return Response.json(index)
  })
  assert.deepEqual(urls,[indexUrl])
  assert.deepEqual(info,updates.releaseInfo(platformRelease(process.platform)))
})

test('a missing, malformed or incomplete index falls back to the platform API',async()=>{
  for(const bad of [new Response('offline',{status:503}),new Response('not JSON'),
    Response.json([{...platformRelease(process.platform),assets:[]}]),Response.json([])]) {
    const urls=[]
    const info=await updates.createChecker()(async url=>{
      urls.push(url)
      return url===indexUrl?bad:Response.json(updates.prefix?releases:platformRelease('win32'))
    })
    assert.equal(info.tag,updates.prefix+'v8.0.0')
    assert.deepEqual(urls,[indexUrl,'https://api.github.com/repos/archivenoesis/ScholarPresents/releases'+
      (updates.prefix?'?per_page=100':'/latest')])
  }
})

test('API cooldown respects both rate-limit headers and still allows the site to recover',async()=>{
  for(const [status,headers,delay] of [[429,{'retry-after':'75'},75000],
    [403,{'x-ratelimit-remaining':'0','x-ratelimit-reset':'1120'},120000],[429,{},60000]]) {
    let now=1000000,online=false,calls=0
    const check=updates.createChecker(()=>now)
    const request=async url=>{
      if(url===indexUrl) {
        if(online) return Response.json(index)
        throw Error('unreachable')
      }
      if(++calls===1) return new Response(null,{status,headers})
      return Response.json(updates.prefix?releases:platformRelease('win32'))
    }
    await assert.rejects(check(request),/Try again after .*Release notes/)
    now+=delay-1
    await assert.rejects(check(request),/limiting/)
    online=true
    assert.equal((await check(request)).latest,'8.0.0')
    assert.equal(calls,1)
    online=false
    now++
    assert.equal((await check(request)).latest,'8.0.0')
    assert.equal(calls,2)
  }
})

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
