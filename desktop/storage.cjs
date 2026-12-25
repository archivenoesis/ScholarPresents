const fs=require('node:fs/promises')
const path=require('node:path')
const {validId}=require('./recordings.cjs')

// Only inspect files in known project directories. Referenced originals and
// shared session files count once, even when many slides use the same take.
async function storageReport(dir) {
  const sizes={recordings:0,history:0,media:0,deck:0,other:0}
  let unused=0
  async function inspect(directory,category) {
    let entries
    try {entries=await fs.readdir(directory,{withFileTypes:true})}
    catch(error) {if(error.code==='ENOENT') return;throw error}
    for(const entry of entries) {
      if(entry.isSymbolicLink()) continue
      const file=path.join(directory,entry.name)
      if(entry.isFile()) {
        const group=category?category(entry.name):
          validId(entry.name.slice(0,-5))&&entry.name.endsWith('.webm')?'recordings':
          /^(deck|source)\./.test(entry.name)?'deck':'other'
        sizes[group]+=(await fs.stat(file)).size
      } else if(!category && entry.isDirectory()) {
        if(entry.name==='slide-media') await inspect(file,()=> 'media')
        if(!entry.name.endsWith('.assets')) continue
        const id=entry.name.slice(0,-7)
        if(!validId(id)) continue
        const data=await fs.readFile(path.join(dir,id+'.scholar.json'),'utf8').then(JSON.parse).catch(()=>null)
        const active=JSON.stringify(data?.edit?.current||{})
        const archived=new Set()
        for(const group of Object.values(data?.versions||{})) for(const item of group.items||[]) {
          if(item.uid!=='original' && !active.includes(item.uid)) archived.add(item.uid)
        }
        unused+=archived.size
        await inspect(file,name=>archived.has(name.slice(0,36))?'history':'recordings')
      }
    }
  }
  await inspect(dir)
  return {sizes,unused,total:Object.values(sizes).reduce((n,b)=>n+b,0)}
}
module.exports={storageReport}
