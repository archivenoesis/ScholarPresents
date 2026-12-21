import { $, notify } from './common.mjs'
import { assignScript } from '/shared/scripts.mjs'
import { notesFor, readNote, writeNote } from './notes.mjs'

async function extractWord(bytes) {
  const {unzipSync}=await import('/vendor/fflate.mjs')
  const documentXml=unzipSync(bytes,{filter:entry=>entry.name==='word/document.xml' && entry.originalSize<16000000})['word/document.xml']
  if(!documentXml) throw Error('Could not find the document text. Save an unprotected .docx file.')
  const xml=new DOMParser().parseFromString(new TextDecoder().decode(documentXml),'application/xml')
  if(xml.querySelector('parsererror')) throw Error('This Word file is damaged.')
  return [...xml.getElementsByTagNameNS('*','p')].map(p=>[...p.getElementsByTagNameNS('*','*')]
    .map(n=>n.localName==='t'?n.textContent:n.localName==='br'?'\n':n.localName==='tab'?'\t':'').join('')).join('\n')
}
async function extractPdf(bytes) {
  const pdf=await import('/vendor/pdf/pdf.mjs')
  const task=pdf.getDocument({data:bytes,standardFontDataUrl:'/vendor/pdf/standard_fonts/',cMapUrl:'/vendor/pdf/cmaps/',cMapPacked:true})
  try {
    const doc=await task.promise, pages=[]
    for(let n=1;n<=doc.numPages;n++) {
      const page=await doc.getPage(n)
      const {items}=await page.getTextContent()
      let text='',y=null
      for (const item of items) {
        if(item.str==null) continue
        if(y!==null && Math.abs(item.transform[5]-y)>3 && !text.endsWith('\n')) text+='\n'
        text+=item.str+(item.hasEOL?'\n':'')
        y=item.transform[5]
      }
      pages.push(text.trim())
      page.cleanup()
    }
    if(!pages.some(Boolean)) throw Error('No selectable text was found. Run OCR on the scanned PDF or use a text file.')
    return pages.join('\n\n')
  } finally {await task.destroy()}
}
let deck, data
const status=message=>{ $('scriptInfo').textContent=message }
export function scriptDeck(key,count,current) {
  deck={key,count,current}
}
$('scriptButton').onclick=()=>{
  data=null
  $('mapping').replaceChildren()
  $('notePolicy').value='keep'
  $('applyNotes').disabled=true
  $('conflict').hidden=true
  status('Choose a PDF, Word, text or Markdown file. Your script stays on this device.')
  $('scripts').showModal()
}
$('readScript').onclick=async()=>{
  $('readScript').disabled=$('applyNotes').disabled=true
  $('mapping').replaceChildren()
  $('conflict').hidden=true
  status('Reading script…')
  try {
    const source=await studio.openScript()
    if(!source) return status('Choose a file to continue.')
    const bytes=new Uint8Array(source.bytes)
    const text=source.ext==='pdf'?await extractPdf(bytes):source.ext==='docx'?await extractWord(bytes):new TextDecoder().decode(bytes)
    data=assignScript(text,deck.count)
    let conflicts=0
    for(const item of data.matches) {
      const row=document.createElement('div'), title=document.createElement('strong'), body=document.createElement('span')
      const existing=readNote(deck.key,item.number)
      if(existing) conflicts++
      title.textContent='Slide '+item.number+(existing?' · Has notes':'')
      body.textContent=item.text
      row.append(title,body)
      $('mapping').append(row)
    }
    status(source.name+' · '+data.method+' · '+data.matches.length+' of '+deck.count+' matched.'+
      (data.skipped.length?' Skipping empty or out-of-range sections '+data.skipped.join(', ')+'.':''))
    $('conflict').hidden=!conflicts
    $('applyNotes').disabled=false
  } catch(error) {status(error.message || 'Could not read this script.')}
  finally { $('readScript').disabled=false }
}
$('applyNotes').onclick=()=>{
  const changed=[]
  const policy=$('notePolicy').value
  try {
    for(const item of data.matches) {
      const old=readNote(deck.key,item.number)
      if(old && policy==='keep') continue
      writeNote(deck.key,item.number,old && policy==='append'?old+'\n\n'+item.text:item.text)
      changed.push({number:item.number,old})
    }
  } catch {
    for(const c of changed.reverse()) writeNote(deck.key,c.number,c.old)
    return status('The script could not be saved. Make more room in local storage.')
  }
  $('scripts').close()
  notesFor(deck.key,deck.current(),true)
  notify(changed.length?'Assigned notes to '+changed.length+' slides. Hover over Notes to read them.':'Kept your existing notes.')
}
$('closeScripts').onclick=()=>$('scripts').close()
for(const button of document.querySelectorAll('[data-template]')) button.onclick=async()=>{
  try {if(await studio.template(button.dataset.template)) status('Template saved. Edit its numbered sections, then choose your script.')}
  catch(error) {status(error.message)}
}
