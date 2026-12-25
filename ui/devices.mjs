import { $, label, notify } from './common.mjs'
import { cameraBox,cameraOutline,shapes,cameraBorder,strokeCamera } from '/shared/model.mjs'
import { borderControls } from './camera-border.mjs'
import { detectPicture, fitChoices, pictureRatio, fillHeight } from '/shared/camera-fit.mjs'
import { shapePicker } from './shape-picker.mjs'

const camera = document.createElement('video')
camera.muted = true
camera.playsInline = true
const overlay = $('overlay')
const streams = {}
let context, destination, analyser, input
const samples = new Float32Array(2048)
export async function audioTrack() {
  if (!context) {
    context = new AudioContext({ sampleRate: 48000 })
    destination = context.createMediaStreamDestination()
    analyser = context.createAnalyser()
    analyser.fftSize = samples.length
    analyser.connect(destination)
    // Maintain an uninterrupted silent track while the mic is off or being switched.
    const silence = context.createConstantSource()
    silence.offset.value = 0
    silence.connect(destination)
    silence.start()
  }
  await context.resume()
  return destination.stream.getAudioTracks()[0]
}

// An unmuted video on a slide plays to the presenter and joins the
// recording's sound at the same point as the mic, after the mic meter.
export async function slideSound(video) {
  await audioTrack()
  const source=context.createMediaElementSource(video)
  source.connect(destination)
  source.connect(context.destination)
  return source
}

function indicator(kind, on) {
  const audio = kind === 'audio'
  const id = audio ? 'mic' : 'cam'
  label(id, (audio ? 'Mic' : 'Video') + (on ? '' : 'Off'), (audio ? 'Mic' : 'Camera') + (on ? ' on' : ' off'))
  $(id).setAttribute('aria-pressed', on)
  $(id).title=$(id).textContent
}

function disconnect(kind) {
  streams[kind]?.getTracks().forEach(t => t.stop())
  streams[kind] = null
  if (kind === 'video') {
    camera.srcObject = null
    resetFit()
    overlay.hidden = true
    $('cameraInfo').textContent='Actual detail depends on your webcam.'
  } else {
    input?.disconnect()
    input = null
    $('level').value = 0
    resetMeter()
  }
  indicator(kind, false)
}

export function releaseDevices() {
  disconnect('audio')
  disconnect('video')
}

async function refresh(kind) {
  const select = $(kind + 'Input')
  const devices = await navigator.mediaDevices.enumerateDevices()
  const current = select.value
  select.replaceChildren(new Option('System default', ''))
  for (const d of devices.filter(d => d.kind === kind + 'input' && d.deviceId && d.deviceId !== 'default')) {
    select.add(new Option(d.label || 'Device ' + select.length, d.deviceId))
  }
  select.value = current
  if (select.selectedIndex === -1) select.selectedIndex = 0
  if(kind==='video' && $('phoneSetup').open) updatePhones(select)
}

let generation = 0
const wanted={audio:true,video:true}
const opening={}
let studioActive=false
function startDevice(kind) {
  if(opening[kind]) return opening[kind]
  const request=openDevice(kind).finally(()=>{
    if(opening[kind]===request) delete opening[kind]
  })
  opening[kind]=request
  return request
}
export function devicesReady() {return Promise.all(Object.values(opening))}

// Only a visible recording workspace should acquire devices. Returning
// from editing restores the user's choices without leaving streams open.
function syncDevices() {
  if($('studio').hidden || $('projects').open || $('takes').open ||
    (document.body.classList.contains('blank') && !document.body.classList.contains('retaking'))) {
    if(studioActive) shutDown()
    return
  }
  if(studioActive || $('busy').open) return
  studioActive=true
  for(const kind of ['audio','video']) if(wanted[kind]) startDevice(kind)
}
const visibility=new MutationObserver(syncDevices)
for(const id of ['studio','projects','takes','busy']) {
  visibility.observe($(id),{attributes:true,attributeFilter:['hidden','open']})
}
visibility.observe(document.body,{attributes:true,attributeFilter:['class']})

