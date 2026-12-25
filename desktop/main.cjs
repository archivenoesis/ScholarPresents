const { app, BrowserWindow, session, ipcMain, dialog, protocol, net, shell } = require('electron')
const { randomUUID,createHash } = require('node:crypto')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
const fs = require('node:fs/promises')
const { createReadStream } = require('node:fs')
const { Readable } = require('node:stream')
const { readDeck, conversionCache, wordText } = require('./convert.cjs')

const updates=require('./updates.cjs')
const root = path.resolve(__dirname, '..')
const origin = 'studio://local'
const page = origin + '/ui/index.html'
protocol.registerSchemesAsPrivileged([{
  scheme: 'studio', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true }
}])

let window, folder, active, sink, rendering
const {makeMp4,cleanBatch}=require('./media-tools.cjs')
const {captionModel,modelFile}=require('./caption-model.cjs')
const {storageReport}=require('./storage.cjs')
const ffmpeg=app.isPackaged?path.join(process.resourcesPath,'media-tools',process.platform==='win32'?'ffmpeg.exe':'ffmpeg'):require('ffmpeg-static')
let processing
async function mediaTask(fn) {
  if(processing) throw Error('Wait for the current media operation.')
  processing=new AbortController()
  try {return await fn(processing.signal)} finally {processing=null}
}
const {projects,isProject}=require('./projects.cjs')
let library,conversions,rootFolder,currentProject=null,pendingDeck,importScan
// Keep one immutable source per open large PDF. Send PDF.js only the
// ranges it requests, including when a user jumps to a distant slide.
const pdfSources=new Map()
function exposeDeck(deck) {
  if(!deck.pdf || deck.pdf.length<4*1024*1024) return deck
  const rangeId=randomUUID(),length=deck.pdf.length
  pdfSources.set(rangeId,deck.pdf)
  return {...deck,rangeId,length,pdf:new Uint8Array(deck.pdf.subarray(0,256*1024))}
}
let savingSlides=Promise.resolve(),slideWrites=0
const updater=updates.controller({
  packaged:app.isPackaged,
  blocked:()=>!!sink || !!rendering || !!processing || recycling || slideWrites>0,
  notify:state=>{
    if(window && !window.isDestroyed()) window.webContents.send('update-status',state)
  }
})
const {validId,recycleRecording}=require('./recordings.cjs')
const {archiveTimers,discard}=require('./history.cjs')
const archives=archiveTimers(project,saveProject)
let recycling=false
const videoPath = id => path.join(folder, id + '.webm')
const dataPath = (id,dir) => path.join(dir, id + '.scholar.json')
const assets = id => path.join(folder, id + '.assets')
const assetTypes = { png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp',
  webm:'video/webm', mp4:'video/mp4', mov:'video/quicktime', m4v:'video/mp4' }

// Separate, app-managed media libraries for each deck. A recording owns
// its own copies so editing a deck cannot change an existing take.
const deckKeys=new Set(['example'])
function mediaFolder(deck) {
  if(!deckKeys.has(deck)) throw Error('Open the deck to add media.')
  if(isProject(deck)) return path.join(library.workspace(deck),'slide-media')
  return path.join(app.getPath('userData'),'slide-media',deck)
}
function mediaFile(deck,name) {
  if(!/^[0-9a-f-]{36}\.[a-z0-9]+$/.test(name) || !Object.hasOwn(assetTypes,path.extname(name).slice(1))) throw Error('Invalid slide asset.')
  return path.join(mediaFolder(deck),name)
}

async function chooseMedia(dir,title,videoOnly=false) {
  const extensions=Object.keys(assetTypes).filter(ext=>!videoOnly || assetTypes[ext].startsWith('video/'))
  const {filePaths}=await dialog.showOpenDialog(window,{title,properties:['openFile'],
    filters:[{name:videoOnly?'Videos':'Images and videos',extensions}]})
  if(!filePaths[0]) return
  const ext=path.extname(filePaths[0]).slice(1).toLowerCase()
  if(!extensions.includes(ext)) throw Error('Choose a supported media file.')
  await fs.mkdir(dir,{recursive:true})
  const file=randomUUID()+'.'+ext
  await fs.copyFile(filePaths[0],path.join(dir,file),fs.constants.COPYFILE_EXCL)
  return {file,name:path.basename(filePaths[0]),type:assetTypes[ext].split('/')[0]}
}

