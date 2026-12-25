import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {zipSync,unzipSync,strToU8,strFromU8} from 'fflate'
import {extractVideos,scanSlides} from '../desktop/powerpoint.cjs'
import {conversionCache,readDeck} from '../desktop/convert.cjs'
import {createHash} from 'node:crypto'

const namespaces='xmlns:p="urn:p" xmlns:a="urn:a" xmlns:p14="urn:p14" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
const picture=`<p:pic><p:nvPicPr><p:nvPr><a:videoFile r:link="video"/><p14:media r:embed="media"/></p:nvPr></p:nvPicPr>
  <p:spPr><a:xfrm><a:off x="100" y="75"/><a:ext cx="200" cy="150"/></a:xfrm></p:spPr></p:pic>`

async function fixture(t,{hidden=false,external=false,group=false}={}) {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'pptx-video-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  const file=path.join(dir,'source.pptx')
  const mediaDir=path.join(dir,'slide-media')
  const target=external?'TargetMode="External" Target="https://example.invalid/clip.mp4"':'Target="../media/clip.mp4"'
  const video=group?`<p:grpSp><p:grpSpPr><a:xfrm><a:off x="50" y="30"/><a:ext cx="200" cy="150"/><a:chOff x="100" y="75"/><a:chExt cx="400" cy="300"/></a:xfrm></p:grpSpPr>${picture}</p:grpSp>`:picture
  const files={
    'ppt/presentation.xml':`<p:presentation ${namespaces}><p:sldIdLst><p:sldId r:id="first"/><p:sldId r:id="movie"/></p:sldIdLst><p:sldSz cx="400" cy="300"/></p:presentation>`,
    'ppt/_rels/presentation.xml.rels':'<Relationships><Relationship Id="movie" Type="rel/slide" Target="slides/slide1.xml"/><Relationship Id="first" Type="rel/slide" Target="slides/slide8.xml"/></Relationships>',
    'ppt/slides/slide8.xml':`<p:sld ${namespaces} show="${hidden?0:1}"/>`,
    'ppt/slides/slide1.xml':`<p:sld ${namespaces}>${video}</p:sld>`,
    'ppt/slides/_rels/slide1.xml.rels':`<Relationships><Relationship Id="video" Type="rel/video" ${target}/><Relationship Id="media" Type="rel/media" ${target}/></Relationships>`,
    'ppt/media/clip.mp4':'embedded movie bytes',
    'ppt/media/unreferenced.mp4':'not a slide movie'
  }
  await fs.writeFile(file,zipSync(Object.fromEntries(Object.entries(files).map(([key,value])=>[key,strToU8(value)]))))
  return {file,mediaDir}
}

test('PPTX uses slide order, centered 4:3 placement and one movie per shape',async t=>{
  const {file,mediaDir}=await fixture(t)
  assert.equal(await scanSlides(file),null)
  await assert.rejects(fs.access(mediaDir))
  const {media,skipped}=await extractVideos(file,mediaDir,2)
  assert.equal(skipped,0)
  assert.deepEqual(Object.keys(media),['2'])
  assert.equal(media[2].length,1)
  const [clip]=media[2]
  assert.deepEqual([clip.x,clip.y,clip.width,clip.height],[.3125,.25,.375,.5])
  assert(clip.manual && clip.embedded && clip.sound)
  assert.deepEqual(await fs.readdir(mediaDir),[clip.file])
  assert.equal(await fs.readFile(path.join(mediaDir,clip.file),'utf8'),'embedded movie bytes')
})
test('PPTX maps a grouped video when the PDF omits a hidden slide',async t=>{
  const {file,mediaDir}=await fixture(t,{hidden:true,group:true})
  const {media}=await extractVideos(file,mediaDir,1)
  const [clip]=media[1]
  assert.equal(clip.x,.21875)
  assert.equal(clip.width,.1875)
  assert.equal(clip.height,.25)
})
test('PPTX never follows external movie links or guesses mismatched slide numbers',async t=>{
  const {file,mediaDir}=await fixture(t,{external:true})
  assert.deepEqual(await extractVideos(file,mediaDir,2),{media:{},skipped:1})
  await assert.rejects(extractVideos(file,mediaDir,1),/Slide order/)
  await assert.rejects(fs.access(mediaDir))
})

