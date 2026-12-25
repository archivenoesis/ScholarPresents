import { $ } from './common.mjs'
import { Preview } from './preview.mjs'
import { leadInRange } from '/shared/timeline.mjs'

const choice=$('leadSeconds')
choice.onchange=()=>{localStorage.leadSeconds=choice.value}

export function configureLeadIn({clip}) {
  $('leadChoice').hidden=clip?.start===0
  $('leadChoice').title=clip?'Play the end of the preceding slide':'Play the end of the edited recording'
  choice.value=localStorage.leadSeconds || '0'
}

// Use an independent player so cancelling preserves the editor playhead.
// Release every audio source before the caller opens the recording sink.
export async function playLeadIn({take,edit,clip,seconds=Number(choice.value)}) {
  const range=leadInRange(edit,clip,seconds)
  if(!range) return true
  const dialog=$('leadPreview'),canvas=$('leadCanvas')
  const {start,end}=range
  canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height)
  $('leadTitle').textContent=clip?'Previous slide':'End of recording'
  $('leadRemaining').textContent='Loading preview…'
  let timer,player
  try {
    return await new Promise((resolve,reject)=>{
      const record=()=>resolve(true)
      $('leadCancel').onclick=()=>resolve(false)
      $('leadSkip').onclick=record
      dialog.oncancel=e=>{e.preventDefault();resolve(false)}
      dialog.showModal()
      player=new Preview(take,()=>{
        if(!player.running) {
          if(canvas.dataset.ready!=='true') return
          player.play(end,record)
        }
        $('leadRemaining').textContent='Recording in '+Math.ceil(end-player.time)+' s'
      },canvas)
      player.change(edit)
      player.seek(start)
      timer=setTimeout(()=>reject(Error('Preview stalled. Check your media or turn off the preview to record.')),15000+(end-start)*1000)
    })
  } finally {
    clearTimeout(timer)
    player?.close()
    dialog.close()
    $('leadCancel').onclick=$('leadSkip').onclick=dialog.oncancel=null
  }
}
