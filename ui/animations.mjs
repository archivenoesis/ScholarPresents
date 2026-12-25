import { $,label } from './common.mjs'
import { getAnimations,saveAnimations,flushState } from './project-state.mjs'

export function animationControls(media,currentSlide,refresh) {
  const button=$('animations'),dialog=$('motionDialog'),action=$('motionAction')
  const status=$('motionStatus'),preview=$('motionPreview')
  const mode=$('motionMode'),upgrade=$('motionPrepare')
  let id,count,state,stepDeck,preparing=false

  function apply() {
    button.setAttribute('aria-pressed',String(!!state?.enabled))
    media.setAnimations(state?.enabled?state:null,state?.enabled?stepDeck:null)
  }
  function options() {
    const pages=Object.keys(state?.files||{})
    const clicks=!!stepDeck || !!Object.keys(state?.stops||{}).length
    const legacy=state && !stepDeck && !state.stops
    mode.value=state?.mode==='auto'?'auto':'click'
    $('motionModeLabel').hidden=!clicks || !state.enabled
    upgrade.hidden=!legacy || !studio.windows
    $('motionHelp').hidden=!!state && !clicks
    $('motionHelp').textContent=mode.value==='auto'
      ?'Frames play automatically in focus mode and during recording. You choose when to change slides.'
      :'Click the slide or press → to reveal the next frame. Press ← to go back. Expand a slide’s frame list to jump to any reveal.'
    action.hidden=!state && !studio.windows
    action.disabled=false
    preview.hidden=!state?.enabled || !(stepDeck?stepDeck.groups[currentSlide()-1]?.length>1:state.files[currentSlide()])
    label('motionPreview',media.frameCount?'RotateCcw':'Play',media.frameCount?'Reset slide':'Replay slide')
    $('motionDetails').hidden=!!stepDeck
    action.textContent=state?(state.enabled?'Turn off':'Turn on'):'Prepare animations'
    if(stepDeck) {
      status.textContent=(state.enabled?'On':'Off')+' · '+count+' slides. Turning animations off shows each completed slide.'
      return
    }
    if(legacy) {
      status.textContent='This project has timed videos. To add click controls, prepare this trusted deck again with PowerPoint on Windows.'
      return
    }
    status.textContent=state
      ? (state.enabled?'On':'Off')+' · Prepared for '+pages.length+(pages.length===1?' slide.':' slides.')+(clicks?' Saved in this project.':' No page clicks detected. Playback is automatic.')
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
  action.onclick=()=>change(state?'toggle':'prepare')
  upgrade.onclick=()=>change('prepare')
  mode.onchange=()=>change('mode')
  async function change(command) {
    if(preparing) {
      action.disabled=true
      status.textContent='Cancelling…'
      await studio.cancelAnimations()
      return
    }
    $('motionClose').disabled=mode.disabled=preview.disabled=true
    upgrade.hidden=true
    try {
      if(command==='prepare') {
        preparing=true
        status.textContent='Opening a copy in Microsoft PowerPoint…'
        action.textContent='Cancel'
        const result=await studio.prepareAnimations(id,count)
        if(!result) {options();return}
        if(!Object.keys(result.files).length) {
          options()
          status.textContent='No slide animations were found. You can record this deck as it is.'
          action.hidden=true
          return
        }
        state={enabled:true,mode:'click',timedFiles:state?.files,...result}
      } else if(command==='mode') state={...state,mode:mode.value}
      else state={...state,enabled:!state.enabled}
      action.disabled=true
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
      $('motionClose').disabled=mode.disabled=preview.disabled=false
    }
  }
  return (project,deck)=>{
    id=project
    count=deck?.count
    stepDeck=deck?.groups?deck:null
    state=getAnimations(id)
    if(stepDeck) state={enabled:state?.enabled??true,mode:state?.mode??'click',files:{}}
    button.hidden=!id
    apply()
  }
}
