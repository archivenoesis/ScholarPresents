import { MediaStreamAudioTrackSource, OggOutputFormat, WavOutputFormat, Output, StreamTarget } from '/vendor/media.mjs'
import { SessionClock, timecode } from '/shared/model.mjs'
import { $, label } from './common.mjs'
import { countdown } from './countdown.mjs'

// Home keeps Studio's camera and slide mixer off. Only this microphone
// track goes to the audio file, including when a project is already open.
const dialog=$('audioRecorder'), input=$('voiceInput'), format=$('voiceFormat')
const state=$('voiceState'), message=$('voiceMessage'), timer=$('voiceTimer')
let stream, context, frame, request=0, recording, busy=false

function controls() {
  $('voiceCountdown').disabled=input.disabled=format.disabled=busy || !!recording
  $('closeAudio').hidden=$('startAudio').hidden=!!recording
  $('closeAudio').disabled=busy
  $('startAudio').disabled=busy || !stream?.active
  $('pauseAudio').hidden=$('stopAudio').hidden=!recording
  $('pauseAudio').disabled=$('stopAudio').disabled=busy
  state.classList.toggle('live',!!recording && !recording.source.paused && !busy)
}

function release() {
  request++
  cancelAnimationFrame(frame)
  stream?.getTracks().forEach(track=>track.stop())
  stream=null
  context?.close()
  context=null
  $('voiceMeter').value=0
}

function problem(error) {
  state.textContent='Unable to record'
  message.textContent=error.name==='NotAllowedError'
    ? 'Allow microphone access in your system privacy settings and try again.'
    : error.message.replace(/^Error invoking remote method '[^']+': Error: /,'')
}

async function monitor() {
  release()
  const token=request, deviceId=input.value
  state.textContent='Opening microphone…'
  message.textContent=''
  controls()
  try {
    const mic=await navigator.mediaDevices.getUserMedia({
      audio:{deviceId:deviceId?{exact:deviceId}:undefined,sampleRate:48000,channelCount:1},video:false
    })
    if(token!==request || !dialog.open) return mic.getTracks().forEach(t=>t.stop())
    stream=mic
    const track=mic.getAudioTracks()[0]
    track.onended=()=>{
      if(token!==request) return
      if(recording) stop(true)
      else {release();input.value='';state.textContent='Microphone disconnected';controls()}
    }
    context=new AudioContext()
    const analyser=context.createAnalyser()
    context.createMediaStreamSource(mic).connect(analyser)
    const samples=new Float32Array(analyser.fftSize)
    function draw() {
      analyser.getFloatTimeDomainData(samples)
      let peak=0
      for(const sample of samples) peak=Math.max(peak,Math.abs(sample))
      $('voiceMeter').value=Math.sqrt(peak)
      if(recording) timer.textContent=timecode(recording.clock.elapsed)
      frame=requestAnimationFrame(draw)
    }
    draw()
    const devices=await navigator.mediaDevices.enumerateDevices()
    if(token!==request) return
    input.replaceChildren(new Option('System default',''))
    for(const d of devices) {
      if(d.kind==='audioinput' && d.deviceId && d.deviceId!=='default')
        input.add(new Option(d.label || 'Microphone '+input.length,d.deviceId))
    }
    input.value=deviceId
    state.textContent='Ready'
  } catch(error) {
    if(token!==request) return
    release()
    input.value=''
    problem(error)
  }
  controls()
}

$('recordAudio').onclick=()=>{
  timer.textContent=timecode(0)
  dialog.showModal()
  monitor()
}
input.onchange=monitor
dialog.oncancel=e=>{if(busy || recording) e.preventDefault()}
dialog.onclose=release
$('closeAudio').onclick=()=>dialog.close()

$('startAudio').onclick=async()=>{
  busy=true
  controls()
  let opened=false,output
  try {
    const wav=format.value==='wav'
    opened=await studio.beginAudio(format.value)
    if(!opened) return
    if(!await countdown()) return await studio.abort()
    if(!stream?.active) throw Error('Reconnect your microphone and try again.')
    const target=new StreamTarget(new WritableStream({
      write:({position,data})=>studio.write(position,data)
    }))
    output=new Output({format:wav?new WavOutputFormat():new OggOutputFormat(),target})
    const source=new MediaStreamAudioTrackSource(stream.getAudioTracks()[0],
      wav?{codec:'pcm-s16'}:{codec:'opus',bitrate:96000},{timestampBase:'zero'})
    output.addAudioTrack(source)
    source.errorPromise.catch(error=>{
      if(recording?.source===source) stop(false,error)
    })
    await output.start()
    if(!stream?.active) throw Error('Reconnect your microphone and try again.')
    recording={output,source,clock:new SessionClock()}
    state.textContent='Recording'
    message.textContent=''
    label('pauseAudio','Pause','Pause')
  } catch(error) {
    await output?.cancel().catch(()=>{})
    if(opened) await studio.abort()
    problem(error)
  } finally {busy=false;controls()}
}

$('pauseAudio').onclick=()=>{
  const {source,clock}=recording
  if(source.paused) {source.resume();clock.resume()}
  else {source.pause();clock.pause()}
  state.textContent=source.paused?'Paused':'Recording'
  if(source.paused) label('pauseAudio','Play','Resume')
  else label('pauseAudio','Pause','Pause')
  controls()
}

async function stop(disconnected=false,failure) {
  if(!recording || busy) return
  busy=true
  const {source,output,clock}=recording
  clock.pause()
  controls()
  state.textContent='Saving…'
  try {
    if(failure) throw failure
    source.close()
    await output.finalize()
    const file=await studio.finish()
    $('projectStatus').textContent=(disconnected?'Microphone disconnected. ':'')+'Audio saved to '+file
    dialog.close()
  } catch(error) {
    await output.cancel().catch(()=>{})
    await studio.abort()
    problem(error)
  } finally {
    release()
    recording=null
    busy=false
    controls()
  }
}
$('stopAudio').onclick=()=>stop()
