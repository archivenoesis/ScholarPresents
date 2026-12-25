import { $,label } from './common.mjs'
import { flushState } from './project-state.mjs'
import { prepareSwitch } from './editor.mjs'

const dialog=$('updates')
let checking=false
function show(info) {
  const {status,latest,error,manual,canDownload,percent,onQuit}=info
  const mac=manual && info.downloadable && status==='available'
  const ready=status==='ready'
  const pending=status==='downloading' || status==='installing'
  const action=canDownload || mac
  $('availableVersion').textContent=latest||'Unavailable'
  $('updateStatus').textContent=({
    current:'You’re up to date',
    ahead:'You’re ahead of the public release',
    available:'A new version is available',
    downloading:'Downloading update · '+percent+'%',
    ready:'Ready to restart',
    installing:'Applying update…',
    error:'Update unavailable'
  })[status]
  $('updateDetail').textContent=error || ({
    current:'You have the latest version for your operating system.',
    ahead:'No downgrade is needed.',
    available:mac?'This Mac build requires manual replacement. Open the disk image and drag the app to Applications.':
      canDownload?'Download inside ScholarPresents. You can keep working while it downloads.':
      'The update is still being prepared. Check again later.',
    downloading:'You can close this dialog and keep working.',
    ready:onQuit?'Restart now or close the app later to apply the update. Your projects will stay in place.':
      'Save your work and restart to update. Your system may ask for administrator approval.',
    installing:'ScholarPresents will reopen after the update.'
  })[status]
  $('closeUpdates').disabled=status==='installing'
  $('releaseNotes').disabled=status==='installing'
  $('updateLoading').hidden=!pending
  $('downloadUpdate').hidden=!action
  label('downloadUpdate','Download',mac?'Download Mac disk image':'Download update')
  $('downloadUpdate').onclick=()=>run(()=>mac?studio.openUpdate('installer'):studio.downloadUpdate())
  $('restartUpdate').hidden=!ready
  $('restartUpdate').disabled=false
  $('updateAgain').hidden=action || ready || pending
  $('updateProgress').hidden=status!=='downloading'
  $('updateProgress').value=percent||0
  const hint=ready?'Restart to update':pending?'Updating…':status==='available'?'Update available':'Check for updates'
  $('checkUpdates').querySelector('span').textContent=hint
  $('checkUpdates').title=hint
  label('homeUpdates','RefreshCw',hint)
}
studio.onUpdateStatus(show)

async function run(action) {
  try {await action()} catch {
    $('updateDetail').textContent='Could not finish the update. Finish recording or saving and try again.'
    $('restartUpdate').disabled=false
  }
}
async function check() {
  if(checking) return
  checking=true
  $('updateAgain').hidden=$('downloadUpdate').hidden=$('restartUpdate').hidden=true
  $('updateProgress').hidden=true
  $('updateLoading').hidden=false
  $('updateStatus').textContent='Checking for updates…'
  $('updateDetail').textContent='Only the public release information is requested.'
  $('availableVersion').textContent='Checking…'
  try {
    await flushState()
    const info=await studio.checkUpdates()
    show(info||{status:'error',error:'Finish recording or exporting and try again.'})
  } catch {
    show({status:'error',error:'Check your internet connection and try again.'})
  } finally { checking=false }
}
$('checkUpdates').onclick=async()=>{
  dialog.showModal()
  $('installedVersion').textContent=await studio.appVersion()
  check()
}
$('closeUpdates').onclick=()=>dialog.close()
dialog.oncancel=e=>{if($('closeUpdates').disabled)e.preventDefault()}
$('updateAgain').onclick=check
$('releaseNotes').onclick=()=>run(()=>studio.openUpdate('notes'))
$('restartUpdate').onclick=()=>run(async()=>{
  $('restartUpdate').disabled=true
  await prepareSwitch()
  await flushState()
  await studio.installUpdate()
})
