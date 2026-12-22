const current=require('../package.json').version
const repository='archivenoesis/ScholarPresents'
const prefix=process.platform==='darwin'?'macos-':process.platform==='linux'?'linux-':''
const endpoint='https://api.github.com/repos/'+repository+'/releases'+(prefix?'?per_page=100':'/latest')
const releases='https://github.com/'+repository+'/releases'
const feed=prefix==='linux-'?'latest-linux.yml':prefix?'':'latest.yml'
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
  const asset=name=>data.assets?.find(a=>a.name===name && a.state==='uploaded' && a.size>0)
  const file=asset(installer)
  return {latest:remote.join('.'),current:installed,tag:data.tag_name,downloadable:!!file,
    manual:!feed,hasFeed:!!feed && !!asset(feed),size:file?.size,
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

// The repository has independent release tags for Windows, Debian and Mac.
// Bind electron-updater to the exact platform tag selected by the main process.
function createUpdater() {
  const {NsisUpdater,DebUpdater}=require('electron-updater')
  const updater=prefix==='linux-'?new DebUpdater():new NsisUpdater()
  updater.autoDownload=false
  updater.allowPrerelease=false
  updater.allowDowngrade=false
  updater.disableWebInstaller=true
  updater.autoInstallOnAppQuit=process.platform==='win32'
  return updater
}

function validateFeed(result,info) {
  const data=result?.updateInfo,file=data?.files?.[0]
  if(!result?.isUpdateAvailable || data?.version!==info.latest || data.files?.length!==1 ||
     file?.url!==installer || file.size!==info.size || data.packages ||
     !/^[A-Za-z0-9+/]{86}==$/.test(file.sha512||'')) throw Error('Invalid update metadata.')
}

function controller({notify,packaged,blocked}) {
  let release,checking,updater,state
  const report=change=>{
    state={...release,...change}
    notify(state)
    return state
  }
  const failed=()=>report({status:'error',error:'Could not download or verify the update. Please try again.'})
  async function check(automatic=false) {
    if(['downloading','ready','installing'].includes(state?.status)) return state
    if(checking) return checking
    if(blocked() || (automatic && state)) return state
    release=null
    checking=module.exports.checkUpdates().then(info=>{
      release=info
      const available=info.status==='available' && info.downloadable
      return report({canDownload:available && info.hasFeed && packaged,
        error:available && !info.manual && !packaged?'In-app updates require an installed copy of ScholarPresents.':undefined})
    }).catch(error=>report({status:'error',error:error.message.startsWith('GitHub ') ||
      error.message==='No public release was found.'?error.message:'Check your internet connection and try again.'}))
      .finally(()=>{checking=null})
    return checking
  }
  async function download() {
    if(blocked() || checking || !packaged || !state?.canDownload || state.status!=='available')
      throw Error('Check for an available update first.')
    report({status:'downloading',percent:0})
    try {
      if(!updater) {
        updater=module.exports.createUpdater()
        updater.on('download-progress',({percent})=>{
          if(state.status==='downloading') report({status:'downloading',percent:Math.max(0,Math.min(100,Math.round(percent)))})
        })
        updater.on('error',()=>{
          if(state.status==='installing') report({status:'error',error:'The update could not be installed. Check permissions and try again.'})
        })
      }
      updater.setFeedURL({provider:'generic',url:releases+'/download/'+release.tag+'/',useMultipleRangeRequest:false})
      validateFeed(await updater.checkForUpdates(),release)
      await updater.downloadUpdate()
      return report({status:'ready',onQuit:updater.autoInstallOnAppQuit})
    } catch {return failed()}
  }
  function install() {
    if(blocked() || !packaged || state?.status!=='ready') throw Error('Finish saving before restarting.')
    report({status:'installing'})
    try {
      // Silent NSIS upgrade, then relaunch the existing installation.
      updater.quitAndInstall(true,true)
    } catch {report({status:'error',error:'Could not restart for the update. Please try again.'})}
  }
  function link(action) {
    if(action!=='notes' && !release?.manual) throw Error('Use the in-app updater.')
    return updateLink(release,action)
  }
  return {check,download,install,link}
}

module.exports={current,releaseInfo,checkUpdates,updateLink,prefix,installer,feed,controller,createUpdater,validateFeed}
