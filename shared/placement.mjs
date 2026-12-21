import { clamp } from './model.mjs'
import { overlayBox } from './timeline.mjs'

// Scale about the opposite corner using the pointer's projection onto the
// image diagonal. Convert both axes to frame widths before measuring.
export function resizeItem(item,corner,dx,dy) {
  const west=corner.endsWith('w'),north=corner.startsWith('n')
  const {x,y,width,height}=overlayBox(item)
  const ax=west?x+width:x,ay=north?y+height:y
  const ratio=1/item.aspect
  const step=((west?-dx:dx)+(north?-dy:dy)*9/16*ratio)/(1+ratio*ratio)
  const max=Math.min(west?ax:1-ax,(north?ay:1-ay)*9/16*item.aspect)
  const next=clamp(width+step,Math.min(.04,max),max)
  return overlayBox({...item,x:west?ax-next:ax,y:north?ay-next*16/9*ratio:ay,width:next})
}
