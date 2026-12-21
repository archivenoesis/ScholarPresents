import { $ } from './common.mjs'

const dialog=$('updates')
let checking=false
const messages={
  available:'A new version is available',
  current:'You’re up to date',
  ahead:'You’re ahead of the public release'
}
async function check() {
  if(checking) return
  checking=true
  $('updateAgain').disabled=true
  $('updateAgain').hidden=$('downloadUpdate').hidden=true
  $('updateLoading').hidden=false
  $('updateStatus').textContent='Checking GitHub…'
  $('updateDetail').textContent='Only the public release information is requested.'
  $('availableVersion').textContent='Checking…'
  try {
    const info=await studio.checkUpdates()
    $('availableVersion').textContent=info.latest||'Unavailable'
    $('updateStatus').textContent=messages[info.status]||'Couldn’t check for updates'
    const download=info.status==='available' && info.downloadable
    $('downloadUpdate').hidden=!download
    $('updateAgain').hidden=download
    $('updateDetail').textContent=info.error || (download?
      'Download the Windows installer in your browser. Close ScholarPresents before running it.':
      info.status==='available'?'The installer is still being prepared. Check again later.':
      info.status==='ahead'?'Keep this build to try the newest features. No downgrade is needed.':
      'This is the latest public version of ScholarPresents for Windows.')
  } catch {
    $('availableVersion').textContent='Unavailable'
    $('updateStatus').textContent='Couldn’t check for updates'
    $('updateDetail').textContent='Check your internet connection and try again.'
    $('updateAgain').hidden=false
  } finally {
    $('updateLoading').hidden=true
    $('updateAgain').disabled=false
    checking=false
  }
}
$('checkUpdates').onclick=async()=>{
  dialog.showModal()
  $('installedVersion').textContent=await studio.appVersion()
  check()
}
$('closeUpdates').onclick=()=>dialog.close()
$('updateAgain').onclick=check
for(const [id,action] of [['downloadUpdate','installer'],['releaseNotes','notes']]) {
  $(id).onclick=async()=>{
    try {await studio.openUpdate(action)}
    catch { $('updateDetail').textContent='Could not open your browser. Please try again.' }
  }
}
