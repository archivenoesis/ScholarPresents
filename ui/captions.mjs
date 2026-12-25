import { $ } from './common.mjs'
import { captionsFor, srt } from '/shared/speech.mjs'

export function openCaptions({edit,take,preview,mutate}) {
  preview.pause()
  const dialog=$('captions'),list=$('capList'),status=$('capStatus'),generate=$('capGenerate')
  const saved=edit.captions||[]
  let job,ready=false
  function buttons() {
    for(const id of ['capSave','capAdd','capLanguage','capGenerate','capClose']) $(id).disabled=!!job
    $('capExport').disabled=!!job || !list.children.length
    list.inert=!!job
    $('capCancel').textContent=job?'Stop':'Cancel'
    generate.textContent=ready?(list.children.length?'Regenerate':'Generate'):'Download & generate · 44 MB'
  }
  function add({start,end,text}) {
    const row=document.createElement('div')
    row.className='captionRow'
    for(const [label,value] of [['Start',start],['End',end]]) {
      const input=document.createElement('input')
      Object.assign(input,{type:'number',min:0,step:'.001',value:Number(value.toFixed(3))})
      input.setAttribute('aria-label',label+' in seconds')
      row.append(input)
    }
    const field=document.createElement('textarea')
    field.value=text
    field.rows=2
    field.setAttribute('aria-label','Caption text')
    const remove=document.createElement('button')
    remove.className='square'
    remove.title='Remove caption'
    remove.setAttribute('aria-label',remove.title)
    remove.append(lucide.createElement(lucide.icons.Trash2))
    remove.onclick=()=>{row.remove();buttons()}
    row.append(field,remove)
    list.append(row)
    return field
  }
  function read() {
    return captionsFor([...list.children].map(row=>{
      const [a,b,c]=row.children
      return {start:a.value,end:b.value,text:c.value}
    }),preview.length)
  }
  list.replaceChildren()
  saved.forEach(add)
  status.textContent='Checking local speech model…'
  buttons()
  generate.disabled=true
  dialog.showModal()
  studio.captionReady().then(installed=>{
    if(!dialog.open || job) return
    ready=installed
    status.textContent=ready?'Local model ready. Generating replaces the draft.':'One-time model download from Hugging Face. Your audio stays here.'
    buttons()
  }).catch(error=>{status.textContent=error.message;buttons()})
  $('capAdd').onclick=()=>{
    const start=Math.min(preview.time,Math.max(0,preview.length-1))
    add({start,end:Math.min(preview.length,start+3),text:''}).focus()
    buttons()
  }
  generate.onclick=async()=>{
    job=new AbortController()
    const {signal}=job
    let worker
    buttons()
    try {
      if(!ready) {
        status.textContent='Downloading and verifying the speech model…'
        ready=await studio.installCaptions()
        signal.throwIfAborted()
      }
      status.textContent='Loading local speech model…'
      const rows=await new Promise((resolve,reject)=>{
        worker=new Worker(new URL('./caption-worker.mjs',import.meta.url),{type:'module'})
        signal.onabort=()=>reject(signal.reason)
        worker.onerror=e=>reject(Error(e.message||'Caption worker stopped.'))
        worker.onmessage=({data})=>{
          if(data.error) reject(Error(data.error))
          else if(data.rows) resolve(data.rows)
          else status.textContent='Transcribing narration… '+data.progress+'%'
        }
        worker.postMessage({take:{id:take.id},edit,language:$('capLanguage').value})
      })
      if(rows.length) {
        list.replaceChildren()
        rows.forEach(add)
      }
      status.textContent=rows.length?'Review the draft before applying it.':'No speech detected. Add a caption manually or check the microphone track.'
    } catch(error) {status.textContent=signal.aborted?'Generation stopped.':error.message}
    finally {worker?.terminate();job=null;buttons()}
  }
  $('capSave').onclick=()=>{
    try {
      const rows=read()
      if(rows.length || saved.length) mutate(()=>{edit.captions=rows})
      dialog.close()
    } catch(error) {status.textContent=error.message}
  }
  $('capExport').onclick=async()=>{
    try {if(await studio.saveCaptions(take.id,srt(read()))) status.textContent='SRT file saved.'}
    catch(error) {status.textContent=error.message}
  }
  $('capClose').onclick=$('capCancel').onclick=()=>{
    if(job) {job.abort();studio.cancelProcessing()}
    else dialog.close()
  }
  dialog.oncancel=e=>{e.preventDefault();$('capCancel').click()}
}
