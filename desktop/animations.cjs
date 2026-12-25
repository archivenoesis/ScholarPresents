const {execFile}=require('node:child_process')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const {randomUUID}=require('node:crypto')
const {createInterface}=require('node:readline')

const errors={
  missing:'Install Microsoft PowerPoint for Windows to prepare animations.',
  unavailable:'Could not connect to Microsoft PowerPoint. Open PowerPoint, finish any setup prompts and try again.',
  mismatch:'PowerPoint and the imported deck have different slide counts. Check for hidden slides.',
  timeout:'PowerPoint took too long to render a slide.',
  failed:'PowerPoint could not prepare animations. Check that the presentation opens and can export a video.'
}

async function prepareAnimations(file,folder,count,signal,progress) {
  if(process.platform!=='win32') throw Error(errors.missing)
  if(!Number.isInteger(count) || count<1 || count>500) throw Error('Invalid slide count.')
  const script=await fs.readFile(path.join(__dirname,'animations.ps1'),'utf8')
  const exe=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'scholar-motion-'))
  const cancel=()=>fs.writeFile(path.join(dir,'cancel'),'').catch(()=>{})
  const created=[]
  signal.addEventListener('abort',cancel)
  try {
    if(signal.aborted) return null
    const source=path.join(dir,'slides'+path.extname(file))
    await fs.copyFile(file,source)
    const pages=new Set(),stops={}
    await new Promise((resolve,reject)=>{
      let error,done=false
      const child=execFile(exe,['-NoProfile','-NonInteractive','-Command',script],{
        windowsHide:true,timeout:3600000,
        env:{...process.env,SCHOLAR_MOTION_FILE:source,SCHOLAR_MOTION_DIR:dir,SCHOLAR_MOTION_COUNT:String(count)}
      },failure=>{
        if(signal.aborted || (!failure && !error && done)) resolve()
        else reject(Error(errors[error]||errors.failed))
      })
      createInterface({input:child.stdout}).on('line',line=>{
        if(line==='done') done=true
        if(line.startsWith('error ')) error=line.slice(6)
        const match=/^stops (\d+) (\[.*\])$/.exec(line)
        if(match && pages.has(Number(match[1]))) {
          try {stops[match[1]]=JSON.parse(match[2])} catch {error='failed'}
        }
        if(!/^slide \d+$/.test(line)) return
        const n=Number(line.slice(6))
        if(n>=1 && n<=count) {pages.add(n);progress(n)}
      })
    })
    if(signal.aborted) return null
    const files={}
    if(pages.size) await fs.mkdir(folder,{recursive:true})
    for(const n of pages) {
      const name=randomUUID()+'.mp4',dest=path.join(folder,name)
      await fs.copyFile(path.join(dir,n+'.mp4'),dest,fs.constants.COPYFILE_EXCL)
      created.push(dest)
      files[n]=name
    }
    return {files,stops}
  } catch(error) {
    await Promise.allSettled(created.map(dest=>fs.unlink(dest)))
    throw error
  } finally {
    signal.removeEventListener('abort',cancel)
    await fs.rm(dir,{recursive:true,force:true,maxRetries:5}).catch(()=>{})
  }
}
module.exports={prepareAnimations}
