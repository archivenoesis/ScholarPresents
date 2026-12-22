const path=require('node:path')
const fs=require('node:fs/promises')
const {validId}=require('./recordings.cjs')

// Only a recording's own, unreferenced retake files can be removed.
async function discard(folder,data,uid) {
  if(!validId(data?.id) || !/^[a-f0-9-]{36}$/.test(uid)) throw Error('Invalid take.')
  if(JSON.stringify(data).includes(uid)) throw Error('This recording is still in use.')
  const dir=path.join(folder,data.id+'.assets')
  const stat=await fs.lstat(dir)
  if(!stat.isDirectory() || stat.isSymbolicLink()) throw Error('Unexpected recording folder.')
  const slides=(await fs.readdir(dir)).filter(file=>file.startsWith(uid+'-') && /^-\d+\.png$/.test(file.slice(uid.length)))
  for(const file of [...slides,uid+'.webm',uid+'.cam.webm',uid+'.png']) {
    await fs.unlink(path.join(dir,file)).catch(err=>{if(err.code!=='ENOENT') throw err})
  }
}

// The editor owns the open recording. Keep just a timer and a path for
// each inactive recording, then re-read it before applying any expiry.
function archiveTimers(read,write) {
  const timers=new Map(),running=new Map()
  function watch(folder,data,fromSweep=false) {
    if(!data?.versions || !data.edit?.current || !validId(data.id)) return
    const id=data.id,key=path.join(folder,id)
    if(!fromSweep && running.has(key)) return
    clearTimeout(timers.get(key))
    timers.delete(key)
    let next=Infinity
    for(const group of Object.values(data.versions)) {
      for(const item of group.items) {
        if(!item.saved && Number.isFinite(item.expiresAt)) next=Math.min(next,item.expiresAt)
      }
    }
    if(!Number.isFinite(next)) return
    timers.set(key,setTimeout(()=>{
      timers.delete(key)
      const work=sweep(folder,id).catch(error=>{
        if(error.code!=='ENOENT') console.warn('Could not expire archived takes',error.message)
      }).finally(()=>running.delete(key))
      running.set(key,work)
    },Math.min(10800000,Math.max(0,next-Date.now()))).unref())
  }
  async function sweep(folder,id) {
    const {removeHistory,expired,scheduleHistory}=await import('../shared/retention.mjs')
    const data=await read(id,folder)
    if(!data.versions || !data.edit?.current) return
    const current=data.edit.current,now=Date.now()
    const {changed}=scheduleHistory(data.versions,current,now)
    const result=removeHistory(data.versions,data.edit,current,(_,item)=>expired(item,now))
    if(result) {
      data.versions=result.versions
      data.edit={...data.edit,...result.history}
    }
    if(changed || result) await write(data,folder)
    watch(folder,data,true)
    for(const uid of result?.assets??[]) await discard(folder,data,uid)
  }
  async function stop(folder,id) {
    if(!validId(id)) throw Error('Invalid recording.')
    const key=path.join(folder,id)
    await running.get(key)
    clearTimeout(timers.get(key))
    timers.delete(key)
  }
  async function stopFolder(folder) {
    const prefix=folder+path.sep
    for(const key of new Set([...timers.keys(),...running.keys()])) {
      if(key.startsWith(prefix)) await stop(folder,path.basename(key))
    }
  }
  return {watch,stop,stopFolder}
}
module.exports={archiveTimers,discard}
