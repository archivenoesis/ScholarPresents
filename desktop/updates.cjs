const current=require('../package.json').version
const repository='archivenoesis/ScholarPresents'
const indexUrl='https://archivenoesis.github.io/ScholarPresents/updates.json'
const platforms={
  win32:{prefix:'',installer:'ScholarPresents-Setup-x64.exe',feed:'latest.yml'},
  linux:{prefix:'linux-',installer:'ScholarPresents-Linux-x64.deb',feed:'latest-linux.yml'},
  darwin:{prefix:'macos-',installer:'ScholarPresents-macOS-universal.dmg',feed:''}
}
const {prefix,installer,feed}=platforms[process.platform]
const endpoint='https://api.github.com/repos/'+repository+'/releases'+(prefix?'?per_page=100':'/latest')
const releases='https://github.com/'+repository+'/releases'

function stableVersion(data,prefix) {
  const tag=data?.tag_name
  if(data?.draft || data?.prerelease || typeof tag!=='string' || !tag.startsWith(prefix)) return null
  return /^v?(\d{1,8})\.(\d{1,8})\.(\d{1,8})$/.exec(tag.slice(prefix.length))
}

function latestRelease(list,prefix) {
  const latest=list.filter(r=>stableVersion(r,prefix) && r.tag_name.startsWith(prefix+'v'))
    .sort((a,b)=>b.tag_name.localeCompare(a.tag_name,'en',{numeric:true}))[0]
  if(!latest) throw Error('No public release was found.')
  return latest
}

// A local preview must upgrade to the stable version with the same major, minor and patch.
function releaseInfo(data,installed=current) {
  const match=stableVersion(data,prefix)
  if(!match) throw Error('GitHub did not return a stable release.')
  const [base,suffix]=installed.split('-')
  const parts=base.split('.').map(Number)
  const remote=match.slice(1).map(Number)
  const differing=remote.findIndex((n,i)=>n!==parts[i])
  const newer=differing<0?!!suffix:remote[differing]>parts[differing]
  const asset=name=>data.assets?.find(a=>a.name===name && a.state==='uploaded' && Number.isSafeInteger(a.size) && a.size>0)
  const file=asset(installer)
  return {latest:remote.join('.'),current:installed,tag:data.tag_name,downloadable:!!file,
    manual:!feed,hasFeed:!!feed && !!asset(feed),size:file?.size,
    status:newer?'available':differing<0?'current':'ahead'}
}

// A check reads only release metadata. Leave the feed and installer untouched
// until the user chooses Download. Never ship credentials in the desktop app.
function createChecker(now=Date.now) {
  let retryAt=0
  const limited=()=>Error('GitHub is limiting requests. Try again after '+
    new Date(retryAt).toLocaleTimeString()+' or open Release notes to check manually.')
  return async function checkUpdates(request=fetch) {
    const options={redirect:'error',credentials:'omit',cache:'no-store'}
    try {
      const response=await request(indexUrl,{...options,signal:AbortSignal.timeout(3500)})
      if(response.ok) {
        const info=releaseInfo(latestRelease(await response.json(),prefix))
        if(info.downloadable && (info.manual || info.hasFeed)) return info
      }
    } catch { /* Pages may be offline or still deploying. Try the release API. */ }

    if(now()<retryAt) throw limited()
    const response=await request(endpoint,{...options,signal:AbortSignal.timeout(6500),
      headers:{Accept:'application/vnd.github+json','User-Agent':'ScholarPresents'}})
    if(response.status===403 || response.status===429) {
      const delay=Number(response.headers?.get('retry-after'))
      const reset=Number(response.headers?.get('x-ratelimit-reset'))
      retryAt=Math.max(now()+(delay>0?delay:60)*1000,
        response.headers?.get('x-ratelimit-remaining')==='0' && reset>0?reset*1000:0)
      throw limited()
    }
    if(response.status===404) throw Error('No public release was found.')
    if(!response.ok) throw Error('GitHub is unavailable. Please try again later.')
    const data=await response.json()
    return releaseInfo(prefix?latestRelease(data,prefix):data)
  }
}
const checkUpdates=createChecker()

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

module.exports={current,platforms,latestRelease,releaseInfo,createChecker,checkUpdates,updateLink,
  prefix,installer,feed,controller,createUpdater,validateFeed}
