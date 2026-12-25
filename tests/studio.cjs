const { _electron: electron } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { pathToFileURL } = require('node:url')
const root = path.resolve(__dirname, '..')
const dir = path.join(root, 'test-results')
fs.mkdirSync(dir, { recursive: true })
const temp = fs.mkdtempSync(path.join(dir, 'studio-'))
const wait = ms => new Promise(resolve => setTimeout(resolve,ms))

async function run() {
  console.log('Test files:', temp)
  const app = await electron.launch({ args: [path.join(__dirname,'entry.cjs')], env: { ...process.env, STUDIO_TEST_DIR:temp } })
  let page
  const errors = []
  try {
    page = await app.firstWindow()
    page.on('pageerror', error => { console.error('Page error:',error); errors.push(error) })
    page.on('console', msg => { if (['warning','error'].includes(msg.type())) console.log(msg.type(),msg.text().slice(0,600)) })
    page.setDefaultTimeout(12000)
    const click = name => page.locator('#'+name).click()
    const shot = name => page.screenshot({path:path.join(dir,name+'.png')})
    const open = async file => {
      await app.evaluate((_,file) => { global.testInput = file },file)
      await click('open')
      await page.locator('#busy').waitFor({state:'hidden',timeout:95000})
    }
    await click('trySample')
    await page.waitForSelector('#record:enabled')
    await page.waitForSelector('#mic[aria-pressed=true]')
    await page.waitForSelector('#cam[aria-pressed=true]')
    await wait(900)
    await shot('studio')
    assert.equal(await page.locator('.thumb').count(),5)
    const deck = path.join(temp,'three.pdf')
    fs.writeFileSync(deck,require('../tools/sample.cjs')(3))
    await open(deck)
    assert.equal(await page.locator('.thumb').count(),3)
    for(const id of ['mic','cam']) {
      await page.waitForSelector('#'+id+'[aria-pressed=true]')
      await click(id)
    }
    const bad = path.join(temp,'bad.pdf')
    fs.writeFileSync(bad,'broken PDF')
    await open(bad)
    assert.match(await page.locator('#toast').textContent(), /Could not read this PDF/)
    assert.equal(await page.locator('#deckName').textContent(),'three.pdf')
    await page.evaluate(()=>{
      const devices = navigator.mediaDevices
      devices.getUserMedia = async () => { throw new DOMException('Test denied','NotAllowedError') }
    })
    for (const id of ['cam','mic']) {
      await click(id)
      await page.waitForSelector('#'+id+':enabled')
      assert.equal(await page.locator('#'+id).getAttribute('aria-pressed'),'false')
      assert.match(await page.locator('#toast').textContent(),/permission denied/)
    }
    await page.evaluate(()=>{
      delete navigator.mediaDevices.getUserMedia
      document.querySelector('#toast').hidden = true
    })
    console.log('Bad PDF and denied permissions handled')
    await click('mic')
    await page.waitForSelector('#mic[aria-pressed=true]')
    await click('cam')
    await page.waitForSelector('#overlay')
    const box = await page.locator('#overlay').boundingBox()
    async function drag(x,y,dx,dy) {
      await page.mouse.move(x,y)
      await page.mouse.down()
      await page.mouse.move(x+dx,y+dy,{steps:5})
      await page.mouse.up()
    }
    await click('record')
    await page.waitForSelector('#pause')
    const started = Date.now()
    await wait(700)
    await drag(box.x+50,box.y+50,-145,-80)
    const handle = await page.locator('#handle').boundingBox()
    await drag(handle.x+9,handle.y+9,32,32)
    const moved = await page.locator('#overlay').boundingBox()
    assert(moved.width > box.width && moved.x < box.x)
    const stage = await page.locator('#canvas').boundingBox()
    assert(moved.x >= stage.x && moved.x+moved.width <= stage.x+stage.width)
    assert(moved.y >= stage.y && moved.y+moved.height <= stage.y+stage.height)
    await page.locator('#notesButton').hover()
    await page.waitForSelector('#notePanel')
    await page.locator('#notePanel #scriptText').fill('PRIVATE SPEAKER CUE')
    await click('next')
    assert.equal(await page.locator('#notePanel #scriptText').inputValue(),'')
    await wait(700)
    await shot('live')
    await click('prev')
    assert.equal(await page.locator('#notePanel #scriptText').inputValue(),'PRIVATE SPEAKER CUE')
    await click('closeNote')
    await wait(650)
    await click('pause')
    const clock = await page.locator('#timer').textContent()
    await wait(1300)
    assert.equal(await page.locator('#timer').textContent(),clock)
    await click('pause')
    await wait(420)
    await page.locator('.thumb').nth(2).click()
    await wait(850)
    const elapsed = (Date.now()-started)/1000
    await click('record')
    await page.waitForSelector('#player')
    await page.waitForFunction(() => document.querySelector('#player').dataset.ready==='true')
    await shot('editor')
    console.log('Markers',await page.locator('.marker').allTextContents())
    const videoDir = path.join(temp,'ScholarPresents','Projects','three.pdf')
    const projectPath = path.join(videoDir,fs.readdirSync(videoDir).find(f => f.endsWith('.scholar.json')))
    const project = JSON.parse(fs.readFileSync(projectPath))
    console.log(project.markers,project.layers.camera.length,project.layers.peaks.length)
    assert.deepEqual(project.markers.map(m=>m.slide),[1,2,1,3])
    assert(!JSON.stringify(project).includes('PRIVATE SPEAKER CUE'))
    assert.equal(project.markers[0].time,0)
    assert.equal(await page.locator('#audioLane .clip').count(),project.markers.length)
    assert.equal(await page.textContent('#visits'),'3')
    assert(Math.abs(elapsed - project.duration - 1.3)<.65,'paused time was not excluded')
    // Slow the generated narration independently of the display. Chasing
    // wall time with currentTime writes used to repeatedly interrupt speech.
    await page.evaluate(()=>{
      const proto=HTMLAudioElement.prototype
      const play=proto.play
      proto.play=function(){
        delete proto.play
        this.muted=true
        this.playbackRate=.75
        window.testVoice=this
        window.voiceSeeks=0
        this.onseeking=()=>window.voiceSeeks++
        return play.call(this)
      }
    })
    await click('play')
    await page.waitForFunction(()=>window.testVoice?.currentTime>.8)
    const timing=await page.evaluate(()=>({
      seeks:window.voiceSeeks,
      source:window.testVoice.currentTime,
      display:document.querySelector('#playhead').dataset.time
    }))
    assert.equal(timing.seeks,0,'Audio must play through without corrective seeks')
    const shown=timing.display.split(':').reduce((n,part)=>n*60+Number(part),0)
    assert(Math.abs(shown-timing.source)<.2,'Playhead should follow the audio clock')
    await page.evaluate(()=>{window.testVoice.playbackRate=2})
    await page.waitForFunction(()=>{
      const {time,total}=document.querySelector('#playhead').dataset
      const shown=time.split(':').reduce((n,part)=>n*60+Number(part),0)
      return window.testVoice.paused && Number(total)-shown<.11
    })
    await page.evaluate(()=>{window.testVoice.playbackRate=1})
    assert.equal(await page.evaluate(()=>window.voiceSeeks),0,'Slide boundaries should not restart narration')
    await wait(180)
    await click('play')
    await page.waitForFunction(()=>!window.testVoice.paused &&
      window.testVoice.currentTime>.15 && window.testVoice.currentTime<1.5)
    await click('play')
    await page.evaluate(()=>{
      window.testVoice.onseeking=null
      delete window.testVoice
    })
    console.log('Editor follows narration without audio interruptions',timing)
    // A recording can include a fraction of a packet past the last frame.
    // Simulate a late audio clock deterministically on a shortened timeline.
    const tail=await page.evaluate(async take=>{
      const {Preview}=await import('./preview.mjs')
      const {newEdit}=await import('/shared/timeline.mjs')
      const edit=newEdit(take,[[take.duration-.35,take.duration]])
      const player=new Preview(take,()=>{},document.createElement('canvas'))
      try {
        player.change(edit)
        const node=player.element(player.sound[0].audioKey,undefined,true)
        const clock={time:player.length+.025,seeks:0}
        Object.defineProperty(node,'currentTime',{
          get(){return clock.time},
          set(value){clock.time=value;clock.seeks++}
        })
        player.seek(player.length)
        await new Promise(requestAnimationFrame)
        return {seeks:clock.seeks,stopped:node.paused,length:player.length}
      } finally {player.close()}
    },project)
    assert(Math.abs(tail.length-(project.duration-.35))<.001)
    assert(tail.stopped)
    assert.equal(tail.seeks,0,'Holding the final frame must leave narration stopped without seeking')
    for (let i=0; i<project.markers.length; i++) {
      await page.locator('.marker').nth(i).click()
      await wait(120)
      await wait(100)
      await page.locator('#player').screenshot({path:path.join(dir,'visit-'+i+'.png')})
      const slide = await page.locator('#player').evaluate(video => {
        const ctx = document.createElement('canvas').getContext('2d')
        ctx.drawImage(video,0,0)
        const [r] = ctx.getImageData(20,20,1,1).data
        return r < 70 ? 3 : r > 230 ? 2 : 1
      })
      assert.equal(slide,project.markers[i].slide,'wrong frame at marker ' + i)
    }
    await page.locator('.marker').nth(1).click()
    await click('in')
    await page.locator('.marker').nth(2).click()
    await click('out')
    await click('cut')
    await page.waitForSelector('#undo:enabled')
    await shot('cut')
    const out = path.join(temp,'edited.webm')
    await app.evaluate((_,file) => { global.testOutput = file },out)
    assert.equal(await page.isChecked('#exportMarkers'),false)
    await page.check('#exportMarkers')
    await click('export')
    await page.locator('#busy').waitFor({state:'hidden', timeout:45000})
    assert(fs.existsSync(out))
    const edited = JSON.parse(fs.readFileSync(path.join(temp,'edited.markers.json')))
    assert.deepEqual(edited.markers.map(m=>m.slide),[1,3])
    assert(Math.abs(edited.duration-project.duration+project.markers[2].time-project.markers[1].time)<.001)
    console.log('Exported',fs.statSync(out).size,fs.readFileSync(path.join(temp,'edited.markers.json'),'utf8'))
    await click('library')
    await page.locator('#list button').first().click()
    await page.waitForSelector('#undo:enabled')
    await click('undo')
    await page.waitForSelector('#undo:disabled')
    const copy = path.join(temp,'original.webm')
    await app.evaluate((_,file) => { global.testOutput = file },copy)
    await click('export')
    await page.locator('#busy').waitFor({state:'hidden'})
    assert(fs.readFileSync(copy).equals(fs.readFileSync(path.join(videoDir,project.id+'.webm'))))
    console.log('Unedited export matches original bytes')
    // Editing only the voice must keep every encoded video frame at the
    // same timestamp. Also verify that muting really changes the sound.
    await click('audioTab')
    await click('mute')
    const quiet=path.join(temp,'quiet.webm')
    await app.evaluate((_,file)=>{global.testOutput=file},quiet)
    await click('export')
    await page.locator('#busy').waitFor({state:'hidden',timeout:45000})
    const {Input,BufferSource,ALL_FORMATS,EncodedPacketSink}=await import('mediabunny')
    async function readTrack(file,video) {
      const input=new Input({source:new BufferSource(fs.readFileSync(file)),formats:ALL_FORMATS})
      try {
        const track=video?await input.getPrimaryVideoTrack():await input.getPrimaryAudioTrack()
        const packets=[]
        for await(const p of new EncodedPacketSink(track).packets()) {
          packets.push([p.timestamp,Buffer.from(p.data)])
        }
        return packets
      } finally {input.dispose()}
    }
    const frames=await readTrack(copy,true),reused=await readTrack(quiet,true)
    assert(frames.length>1)
    assert.equal(frames.length,reused.length)
    for(const [i,[time,data]] of frames.entries()) {
      assert.equal(reused[i][0],time)
      assert(data.equals(reused[i][1]),'Unexpectedly re-encoded frame '+i)
    }
    const sound=await readTrack(copy,false),muted=await readTrack(quiet,false)
    assert(muted.length && sound.some(([,data],i)=>muted[i] && !data.equals(muted[i][1])))
    await click('undo')
    console.log('Audio-only edit preserved all original video packets and timestamps')
    const smaller=path.join(temp,'smaller.webm')
    await page.selectOption('#exportMode','small')
    await app.evaluate((_,file)=>{global.testOutput=file},smaller)
    await click('export')
    await page.locator('#busy').waitFor({state:'hidden',timeout:45000})
    const compact=new Input({source:new BufferSource(fs.readFileSync(smaller)),formats:ALL_FORMATS})
    const compactVideo=await compact.getPrimaryVideoTrack()
    assert.equal(await compactVideo.getCodec(),'vp9')
    assert.equal(await compactVideo.getDisplayHeight(),project.layers.height)
    assert(Math.abs(await compact.computeDuration()-project.duration)<.1)
    compact.dispose()
    assert.deepEqual(await readTrack(smaller,false),sound)
    console.log('Smaller export preserved resolution, timestamps and original audio')
    await click('videoTab')
    const ruler=page.locator('#ruler'),bounds=await ruler.boundingBox()
    for(const [button,fraction] of [['in',.25],['out',.65]]) {
      await ruler.click({position:{x:bounds.width*project.markers[1].time*fraction/project.duration,y:8}})
      await click(button)
    }
    await click('cut')
    const count=()=>page.locator('#videoLane .clip').count()
    assert.equal(await count(),5)
    await click('merge')
    assert.equal(await count(),4)
    await click('undo')
    assert.equal(await count(),5)
    await click('redo')
    await click('library')
    await page.locator('#list button').first().click()
    await page.waitForSelector('#player[data-ready=true]')
    assert.equal(await count(),4)
    const merged=JSON.parse(fs.readFileSync(projectPath)).edit.current
    const [jump]=merged.video[0].jumps
    assert(jump.offset>jump.at)
    assert.equal(jump.offset,merged.audio[1].offset)
    assert.equal(await page.inputValue('#exportMode'),'fast')
    const joined=path.join(temp,'merged.webm')
    await app.evaluate((_,file)=>{global.testOutput=file},joined)
    await click('export')
    await page.locator('#busy').waitFor({state:'hidden',timeout:45000})
    const kept=JSON.parse(fs.readFileSync(path.join(temp,'merged.markers.json')))
    assert(Math.abs(kept.duration-(project.duration-jump.offset+jump.at))<.001)
    assert.deepEqual(kept.markers.map(m=>m.slide),[1,2,1,3])
    assert((await readTrack(joined,true)).some(([t])=>Math.abs(t-jump.at)<.001))
    console.log('Cut within a slide, merge, undo, redo, reopen and export passed.')
    await click('studioTab')
    await page.waitForSelector('#mic[aria-pressed=true]')
    await page.waitForSelector('#cam[aria-pressed=true]')
    await click('mic')
    await click('cam')
    await open(path.join(root,'examples','talk.html'))
    await wait(500)
    await shot('html')
    assert.equal(await page.locator('#deckName').textContent(),'talk.html')
    const unsafe = path.join(temp,'unsafe.html')
    fs.writeFileSync(unsafe,'<section onclick="window.injected=1"><img src="https://example.invalid/"><script>window.injected=1</script><p>Safe text</p></section>')
    await open(unsafe)
    assert.equal(await page.locator('.thumb').count(),1)
    assert.equal(await page.evaluate(()=>window.injected),undefined)
    console.log('HTML OK')
    const office = path.join(process.env.ProgramFiles || '', 'LibreOffice','program','soffice.com')
    if (!fs.existsSync(office)) console.log('Skipping Office fixtures (LibreOffice unavailable)')
    else for (const ext of ['ppt','pptx']) {
      const file = path.join(temp,'three.'+ext)
      execFileSync(office,['-env:UserInstallation='+pathToFileURL(path.join(temp,'lo')).href,
        '--headless','--infilter=impress_pdf_import','--convert-to',ext,'--outdir',temp,deck],
        {windowsHide:true,timeout:90000})
      await open(file)
      assert.equal(await page.locator('#deckName').textContent(),'three.'+ext)
      assert.equal(await page.locator('.thumb').count(),3)
      console.log(ext,'OK')
    }
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(960,650))
    await wait(500)
    await shot('compact')
    assert(await page.locator('.dock').evaluate(d => d.scrollWidth<=d.clientWidth+1))
    await click('record')
    await page.waitForSelector('#pause')
    await wait(600)
    await shot('compact-live')
    await click('record')
    await page.waitForSelector('#player')
    await page.waitForFunction(()=>document.querySelector('#player').dataset.ready==='true')
    assert.equal(await page.locator('.marker').count(),1)
    console.log('Compact layout and second recording with devices off passed.')
    assert.equal(errors.length,0)
  } catch (error) {
    if (page) {
      console.error(await page.locator('body').innerText({timeout:1500}).catch(()=>'' ))
      await page.screenshot({path:path.join(dir,'error.png')}).catch(()=>{})
    }
    throw error
  } finally {
    await app.evaluate(({app})=>app.exit(0)).catch(()=>{})
  }
}
run().then(()=>require('./layers.cjs')(path.basename(temp))).catch(e=>{console.error(e);process.exitCode=1})
