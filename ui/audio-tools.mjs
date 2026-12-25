import { $, notify } from './common.mjs'
import { timecode } from '/shared/model.mjs'
import { isVoice } from '/shared/versions.mjs'
import { pauses, shorten } from '/shared/speech.mjs'

studio.onCleanupProgress((current,total)=>{
  $('cleanStatus').textContent='Processing clip '+current+' of '+total+'…'
})

function scope(id,clip) {
  const field=$(id)
  const one=clip && isVoice(clip)
  field.options[0].disabled=!one
  field.value=one?'one':'all'
  return field
}

export function cleanNarration({edit,take,preview,mutate},clip) {
  preview.pause()
  const dialog=$('cleanup'),message=$('cleanStatus'),apply=$('cleanApply')
  const choice=scope('cleanScope',clip)
  let busy=false,cancel=false
  function controls(value) {
    busy=value
    choice.disabled=apply.disabled=$('reduceNoise').disabled=$('normalize').disabled=value
    $('cleanCancel').textContent=value?'Stop':'Cancel'
  }
  message.textContent=''
  dialog.oncancel=e=>{e.preventDefault();$('cleanCancel').click()}
  $('cleanCancel').onclick=()=>{
    if(!busy) return dialog.close()
    cancel=true
    studio.cancelProcessing()
  }
  apply.onclick=async()=>{
    const noise=$('reduceNoise').checked,normalize=$('normalize').checked
    const clips=choice.value==='one'?[clip]:edit.audio.filter(isVoice)
    if(!noise && !normalize) {message.textContent='Choose at least one option.';return}
    if(!clips.length) {message.textContent='Add narration first.';return}
    cancel=false
    controls(true)
    try {
      const files=await studio.cleanVoice(take.id,clips.map(c=>({file:c.file,offset:c.offset,length:c.length,noise,normalize})))
      cancel=false
      const replacements=new Map()
      for(const [index,c] of clips.entries()) {
        const file=files[index]
        const item={...c,file,narration:true,offset:0,limit:c.length}
        delete item.slot
        delete item.version
        replacements.set(c,item)
      }
      mutate(()=>{edit.audio=edit.audio.map(c=>replacements.get(c)||c)})
      dialog.close()
      notify('Narration updated. Undo restores the original sound.')
    } catch(error) {message.textContent=error.message}
    finally {
      if(cancel) message.textContent='Stopped. Your narration is unchanged.'
      controls(false)
    }
  }
  dialog.showModal()
}

export function findPauses({edit,take,preview,mutate,waves,clearRange},clip) {
  preview.pause()
  const dialog=$('pauses'),list=$('pauseList'),summary=$('pauseSummary')
  const action=$('shorten'),all=$('pauseAll'),choice=scope('pauseScope',clip)
  let timer,gaps=[]
  const selected=()=>gaps.filter((_,i)=>list.children[i].querySelector('input').checked)
  function count() {
    const keep=selected()
    all.checked=!!gaps.length && gaps.length===keep.length
    all.indeterminate=!!keep.length && !all.checked
    all.disabled=!gaps.length
    action.disabled=!keep.length
    summary.textContent=gaps.length?keep.length+' of '+gaps.length+' selected · '+keep.reduce((n,g)=>n+g.to-g.from,0).toFixed(1)+' s shorter':'No matching pauses'
  }
  all.onchange=()=>{
    for(const box of list.querySelectorAll('input')) box.checked=all.checked
    count()
  }
  function scan() {
    clearTimeout(timer)
    preview.pause()
    list.replaceChildren()
    gaps=[]
    count()
    try {
      const matches=pauses(edit,choice.value==='one'?clip.id:null,c=>waves.levels(take.id,c),+$('pauseLength').value,+$('pauseLevel').value)
      if(!matches) {
        summary.textContent='Reading the waveforms…'
        timer=setTimeout(scan,300)
        return
      }
      gaps=matches
      for(const gap of gaps) {
        const row=document.createElement('div'),label=document.createElement('label'),box=document.createElement('input')
        row.className='info'
        box.type='checkbox'
        box.checked=true
        box.onchange=count
        label.className='row'
        label.append(box,'Slide '+gap.slide+' · '+timecode(gap.start,true)+' – '+timecode(gap.end,true))
        const duration=document.createElement('mark')
        duration.textContent=(gap.end-gap.start).toFixed(1)+' s'
        label.append(duration)
        const review=document.createElement('button')
        review.textContent='Listen'
        review.onclick=()=>{
          const playing=review.classList.contains('chosen')
          preview.pause()
          for(const el of list.querySelectorAll('button')) {el.classList.remove('chosen');el.textContent='Listen'}
          if(playing) return
          review.classList.add('chosen')
          review.textContent='Stop'
          preview.seek(Math.max(0,gap.start-.7))
          preview.play(gap.end+.7,()=>{review.classList.remove('chosen');review.textContent='Listen'})
        }
        row.append(label,review)
        list.append(row)
      }
      count()
    } catch(error) {summary.textContent=error.message}
  }
  choice.onchange=$('pauseLength').onchange=$('pauseLevel').onchange=scan
  action.onclick=()=>{
    const cuts=selected()
    dialog.close()
    mutate(()=>{
      shorten(edit,cuts,take.versions)
      preview.time=cuts[0].from
      clearRange()
    })
  }
  dialog.onclose=()=>{clearTimeout(timer);preview.pause()}
  dialog.showModal()
  scan()
}
