import { MediaStreamAudioTrackSource, WebMOutputFormat, Output, StreamTarget } from '/vendor/media.mjs'
import { $, notify } from './common.mjs'
import { Preview } from './preview.mjs'
import { countdown } from './countdown.mjs'
import { playLeadIn } from './lead-in.mjs'
import { endOf } from '/shared/timeline.mjs'
import { replaceNarration } from '/shared/speech.mjs'

export function recordNarration({take,edit,preview,mutate},clip) {
  preview.pause()
  const dialog=$('dub'),input=$('dubInput'),lead=$('dubLead'),status=$('dubStatus')
  const player=new Preview(take,()=>{},$('dubCanvas'))
  player.change(edit)
  player.sound=[]
  player.seek(clip.start)
  let cancel,working=false
  $('dubTitle').textContent='Rerecord audio · Slide '+clip.slide+' · '+clip.length.toFixed(1)+' s'
  lead.replaceChildren(...[0,3,5,10].map(s=>new Option(s?s+' s':'Off',s)))
  lead.value=localStorage.leadSeconds||'0'
  lead.onchange=()=>{localStorage.leadSeconds=lead.value}
  $('dubLeadLabel').hidden=!clip.start
  input.replaceChildren(new Option('System default',''))
  navigator.mediaDevices.enumerateDevices().then(devices=>{
    if(!dialog.open || working) return
    for(const d of devices) if(d.kind==='audioinput' && d.deviceId && d.deviceId!=='default') {
      input.add(new Option(d.label||'Microphone '+input.length,d.deviceId))
      if(d.deviceId===$('audioInput').value) input.value=d.deviceId
    }
  }).catch(()=>{})
  function controls() {
    $('dubCancel').disabled=working && !cancel
    $('dubSettings').hidden=$('dubStart').hidden=working
    $('dubStop').hidden=!cancel
  }
  status.textContent=edit.mute?'Narration is muted. Unmute it after recording.':
    clip.media?.some(m=>m.type==='video')?'Any slide video sound mixed into the old narration will also be replaced.':''
  controls()
  dialog.oncancel=e=>{e.preventDefault();$('dubCancel').click()}
  dialog.onclose=()=>player.close()
  $('dubCancel').onclick=()=>cancel?cancel():dialog.close()
  $('dubStart').onclick=async()=>{
    let stream,output,opened=false,timer,stopTimer
    working=true
    controls()
    status.textContent='Opening microphone…'
    try {
      stream=await navigator.mediaDevices.getUserMedia({video:false,audio:{
        deviceId:input.value?{exact:input.value}:undefined,sampleRate:48000,channelCount:1
      }})
      const seconds=clip.start?Number(lead.value):0
      if(!await countdown(seconds) || !await playLeadIn({take,edit,clip,seconds})) {
        status.textContent='Ready to try again.'
        return
      }
      if(!stream.active) throw Error('Reconnect your microphone.')
      await studio.beginVoice(take.id)
      opened=true
      const target=new StreamTarget(new WritableStream({write:({position,data})=>studio.write(position,data)}))
      output=new Output({format:new WebMOutputFormat(),target})
      const track=stream.getAudioTracks()[0]
      const source=new MediaStreamAudioTrackSource(track,{codec:'opus',bitrate:112000},{timestampBase:'zero'})
      output.addAudioTrack(source)
      await output.start()
      const start=performance.now()
      const save=await new Promise((resolve,reject)=>{
        cancel=()=>resolve(false)
        $('dubStop').onclick=()=>resolve(true)
        track.onended=()=>reject(Error('The microphone disconnected. Try again.'))
        source.errorPromise.catch(reject)
        function tick() {
          const remaining=Math.max(0,clip.length-(performance.now()-start)/1000)
          status.textContent='Recording · '+remaining.toFixed(1)+' s remaining'
          $('dubStop').disabled=performance.now()-start<180
        }
        controls()
        tick()
        timer=setInterval(tick,75)
        stopTimer=setTimeout(()=>resolve(true),clip.length*1000)
        player.play(endOf(clip),()=>resolve(true))
      })
      cancel=null
      clearInterval(timer)
      controls()
      player.pause()
      if(!save) {dialog.close();return}
      status.textContent='Saving narration…'
      source.close()
      await output.finalize()
      const file=await studio.finish()
      opened=false
      mutate(()=>{
        replaceNarration(edit,clip,file)
        preview.time=clip.start
      })
      dialog.close()
      notify(edit.captions?.length?'Narration replaced. Check captions for this slide.':'Slide narration replaced. Undo restores the previous audio.')
    } catch(error) {
      status.textContent=error.message
      player.seek(clip.start)
    } finally {
      clearTimeout(stopTimer)
      clearInterval(timer)
      stream?.getTracks().forEach(t=>t.stop())
      if(opened) {
        await output?.cancel().catch(()=>{})
        await studio.abort()
      }
      working=false
      cancel=null
      controls()
    }
  }
  dialog.showModal()
}
