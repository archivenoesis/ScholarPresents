import { $ } from './common.mjs'

for(const close of document.querySelectorAll('[data-close]')) close.onclick=()=>close.closest('dialog').close()
const labels={recordings:'Recordings',history:'Unused takes',media:'Slides & animations',deck:'Source deck',other:'Other'}
const size=n=>n<1024?n+' B':n<1048576?Math.ceil(n/1024)+' KB':n<1073741824?(n/1048576).toFixed(1)+' MB':(n/1073741824).toFixed(2)+' GB'
for(const [key,name] of Object.entries(labels)) {
  const item=document.createElement('span')
  item.className=key
  item.textContent=name
  $('storageLegend').append(item)
}
$('showStorage').onclick=async()=>{
  const list=$('storageList'),summary=$('storageSummary')
  list.replaceChildren()
  summary.textContent='Calculating project sizes…'
  $('storage').showModal()
  try {
    const projects=await studio.storage()
    summary.textContent=size(projects.reduce((n,p)=>n+p.total,0))+' on this device · '+projects.length+' project folder'+(projects.length===1?'':'s')
    for(const {id,name,sizes,total,unused} of projects) {
      const row=document.createElement('section'),title=document.createElement('div'),bar=document.createElement('div')
      const label=document.createElement('strong'),amount=document.createElement('b'),detail=document.createElement('small')
      title.className='info'
      label.textContent=name
      amount.textContent=size(total)
      title.append(label,amount)
      bar.className='storageBar'
      const parts=[]
      for(const [key,bytes] of Object.entries(sizes)) {
        if(!bytes) continue
        const segment=document.createElement('span')
        segment.className=key
        segment.style.width=bytes/total*100+'%'
        segment.title=labels[key]+' · '+size(bytes)
        bar.append(segment)
        parts.push(segment.title)
      }
      detail.textContent=parts.join('   /   ')+(unused?'   /   '+unused+' inactive':'')
      row.append(title,bar,detail)
      if(id) {
        const button=document.createElement('button')
        button.textContent='Open folder'
        button.onclick=async()=>{
          const error=await studio.projectFolder(id)
          if(error) summary.textContent=error
        }
        title.append(button)
      }
      list.append(row)
    }
  } catch(error) { summary.textContent=error.message }
}
