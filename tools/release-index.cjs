// Build a public, credential-free index for the desktop app and download page.
// Keep Windows pinned to the release designated "latest" on GitHub.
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

async function publishedIndex(request=fetch) {
  const base='https://api.github.com/repos/'+process.env.GITHUB_REPOSITORY+'/releases'
  async function get(path) {
    const response=await request(base+path,{redirect:'error',signal:AbortSignal.timeout(30000),
      headers:{Authorization:'Bearer '+process.env.GH_TOKEN,Accept:'application/vnd.github+json'}})
    if(!response.ok) throw Error('GitHub releases returned HTTP '+response.status)
    return response.json()
  }
  const latest=await get('/latest')
  const releases=[]
  for(let page=1;;page++) {
    const batch=await get('?per_page=100&page='+page)
    releases.push(...batch)
    if(batch.length<100) break
  }
  return releaseIndex(releases,latest.tag_name)
}
if(require.main===module) publishedIndex().then(index=>console.log(JSON.stringify(index)))
module.exports=releaseIndex
module.exports.publishedIndex=publishedIndex
