const current=require('../package.json').version
const repository='archivenoesis/ScholarPresents'
const prefix=process.platform==='darwin'?'macos-':process.platform==='linux'?'linux-':''
const endpoint='https://api.github.com/repos/'+repository+'/releases'+(prefix?'?per_page=100':'/latest')
const releases='https://github.com/'+repository+'/releases'
const installer=prefix==='macos-'?'ScholarPresents-macOS-universal.dmg':
  prefix==='linux-'?'ScholarPresents-Linux-x64.deb':'ScholarPresents-Setup-x64.exe'

// The latest endpoint supplies stable releases only. A local preview must
// upgrade to the stable version with the same major, minor and patch.
function releaseInfo(data,installed=current) {
  const tag=data?.tag_name||''
  const match=tag.startsWith(prefix) && /^v?(\d{1,8})\.(\d{1,8})\.(\d{1,8})$/.exec(tag.slice(prefix.length))
  if(!match || data.draft || data.prerelease) throw Error('GitHub did not return a stable release.')
  const [base,suffix]=installed.split('-')
  const parts=base.split('.').map(Number)
  const remote=match.slice(1).map(Number)
  const differing=remote.findIndex((n,i)=>n!==parts[i])
  const newer=differing<0?!!suffix:remote[differing]>parts[differing]
  const downloadable=!!data.assets?.some(a=>a.name===installer && a.state==='uploaded' && a.size>0)
  return {latest:remote.join('.'),current:installed,tag:data.tag_name,downloadable,
    status:newer?'available':differing<0?'current':'ahead'}
}

async function checkUpdates(request=fetch) {
  const response=await request(endpoint,{
    headers:{Accept:'application/vnd.github+json','User-Agent':'ScholarPresents'},
    redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(10000)
  })
  if(response.status===403 || response.status===429) throw Error('GitHub is limiting requests. Try again later.')
  if(response.status===404) throw Error('No public release was found.')
  if(!response.ok) throw Error('GitHub is unavailable. Please try again later.')
  const data=await response.json()
  if(!prefix) return releaseInfo(data)
  const latest=data.filter(r=>!r.draft && !r.prerelease && r.tag_name.startsWith(prefix+'v'))
    .sort((a,b)=>b.tag_name.localeCompare(a.tag_name,'en',{numeric:true}))[0]
  if(!latest) throw Error('No public release was found.')
  return releaseInfo(latest)
}

// Never open a URL supplied by the renderer or by the remote JSON.
function updateLink(info,action) {
  if(action==='notes') return releases+(info?'/tag/'+info.tag:prefix?'':'/latest')
  if(action==='installer' && info?.status==='available' && info.downloadable)
    return releases+'/download/'+info.tag+'/'+installer
  throw Error('Check for an available update first.')
}

module.exports={current,releaseInfo,checkUpdates,updateLink,prefix,installer}
