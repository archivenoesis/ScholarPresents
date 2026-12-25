const {_electron:electron}=require('playwright-core')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')

// Simulate the OS exposing a second camera while the picker is open.
// Feed real video frames through Studio, the recorder and editor playback.
async function run() {
  const dir=path.resolve('test-results')
  fs.mkdirSync(dir,{recursive:true})
  const temp=fs.mkdtempSync(path.join(dir,'phone-'))
  const app=await electron.launch({args:[path.join(__dirname,'entry.cjs')],env:{...process.env,STUDIO_TEST_DIR:temp}})
  const page=await app.firstWindow()
  const errors=[]
  page.on('pageerror',error=>errors.push(error))
  page.setDefaultTimeout(10000)
  const click=id=>page.locator('#'+id).click()
  const picture=(id,color,x=.86)=>page.waitForFunction(([id,color,x])=>{
    const c=document.getElementById(id)
    const p=c.getContext('2d').getImageData(c.width*x,c.height*.76,1,1).data
    return p[color]>200 && p[1]<45 && p[2-color]<45
  },[id,color,x])
  try {
    await app.evaluate(({BrowserWindow,shell})=>{
      BrowserWindow.getAllWindows()[0].setSize(960,650)
      shell.openExternal=async url=>{global.testSettings=url}
    })
    await click('trySample')
    await page.waitForSelector('#cam[aria-pressed=true]')
    await page.waitForSelector('#mic[aria-pressed=true]')
    await page.evaluate(()=>{
      const devices=navigator.mediaDevices
      const list=devices.enumerateDevices.bind(devices)
      const phone={deviceId:'test-phone',kind:'videoinput',label:'Android Webcam'}
      devices.enumerateDevices=async()=>window.plugged?[...await list(),phone]:list()
      devices.getUserMedia=async constraints=>{
        if(constraints.audio || constraints.video.deviceId.exact!==phone.deviceId) throw Error('Wrong input')
        if(!window.allowPhone) throw new DOMException('Denied','NotAllowedError')
        const c=document.createElement('canvas')
        c.width=640;c.height=480
        const ctx=c.getContext('2d')
        window.phoneStream=c.captureStream(24)
        window.paintPhone=setInterval(()=>{
          ctx.fillStyle='black'
          ctx.fillRect(0,0,c.width,c.height)
          ctx.fillStyle=window.phoneColor || 'red'
          ctx.fillRect(185,0,270,c.height)
        },40)
        return phoneStream
      }
    })
    await click('camMenu')
    await click('phoneCamera')
    assert(await page.isVisible('#usbSteps'))
    assert(await page.isDisabled('#usePhone'))
    if(process.platform==='win32') {
      await click('phoneWireless')
      await click('mobileSettings')
      assert.equal(await app.evaluate(()=>global.testSettings),'ms-settings:mobile-devices')
      await page.screenshot({path:path.join(dir,'phone-wireless.png')})
      await click('phoneUsb')
    }
    await page.evaluate(()=>{
      window.plugged=true
      navigator.mediaDevices.dispatchEvent(new Event('devicechange'))
    })
    await page.selectOption('#phoneInput','test-phone')
    await click('refreshPhones')
    await page.screenshot({path:path.join(dir,'phone-usb.png')})
    await click('usePhone')
    await page.waitForFunction(()=>document.querySelector('#phoneStatus').textContent.includes('permission denied'))
    assert.equal(await page.getAttribute('#cam','aria-pressed'),'true')
    await page.evaluate(()=>{window.allowPhone=true})
    await click('usePhone')
    await page.waitForSelector('#phoneSetup',{state:'hidden'})
    assert.equal(await page.inputValue('#videoInput'),'test-phone')
    assert.equal(await page.getAttribute('#mic','aria-pressed'),'true')
    await picture('canvas',0)
    await picture('canvas',0,.79)
    await page.waitForFunction(()=>document.querySelector('#fitStatus').textContent.includes('cropped'))
    await click('camMenu')
    await page.selectOption('#cameraFit','full')
    await page.waitForFunction(()=>{
      const c=document.querySelector('#canvas')
      return c.getContext('2d').getImageData(c.width*.79,c.height*.76,1,1).data[0]<25
    })
    await page.selectOption('#cameraFit','auto')
    await click('camMenu')
    await picture('canvas',0,.79)
    await click('record')
    await page.waitForSelector('#pause')
    await page.waitForTimeout(600)
    await page.evaluate(()=>{window.phoneColor='blue'})
    await picture('canvas',2)
    await page.waitForTimeout(600)
    await page.evaluate(()=>{
      clearInterval(paintPhone)
      const track=phoneStream.getVideoTracks()[0]
      track.stop()
      track.dispatchEvent(new Event('ended'))
    })
    await page.waitForSelector('#cam[aria-pressed=false]')
    await page.waitForTimeout(220)
    await click('record')
    await page.waitForSelector('#player[data-ready=true]')
    await picture('player',0)
    await picture('player',0,.79)
    await click('cameraTab')
    await page.selectOption('#editFit','full')
    await page.waitForFunction(()=>{
      const c=document.querySelector('#player')
      return c.getContext('2d').getImageData(c.width*.79,c.height*.76,1,1).data[0]<25
    })
    await page.selectOption('#editFit','portrait')
    await picture('player',0,.79)
    const dest=path.join(temp,'phone.webm')
    await app.evaluate((_,file)=>{global.testOutput=file},dest)
    await click('export')
    await page.waitForSelector('#busy',{state:'hidden',timeout:30000})
    const frame=require('node:child_process').spawnSync(require('ffmpeg-static'),
      ['-v','error','-i',dest,'-frames:v','1','-vf','scale=640:360','-pix_fmt','rgb24','-f','rawvideo','-'],{windowsHide:true})
    assert.equal(frame.status,0)
    const pixel=3*(Math.floor(360*.76)*640+Math.floor(640*.79))
    assert(frame.stdout[pixel]>200 && frame.stdout[pixel+1]<45,'Phone fit in exported video')
    await click('play')
    await picture('player',2)
    await picture('player',2,.79)
    assert.deepEqual(errors,[])
    console.log('Phone camera discovery, permission retry, live video, disconnection and recorded playback passed.')
  } catch(error) {
    await page.screenshot({path:path.join(dir,'phone-error.png')})
    console.error(errors,await page.textContent('#phoneStatus'))
    throw error
  } finally {await app.evaluate(({app})=>app.exit(0)).catch(()=>{})}
}
run().catch(error=>{console.error(error);process.exitCode=1})
