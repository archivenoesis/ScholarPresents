import { $ } from './common.mjs'
import { getAnimations,saveAnimations,flushState } from './project-state.mjs'

export function animationControls(media,currentSlide,refresh) {
  const button=$('animations'),dialog=$('motionDialog'),action=$('motionAction')
  const status=$('motionStatus'),preview=$('motionPreview')
  let id,count,state,stepDeck,preparing=false

  function apply() {
    button.setAttribute('aria-pressed',String(!!state?.enabled))
    media.setAnimations(state?.enabled?state.files:null,state?.enabled?stepDeck:null)
  }
  function options() {
    const pages=Object.keys(state?.files||{})
    action.hidden=!state && !studio.windows
    action.disabled=false
    preview.hidden=!state?.enabled || !(stepDeck?stepDeck.groups[currentSlide()-1]?.length>1:state.files[currentSlide()])
    $('motionDetails').hidden=!!stepDeck
    action.textContent=state?(state.enabled?'Turn off':'Turn on'):'Prepare animations'
    if(stepDeck) {
      status.textContent=(state.enabled?'On':'Off')+' · '+count+' slides. Each slide keeps its timed steps together. Turning animations off shows the completed slide.'
      return
    }
    status.textContent=state
      ? (state.enabled?'On':'Off')+' · Prepared for '+pages.length+(pages.length===1?' slide.':' slides.')+' Saved in this project.'
      : studio.windows?'Only use a deck you trust. Microsoft PowerPoint will open a copy with macros disabled and save animated slides locally. This can take a few minutes.'
        :'Prepare this project on Windows with desktop Microsoft PowerPoint. Saved animations can play here.'
  }
  button.onclick=()=>{
    media.hide()
    options()
    dialog.showModal()
  }
  dialog.oncancel=e=>{if(preparing) e.preventDefault()}
  $('motionClose').onclick=()=>dialog.close()
  preview.onclick=()=>{dialog.close();media.playAnimation()}
  studio.onAnimationProgress(n=>{
    if(preparing && !action.disabled) status.textContent='Preparing slide '+n+' of '+count+' in PowerPoint…'
  })
  action.onclick=async()=>{
    if(preparing) {
      action.disabled=true
      status.textContent='Cancelling…'
      await studio.cancelAnimations()
      return
    }
    $('motionClose').disabled=true
    try {
      if(!state) {
        preparing=true
        status.textContent='Opening a copy in Microsoft PowerPoint…'
        action.textContent='Cancel'
        const files=await studio.prepareAnimations(id,count)
        if(!files) {options();return}
        if(!Object.keys(files).length) {
          options()
          status.textContent='No slide animations were found. You can record this deck as it is.'
          action.hidden=true
          return
        }
        state={enabled:true,files}
      } else state={...state,enabled:!state.enabled}
      action.disabled=preview.disabled=true
      preparing=false
      apply()
      saveAnimations(id,state)
      await refresh()
      await flushState()
      dialog.close()
    } catch(error) {
      options()
      status.textContent=error.message.replace(/^Error invoking remote method '[^']+': Error: /,'')
    } finally {
      preparing=false
      $('motionClose').disabled=preview.disabled=false
    }
  }
  return (project,deck)=>{
    id=project
    count=deck?.count
    stepDeck=deck?.groups?deck:null
    state=getAnimations(id)
    if(stepDeck) state={enabled:state?.enabled??true,files:{}}
    button.hidden=!id
    apply()
  }
}
