const fs=require('node:fs/promises')
const path=require('node:path')
const {randomUUID}=require('node:crypto')
const {readDeck}=require('./convert.cjs')
const {validId}=require('./recordings.cjs')

const isProject=id=>typeof id==='string' && /^project-[a-f0-9-]{36}$/.test(id)
function projects(root,trash) {
  const workspace=id=>{
    if(!isProject(id)) throw Error('Invalid project.')
    return path.join(root,id)
  }
  async function info(id) {
    const dir=workspace(id)
    const stat=await fs.lstat(dir)
    if(!stat.isDirectory() || stat.isSymbolicLink()) throw Error('Invalid project folder.')
    const data=JSON.parse(await fs.readFile(path.join(dir,'project.json'),'utf8'))
    if(data.id!==id || typeof data.name!=='string' || ![null,'html','pdf'].includes(data.format)) throw Error('Invalid project file.')
    return data
  }
  async function count(dir) {
    return (await fs.readdir(dir)).filter(n=>n.endsWith('.scholar.json') && validId(n.slice(0,-13))).length
  }
  return {
    workspace,
    async list() {
      const items=[]
      for(const id of (await fs.readdir(root)).filter(isProject)) {
        try {items.push({...await info(id),count:await count(workspace(id))})}
        catch { /* Leave unrelated and incomplete folders alone. */ }
      }
      return {items:items.sort((a,b)=>b.created-a.created),loose:await count(root)}
    },
    async create(title) {
      const id='project-'+randomUUID(), dir=workspace(id)
      const name=String(title||'').trim().slice(0,90) || 'Untitled project'
      const data={id,name,format:null,source:null,created:Date.now()}
      await fs.mkdir(dir)
      try {
        await fs.writeFile(path.join(dir,'project.json'),JSON.stringify(data))
        return {name,notesKey:id,empty:true}
      } catch(error) {
        await fs.rm(dir,{recursive:true,force:true}).catch(()=>{})
        throw error
      }
    },
    async attach(id,file,deck) {
      const data=await info(id),dir=workspace(id)
      if(data.format) throw Error('This project already has a deck.')
      const format='html' in deck?'html':'pdf'
      const ext=path.extname(file).toLowerCase()
      if(['.ppt','.pptx'].includes(ext)) await fs.copyFile(file,path.join(dir,'source'+ext),fs.constants.COPYFILE_EXCL)
      await fs.writeFile(path.join(dir,'deck.'+format),deck[format],{flag:'wx'})
      const temp=path.join(dir,randomUUID()+'.tmp')
      await fs.writeFile(temp,JSON.stringify({...data,source:deck.name,format}),{flag:'wx'})
      await fs.rename(temp,path.join(dir,'project.json'))
    },
    async open(id) {
      const data=await info(id)
      if(!data.format) return {name:data.name,notesKey:id,empty:true}
      const deck=await readDeck(path.join(workspace(id),'deck.'+data.format))
      return {...deck,name:data.name,notesKey:id}
    },
    async remove(id) {
      await info(id)
      await trash(workspace(id))
    }
  }
}
module.exports={projects,isProject}
