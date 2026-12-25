import { references, neededByCopy } from './versions.mjs'

const lifetime=3*60*60*1000

// The clock starts when a take leaves the edit. This also gives old
// projects a full grace period the first time they are opened.
export function scheduleHistory(versions,edit,now=Date.now()) {
  let next=Infinity,changed=false
  for(const [slot,group] of Object.entries(versions??{})) {
    for(const item of group.items) {
      if(item.saved || references(edit,slot,item.uid) || neededByCopy(group,item.uid)) {
        if(item.expiresAt!=null) {
          delete item.expiresAt
          changed=true
        }
      } else {
        if(!Number.isFinite(item.expiresAt)) {
          item.expiresAt=now+lifetime
          changed=true
        }
        next=Math.min(next,item.expiresAt)
      }
    }
  }
  return {next,changed}
}

// Never discard media that another visit of an appended session uses.
// Drop undo entries which would restore a removed take.
export function removeHistory(versions,history,edit,remove) {
  const groups={...versions},missing=[],assets=new Set()
  for(const [slot,group] of Object.entries(groups)) {
    const items=group.items.filter(item=>{
      if(!remove(slot,item) || references(edit,slot,item.uid) || neededByCopy(group,item.uid)) return true
      missing.push([slot,item.uid])
      if(item.uid!=='original' && !item.snapshot) assets.add(item.uid)
      return false
    })
    if(items.length!==group.items.length) groups[slot]={...group,items}
  }
  if(!missing.length) return null
  for(const group of Object.values(groups)) {
    for(const item of group.items) assets.delete(item.uid)
  }
  for(const uid of assets) {
    if(groups[uid]?.items.length===0) delete groups[uid]
  }
  const safe=snapshot=>!missing.some(([slot,uid])=>references(snapshot,slot,uid))
  return {versions:groups,history:{past:history.past.filter(safe),future:history.future.filter(safe)},assets}
}

export function expired(item,now=Date.now()) {
  return !item.saved && Number.isFinite(item.expiresAt) && item.expiresAt<=now
}
