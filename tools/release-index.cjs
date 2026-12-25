// Build a public, credential-free index for the desktop app and download page.
// Keep Windows pinned to the release designated "latest" on GitHub.
const {readFileSync}=require('node:fs')
const {platforms,latestRelease}=require('../desktop/updates.cjs')

function releaseIndex(releases,windowsTag) {
  return Object.values(platforms).map(({prefix,installer,feed})=>{
    const candidates=prefix?releases:releases.filter(r=>r.tag_name===windowsTag)
    const release=latestRelease(candidates,prefix)
    const assets=[installer,feed].filter(Boolean).map(name=>{
      const file=release.assets.find(a=>a.name===name && a.state==='uploaded' &&
        Number.isSafeInteger(a.size) && a.size>0)
      if(!file) throw Error('Missing '+name+' on '+release.tag_name)
      return {name,size:file.size,state:file.state}
    })
    return {tag_name:release.tag_name,assets}
  })
}

if(require.main===module) {
  const pages=JSON.parse(readFileSync(0,'utf8'))
  console.log(JSON.stringify(releaseIndex(pages.flat(),process.argv[2])))
}
module.exports=releaseIndex