async function serve(request) {
  const url = new URL(request.url)
  const file = decodeURIComponent(url.pathname).slice(1)
  const missing = () => new Response(null, { status: 404 })
  if (url.host !== 'local' || /[\\:\0]/.test(file) || file.split('/').includes('..')) return missing()
  if (/^(ui|shared|vendor)\//.test(file)) {
    return net.fetch(pathToFileURL(path.join(root, file)).href)
  }
  if(file.startsWith('models/whisper-tiny/')) {
    const model=modelFile(app.getPath('userData'),file.slice('models/whisper-tiny/'.length))
    return model?net.fetch(pathToFileURL(model).href):missing()
  }
  if (file.startsWith('slide-media/')) {
    const [,deck,name,...extra]=file.split('/')
    if(extra.length || !deckKeys.has(deck)) return missing()
    try {return await streamFile(request,mediaFile(deck,name),assetTypes[path.extname(name).slice(1)])}
    catch {return missing()}
  }
  if (!active) return missing()
  let source = videoPath(active.id), mime = 'video/webm'
  if (file !== 'video/' + active.id) {
    const [group,id,name,extra] = file.split('/')
    if (group !== 'assets' || id !== active.id || !name || extra !== undefined ||
        !/^(?:slide-\d+\.png|camera\.webm|[a-f\d-]{36}(?:-\d+\.png|(?:\.cam)?\.[a-z0-9]+))$/.test(name)) return missing()
    mime = assetTypes[path.extname(name).slice(1)]
    if (!mime) return missing()
    source = path.join(assets(id),name)
  }
  return streamFile(request,source,mime)
}

async function streamFile(request,source,mime) {
  const { size } = await fs.stat(source)
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') || '')
  const start = range ? Number(range[1]) : 0
  const end = Math.min(size - 1, Number(range?.[2] || size - 1))
  if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } })
  const headers = {
    'Content-Type': mime, 'Content-Length': String(end - start + 1),
    'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store'
  }
  if (range) headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size
  const stream = createReadStream(source, { start, end })
  request.signal.addEventListener('abort', () => stream.destroy(), {once:true})
  return new Response(Readable.toWeb(stream), { status: range ? 206 : 200, headers })
}

async function saveProject(data,dir=folder) {
  const file = dataPath(data.id,dir)
  const temp = file + '.' + randomUUID()
  await fs.writeFile(temp, JSON.stringify(data, null, 2), { flag: 'wx' })
  await fs.rename(temp, file)
}

async function project(id,dir=folder) {
  if (!validId(id)) throw Error('Invalid recording.')
  const data = JSON.parse(await fs.readFile(dataPath(id,dir), 'utf8'))
  await fs.access(path.join(dir,id+'.webm'))
  if (data.id !== id || !Array.isArray(data.markers) || !Array.isArray(data.cuts)) throw Error('Invalid project.')
  return data
}

async function openSink(file, take) {
  if (sink) throw Error('A file is already being written.')
  const temp = file + '.' + randomUUID() + '.part'
  const handle = await fs.open(temp, 'wx')
  sink = { file, temp, handle, take }
}

async function abort() {
  const previous = sink
  sink = null
  if (!previous) return
  await previous.camera?.close()
  if (previous.take?.uid) {
    for(const file of previous.createdFiles||[]) await fs.unlink(file).catch(()=>{})
    for (const ext of ['.cam.webm','.png']) await fs.unlink(path.join(assets(previous.take.id),previous.take.uid+ext)).catch(()=>{})
  }
  if (previous.newAssets) await fs.rm(assets(previous.take.id), {recursive:true,force:true}).catch(()=>{})
  await previous.handle.close()
  await fs.unlink(previous.temp).catch(() => {})
}

