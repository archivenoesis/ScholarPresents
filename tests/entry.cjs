// Development-only launch wrapper: use fake devices and a temporary video library.
const { app, dialog } = require('electron')
app.setPath('videos', process.env.STUDIO_TEST_DIR)
app.setPath('userData', process.env.STUDIO_TEST_DIR)
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
app.commandLine.appendSwitch('use-fake-ui-for-media-stream')
app.commandLine.appendSwitch('disable-gpu')
dialog.showOpenDialog = async () => ({ filePaths: [global.testInput] })
dialog.showSaveDialog = async () => ({ filePath: global.testOutput })
// Keep the recycle bin entirely inside this test's temporary library.
require('electron').shell.trashItem=async file=>{
  const path=require('node:path'),fs=require('node:fs/promises')
  const root=path.resolve(process.env.STUDIO_TEST_DIR)
  const relative=path.relative(path.join(root,'ScholarPresents'),file).split(path.sep)
  if(relative[0]==='Projects' && relative.length>=2) relative.splice(0,2,'project-test')
  if(relative.length===2 && relative[0].startsWith('project-')) relative.shift()
  if(relative.length!==1 || !/^(take|project)-/.test(relative[0])) throw Error('Invalid test path')
  if(global.failTrash) throw Error('Simulated recycle failure')
  const bin=path.join(root,'recycled')
  await fs.mkdir(bin,{recursive:true})
  await fs.rename(file,path.join(bin,path.basename(file)))
}
global.testUpdates=require('../desktop/updates.cjs')
const makeController=global.testUpdates.controller
global.testUpdates.controller=options=>makeController({...options,packaged:true})
require('../desktop/main.cjs')
