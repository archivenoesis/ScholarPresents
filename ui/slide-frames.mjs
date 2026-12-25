import { $ } from './common.mjs'

// Only slide buttons participate in the deck's page count and thumbnail
// observer. The disclosure and frame buttons are siblings of that button.
export function frameLists(media,go) {
  const root=$('thumbs')
  let open

  function collapse() {
    if(!open) return
    open.toggle.setAttribute('aria-expanded','false')
    open.list.hidden=true
    open.list.replaceChildren()
    open=null
  }
  function highlight(n) {
    if(!open) return
    open.list.querySelector('[aria-current]')?.removeAttribute('aria-current')
    if(n!==open.n || !media.frameCount) return
    const button=open.list.children[media.frame]
    button.setAttribute('aria-current','step')
    button.scrollIntoView({block:'nearest'})
  }
  async function expand(n,toggle,list,count) {
    const closing=open?.list===list
    collapse()
    if(closing) return
    const group=open={n,toggle,list}
    toggle.setAttribute('aria-expanded','true')
    list.hidden=false
    for(let i=0;i<count;i++) {
      const button=document.createElement('button')
      button.className='frameChoice'
      button.setAttribute('aria-label','Slide '+n+', frame '+(i+1))
      const preview=document.createElement('canvas')
      preview.width=160
      preview.height=90
      button.append(preview,'Frame '+(i+1))
      button.onclick=()=>go(n,i)
      list.append(button)
    }
    if(toggle.previousElementSibling.hasAttribute('aria-current')) highlight(n)
    let i=0
    try {
      for await(const image of media.framePreviews(n)) {
        if(open!==group) break
        const c=list.children[i++].firstChild.getContext('2d')
        const scale=Math.min(160/(image.videoWidth||image.width),90/(image.videoHeight||image.height))
        const w=(image.videoWidth||image.width)*scale,h=(image.videoHeight||image.height)*scale
        c.drawImage(image,(160-w)/2,(90-h)/2,w,h)
        await new Promise(requestAnimationFrame)
        if(open!==group) break
      }
    } catch {
      if(open===group) list.title='Frame previews unavailable'
    }
  }
  function refresh() {
    collapse()
    for(const entry of root.children) {
      const slide=entry.firstElementChild,n=Number(slide.dataset.page)
      entry.replaceChildren(slide)
      const count=media.frames(n)?.length
      if(!count) continue
      const toggle=document.createElement('button'),list=document.createElement('div')
      list.className='frameList'
      list.id='frames-'+n
      list.hidden=true
      toggle.className='frameToggle'
      toggle.append(lucide.createElement(lucide.icons.ChevronRight),count+' frames')
      toggle.setAttribute('aria-label','Slide '+n+', '+count+' frames')
      toggle.setAttribute('aria-controls',list.id)
      toggle.setAttribute('aria-expanded','false')
      toggle.onclick=()=>expand(n,toggle,list,count)
      entry.append(toggle,list)
    }
  }
  return {refresh,highlight,collapse}
}
