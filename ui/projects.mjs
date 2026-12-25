import { $,during,notify } from './common.mjs'
import { prepareSwitch,clearEditor } from './editor.mjs'
import { shutDown } from './devices.mjs'
import { selectState,flushState } from './project-state.mjs'

export function setupHome(load,hideMedia) {
  const home=$('projects'),list=$('projectList'),confirm=$('removeProject')
  let busy=false
  const current=()=>document.body.dataset.project||null
  let items=[],menu=null
  let pins=new Set()
  try {pins=new Set(JSON.parse(localStorage.pinnedProjects||'[]'))} catch {}
  const date=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'})
  const icon=name=>lucide.createElement(lucide.icons[name])
  const action=(name,title,fn)=>{
    const button=document.createElement('button')
    button.className='square'
    button.title=title
    button.setAttribute('aria-label',title)
    button.append(icon(name))
    button.onclick=fn
    return button
  }
  function closeMenu() {
    if(menu) {
      menu.hidden=true
      menu.previousElementSibling.setAttribute('aria-expanded','false')
      menu=null
    }
  }
  home.addEventListener('click',closeMenu)
  home.addEventListener('keydown',e=>{
    if(e.key==='Escape' && menu) {e.preventDefault();closeMenu()}
  })
  const folder=id=>task(async()=>{
    const error=await studio.projectFolder(id)
    if(error) throw Error(error)
  })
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
    await flushState()
    await prepareSwitch()
    let message
    await load(file,false,async pageCount=>{
      if(importing) {
        Object.assign(file,await studio.saveDeck(id))
        id=file.notesKey
      }
      shutDown()
      const {settings,embedded,warning}=await studio.selectProject(id,pageCount)
      const groups=selectState(id,settings,embedded)
      const slides=Object.keys(embedded?.media||{})
      message=warning || (slides.length===1?'Embedded video ready on slide '+slides[0]+'. Press Play on the video.':
        slides.length?'Embedded videos ready on '+slides.length+' slides. Press Play on a video.':'')
      clearEditor()
      document.body.dataset.project=id||''
      if(groups) message=groups.length+' slides · Timed animation steps stay inside each slide.'
      return groups
    })
    if(message) notify(message)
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
      pins.delete(item.id)
      localStorage.pinnedProjects=JSON.stringify([...pins])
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
    items=data.items
    $('loose').hidden=!data.loose
    $('loose').querySelector('span').textContent='Earlier recordings ('+data.loose+')'
    draw()
  }
  function draw() {
    closeMenu()
    $('closeProjects').hidden=!current() && $('editorTab').disabled
    const query=$('projectSearch').value.trim().toLowerCase()
    const visible=items.filter(item=>(item.name+' '+(item.source||'')).toLowerCase().includes(query))
      .sort((a,b)=>Number(pins.has(b.id))-Number(pins.has(a.id)) || b.updated-a.updated)
    list.replaceChildren()
    if(!visible.length) {
      const empty=document.createElement('section')
      const title=document.createElement('strong'),hint=document.createElement('p')
      title.textContent=items.length?'No matching projects':'No recent projects yet'
      hint.textContent=items.length?'Try another project or deck name.':'Create a blank project or open a PowerPoint, PDF or HTML file.'
      empty.append(icon('Presentation'),title,hint)
      list.append(empty)
    }
    for(const item of visible) {
      const row=document.createElement('div')
      const open=document.createElement('button'),del=document.createElement('button')
      const title=document.createElement('strong'),meta=document.createElement('small')
      title.textContent=item.name
      meta.textContent=(item.source||'No deck yet')+' · '+count(item.count)+(item.id===current()?' · Open':'')
      open.className='openProject'
      const text=document.createElement('span'),time=document.createElement('time')
      text.append(title,meta)
      time.textContent=date.format(item.updated)
      open.append(icon('Presentation'),text,time)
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
      const pin=action('Pin','Pin '+item.name,()=>{
        if(pins.has(item.id)) pins.delete(item.id)
        else pins.add(item.id)
        localStorage.pinnedProjects=JSON.stringify([...pins])
        draw()
      })
      pin.setAttribute('aria-pressed',String(pins.has(item.id)))
      pin.title=pins.has(item.id)?'Unpin project':'Pin to top'
      const options=document.createElement('section')
      options.className='projectOptions'
      options.hidden=true
      const more=action('Ellipsis','More options for '+item.name,e=>{
        e.stopPropagation()
        const prior=menu
        closeMenu()
        if(prior===options) return
        menu=options
        options.hidden=false
        more.setAttribute('aria-expanded','true')
        options.classList.toggle('above',more.getBoundingClientRect().bottom+120>innerHeight)
      })
      more.classList.add('moreProject')
      more.setAttribute('aria-expanded','false')
      const reveal=action('FolderOpen','Open project folder',()=>folder(item.id))
      reveal.append('Open project folder')
      del.append('Delete project')
      options.append(reveal,del)
      row.append(open,videos,pin,more,options)
      list.append(row)
    }
  }
  $('projectSearch').oninput=draw
  $('homeUpdates').onclick=()=>$('checkUpdates').click()
  $('showProjects').onclick=()=>folder(null)
  studio.appVersion().then(v=>$('homeVersion').textContent='v'+v)
  $('home').onclick=()=>task(async()=>{
    hideMedia()
    shutDown()
    await prepareSwitch()
    await flushState()
    $('projectSearch').value=''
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
  $('newProject').onclick=()=>{
    $('newProjectName').showModal()
    $('projectName').focus()
  }
  $('cancelCreate').onclick=()=>$('newProjectName').close()
  $('createProject').onsubmit=event=>{
    event.preventDefault()
    $('newProjectName').close()
    task(async()=>{
      const file=await studio.newProject($('projectName').value)
      await activate(file,file.notesKey)
      finish()
    })
  }
  home.oncancel=e=>{if(busy || $('closeProjects').hidden)e.preventDefault()}
  $('closeProjects').onclick=()=>{if(!busy)finish()}
  $('keepProject').onclick=()=>confirm.close()
}
