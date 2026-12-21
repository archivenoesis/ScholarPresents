import { $, label, notify } from './common.mjs'
import { cameraBox,radius,shapes } from '/shared/model.mjs'

const camera = document.createElement('video')
camera.muted = true
camera.playsInline = true
const overlay = $('overlay')
const streams = {}
let context, destination, analyser, input
const samples = new Uint8Array(256)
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
}

function disconnect(kind) {
  streams[kind]?.getTracks().forEach(t => t.stop())
  streams[kind] = null
  if (kind === 'video') {
    camera.srcObject = null
    overlay.hidden = true
  } else {
    input?.disconnect()
    input = null
    $('level').value = 0
  }
  indicator(kind, false)
}

export function releaseDevices() {
  disconnect('audio')
  disconnect('video')
}

async function refresh(kind) {
  const select = $(kind + 'Input')
  const current = select.value
  select.replaceChildren(new Option('System default', ''))
  const devices = await navigator.mediaDevices.enumerateDevices()
  for (const d of devices.filter(d => d.kind === kind + 'input' && d.deviceId && d.deviceId !== 'default')) {
    select.add(new Option(d.label || 'Device ' + select.length, d.deviceId))
  }
  select.value = current
  if (select.selectedIndex === -1) select.selectedIndex = 0
}

let generation = 0
async function toggle(kind, replace = false) {
  const audio = kind === 'audio'
  const button = $(audio ? 'mic' : 'cam')
  const select = $(kind + 'Input')
  if (streams[kind] && !replace) return disconnect(kind)
  button.disabled = select.disabled = true
  const token = generation
  let stream
  try {
    const height=+$('cameraQuality').value
    const constraints = audio ? { echoCancellation: true } : { width: { ideal: Math.round(height*16/9) }, height: { ideal: height }, frameRate:{ideal:24} }
    if (select.value) constraints.deviceId = { exact: select.value }
    if (audio) await audioTrack()
    stream = await navigator.mediaDevices.getUserMedia({ [kind]: constraints })
    if (token !== generation) return stream.getTracks().forEach(t => t.stop())
    disconnect(kind)
    streams[kind] = stream
    stream.getTracks()[0].onended = () => {
      if (streams[kind] !== stream) return
      disconnect(kind)
      notify('Device disconnected. Choose a device and turn it on again.')
    }
    if (audio) {
      input = context.createMediaStreamSource(stream)
      input.connect(analyser)
    } else {
      camera.srcObject = stream
      await camera.play()
      $('cameraInfo').textContent='Webcam input '+camera.videoWidth+' × '+camera.videoHeight+'. Quality is limited by the input.'
      overlay.hidden = false
    }
    indicator(kind, true)
    await refresh(kind)
  } catch (error) {
    if (token !== generation) return
    if (streams[kind] === stream) disconnect(kind)
    const device = audio ? 'Microphone' : 'Camera'
    notify(error.name === 'NotAllowedError'
      ? device + ' permission denied. Allow desktop apps in Windows Privacy & security settings, then try again.'
      : device + ' unavailable. Check the selected device, close other apps using it and try again.')
    select.value = ''
  } finally { button.disabled = select.disabled = false }
}

for (const [id,kind] of [['mic','audio'],['cam','video']]) {
  $(id).onclick = () => toggle(kind)
  $(id + 'Menu').onclick = () => {
    const settings = $(kind + 'Settings')
    settings.hidden = !settings.hidden
    if (!settings.hidden) refresh(kind).catch(() => notify('Could not list devices.'))
  }
  $(kind + 'Input').onchange = () => { if (streams[kind]) toggle(kind, true) }
}

export function shutDown() {
  generation++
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
for(const [key,name] of shapes) $('shape').add(new Option(name,key))
$('cameraQuality').value=localStorage.cameraQuality || '480'
$('cameraQuality').onchange=()=>{
  localStorage.cameraQuality=$('cameraQuality').value
  if(streams.video) toggle('video',true)
}
const shape=()=>$('shape').value
function position(rect) {
  box = cameraBox(rect, shape())
  for (const [key, value] of Object.entries({ left: box.x, top: box.y, width: box.width, height: box.height })) {
    overlay.style[key] = value * 100 + '%'
  }
}
position({ x: .765, y: .59, width: .205 })
$('shape').onchange = () => position(box)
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

export function level() {
  if (!input) return 0
  analyser.getByteTimeDomainData(samples)
  let peak = 0
  for (const value of samples) peak = Math.max(peak,Math.abs(value-128))
  return peak
}

export function cameraState() {
  return { ...box,shape:shape(),circle:shape()==='circle',mirror:$('mirror').checked,visible:!!streams.video && camera.readyState>=2 }
}

// Keep the centered 4:3 source so the editor can change the crop and mirror.
export function captureCamera(c,visible) {
  const {width,height}=c.canvas
  if (!visible) { c.fillStyle='black'; c.fillRect(0,0,width,height); return }
  const scale = Math.max(width / camera.videoWidth,height / camera.videoHeight)
  const w = camera.videoWidth*scale, h = camera.videoHeight*scale
  c.drawImage(camera,(width-w)/2,(height-h)/2,w,h)
}

export function composite(c) {
  if (input && !$('audioSettings').hidden) {
    analyser.getByteTimeDomainData(samples)
    $('level').value = Math.max(...samples) / 128 - 1
  }
  if (!streams.video || camera.readyState < 2) return
  const x = box.x * c.canvas.width, y = box.y * c.canvas.height
  const w = box.width * c.canvas.width, h = box.height * c.canvas.height
  const scale = Math.max(w / camera.videoWidth, h / camera.videoHeight)
  const dw = camera.videoWidth * scale, dh = camera.videoHeight * scale
  c.save()
  c.translate(x + w/2, y + h/2)
  if ($('mirror').checked) c.scale(-1,1)
  c.beginPath()
  c.roundRect(-w/2, -h/2, w, h, radius(shape(),w,c.canvas.width))
  c.clip()
  c.drawImage(camera,-dw/2,-dh/2,dw,dh)
  c.lineWidth = 7*c.canvas.width/1280
  c.strokeStyle = 'white'
  c.stroke()
  c.restore()
}