async function openDevice(kind) {
  const audio = kind === 'audio'
  const button = $(audio ? 'mic' : 'cam')
  const select = $(kind + 'Input')
  button.disabled = select.disabled = true
  if(!audio) $('phoneCamera').disabled=true
  const token = generation
  let stream
  try {
    const height=+$('cameraQuality').value
    const constraints = audio ? { echoCancellation: true } : { width: { ideal: Math.round(height*16/9) }, height: { ideal: height }, frameRate:{ideal:24} }
    if (select.value) constraints.deviceId = { exact: select.value }
    if (audio) await audioTrack()
    if (token !== generation) return
    stream = await navigator.mediaDevices.getUserMedia({ [kind]: constraints })
    if (token !== generation) return stream.getTracks().forEach(t => t.stop())
    disconnect(kind)
    streams[kind] = stream
    stream.getTracks()[0].onended = () => {
      if (streams[kind] !== stream) return
      // An unplugged external camera must not silently fall back to another.
      if(!audio) wanted.video=false
      disconnect(kind)
      notify('Device disconnected. Choose a device and turn it on again.')
    }
    if (audio) {
      input = context.createMediaStreamSource(stream)
      input.connect(analyser)
    } else {
      camera.srcObject = stream
      await camera.play()
      if(token!==generation || streams.video!==stream) return
      fit.value=deviceFits.get(select.value)||'auto'
      resetFit()
      const name=stream.getVideoTracks()[0].label || 'Webcam'
      $('cameraInfo').textContent=name+' · '+camera.videoWidth+' × '+camera.videoHeight
      overlay.hidden = false
    }
    indicator(kind, true)
    await refresh(kind).catch(()=>notify('Could not refresh the device list.'))
    return streams[kind]===stream && stream.active
  } catch (error) {
    if (token !== generation) return
    if (streams[kind] === stream) disconnect(kind)
    const device = audio ? 'Microphone' : 'Camera'
    const message=error.name === 'NotAllowedError'
      ? device + ' permission denied. Check your system privacy settings, then try again.'
      : device + ' unavailable. Check the selected device, close other apps using it and try again.'
    if(!audio && $('phoneSetup').open) $('phoneStatus').textContent=message
    else notify(message)
    if(!audio && !streams.video && select.value) wanted.video=false
    select.value = streams[kind]?.getTracks()[0].getSettings().deviceId || ''
  } finally {
    if(token===generation) {
      button.disabled = select.disabled = false
      if(!audio) $('phoneCamera').disabled=false
    }
  }
}

// USB webcam mode and Windows connected cameras both expose a normal
// video input. Never guess a phone from its name or switch on hot-plug.
const phone=$('phoneSetup'), phoneInput=$('phoneInput'), phoneStatus=$('phoneStatus')
function updatePhones(select) {
  const chosen=phoneInput.value
  phoneInput.replaceChildren(new Option('Select your phone',''))
  for(const option of select.options) {
    if(option.value) phoneInput.add(new Option(option.text,option.value))
  }
  phoneInput.value=chosen
  if(phoneInput.selectedIndex<0) phoneInput.selectedIndex=0
  phoneSelection()
}
function phoneSelection() {
  $('usePhone').disabled=!phoneInput.value || phoneInput.disabled
  phoneStatus.textContent=phoneInput.value?'Check the live picture in Studio after switching.':
    phoneInput.length>1?'Choose your phone from the list of cameras.':'No cameras found. Check the connection and camera permissions, then refresh.'
}
phoneInput.onchange=phoneSelection
function refreshPhones() {
  refresh('video').catch(()=>{phoneStatus.textContent='Could not list cameras. Check camera permissions and try again.'})
}
navigator.mediaDevices.addEventListener('devicechange',()=>{
  if(phone.open || !$('videoSettings').hidden) refreshPhones()
})
$('phoneCamera').onclick=()=>{
  $('videoSettings').hidden=true
  $('phoneMethods').hidden=$('wirelessHint').hidden=!studio.windows
  phoneInput.replaceChildren(new Option('Checking cameras…',''))
  $('usePhone').disabled=true
  phoneStatus.textContent=''
  phone.showModal()
  refreshPhones()
}
function phoneMethod(wireless) {
  $('phoneUsb').setAttribute('aria-pressed',String(!wireless))
  $('phoneWireless').setAttribute('aria-pressed',String(wireless))
  $('usbSteps').hidden=wireless
  $('wirelessSteps').hidden=!wireless
}
$('phoneUsb').onclick=()=>phoneMethod(false)
$('phoneWireless').onclick=()=>phoneMethod(true)
$('mobileSettings').onclick=async()=>{
  try {await studio.mobileSettings()}
  catch {phoneStatus.textContent='Open Mobile devices manually in Windows Settings.'}
}
$('refreshPhones').onclick=refreshPhones
$('closePhone').onclick=()=>phone.close()
phone.oncancel=e=>{if(phoneInput.disabled) e.preventDefault()}
$('usePhone').onclick=async()=>{
  if(!phoneInput.value) return
  $('videoInput').value=phoneInput.value
  if(!$('videoInput').value) return refreshPhones()
  phoneInput.disabled=$('refreshPhones').disabled=$('closePhone').disabled=$('usePhone').disabled=true
  phoneStatus.textContent='Connecting… Check your phone for a permission request.'
  const connected=await startDevice('video')
  phoneInput.disabled=$('refreshPhones').disabled=$('closePhone').disabled=false
  $('usePhone').disabled=!phoneInput.value
  if(connected) {
    wanted.video=true
    phone.close()
    notify('Camera connected. '+$('cameraInfo').textContent)
  }
}

