const fs = require('node:fs/promises')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
const os = require('node:os')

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
    await promisify(execFile)(office, [
      '-env:UserInstallation=' + pathToFileURL(profile).href, '--headless', '--norestore',
      '--nodefault', '--nofirststartwizard', '--convert-to', text?'txt:Text (encoded):UTF8':'pdf:impress_pdf_Export',
      '--outdir', tmp, source
    ], { windowsHide: true, timeout: 90000 })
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

async function readDeck(file) {
  const ext = path.extname(file).toLowerCase()
  const { size } = await fs.stat(file)
  if (size > (ext === '.html' ? 2 : 256) * 1024 ** 2) throw Error('This deck exceeds the import limit (256 MB, or 2 MB for HTML).')
  const name = path.basename(file)
  if (ext === '.html') return { name, html: await fs.readFile(file, 'utf8') }
  if (ext === '.pdf') return { name, pdf: await fs.readFile(file) }
  if (['.ppt', '.pptx'].includes(ext)) return { name, pdf: await officePdf(file) }
  throw Error('Choose a PDF, PPT, PPTX or HTML deck.')
}

module.exports = { readDeck,wordText:file=>officePdf(file,true) }
