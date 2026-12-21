const fs=require('node:fs/promises')
const path=require('node:path')

const validId=id=>typeof id==='string' && /^take-[0-9T_-]+[a-f0-9]{8}$/.test(id)

// Bundle only the three project-owned paths. Windows can then recycle the
// entire take in one operation, including its retakes and imported copies.
async function recycleRecording(folder,id,trash) {
  if(!validId(id)) throw Error('Invalid recording.')
  const files=[]
  for(const ext of ['.webm','.assets','.scholar.json']) {
    const file=path.join(folder,id+ext)
    const stat=await fs.lstat(file).catch(e=>{
      if(e.code!=='ENOENT' || ext!=='.assets') throw e
    })
    if(!stat) continue
    if(stat.isSymbolicLink() || (ext==='.assets'?!stat.isDirectory():!stat.isFile()))
      throw Error('Unexpected recording file. Check the recordings folder.')
    files.push(file)
  }
  const group=await fs.mkdtemp(path.join(folder,id+'-'))
  const moved=[]
  try {
    for(const file of files) {
      const target=path.join(group,path.basename(file))
      await fs.rename(file,target)
      moved.push([file,target])
    }
    await trash(group)
  } catch (error) {
    for(const [file,target] of moved.reverse()) {
      try {await fs.rename(target,file)} catch {}
    }
    try {await fs.rmdir(group)}
    catch {throw Error('Could not restore every file. Check '+group+' in the recordings folder.')}
    throw Error('Could not move this recording to the Recycle Bin. The original files were restored. Close any other app using them and try again.')
  }
}
module.exports={validId,recycleRecording}
