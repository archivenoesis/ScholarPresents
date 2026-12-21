const { contextBridge, ipcRenderer } = require('electron')
const call = name => (...args) => ipcRenderer.invoke(name, ...args)
contextBridge.exposeInMainWorld('studio', {
  template:call('template'),
  openScript:call('openScript'),
  discardVersion:call('discardVersion'),
  openDeck: call('openDeck'),
  recordings: call('recordings'),
  load: call('load'),
  begin: call('begin'),
  write: call('write'),
  finish: call('finish'),
  abort: call('abort'),
  updateEdit: call('updateEdit'),
  slide: call('slide'),
  importMedia: call('importMedia'),
  beginExport: call('beginExport'),
  reveal: call('reveal')
})
