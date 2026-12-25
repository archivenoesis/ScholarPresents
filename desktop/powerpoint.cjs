// The PDF supplies static slide pixels. Read only the presentation order,
// movie relationships and geometry from the project-owned PowerPoint copy.
const fs=require('node:fs/promises')
const path=require('node:path')
const {createWriteStream}=require('node:fs')
const {pipeline}=require('node:stream/promises')
const {text}=require('node:stream/consumers')
const {randomUUID}=require('node:crypto')
const {openPromise}=require('yauzl')
const {SaxesParser}=require('saxes')

function scan(xml,start,end=()=>{}) {
  const parser=new SaxesParser({xmlns:true})
  parser.on('doctype',()=>{throw Error('Unexpected document type.')})
  parser.on('opentag',tag=>{
    const attrs=Object.create(null)
    for(const attr of Object.values(tag.attributes)) {
      const rel=attr.uri.endsWith('/relationships')
      attrs[rel?'r:'+attr.local:attr.local]=attr.value
    }
    start(tag.local,attrs)
  })
  parser.on('closetag',tag=>end(tag.local))
  parser.write(xml).close()
}

function relationships(xml,source) {
  const map=new Map()
  scan(xml,(name,a)=>{
    if(name!=='Relationship' || !a.Target || a.TargetMode==='External') return
    if(!/\/(slide|media|video)$/.test(a.Type)) return
    const target=decodeURIComponent(a.Target)
    if(/[:\\?#\0]/.test(target)) return
    // These names are used solely as keys inside the zip, never as disk paths.
    map.set(a.Id,path.posix.resolve('/',path.posix.dirname(source),target).slice(1))
  })
  return map
}

function slideInfo(xml) {
  const pictures=[],groups=[]
  let picture,transform,hidden=false,parent,advance,fade=0
  const stack=[]
  scan(xml,(tag,a)=>{
    parent=stack.at(-1)
    stack.push(tag)
    if(tag==='sld') hidden=['0','false'].includes(a.show)
    if(tag==='transition') advance=Number(a.advTm)
    if(tag==='transition' && a.dur) fade=Number(a.dur)
    if(tag==='grpSp') groups.push({})
    if(tag==='pic') picture={refs:[],groups:[...groups]}
    if(picture && tag==='cNvPr') picture.hidden=['1','true'].includes(a.hidden)
    if(picture && tag==='videoFile') {
      picture.movie=true
      picture.refs.push(a['r:link']||a['r:embed'])
    }
    if(picture && tag==='media' && a['r:embed']) picture.refs.unshift(a['r:embed'])
    if(tag==='xfrm') transform=parent==='grpSpPr'?groups.at(-1):parent==='spPr'?picture:null
    if(transform && parent==='xfrm' && ['off','ext','chOff','chExt'].includes(tag)) transform[tag]=a
  },tag=>{
    stack.pop()
    if(tag==='xfrm') transform=null
    if(tag==='grpSp') groups.pop()
    if(tag==='pic') {
      if(picture?.refs.length && !picture.hidden) pictures.push(picture)
      picture=null
    }
  })
  return {pictures,hidden,advance,fade}
}

// Some exporters encode one animation as a section of timed WBStep pages.
// A normal PowerPoint section can contain many unrelated slides. Require
// explicit step relationships and an exact, ordered partition by slide ID.
function stepGroups(ids,sections,slides) {
  if(!sections.length || sections.length>=ids.length || slides.length!==ids.length ||
     new Set(ids).size!==ids.length || sections.flat().length!==ids.length) return
  const groups=[]
  let index=0
  for(const section of sections) {
    if(!section.length) return
    const frames=[]
    let at=0
    for(const id of section) {
      if(!id || ids[index]!==id) return
      const {advance,fade}=slides[index++]
      if(frames.length<section.length-1 && !(Number.isFinite(advance) && advance>0)) return
      frames.push({page:index,at:at/1000,fade:frames.length && Number.isFinite(fade)?Math.max(0,fade)/1000:0})
      at+=advance
    }
    groups.push(frames)
  }
  return groups
}

function placement(pic,w,h) {
  let x=Number(pic.off?.x),y=Number(pic.off?.y)
  let width=Number(pic.ext?.cx),height=Number(pic.ext?.cy)
  for(const group of pic.groups.reverse()) {
    const sx=group.ext?.cx/group.chExt?.cx,sy=group.ext?.cy/group.chExt?.cy
    x=Number(group.off?.x)+(x-group.chOff?.x)*sx
    y=Number(group.off?.y)+(y-group.chOff?.y)*sy
    width*=sx
    height*=sy
  }
  if(![x,y,width,height].every(Number.isFinite) || width<=0 || height<=0) return null
  // Same centered, aspect-preserving fit as pdfDeck(). Coordinates are
  // normalized to the 16:9 recording canvas, including its letterboxing.
  const scale=Math.min(16/w,9/h)
  return {x:((16-w*scale)/2+x*scale)/16,y:((9-h*scale)/2+y*scale)/9,
    width:width*scale/16,height:height*scale/9,aspect:width/height}
}

// Inspect the PPTX while LibreOffice makes the PDF. The early scan never
// writes files. Embedded movies still come from the saved project copy.
async function scanSlides(file) {
  return extractVideos(file,null,null)
}

async function extractVideos(file,dir,pageCount,checkStepsOnly=false) {
  const zip=await openPromise(file,{autoClose:false})
  const entries=new Map(),created=[],media={}
  let remainingXml=64*1024*1024,remainingVideo=512*1024*1024,skipped=0
  async function xml(name) {
    const entry=entries.get(name)
    if(!entry || entry.uncompressedSize>8*1024*1024 || (remainingXml-=entry.uncompressedSize)<0)
      throw Error('Missing or oversized PowerPoint part.')
    return text(await zip.openReadStreamPromise(entry))
  }
  const rels=async name=>{
    const key=path.posix.join(path.posix.dirname(name),'_rels',path.posix.basename(name)+'.rels')
    return entries.has(key)?relationships(await xml(key),name):new Map()
  }
  try {
    if(zip.entryCount>20000) throw Error('Too many PowerPoint parts.')
    for await(const entry of zip.eachEntry()) {
      if(entry.fileName.startsWith('ppt/')) entries.set(entry.fileName,entry)
    }
    const scanning=dir===null
    if(scanning && [...entries.keys()].some(name=>/^ppt\/media\/.*\.(mp4|m4v|mov|webm)$/i.test(name))) return null
    const presentation='ppt/presentation.xml',order=[],ids=[],sections=[]
    const links=await rels(presentation)
    let w,h,section,steps=true
    scan(await xml(presentation),(tag,a)=>{
      if(tag==='sldSz') {w=Number(a.cx);h=Number(a.cy)}
      if(tag==='section') {section=[];sections.push(section)}
      if(tag==='sldId' && a['r:id']) {
        order.push(links.get(a['r:id']))
        ids.push(a.id)
        if(!/^rIdWBStep\d+$/.test(a['r:id'])) steps=false
      } else if(tag==='sldId' && section) section.push(a.id)
    },tag=>{if(tag==='section') section=null})
    if(!order.length || order.length>500 || !(w>0 && h>0)) throw Error('Invalid slide layout.')
    if(scanning) pageCount=order.length
    if(checkStepsOnly && !steps) return {media,skipped}
    const slides=[]
    async function inspect(slide) {
      if(!/^ppt\/slides\/[^/]+\.xml$/i.test(slide)) throw Error('Invalid slide reference.')
      const source=await xml(slide)
      // Most slides contain no movie. Avoid parsing their text and drawings
      // unless hidden slides must be matched to the converted page count.
      const info=!steps && pageCount===order.length && !/<(?:\w+:)?(?:videoFile|media)\b/.test(source)
        ? {pictures:[],hidden:false}:slideInfo(source)
      return {...info,slide}
    }
    // Read a bounded batch of slide XML at once. Promise.all preserves
    // presentation order even when the ZIP entries finish out of order.
    for(let i=0;i<order.length;i+=4) {
      const batch=await Promise.all(order.slice(i,i+4).map(inspect))
      for(const info of batch) if(pageCount===order.length || !info.hidden) slides.push(info)
    }
    if(slides.length!==pageCount) throw Error('Slide order differs from the converted PDF.')
    const groups=steps && stepGroups(ids,sections,slides)
    const result=()=>groups?{media,skipped,groups}:{media,skipped}
    if(scanning) return slides.some(s=>s.pictures.length)?null:{pageCount,embedded:result()}
    if(checkStepsOnly) return result()
    for(const [index,{pictures,slide}] of slides.entries()) {
      if(!pictures.length) continue
      const targets=await rels(slide)
      for(const pic of pictures) {
        const part=pic.refs.map(id=>targets.get(id)).find(name=>name && entries.has(name))
        const entry=entries.get(part),box=placement(pic,w,h)
        if(!entry || !/^ppt\/media\/[^/]+\.(mp4|m4v|mov|webm)$/i.test(part) || !box ||
          !entry.uncompressedSize || entry.uncompressedSize>remainingVideo || created.length>=500) {
          if(pic.movie) skipped++
          continue
        }
        remainingVideo-=entry.uncompressedSize
        await fs.mkdir(dir,{recursive:true})
        const name=randomUUID()+path.extname(part).toLowerCase()
        const output=path.join(dir,name)
        const stream=await zip.openReadStreamPromise(entry)
        const dest=createWriteStream(output,{flags:'wx'})
        dest.once('open',()=>created.push(output))
        await pipeline(stream,dest)
        const list=media[index+1]??=[]
        list.push({...box,type:'video',file:name,name:path.posix.basename(part),
          embedded:true,manual:true,audio:true,sound:true,gain:1})
      }
    }
    return result()
  } catch(error) {
    await Promise.all(created.map(name=>fs.unlink(name).catch(()=>{})))
    throw error
  } finally {zip.close()}
}
module.exports={extractVideos,scanSlides}