test('only explicitly timed step pages with matching ordered sections are grouped',async t=>{
  const {file,mediaDir}=await fixture(t)
  const parts=unzipSync(await fs.readFile(file))
  const links=strFromU8(parts['ppt/_rels/presentation.xml.rels'])
  const timing='<p:transition advTm="1200" p14:dur="250"/>'
  parts['ppt/slides/slide1.xml']=strToU8('<p:sld '+namespaces+'>'+timing+'</p:sld>')
  async function inspect(first,second,ids,timed=true) {
    parts['ppt/slides/slide8.xml']=strToU8('<p:sld '+namespaces+'>'+(timed?timing:'')+'</p:sld>')
    parts['ppt/_rels/presentation.xml.rels']=strToU8(links.replace('"first"','"'+first+'"').replace('"movie"','"'+second+'"'))
    parts['ppt/presentation.xml']=strToU8(`<p:presentation ${namespaces}>
      <p:sldIdLst><p:sldId id="1" r:id="${first}"/><p:sldId id="2" r:id="${second}"/></p:sldIdLst>
      <p:sldSz cx="400" cy="300"/><p14:sectionLst><p14:section><p14:sldIdLst>
        ${ids.map(id=>'<p14:sldId id="'+id+'"/>').join('')}
      </p14:sldIdLst></p14:section></p14:sectionLst></p:presentation>`)
    await fs.writeFile(file,zipSync(parts))
    return (await extractVideos(file,mediaDir,2,true)).groups
  }
  const groups=await inspect('rIdWBStep1','rIdWBStep2',[1,2])
  assert.deepEqual(groups,[[{page:1,at:0,fade:0},{page:2,at:1.2,fade:.25}]])
  delete parts['ppt/media/clip.mp4']
  delete parts['ppt/media/unreferenced.mp4']
  await fs.writeFile(file,zipSync(parts))
  assert.deepEqual(await scanSlides(file),{pageCount:2,embedded:{groups,media:{},skipped:0}})
  assert.equal(await inspect('first','movie',[1,2]),undefined)
  assert.equal(await inspect('rIdWBStep1','rIdWBStep2',[2,1]),undefined)
  assert.equal(await inspect('rIdWBStep1','rIdWBStep2',[1,2],false),undefined)
})

test('a repeat import verifies the PDF after restart and rejects changed or missing data',async t=>{
  const {file}=await fixture(t)
  const dir=path.dirname(file),project=path.join(dir,'project')
  await fs.mkdir(project)
  const workspace=id=>{assert.equal(id,'known');return project}
  const fresh=()=>conversionCache(dir,workspace)
  const key='.pptx:'+createHash('sha256').update(await fs.readFile(file)).digest('hex')
  const pdf=Buffer.from('%PDF-1.7 test bytes')
  const saved=path.join(project,'deck.pdf')
  await fs.writeFile(saved,pdf)
  await fresh().remember({conversionKey:key,pdf},'known')
  const reopened=await readDeck(file,fresh())
  assert.deepEqual(reopened.pdf,pdf)
  assert.equal(reopened.conversionKey,key)
  assert.equal(await fresh().lookup(key+'changed'),undefined)
  await fs.writeFile(saved,Buffer.alloc(pdf.length))
  assert.equal(await fresh().lookup(key),undefined)
  await fs.unlink(saved)
  assert.equal(await fresh().lookup(key),undefined)
  await fs.writeFile(path.join(dir,'powerpoint-conversions.json'),'{')
  assert.equal(await fresh().lookup(key),undefined)
})
