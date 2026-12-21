// Original illustrated sample, generated locally. The same PDF pipeline previews imported decks.
const { createCanvas, GlobalFonts, PDFDocument } = require('@napi-rs/canvas')
GlobalFonts.registerFromPath('vendor/inter.woff2', 'Inter')
const w = 1600, h = 900
const ink = '#211e4a', paper = '#faf7f3', purple = '#6953c5'
function sample(count = 5) {
  const document = new PDFDocument({ title: 'Beyond the Horizon', encodingQuality: 95 })
  let seed = 1
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const surface = createCanvas(w, h)
  const c = surface.getContext('2d')
  function fill(color) { c.fillStyle = color; c.fillRect(0,0,w,h) }
  function circle(x,y,r,color) {
    c.fillStyle = color
    c.beginPath(); c.arc(x,y,r,0,Math.PI*2); c.fill()
  }
  function gradient(a,b,top=0,base=h) {
    const g = c.createLinearGradient(0,top,0,base)
    g.addColorStop(0,a); g.addColorStop(1,b)
    return g
  }
  function text(str,x,y,size,weight=500,color=ink,spacing=0) {
    c.font = weight + ' ' + size + 'px Inter'
    c.fillStyle = color
    c.letterSpacing = spacing + 'px'
    c.fillText(str,x,y)
  }
  function eyebrow(str, color=purple) {
    c.fillStyle = color
    c.fillRect(113,132,62,4)
    text(str,197,142,23,700,color,4)
  }
  function landscape() {
    fill(gradient('#bfbdef','#ffdecd',0,620))
    const g = c.createRadialGradient(1170,478,45,1170,478,695)
    g.addColorStop(0,'#ffb578'); g.addColorStop(.45,'#ffcab6'); g.addColorStop(1,'#ffebdd00')
    fill(g)
    circle(1190,425,165,'#fff5d6')
    for (let i = 0; i < 40; i++) {
      const x = random()*1800, y = 270+random()*265
      c.fillStyle = '#fff8e630'
      c.beginPath(); c.ellipse(x,y,40+random()*230,random()*5,0,0,Math.PI*2); c.fill()
    }
    const ridges = [
      ['#dfa0a4','#ffccb2',[650,625,630,680,627,600,550,485,421,510,459,490,375,410,338]],
      ['#b687ae','#ffd2c3',[615,646,660,613,628,672,631,567,517,532,595,452,480,414,345]],
      ['#9274b4','#edb8be',[642,661,674,715,706,665,634,679,608,585,530,512,396,457,410]],
      ['#775e9f','#c7a0c1',[666,708,702,734,700,735,652,596,622,682,651,561,577,489,475]],
      ['#615097','#b297bf',[688,701,739,783,759,738,769,720,666,680,632,595,542,512,425]],
      ['#433979','#8173a9',[724,768,796,780,800,788,733,707,692,744,772,649,620,534,563]],
      ['#322765','#584887',[815,842,817,842,874,808,818,800,776,741,677,664,585,618,502]],
      ['#201d49','#393067',[796,831,858,905,930,875,843,868,824,821,773,703,677,630,560]]
    ]
    ridges.forEach(([a,b,points],index) => {
      const color = gradient(a,b,Math.min(...points),Math.max(...points)+65)
      let noise = 0
      c.beginPath(); c.moveTo(0,h)
      for (let x=0; x<w; x++) {
        const p = x / w * (points.length-1), j = Math.floor(p)
        noise = noise * .975 + (random()-.5) * 5
        const y = points[j]+(points[j+1]-points[j])*(p-j)+noise+Math.sin(x/34+index)*6
        c.lineTo(x,y)
        if (index >= 5 && random() < .32) {
          const r = (random()**3+.16)*(index-4)**2*(x>1200 ? 10 : 4)
          for (let k=0;k<6;k++) {
            const t = r*(k+1)/32
            c.lineTo(x-t,y-r*k/7); c.lineTo(x,y-r*(k+2)/7); c.lineTo(x+t,y-r*k/7)
          }
          c.lineTo(x,y+4)
        }
      }
      c.lineTo(w,h); c.fillStyle = color; c.fill()
    })
    for (const [x,y,s] of [[945,228,.78],[1010,180,.53],[1080,210,.38],[923,166,.45],[983,263,.42]]) {
      c.save(); c.translate(x,y); c.scale(s,s); c.rotate(-.12)
      c.beginPath(); c.moveTo(-32,-12); c.quadraticCurveTo(-11,-12,0,1); c.quadraticCurveTo(11,-13,31,-10)
      c.quadraticCurveTo(8,-6,0,9); c.quadraticCurveTo(-13,-7,-32,-12); c.fillStyle = '#514373'; c.fill(); c.restore()
    }
    const pixels = c.getImageData(0,0,w,h)
    for (let i=0; i<pixels.data.length; i+=4) {
      const grain = (random()-.5) * 12
      for (let j=0; j<3; j++) pixels.data[i+j] += grain
    }
    c.putImageData(pixels,0,0)
  }
  const slides = [
    () => {
      landscape()
      eyebrow('STRATEGY SERIES', '#524176')
      text('Beyond the',104,318,132,700,ink,-7)
      text('Horizon',104,455,132,700,ink,-7)
      text('A field guide to thinking ahead',114,547,41,450,ink,-1)
    },
    () => {
      fill(paper); eyebrow('01    /    PERSPECTIVE')
      text('Three horizons',106,282,94,680,ink,-4)
      ;['Improve what works today.','Test ideas for tomorrow.','Imagine a different future.'].forEach((s,i)=>{
        text('0'+(i+1),114,427+i*120,30,700,purple)
        text(s,202,429+i*120,40)
      })
      ;['#f4c2a9','#bc9bda','#765cb3','#3e326d'].forEach((color,i)=>circle(1430,840,625-i*145,color))
    },
    () => {
      fill(ink); eyebrow('02    /    OBSERVATION','#c1b4fa')
      text('Signals of change',106,283,94,680,paper,-4)
      text('Where do small shifts start to form a pattern?',113,366,42,400,'#d6cef2')
      for (let i=0; i<300; i++) circle(random()*w,430+random()*435,random()*2.9,'#ebdeff66')
      const nodes = [[0,804],[219,703],[412,732],[607,554],[810,617],[993,478],[1190,511],[1430,324],[1600,265]]
      c.beginPath(); nodes.forEach(([x,y])=>c.lineTo(x,y)); c.strokeStyle='#dfc7ff'; c.lineWidth=4; c.stroke()
      nodes.forEach(([x,y])=>{circle(x,y,32,'#f7d4ff24');circle(x,y,11,'#ffd3b6')})
    },
    () => {
      fill('#f3effc'); eyebrow('03    /    EXPERIMENTS')
      text('From signal to action',106,279,94,680,ink,-4)
      ;[['Notice','What changed?'],['Ask','Who feels it first?'],['Test','What can we try?']].forEach(([a,b],i)=>{
        const x = 114+i*472
        c.fillStyle=['#f9d0b1','#d3bfed','#acace9'][i]; c.fillRect(x,385,428,370)
        circle(x+66,462,22,ink); circle(x+81,447,14,paper)
        text(a,x+42,603,63,650,ink,-2); text(b,x+42,676,32)
      })
    },
    () => {
      landscape(); fill('#241a5566')
      text('The road ahead',105,360,116,680,paper,-5)
      text('Which assumption will you test first?',112,471,49,450,paper,-1)
    }
  ]
  for (const draw of slides.slice(0,count)) {
    draw()
    document.beginPage(w,h).drawImage(surface,0,0)
    document.endPage()
  }
  return document.close()
}
module.exports = sample
