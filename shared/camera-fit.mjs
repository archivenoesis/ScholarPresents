// Many phone bridges send a portrait picture inside a landscape stream.
// Estimate the centered picture from a small local frame. Black padding
// must be uniform down both sides. Darkness alone is inconclusive.
export function detectPicture(pixels,w,h,aspect) {
  const full=Math.min(4/3,aspect)
  if(aspect<=.8) return full
  const lit=new Uint16Array(w)
  let visible=0
  for(let x=0;x<w;x++) {
    for(let y=0;y<h;y++) {
      const k=(y*w+x)*4
      if(Math.max(pixels[k],pixels[k+1],pixels[k+2])>24) lit[x]++
    }
    if(lit[x]>h*.25) visible++
  }
  if(visible<w*.08) return null
  let left=0,right=0
  while(left<w && lit[left]<=h*.03) left++
  while(right<w && lit[w-right-1]<=h*.03) right++
  if(Math.min(left,right)<w*.07 || Math.abs(left-right)>w*.045) return full
  const margin=Math.max(left,right)
  const ratio=aspect*(1-2*(margin+1.5)/w)
  if(ratio<.32 || ratio>1.15) return full
  // Favor a straight boundary over a dark room around a lit subject.
  const edge=Math.ceil(w*.025)
  if(!lit.slice(left,left+edge).some(n=>n>h*.35) ||
     !lit.slice(w-right-edge,w-right).some(n=>n>h*.35)) return full
  return Math.min(full,ratio)
}

export const fitChoices=[['portrait','Portrait phone · 9:16'],['tall','Tall phone · 9:20'],['full','Full camera']]
export function pictureRatio(mode,detected,native=4/3) {
  const width=mode==='portrait'?9/16:mode==='tall'?9/20:mode==='full'?native:detected
  return Math.min(4/3,native,Number.isFinite(width) && width>0?width:native)
}

// Use a single scale for both axes, then clip to the selected camera shape.
export function fillHeight(width,height,ratio) {
  return Math.max(height,width/ratio)
}