for (const [id,kind] of [['mic','audio'],['cam','video']]) {
  $(id).onclick = () => {
    wanted[kind]=!streams[kind]
    if(!wanted[kind]) disconnect(kind)
    else startDevice(kind)
  }
  $(id + 'Menu').onclick = () => {
    const settings = $(kind + 'Settings')
    settings.hidden = !settings.hidden
    if (!settings.hidden) refresh(kind).catch(() => notify('Could not list devices.'))
  }
  $(kind + 'Input').onchange = () => { if (streams[kind]) startDevice(kind) }
}

export function shutDown() {
  generation++
  studioActive=false
  delete opening.audio
  delete opening.video
  for(const id of ['mic','cam','audioInput','videoInput','phoneCamera']) $(id).disabled=false
  releaseDevices()
  context?.suspend()
}
document.addEventListener('pointerdown', e => {
  for (const panel of document.querySelectorAll('.settings')) {
    if (!panel.parentElement.contains(e.target)) panel.hidden = true
  }
})
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') $('videoSettings').hidden = $('audioSettings').hidden = true
})

let box
const fit=$('cameraFit')
const deviceFits=new Map()
for(const [value,name] of fitChoices) fit.add(new Option(name,value))
const probe=new OffscreenCanvas(192,108).getContext('2d',{willReadFrequently:true})
let lastProbe=-Infinity,lastAspect,detected,pending
function resetFit() {
  lastProbe=-Infinity
  lastAspect=detected=pending=undefined
  $('fitStatus').textContent=''
}
fit.onchange=()=>{
  deviceFits.set($('videoInput').value,fit.value)
  resetFit()
}
function cameraRatio() {
  const aspect=camera.videoWidth/camera.videoHeight
  if(!Number.isFinite(aspect) || aspect<=0) return 4/3
  if(lastAspect!==aspect) {resetFit();lastAspect=aspect}
  const now=performance.now()
  if(fit.value==='auto' && now-lastProbe>=350) {
    lastProbe=now
    probe.drawImage(camera,0,0,192,108)
    const ratio=detectPicture(probe.getImageData(0,0,192,108).data,192,108,aspect)
    // Require a second matching sample before changing an established crop.
    if(ratio!=null) {
      if(detected==null || Math.abs(ratio-pending)<.025) {
        if(detected==null || Math.abs(ratio-detected)>.025) detected=ratio
        pending=undefined
      } else pending=ratio
    }
    $('fitStatus').textContent=detected<Math.min(aspect,4/3)?'Black side bars cropped':''
  }
  return pictureRatio(fit.value,detected,aspect)
}
for(const [key,name] of shapes) $('shape').add(new Option(name,key))
if(shapes.some(([value])=>value===localStorage.cameraShape)) $('shape').value=localStorage.cameraShape
shapePicker($('shape'))
const border=cameraBorder(Number(localStorage.borderWidth),localStorage.borderColor)
$('shape').closest('label').nextElementSibling.after(borderControls('camera',border,(key,value)=>{
  border[key]=value
  localStorage[key]=value
}))
$('cameraQuality').value=localStorage.cameraQuality || '480'
$('cameraQuality').onchange=()=>{
  localStorage.cameraQuality=$('cameraQuality').value
  if(streams.video) startDevice('video')
}
const shape=()=>$('shape').value
function position(rect) {
  box = cameraBox(rect, shape())
  for (const [key, value] of Object.entries({ left: box.x, top: box.y, width: box.width, height: box.height })) {
    overlay.style[key] = value * 100 + '%'
  }
}
position({ x: .765, y: .59, width: .205 })
$('shape').onchange = () => {
  localStorage.cameraShape=shape()
  position(box)
}
overlay.onpointerdown = event => {
  const { width, height } = $('canvas').getBoundingClientRect()
  const initial = box
  const resize = $('handle').contains(event.target)
  overlay.setPointerCapture(event.pointerId)
  overlay.onpointermove = move => {
    const dx = (move.clientX - event.clientX) / width
    const dy = (move.clientY - event.clientY) / height
    position(resize ? { ...initial, width: initial.width + (dx + dy * initial.width / initial.height) / 2 }
      : { ...initial, x: initial.x + dx, y: initial.y + dy })
  }
}
overlay.onlostpointercapture = () => { overlay.onpointermove = null }
overlay.onkeydown = e => {
  const delta = { ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1], '+': [0,0,1], '-': [0,0,-1] }[e.key]
  if (!delta) return
  e.stopPropagation()
  e.preventDefault()
  position({ x: box.x + delta[0]*.015, y: box.y + delta[1]*.015, width: box.width + (delta[2] || 0)*.015 })
}

