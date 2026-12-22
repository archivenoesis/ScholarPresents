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
    if(data.id!==id || typeof data.name!=='string' || !['html','pdf'].includes(data.format)) throw Error('Invalid project file.')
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
    async create(file,title) {
      const deck=await readDeck(file)
      const id='project-'+randomUUID(), dir=workspace(id)
      const name=String(title||'').trim().slice(0,90) || path.parse(deck.name).name
      const format='html' in deck?'html':'pdf'
      const data={id,name,format,source:deck.name,created:Date.now()}
      await fs.mkdir(dir)
      try {
        // Keep a rendered copy so opening an existing project needs no converter.
        const ext=path.extname(file).toLowerCase()
        if(['.ppt','.pptx'].includes(ext)) await fs.copyFile(file,path.join(dir,'source'+ext))
        await fs.writeFile(path.join(dir,'deck.'+format),deck[format])
        await fs.writeFile(path.join(dir,'project.json'),JSON.stringify(data))
        return {...deck,name,notesKey:id}
      } catch(error) {
        await fs.rm(dir,{recursive:true,force:true}).catch(()=>{})
        throw error
      }
    },
    async open(id) {
      const data=await info(id)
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
