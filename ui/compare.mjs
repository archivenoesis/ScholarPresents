import { $ } from './common.mjs'
import { activeTake, useVersion } from '/shared/versions.mjs'
import { endOf } from '/shared/timeline.mjs'
import { Preview } from './preview.mjs'

export const takeName=item=>item.uid==='original'?'Original':(item.snapshot?'Copy ':'Take ')+item.number

export function compareTakes({take,edit},clip,items,use) {
  const dialog=$('compare'),play=$('playPair'),current=activeTake(clip)
  const sides=['A','B'].map(key=>({
    pick:$('pick'+key),canvas:$('preview'+key),hear:$('hear'+key),apply:$('use'+key)
  }))
  function pause() {
    for(const side of sides) side.player?.pause()
    play.textContent='Play together'
  }
  function sound() {
    for(const side of sides) side.player.silent=!side.hear.checked
  }
  function reset() {
    pause()
    for(const side of sides) {
      side.player?.close()
      const item=items.find(i=>i.uid===side.pick.value)
      const copy=structuredClone(edit)
      const shot=copy.video.find(c=>c.id===clip.id)
      const active=current===item.uid
      const range=active?shot:useVersion(copy,shot,item)
      side.apply.disabled=active
      side.start=range.start
      side.end=endOf(range)
      side.player=new Preview(take,()=>{},side.canvas)
      side.player.change(copy)
      side.player.seek(side.start)
    }
    sound()
  }
  function start() {
    for(const side of sides) {
      if(side.finished || side.player.time>=side.end) continue
      side.player.play(side.end,()=>{
        side.player.seek(Math.max(side.start,side.end-.001))
        // Hold the last frame while the longer take finishes.
        side.finished=true
        if(sides.every(s=>s.finished)) play.textContent='Replay'
      })
    }
    play.textContent='Pause'
  }
  for(const [index,side] of sides.entries()) {
    side.pick.replaceChildren()
    for(const item of items) side.pick.add(new Option(takeName(item)+' · '+(current===item.uid?clip.length:item.duration).toFixed(1)+' s',item.uid))
    side.pick.value=index?items.find(i=>i.uid!==current).uid:current
    side.pick.onchange=()=>{resetPair()}
    side.hear.onchange=sound
    side.apply.onclick=()=>{
      dialog.close()
      use(items.find(i=>i.uid===side.pick.value))
    }
  }
  function resetPair() {
    for(const side of sides) side.finished=false
    reset()
  }
  play.onclick=()=>{
    if(sides.some(s=>s.player.running)) return pause()
    if(sides.every(s=>s.finished)) resetPair()
    start()
  }
  $('restartPair').onclick=()=>{resetPair();start()}
  dialog.onclose=()=>{for(const side of sides) side.player.close()}
  dialog.showModal()
  resetPair()
}
