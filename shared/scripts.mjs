// Recognize whole heading lines so "slide 2 explains ..." within prose is safe.
export function assignScript(input,count) {
  const lines=input.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split('\n')
  const sections=new Map()
  let target
  for(const line of lines) {
    const raw=line.trim().replace(/^#{1,6}\s*/,'').replace(/\*\*|__/g,'')
    const heading=/^\[?slide\s*#?\s*(\d{1,5})\]?(?:\s*[:\-–—]\s*(.*))?$/i.exec(raw)
    if (heading) {
      const number=Number(heading[1])
      if(sections.has(number)) throw Error('Slide '+number+' appears twice. Use one heading per slide.')
      target=[]
      sections.set(number,target)
      if(heading[2]) target.push(heading[2])
    } else if(target) target.push(line.trimEnd())
  }
  let method='Slide headings'
  if(!sections.size) {
    const blocks=input.trim().split(/\n\s*\n/).filter(v=>v.trim())
    if(!blocks.length || blocks.length!==count) throw Error('Use headings such as “Slide 1” on their own lines, or provide one paragraph per slide.')
    method='One paragraph per slide'
    blocks.forEach((v,i)=>sections.set(i+1,[v]))
  }
  const matches=[], skipped=[]
  for(const [number,lines] of sections) {
    const text=lines.join('\n').trim()
    if(!text || number<1 || number>count) skipped.push(number)
    else matches.push({number,text})
  }
  if(!matches.length) throw Error('No numbered sections match this deck. Check the slide numbers in the script.')
  return {matches:matches.sort((a,b)=>a.number-b.number),skipped,method}
}
