// Serve the real release metadata and package on loopback. Exercise the
// native updater down to its installation boundary without changing this PC.
const fs=require('node:fs')
const path=require('node:path')
const http=require('node:http')
const assert=require('node:assert/strict')
const updates=require('../desktop/updates.cjs')
const dir=path.resolve(process.argv[2]||'dist')

if(!process.versions.electron) {
  const {spawnSync}=require('node:child_process')
  const child=spawnSync(require('electron'),[__filename,dir],{stdio:'inherit',timeout:120000,windowsHide:true})
  if(child.error) throw child.error
  process.exitCode=child.status??1
} else {
  const {app}=require('electron')
  const results=path.resolve('test-results')
  fs.mkdirSync(results,{recursive:true})
  const temp=fs.mkdtempSync(path.join(results,'update-'))
  app.setPath('userData',temp)
  app.setVersion('0.0.1')
  const {feed,installer,current,prefix}=updates
  const size=fs.statSync(path.join(dir,installer)).size
  const requests=[]
  const server=http.createServer((req,res)=>{
    const name=new URL(req.url,'http://localhost').pathname.slice(1)
    requests.push(name)
    if(![installer,feed].includes(name)) return res.writeHead(404).end()
    const file=path.join(dir,name)
    res.writeHead(200,{'Content-Length':fs.statSync(file).size,'Cache-Control':'no-store'})
    fs.createReadStream(file).pipe(res)
  })
  async function run() {
    await app.whenReady()
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    const native=updates.createUpdater()
    native.forceDevUpdateConfig=true
    native.autoInstallOnAppQuit=false
    native.disableDifferentialDownload=true
    const config=path.join(dir,process.platform==='win32'?'win-unpacked':'linux-unpacked','resources','app-update.yml')
    assert(fs.existsSync(config),config)
    native.updateConfigPath=config
    Object.defineProperty(native.app,'baseCachePath',{value:temp})
    const setFeed=native.setFeedURL.bind(native)
    native.setFeedURL=options=>{
      assert.equal(options.url,'https://github.com/archivenoesis/ScholarPresents/releases/download/'+prefix+'v'+current+'/')
      setFeed({...options,url:'http://127.0.0.1:'+server.address().port+'/'})
    }
    let options
    native.doInstall=opts=>{options=opts;return false}
    updates.createUpdater=()=>native
    updates.checkUpdates=async()=>updates.releaseInfo({
      tag_name:prefix+'v'+current,assets:[{name:installer,size,state:'uploaded'},{name:feed,size:100,state:'uploaded'}]
    },'0.0.1')
    const events=[]
    const control=updates.controller({packaged:true,blocked:()=>false,notify:e=>events.push(e)})
    assert.equal((await control.check()).canDownload,true)
    assert.equal((await control.download()).status,'ready')
    assert.deepEqual(requests,[feed,installer])
    assert(events.some(e=>e.percent>0))
    assert.equal((await control.check()).status,'ready')
    control.install()
    assert(options.isSilent && options.isForceRunAfter)
    console.log('Verified release feed, native package download, progress, staging and silent restart request.')
  }
  run().then(()=>app.exit(0),err=>{console.error(err);app.exit(1)}).finally(()=>server.close())
}