const monitor=$('micMonitor'),readout=$('micReading'),wave=$('micWave')
const pen=wave.getContext('2d'),bars=new Float32Array(38)
let peak=0,held=0,nextReading=0
function resetMeter() {
  peak=held=nextReading=0
  bars.fill(0)
  pen.clearRect(0,0,wave.width,wave.height)
  monitor.dataset.level='off'
  readout.textContent='Off'
  readout.setAttribute('aria-valuenow','-60')
  readout.setAttribute('aria-valuetext','Microphone off')
}
export function level() {return Math.min(128,Math.round(peak*128))}
export function updateMeter() {
  if(!input) return
  analyser.getFloatTimeDomainData(samples)
  peak=0
  for(let i=0;i<samples.length;i++) peak=Math.max(peak,Math.abs(samples[i]))
  if(!streams.audio.active || streams.audio.getAudioTracks()[0].muted) peak=0
  held=Math.max(held,peak)
  const now=performance.now()
  if(now>=nextReading) {
    const db=Math.min(0,Math.round(20*Math.log10(held)))
    readout.textContent=db < -60?'Quiet':db+' dB'
    readout.setAttribute('aria-valuenow',String(Math.max(-60,db)))
    readout.setAttribute('aria-valuetext',db < -60?'Quiet':db+' dBFS')
    monitor.dataset.level=db>=-1?'clip':db>=-6?'high':'live'
    $('level').value=held
    nextReading=now+200
    held=0
  }
  bars.copyWithin(0,1)
  bars[bars.length-1]=peak
  pen.clearRect(0,0,wave.width,wave.height)
  for(let i=0;i<bars.length;i++) {
    const p=bars[i],h=Math.min(60,Math.max(3,Math.round(60*Math.sqrt(p))))
    pen.fillStyle=p>=.89?'#d72e54':p>=.5?'#cc7a08':p<.001?'#9fcfc5':'#11866e'
    pen.fillRect(i*6,(wave.height-h)/2,4,h)
  }
}

export function cameraState() {
  const visible=!!streams.video && camera.readyState>=2
  const nativeRatio=visible?Math.min(4/3,camera.videoWidth/camera.videoHeight):4/3
  return { ...box,...border,shape:shape(),circle:shape()==='circle',mirror:$('mirror').checked,visible,
    nativeRatio,pictureRatio:visible?cameraRatio():4/3 }
}

// Keep the centered 4:3 source so the editor can change the crop and mirror.
export function captureCamera(c,visible) {
  const {width,height}=c.canvas
  if (!visible) { c.fillStyle='black'; c.fillRect(0,0,width,height); return }
  // Keep all the vertical detail. True portrait sources are centered in
  // the editable 4:3 track and cropped by their recorded ratio on playback.
  const w=height*camera.videoWidth/camera.videoHeight
  if(w<width) {c.fillStyle='black';c.fillRect(0,0,width,height)}
  c.drawImage(camera,(width-w)/2,0,w,height)
}

export function composite(c) {
  if (!streams.video || camera.readyState < 2) return
  const x = box.x * c.canvas.width, y = box.y * c.canvas.height
  const w = box.width * c.canvas.width, h = box.height * c.canvas.height
  const dh=fillHeight(w,h,cameraRatio()),dw=dh*camera.videoWidth/camera.videoHeight
  c.save()
  c.translate(x + w/2, y + h/2)
  if ($('mirror').checked) c.scale(-1,1)
  cameraOutline(c,shape(),w,h,c.canvas.width)
  c.clip()
  c.drawImage(camera,-dw/2,-dh/2,dw,dh)
  strokeCamera(c,border)
  c.restore()
}
