const { contextBridge, ipcRenderer } = require('electron')
const call = name => (...args) => ipcRenderer.invoke(name, ...args)
contextBridge.exposeInMainWorld('studio', {
  appVersion:call('appVersion'),
  checkUpdates:call('checkUpdates'),
  openUpdate:call('openUpdate'),
  template:call('template'),
  openScript:call('openScript'),
  discardVersion:call('discardVersion'),
  openDeck: call('openDeck'),
  recordings: call('recordings'),
  deleteRecording: call('deleteRecording'),
  load: call('load'),
  begin: call('begin'),
  write: call('write'),
  finish: call('finish'),
  abort: call('abort'),
  updateEdit: call('updateEdit'),
  slide: call('slide'),
  importMedia: call('importMedia'),
  addSlideMedia: call('addSlideMedia'),
  copySlideMedia: call('copySlideMedia'),
  removeSlideMedia: call('removeSlideMedia'),
  beginExport: call('beginExport'),
  reveal: call('reveal')
})
