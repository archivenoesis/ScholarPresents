import {cameraBox,cameraOutline,shapes} from '/shared/model.mjs'

// Visual shortcuts mirror the native select, including its keyboard and
// screen-reader behavior. The buttons are outside the recording canvas.
export function shapePicker(select) {
  const grid=document.createElement('div')
  grid.className='shapePicker'
  grid.setAttribute('role','group')
  grid.setAttribute('aria-label','Camera shapes')
  for(const [value,name] of shapes) {
    const button=document.createElement('button')
    button.type='button'
    button.dataset.shape=value
    button.title=name
    button.setAttribute('aria-label',name)
    const icon=document.createElement('canvas')
    icon.width=icon.height=64
    icon.setAttribute('aria-hidden','true')
    const ctx=icon.getContext('2d')
    ctx.translate(32,32)
    const {width,height}=cameraBox({x:0,y:0,width:.2},value)
    const aspect=width*16/(height*9)
    const w=52*Math.min(1,aspect),h=52/Math.max(1,aspect)
    cameraOutline(ctx,value,w,h,w/.2)
    ctx.fillStyle='#ece8ff'
    ctx.fill()
    ctx.lineWidth=4
    ctx.strokeStyle='#554099'
    ctx.lineJoin='round'
    ctx.stroke()
    button.append(icon)
    button.onclick=()=>{
      if(select.value===value) return
      const {id}=select
      select.value=value
      select.dispatchEvent(new Event('change',{bubbles:true}))
      document.getElementById(id)?.closest('label')?.nextElementSibling
        ?.querySelector('[data-shape="'+value+'"]')?.focus({preventScroll:true})
    }
    grid.append(button)
  }
  const sync=()=>{
    for(const button of grid.children) button.setAttribute('aria-pressed',button.dataset.shape===select.value)
  }
  select.addEventListener('change',sync)
  sync()
  select.closest('label').after(grid)
}