const actions = {
  appVersion() {return updates.current},
  isFullScreen() {return window.isFullScreen()},
  async mobileSettings() {
    if(process.platform!=='win32') throw Error('Mobile devices settings require Windows.')
    await shell.openExternal('ms-settings:mobile-devices')
  },
  checkUpdates:()=>updater.check(),
  downloadUpdate:()=>updater.download(),
  async installUpdate() {
    await savingSlides
    session.defaultSession.flushStorageData()
    updater.install()
  },
  async openUpdate(action) {
    await shell.openExternal(updater.link(action))
  },
  async openScript() {
    const extensions=['pdf','doc','docx','txt','md','markdown']
    const {filePaths}=await dialog.showOpenDialog(window,{title:'Choose a slide script',properties:['openFile'],filters:[{name:'Presentation scripts',extensions}]})
    const file=filePaths[0]
    if(!file) return
    const ext=path.extname(file).slice(1).toLowerCase()
    if(!extensions.includes(ext)) throw Error('Choose a PDF, Word, text or Markdown script.')
    if((await fs.stat(file)).size>32*1024*1024) throw Error('Use a script smaller than 32 MB.')
    const bytes=ext==='doc'?await wordText(file):await fs.readFile(file)
    return {name:path.basename(file),ext,bytes}
  },
  async template(ext) {
    if(!['docx','txt','pdf','md'].includes(ext)) throw Error('Unknown script template.')
    const name='Slide script.'+ext
    const {filePath}=await dialog.showSaveDialog(window,{title:'Save script template',defaultPath:name,filters:[{name:'Script template',extensions:[ext]}]})
    if(!filePath) return false
    if(path.extname(filePath).toLowerCase()!=='.'+ext) throw Error('Keep the template file extension.')
    await fs.copyFile(path.join(root,'vendor',name),filePath)
    return true
  },
  async projects() {await savingSlides;return library.list()},
  async storage() {
    await savingSlides
    const {items}=await library.list()
    const reports=[]
    for(const {name,id} of items) {
      const report=await storageReport(library.workspace(id))
      reports.push({name,id,...report})
    }
    const loose=await storageReport(rootFolder)
    if(loose.total) reports.push({name:'Earlier recordings',id:null,...loose})
    return reports.sort((a,b)=>b.total-a.total)
  },
  captionReady() {return captionModel(app.getPath('userData'),false)},
  installCaptions() {return mediaTask(signal=>captionModel(app.getPath('userData'),true,signal))},
  async saveCaptions(id,text) {
    if(sink || !active || active.id!==id || typeof text!=='string' || text.length>10000000) throw Error('Open the recording first.')
    const {filePath}=await dialog.showSaveDialog(window,{title:'Save subtitles',defaultPath:'Captions.srt',filters:[{name:'SubRip subtitles',extensions:['srt']}]})
    if(!filePath) return false
    if(path.extname(filePath).toLowerCase()!=='.srt') throw Error('Keep the .srt extension.')
    await fs.writeFile(filePath,text,'utf8')
    return true
  },
  cancelProcessing() {
    if(sink?.mp4) sink.cancelled=true
    processing?.abort()
  },
  async cleanVoice(id,clips) {
    if(sink || !active || active.id!==id) throw Error('Open the recording first.')
    return mediaTask(signal=>cleanBatch(ffmpeg,videoPath(id),assets(id),clips,signal,
      (current,total)=>window.webContents.send('cleanup-progress',current,total)))
  },
  async beginVoice(id) {
    if(sink || !active || active.id!==id) throw Error('Open the recording first.')
    await fs.mkdir(assets(id),{recursive:true})
    await openSink(path.join(assets(id),randomUUID()+'.webm'))
    sink.voice=true
  },
  async projectFolder(id) {
    if(!id) return shell.openPath(path.join(rootFolder,'Projects'))
    return shell.openPath(library.workspace(id))
  },
  saveSlides(id,state) {
    if(!id || currentProject!==id) throw Error('Open this project first.')
    slideWrites++
    const write=savingSlides.then(()=>library.save(id,state)).finally(()=>{slideWrites--})
    savingSlides=write.catch(()=>{})
    return write
  },
  async newProject(title) {
    if(sink) throw Error('Finish recording or exporting first.')
    const project=await library.create(title)
    deckKeys.add(project.notesKey)
    return project
  },
  async importProject(sample=false) {
    if(sink) throw Error('Finish recording or exporting first.')
    pendingDeck=null
    const file=sample?path.join(root,'vendor','sample.pdf'):(await dialog.showOpenDialog(window,{
      title:'Choose a deck for your project',properties:['openFile'],
      filters:[{name:'Presentations',extensions:['pdf','ppt','pptx','html']}]
    })).filePaths[0]
    if(!file) return
    const {scan,...deck}=await readDeck(file,conversions)
    if(sample) deck.name='Beyond the Horizon'
    pendingDeck={file,deck,scan}
    return exposeDeck(deck)
  },
  deckRange(id,begin,end) {
    const pdf=pdfSources.get(id)
    if(!pdf || !Number.isSafeInteger(begin) || !Number.isSafeInteger(end) ||
      begin<0 || end<=begin || end>pdf.length) throw Error('Invalid slide range.')
    return new Uint8Array(pdf.subarray(begin,end))
  },
  releaseDeck(id) {pdfSources.delete(id)},
  async saveDeck(id) {
    if(sink || !pendingDeck || (id && id!==currentProject)) throw Error('Choose a deck first.')
    const {file,deck,scan}=pendingDeck
    pendingDeck=null
    const project=id?await library.open(id):await library.create(deck.name)
    await library.attach(project.notesKey,file,deck)
    await conversions.remember(deck,project.notesKey)
    if(scan) importScan={id:project.notesKey,...scan}
    deckKeys.add(project.notesKey)
    return {name:project.name,notesKey:project.notesKey,powerPoint:/\.pptx?$/i.test(file)}
  },
  async prepareAnimations(id,count) {
    if(!id || currentProject!==id || sink || rendering) throw Error('Open a PowerPoint project and finish recording first.')
    rendering=new AbortController()
    try {
      return await library.animations(id,count,rendering.signal,n=>{
        if(!window.isDestroyed()) window.webContents.send('animation-progress',n)
      })
    } finally {rendering=null}
  },
  cancelAnimations() {rendering?.abort()},
  cancelDeck() {pendingDeck=importScan=null},
  async openProject(id) {
    if(sink) throw Error('Finish recording or exporting first.')
    const deck=await library.open(id)
    deckKeys.add(id)
    return exposeDeck(deck)
  },
  async selectProject(id,pageCount) {
    if(sink) throw Error('Finish recording or exporting first.')
    if(id!==null && !deckKeys.has(id)) throw Error('Open this project first.')
    await savingSlides
    const settings=id?await library.settings(id):null
    let embedded,warning
    if(id && pageCount && (!settings?.embeddedVideos || settings.stepGroups===undefined)) {
      try {
        embedded=importScan?.id===id && importScan.pageCount===pageCount
          ? importScan.embedded : await library.videos(id,pageCount,!!settings?.embeddedVideos)
        if(embedded?.skipped) warning='Some PowerPoint videos are linked or unsupported. Use Add media to place a local MP4 or WebM.'
      } catch {
        warning='The slides opened, but the embedded videos could not be read. Check the saved PowerPoint copy and available disk space.'
      }
    }
    archives.watch(folder,active)
    folder=id===null?rootFolder:library.workspace(id)
    currentProject=id
    active=null
    return {settings,embedded,warning}
  },
  async deleteProject(id) {
    if(sink || recycling || id===currentProject) throw Error('Close the project first.')
    recycling=true
    try {
      await archives.stopFolder(library.workspace(id))
      await library.remove(id)
      deckKeys.delete(id)
    } finally { recycling=false }
  },
  async openDeck() {
    const { filePaths } = await dialog.showOpenDialog(window, {
      title: 'Open presentation', properties: ['openFile'],
      filters: [{ name: 'Presentations', extensions: ['pdf','ppt','pptx','html'] }]
    })
    if (filePaths[0]) {
      const deck=await readDeck(filePaths[0],conversions)
      deck.notesKey=createHash('sha256').update(path.resolve(filePaths[0]).toLowerCase()).digest('hex')
      deckKeys.add(deck.notesKey)
      return exposeDeck(deck)
    }
  },
  async recordings() {
    const names = (await fs.readdir(folder)).filter(n => n.endsWith('.scholar.json')).sort().reverse()
    const items = []
    for (const name of names) {
      try {
        const data=await project(name.slice(0, -13))
        const { id, name: title, duration, created } = data
        if(active?.id!==id) archives.watch(folder,data)
        items.push({ id, name: title, duration, created })
      } catch { /* Ignore unrelated or incomplete files. */ }
    }
    return items
  },
  async deleteRecording(id) {
    if(sink || recycling) throw Error('Finish the current operation first.')
    recycling=true
    try {
      await archives.stop(folder,id)
      await project(id)
      await recycleRecording(folder,id,file=>shell.trashItem(file))
      if(active?.id===id) active=null
    } finally {recycling=false}
  },
  async load(id) {
    if (sink) throw Error('Finish the current recording or export first.')
    await archives.stop(folder,id)
    const next=await project(id)
    if(active?.id!==id) archives.watch(folder,active)
    active=next
    return active
  },
  async begin(name,notesKey,parent,append=false) {
    if(currentProject && notesKey!==currentProject) throw Error('Open the project deck first.')
    const created = new Date().toISOString()
    if(parent) {
      if(!active || parent!==active.id) throw Error('Reopen the project to record another clip.')
      const uid=randomUUID()
      await fs.mkdir(assets(parent),{recursive:true})
      await openSink(path.join(assets(parent),uid+'.webm'),{id:parent,uid,created,notesKey,append})
      sink.createdFiles=[]
      try {
        sink.camera=await fs.open(path.join(assets(parent),uid+'.cam.webm'),'wx')
      } catch(error) {await abort();throw error}
      return
    }
    const id = 'take-' + created.replace(/[:.Z]/g, '') + '_' + randomUUID().slice(0, 8)
    await openSink(videoPath(id), { id, name: String(name).slice(0, 255), notesKey, created, cuts: [] })
    try {
      await fs.mkdir(assets(id))
      sink.newAssets = true
      sink.camera = await fs.open(path.join(assets(id),'camera.webm'),'wx')
    } catch (err) { await abort(); throw err }
  },
  async slide(number, data, animationFrame=false) {
    if (!sink?.take || !Number.isInteger(number) || number<1 || number>500 || !(data instanceof Uint8Array)) throw Error('Invalid slide.')
    const {id,uid,append}=sink.take
    const base=animationFrame?randomUUID():append?uid+'-'+number:uid||'slide-'+number
    const file=path.join(assets(id),base+'.png')
    const created=sink.createdFiles
    await fs.writeFile(file,data,{flag:'wx'})
    created?.push(file)
    return base+'.png'
  },
  async importMedia(id,videoOnly) {
    if (!active || active.id !== id || sink) throw Error('Open a recording to add media.')
    return chooseMedia(assets(id),videoOnly?'Insert video':'Add overlay',videoOnly)
  },
  async addSlideMedia(deck) {
    if(sink) throw Error('Finish recording before adding media.')
    return chooseMedia(mediaFolder(deck),'Add an image or video to this slide')
  },
  async removeSlideMedia(deck,file) {
    if(sink) throw Error('Finish recording before removing media.')
    await fs.unlink(mediaFile(deck,file)).catch(e=>{if(e.code!=='ENOENT') throw e})
  },
  async copySlideMedia(file) {
    const take=sink?.take
    if(!take || (take.uid && !take.append)) throw Error('No active deck recording.')
    const source=mediaFile(take.notesKey,file)
    const dest=path.join(assets(take.id),file)
    const created=sink.createdFiles
    try {
      await fs.copyFile(source,dest,fs.constants.COPYFILE_EXCL)
      created?.push(dest)
    } catch(error) {if(!take.append || error.code!=='EEXIST') throw error}
  },
  async write(position, data, camera = false) {
    if (!sink || !Number.isSafeInteger(position) || position < 0 || !(data instanceof Uint8Array)) throw Error('Invalid media data.')
    const handle = camera ? sink.camera : sink.handle
    let offset = 0
    while (offset < data.length) {
      const { bytesWritten } = await handle.write(data, offset, data.length - offset, position + offset)
      if (!bytesWritten) throw Error('No space to write the recording.')
      offset += bytesWritten
    }
  },
  async finish(duration, markers, copyOriginal = false, layers = null) {
    const { file, temp, handle, take, audioOnly } = sink
    await sink.camera?.close()
    await handle.close()
    if(sink.mp4 && copyOriginal && !active.cuts.length) {
      // Transcode from the original in place without copying the entire source.
      await fs.unlink(temp)
    } else if (!take && !audioOnly && copyOriginal && !active.cuts.length) await fs.copyFile(videoPath(active.id), temp)
    if(sink.mp4) {
      if(sink.cancelled) throw Error('Export cancelled.')
      const source=copyOriginal && !active.cuts.length?videoPath(active.id):temp
      await mediaTask(signal=>makeMp4(ffmpeg,source,file,duration,signal))
      await fs.unlink(temp).catch(()=>{})
    } else await fs.rename(temp, file)
    const voice=sink.voice
    sink = null
    if(voice) return path.basename(file)
    if(audioOnly) return file
    if(take?.uid) return {uid:take.uid, created:take.created, duration, layers, markers}
    if (take) {
      archives.watch(folder,active)
      active = { ...take, duration, markers, layers }
      await saveProject(active)
      return active
    }
    if(!markers) return {video:path.basename(file)}
    const base=file.slice(0,-path.extname(file).length)
    let sidecar = base + '.markers.json'
    const content = JSON.stringify({ duration, markers }, null, 2)
    try { await fs.writeFile(sidecar, content, { flag: 'wx' }) }
    catch (error) {
      if (error.code !== 'EEXIST') throw error
      sidecar = base + '-' + Date.now() + '.markers.json'
      await fs.writeFile(sidecar, content, { flag: 'wx' })
    }
    return { video: path.basename(file), markers: path.basename(sidecar) }
  },
  abort,
  async updateEdit(id, edit, versions) {
    if (active?.id !== id) throw Error('Open the recording to edit it.')
    const data = { ...active, edit, versions }
    await saveProject(data)
    active = data
  },
  async discardVersion(id,uid) {
    if(active?.id!==id) throw Error('Invalid take.')
    await discard(folder,active,uid)
  },
  async beginAudio(ext) {
    if(!['ogg','wav'].includes(ext)) throw Error('Choose Ogg or WAV audio.')
    const {filePath}=await dialog.showSaveDialog(window,{
      title:'Save microphone recording',defaultPath:path.join(app.getPath('music'),'Recording.'+ext),
      filters:[{name:ext==='ogg'?'Ogg Opus audio':'WAV audio',extensions:[ext]}]
    })
    if(!filePath) return false
    if(path.extname(filePath).toLowerCase()!=='.'+ext) throw Error('Choose a .'+ext+' filename.')
    await openSink(filePath)
    sink.audioOnly=true
    return true
  },
  async beginExport(format='webm') {
    if (!active) throw Error('Open a recording first.')
    if(!['webm','mp4'].includes(format)) throw Error('Unknown video format.')
    const { filePath } = await dialog.showSaveDialog(window, {
      title: 'Export video', defaultPath: path.join(app.getPath('videos'), 'Presentation.'+format),
      filters: [{ name: format.toUpperCase()+' video', extensions: [format] }]
    })
    if (!filePath) return false
    if (path.extname(filePath).toLowerCase() !== '.'+format) throw Error('Choose a .'+format+' filename.')
    if (/^(?:take-|project-|projects[\\/])/i.test(path.relative(rootFolder,filePath))) {
      throw Error('Use a different name to protect the original recording.')
    }
    await openSink(filePath)
    sink.mp4=format==='mp4'
    return true
  },
  async reveal() { await shell.openPath(folder) }
}

