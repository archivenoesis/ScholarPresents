const fs = require('node:fs/promises')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
const os = require('node:os')
const {createHash,randomUUID}=require('node:crypto')
const {createReadStream}=require('node:fs')

// Keep only hashes and project IDs in the local index. Resolve the PDF
// through the current library, including after a restart or folder rename.
const digest=data=>createHash('sha256').update(data).digest('hex')
async function sourceKey(file,ext) {
  const hash=createHash('sha256')
  for await(const chunk of createReadStream(file,{highWaterMark:1024*1024})) hash.update(chunk)
  return ext+':'+hash.digest('hex')
}
function conversionCache(dir,workspace) {
  const index=path.join(dir,'powerpoint-conversions.json')
  let entries
  async function load() {
    if(entries) return
    try {
      entries=new Map(JSON.parse(await fs.readFile(index,'utf8')).slice(-32))
    } catch {entries=new Map()}
  }
  return {
    async lookup(key) {
      await load()
      const cached=entries.get(key)
      if(!cached) return
      try {
        const folder=workspace(cached.id)
        const file=path.join(folder,'deck.pdf')
        const [parent,stat]=await Promise.all([fs.lstat(folder),fs.lstat(file)])
        if(parent.isDirectory() && stat.isFile() && stat.size<=256*1024**2) {
          const pdf=await fs.readFile(file)
          if(digest(pdf)===cached.digest) return pdf
        }
      } catch { /* A removed or unavailable project is a normal cache miss. */ }
      entries.delete(key)
    },
    async remember(deck,id) {
      const key=deck.conversionKey
      if(!key) return
      await load()
      entries.delete(key)
      entries.set(key,{id,digest:digest(deck.pdf)})
      if(entries.size>32) entries.delete(entries.keys().next().value)
      const tmp=path.join(dir,randomUUID()+'.tmp')
      try {
        await fs.writeFile(tmp,JSON.stringify([...entries]),{flag:'wx'})
        await fs.rename(tmp,index)
      } catch {
        // A cache write must never prevent opening a saved presentation.
        await fs.unlink(tmp).catch(()=>{})
      }
    }
  }
}

async function findOffice() {
  for (const root of [process.env.ProgramFiles, process.env['ProgramFiles(x86)']]) {
    if (!root) continue
    const binary = path.join(root, 'LibreOffice', 'program', 'soffice.com')
    try { await fs.access(binary); return binary } catch {}
  }
  const candidates=process.platform==='darwin'
    ? ['/Applications/LibreOffice.app/Contents/MacOS/soffice',path.join(os.homedir(),'Applications/LibreOffice.app/Contents/MacOS/soffice')]
    : ['/usr/bin/libreoffice','/usr/bin/soffice','/snap/bin/libreoffice']
  for(const binary of candidates) {
    try { await fs.access(binary,fs.constants.X_OK); return binary } catch {}
  }
  throw Error('Install LibreOffice to open PowerPoint or .doc files, or save a PDF or .docx copy.')
}

const settings = `<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry">
<item oor:path="/org.openoffice.Office.Common/Security/Scripting">
  <prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>true</value></prop>
  <prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop>
  <prop oor:name="BlockUntrustedRefererLinks" oor:op="fuse"><value>true</value></prop>
</item>
</oor:items>`

async function officePdf(file, text=false) {
  const office = await findOffice()
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'scholar-'))
  try {
    const profile = path.join(tmp, 'profile')
    const source = path.join(tmp, 'deck' + path.extname(file).toLowerCase())
    await fs.mkdir(path.join(profile, 'user'), { recursive: true })
    await fs.writeFile(path.join(profile, 'user', 'registrymodifications.xcu'), settings)
    await fs.copyFile(file, source)
    // A fresh, isolated profile would otherwise register the bundled Office
    // extensions on every import. Impress has built-in PPT and PDF filters.
    const env=text?process.env:{...process.env,SAL_DISABLE_OPENCL:'1',SAL_DISABLESKIA:'1',
      DISABLE_EXTENSION_SYNCHRONIZATION:'1'}
    await promisify(execFile)(office, [
      '-env:UserInstallation=' + pathToFileURL(profile).href, '--headless', '--norestore', '--nologo',
      '--nodefault', '--nofirststartwizard', '--convert-to', text?'txt:Text (encoded):UTF8':'pdf:impress_pdf_Export',
      '--outdir', tmp, source
    ], { windowsHide: true, timeout: 90000, env })
    const result = path.join(tmp, text?'deck.txt':'deck.pdf')
    if ((await fs.stat(result)).size > 256 * 1024 ** 2) throw Error()
    return await fs.readFile(result)
  } catch {
    if(text) throw Error('Could not open this Word document. Save it as .docx and try again.')
    throw Error('LibreOffice could not convert this presentation. Check that it opens without a password, or save it as a PDF.')
  } finally {
    await fs.rm(tmp, { recursive: true, force: true, maxRetries: 4 }).catch(() => {})
  }
}

async function readDeck(file,cache) {
  const ext = path.extname(file).toLowerCase()
  const { size } = await fs.stat(file)
  if (size > (ext === '.html' ? 2 : 256) * 1024 ** 2) throw Error('This deck exceeds the import limit (256 MB, or 2 MB for HTML).')
  const name = path.basename(file)
  if (ext === '.html') return { name, html: await fs.readFile(file, 'utf8') }
  if (ext === '.pdf') return { name, pdf: await fs.readFile(file) }
  if (['.ppt', '.pptx'].includes(ext)) {
    const scan=ext==='.pptx' ? require('./powerpoint.cjs').scanSlides(file).catch(()=>null) : null
    const conversionKey=await sourceKey(file,ext)
    const cached=await cache?.lookup(conversionKey)
    const pdf=cached??await officePdf(file)
    return {name,pdf,conversionKey,scan:await scan}
  }
  throw Error('Choose a PDF, PPT, PPTX or HTML deck.')
}

module.exports = { readDeck,conversionCache,wordText:file=>officePdf(file,true) }
