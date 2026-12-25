import { $ } from './common.mjs'

const options=document.querySelectorAll('[data-count]')
for(const field of options) {
  for(const s of [0,3,5,10]) field.add(new Option(s?s+' s':'Off',s))
  field.value=localStorage.countdown||'0'
  field.onchange=()=>{
    for(const other of options) other.value=field.value
    localStorage.countdown=field.value
  }
}

export function countdown(preview=false) {
  const seconds=Number($('recordCountdown').value)
  if(!seconds) return true
  return new Promise(resolve=>{
    const dialog=$('countdown')
    let timer
    function done(ok) {
      clearInterval(timer)
      dialog.close()
      resolve(ok)
    }
    $('countHint').textContent=preview?'Previous footage will play before recording.':''
    $('countCancel').onclick=()=>done(false)
    $('countSkip').onclick=()=>done(true)
    dialog.oncancel=e=>{e.preventDefault();done(false)}
    dialog.showModal()
    const end=performance.now()+seconds*1000
    function tick() {
      const left=Math.ceil((end-performance.now())/1000)
      if(left<=0) return done(true)
      $('countNumber').value=left
    }
    tick()
    timer=setInterval(tick,80)
  })
}
