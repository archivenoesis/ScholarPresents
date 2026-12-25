const fs=require('node:fs/promises')
const path=require('node:path')
const {randomUUID}=require('node:crypto')
const {readDeck}=require('./convert.cjs')
const {validId}=require('./recordings.cjs')

const isProject=id=>typeof id==='string' && /^project-[a-f0-9-]{36}$/.test(id)
function projects(root,trash) {
  const base=path.join(root,'Projects')
  const folders=new Map()
  const workspace=id=>{
    if(!isProject(id)) throw Error('Invalid project.')
    return folders.get(id)||path.join(root,id)
  }
  async function settings(id) {
    const file=path.join(workspace(id),'slides.json')
    try {return JSON.parse(await fs.readFile(file,'utf8'))}
    catch(error) {if(error.code!=='ENOENT') throw error;return null}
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
    workspace,settings,
    async animations(id,count,signal,progress) {
      const data=await info(id)
      const ext=path.extname(data.source||'').toLowerCase()
      if(!data.format || !['.ppt','.pptx'].includes(ext)) throw Error('Open a PowerPoint project first.')
      const dir=workspace(id)
      return require('./animations.cjs').prepareAnimations(path.join(dir,'source'+ext),path.join(dir,'slide-media'),count,signal,progress)
    },
    async videos(id,count,checkStepsOnly=false) {
      const data=await info(id)
      if(!data.format || !/\.pptx$/i.test(data.source)) return null
      const dir=workspace(id)
      return require('./powerpoint.cjs').extractVideos(path.join(dir,'source.pptx'),path.join(dir,'slide-media'),count,checkStepsOnly)
    },
    async save(id,state) {
      await info(id)
      const dir=workspace(id),temp=path.join(dir,randomUUID()+'.tmp')
      await fs.writeFile(temp,JSON.stringify(state),{flag:'wx'})
      await fs.rename(temp,path.join(dir,'slides.json'))
    },
    async list() {
      const items=[]
      await fs.mkdir(base,{recursive:true})
      for(const entry of await fs.readdir(base,{withFileTypes:true})) {
        if(!entry.isDirectory() || entry.isSymbolicLink()) continue
        const dir=path.join(base,entry.name)
        try {
          const {id}=JSON.parse(await fs.readFile(path.join(dir,'project.json'),'utf8'))
          if(isProject(id)) folders.set(id,dir)
        } catch { /* Ignore unrelated directories. */ }
      }
      const ids=new Set([...folders.keys(),...(await fs.readdir(root)).filter(isProject)])
      for(const id of ids) {
        try {
          const dir=workspace(id),data=await info(id)
          const updated=(await fs.stat(dir)).mtimeMs
          items.push({...data,updated,count:await count(dir)})
        }
        catch { /* Leave unrelated and incomplete folders alone. */ }
      }
      return {items:items.sort((a,b)=>b.updated-a.updated),loose:await count(root)}
    },
    async create(title) {
      const id='project-'+randomUUID()
      const name=String(title||'').trim().slice(0,90) || 'Untitled project'
      let stem=name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,56).replace(/[. ]+$/,'')||'Untitled project'
      if(/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(stem)) stem='_'+stem
      await fs.mkdir(base,{recursive:true})
      let dir,number=1
      for(;;number++) {
        dir=path.join(base,stem+(number===1?'':' ('+number+')'))
        try {await fs.mkdir(dir);break} catch(error) {if(error.code!=='EEXIST') throw error}
      }
      const data={id,name:number===1?name:name+' ('+number+')',format:null,source:null,created:Date.now()}
      try {
        await fs.writeFile(path.join(dir,'project.json'),JSON.stringify(data))
        folders.set(id,dir)
        return {name:data.name,notesKey:id,empty:true}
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
      await Promise.all([
        ['.ppt','.pptx'].includes(ext) && fs.copyFile(file,path.join(dir,'source'+ext),fs.constants.COPYFILE_EXCL),
        fs.writeFile(path.join(dir,'deck.'+format),deck[format],{flag:'wx'})
      ])
      const temp=path.join(dir,randomUUID()+'.tmp')
      await fs.writeFile(temp,JSON.stringify({...data,source:deck.name,format}),{flag:'wx'})
      await fs.rename(temp,path.join(dir,'project.json'))
    },
    async open(id) {
      const data=await info(id)
      if(!data.format) return {name:data.name,notesKey:id,empty:true}
      const deck=await readDeck(path.join(workspace(id),'deck.'+data.format))
      return {...deck,name:data.name,notesKey:id,powerPoint:/\.pptx?$/i.test(data.source)}
    },
    async remove(id) {
      await info(id)
      await trash(workspace(id))
      folders.delete(id)
    }
  }
}
module.exports={projects,isProject}