app.whenReady().then(async () => {
  folder = path.join(app.getPath('videos'), 'ScholarPresents')
  await fs.mkdir(folder, { recursive: true })
  rootFolder=folder
  library=projects(rootFolder,file=>shell.trashItem(file))
  conversions=conversionCache(app.getPath('userData'),library.workspace)
  protocol.handle('studio', serve)
  const ses = session.defaultSession
  ses.setPermissionCheckHandler((wc, type, requesting) =>
    wc === window?.webContents && type === 'media' && [origin, origin + '/', page].includes(requesting))
  ses.setPermissionRequestHandler((wc, type, respond) =>
    respond(wc === window?.webContents && wc.getURL() === page && type === 'media'))
  ses.webRequest.onBeforeRequest({ urls: ['http://*/*','https://*/*','ws://*/*','wss://*/*'] },
    (_, respond) => respond({ cancel: true }))
  for (const [name, fn] of Object.entries(actions)) {
    ipcMain.handle(name, (event, ...args) => {
      if (recycling) throw Error('Wait for the recording to be moved.')
      if (event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== page) throw Error('Unknown frame.')
      return fn(...args)
    })
  }
  window = new BrowserWindow({
    width: 1400, height: 920, minWidth: 960, minHeight: 650,
    title: 'ScholarPresents', autoHideMenuBar: true, backgroundColor: '#f6f7fb',
    icon: path.join(root, 'vendor/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'), sandbox: true,
      nodeIntegration: false, contextIsolation: true, backgroundThrottling: false
    }
  })
  window.removeMenu()
  window.on('enter-full-screen',()=>window.webContents.send('fullscreen-change',true))
  window.on('leave-full-screen',()=>window.webContents.send('fullscreen-change',false))
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', event => event.preventDefault())
  window.on('close', event => {
    rendering?.abort()
    if(!sink) processing?.abort()
    if(!sink && slideWrites) {
      event.preventDefault()
      savingSlides.then(()=>{if(!window.isDestroyed()) window.close()})
      return
    }
    if (!sink) return
    event.preventDefault()
    dialog.showMessageBox(window, { message: 'Please stop recording or finish the export before closing.' })
  })
  window.webContents.on('render-process-gone', () => { sink = null; app.quit() })
  await window.loadURL(page)
  if(app.isPackaged) setTimeout(()=>updater.check(true),8000).unref()
})
app.on('window-all-closed', () => app.quit())
