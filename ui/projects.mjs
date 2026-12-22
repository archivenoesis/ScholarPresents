import { $,during } from './common.mjs'
import { prepareSwitch,clearEditor } from './editor.mjs'
import { shutDown } from './devices.mjs'

export function setupHome(load,hideMedia) {
  const home=$('projects'),list=$('projectList'),confirm=$('removeProject')
  let busy=false
  const current=()=>document.body.dataset.project||null
  async function task(fn) {
    if(busy) return
    busy=true
    $('projectStatus').textContent=''
    home.setAttribute('aria-busy','true')
    try {await fn()}
    catch(error) {
      $('projectStatus').textContent=error.message.replace(/^Error invoking remote method '[^']+': Error: /,'')
      if(!home.open) home.showModal()
    } finally {busy=false;home.removeAttribute('aria-busy')}
  }
  async function activate(file,id,importing=false) {
    if(!file) return
    await prepareSwitch()
    await load(file,false,async()=>{
      if(importing) {
        Object.assign(file,await studio.saveDeck(id))
        id=file.notesKey
      }
      shutDown()
      await studio.selectProject(id)
      clearEditor()
      document.body.dataset.project=id||''
    })
  }
  async function loose() {
    await activate({name:'Start a presentation',empty:true},null)
  }
  function finish() {
    $('projectName').value=''
    home.close()
  }
  function remove(item) {
    $('removeSummary').textContent=item.name+' · '+count(item.count)
    $('confirmProject').onclick=()=>task(async()=>{
      confirm.close()
      if(item.id===current()) await loose()
      await studio.deleteProject(item.id)
      localStorage.removeItem('slide-items:'+item.id)
      for(const key of Object.keys(localStorage)) {
        if(key.startsWith(JSON.stringify(['speaker-notes',item.id]).slice(0,-1)+',')) localStorage.removeItem(key)
      }
      await render()
      $('projectStatus').textContent='Project moved to the system trash.'
    })
    confirm.showModal()
  }
  const count=n=>n+' recording'+(n===1?'':'s')
  async function render() {
    const data=await studio.projects()
    list.replaceChildren()
    if(!data.items.length) list.textContent='Start empty with New project, or create a project from an existing deck.'
    for(const item of data.items) {
      const row=document.createElement('div')
      const open=document.createElement('button'),del=document.createElement('button')
      const title=document.createElement('strong'),meta=document.createElement('small')
      title.textContent=item.name
      meta.textContent=(item.source||'No deck yet')+' · '+count(item.count)+(item.id===current()?' · Open':'')
      open.className='openProject'
      open.append(title,meta)
      open.onclick=()=>task(async()=>{
        if(item.id!==current()) await activate(await studio.openProject(item.id),item.id)
        finish()
        $('studioTab').click()
      })
      const videos=document.createElement('button')
      videos.textContent='Recordings'
      videos.disabled=!item.count
      videos.className='outline'
      videos.onclick=()=>task(async()=>{
        if(item.id!==current()) await activate(await studio.openProject(item.id),item.id)
        finish()
        $('library').click()
      })
      del.className='square deleteProject'
      del.title='Delete project'
      del.setAttribute('aria-label','Delete project '+item.name)
      del.append(lucide.createElement(lucide.icons.Trash2))
      del.onclick=()=>remove(item)
      row.append(open,videos,del)
      list.append(row)
    }
    $('loose').hidden=!data.loose
    $('loose').querySelector('span').textContent='Earlier recordings ('+data.loose+')'
  }
  $('home').onclick=()=>task(async()=>{
    hideMedia()
    shutDown()
    await prepareSwitch()
    home.showModal()
    await render()
  })
  $('loose').onclick=()=>task(async()=>{
    await loose()
    finish()
    $('library').click()
  })
  async function importDeck(id,sample=false) {
    const file=await studio.importProject(sample)
    if(!file) return
    try { await activate(file,id,true) }
    finally { await studio.cancelDeck() }
    if(home.open) finish()
  }
  $('open').title='Open a deck as a new project'
  $('open').onclick=()=>during('Opening presentation…',()=>importDeck(null))
  $('importFirst').onclick=()=>during('Importing presentation…',()=>importDeck(current()))
  $('fromDeck').onclick=()=>task(()=>importDeck(null))
  $('trySample').onclick=()=>task(()=>importDeck(null,true))
  $('createProject').onsubmit=event=>{
    event.preventDefault()
    task(async()=>{
      const file=await studio.newProject($('projectName').value)
      await activate(file,file.notesKey)
      finish()
    })
  }
  home.oncancel=e=>{if(busy)e.preventDefault()}
  $('closeProjects').onclick=()=>{if(!busy)finish()}
  $('keepProject').onclick=()=>confirm.close()
}
