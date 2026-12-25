export const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi))

// Positions are fractions of the recording frame. Width is a fraction of frame width.
export const shapes=[
  ['circle','Circle'],['oval','Oval'],['square','Square'],['rounded','Rounded square'],['rectangle','Rectangle'],
  ['box','Rounded rectangle'],['portrait','Portrait'],['arch','Arch'],['hexagon','Hexagon'],['diamond','Diamond']
]
export const shapeOf=pose=>pose.shape || (pose.circle?'circle':'box')

// Keep thickness in pixels at 720p so all output sizes have the same proportions.
export function cameraBorder(width,color) {
  return {
    borderWidth:Number.isFinite(width)?clamp(width,0,18):3.5,
    borderColor:/^#[a-f0-9]{6}$/i.test(color)?color:'#ffffff'
  }
}

export function strokeCamera(ctx,{borderWidth,borderColor}) {
  if(!borderWidth) return
  // The current path also clips the video, so only half the stroke is visible.
  ctx.lineWidth=2*borderWidth*ctx.canvas.width/1280
  ctx.strokeStyle=borderColor
  ctx.stroke()
}

// The same centered outline is used for thumbnails, live capture,
// preview and the export worker. All masks fit the editable 4:3 source.
export function cameraOutline(ctx,shape,w,h,frame) {
  const x=w/2,y=h/2
  ctx.beginPath()
  if(shape==='circle' || shape==='oval') {
    ctx.ellipse(0,0,x,y,0,0,2*Math.PI)
  } else if(shape==='diamond' || shape==='hexagon') {
    const side=shape==='diamond'?0:x/2
    ctx.moveTo(-x,0)
    ctx.lineTo(-side,-y)
    ctx.lineTo(side,-y)
    ctx.lineTo(x,0)
    ctx.lineTo(side,y)
    ctx.lineTo(-side,y)
    ctx.closePath()
  } else {
    const radius=shape==='arch'?[x,x,0,0]:shape==='rounded'?w*.23:
      shape==='box' || shape==='portrait'?frame/80:0
    ctx.roundRect(-x,-y,w,h,radius)
  }
}

export function cameraBox({ x, y, width }, shape = true) {
  const ratio=shape==='portrait' || shape==='arch'?64/27 :
    shape===false || shape==='box' || shape==='rectangle' || shape==='oval'?4/3:
    shape==='hexagon'?Math.sqrt(3)*8/9:16/9
  width = clamp(width, .095, Math.min(.52,1/ratio))
  const height = width * ratio
  return { x: clamp(x, 0, 1 - width), y: clamp(y, 0, 1 - height), width, height }
}

export class SessionClock {
  constructor(now = () => performance.now()) {
    this.now = now
    this.start = now()
    this.pausedAt = null
  }
  get elapsed() { return ((this.pausedAt ?? this.now()) - this.start) / 1000 }
  pause() { this.pausedAt ??= this.now() }
  resume() {
    if (this.pausedAt === null) return
    this.start += this.now() - this.pausedAt
    this.pausedAt = null
  }
}

export function mark(markers, slide, time) {
  const last = markers.at(-1)
  if (last?.slide === slide) return
  if (last && time <= last.time) markers.pop()
  if (markers.at(-1)?.slide !== slide) markers.push({ slide, time })
}

// All edits live in the time coordinates of the original. Cut intervals are half-open.
export function normalizeCuts(cuts, duration) {
  const merged = []
  for (const [a,b] of cuts.slice().sort((x,y) => x[0] - y[0])) {
    const start = Math.max(0, a), end = Math.min(b, duration)
    if (!(end > start)) continue
    const prev = merged.at(-1)
    if (prev && start <= prev[1]) prev[1] = Math.max(prev[1], end)
    else merged.push([start, end])
  }
  return merged
}

export function keptRanges(cuts, duration) {
  let cursor = 0, offset = 0
  const ranges = []
  for (const [a,b] of [...normalizeCuts(cuts, duration), [duration,duration]]) {
    if (a > cursor) {
      ranges.push({ start: cursor, end: a, offset })
      offset += a - cursor
    }
    cursor = b
  }
  return { ranges, length: offset }
}

export function remapMarkers(markers, ranges) {
  const result = []
  for (const { start, end, offset } of ranges) {
    const current = markers.findLast(m => m.time <= start)
    if (current) mark(result, current.slide, offset)
    for (const { slide, time } of markers) {
      if (time > start && time < end) mark(result, slide, offset + (time - start))
    }
  }
  return result
}

export function timecode(seconds, precise = false) {
  const tenths = Math.floor((seconds || 0) * 10 + .00001)
  const pad = n => String(n).padStart(2, '0')
  const hours = Math.floor(tenths / 36000)
  return (hours || !precise ? pad(hours) + ':' : '') + pad(Math.floor(tenths / 600) % 60)
    + ':' + pad(Math.floor(tenths / 10) % 60) + (precise ? '.' + tenths % 10 : '')
}
