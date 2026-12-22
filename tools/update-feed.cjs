// Generate update metadata after the final release filename has been chosen.
// JSON is a YAML subset understood by electron-updater's generic provider.
const {createHash}=require('node:crypto')
const {createReadStream}=require('node:fs')
const {stat,writeFile}=require('node:fs/promises')
const path=require('node:path')
const {current,installer,feed}=require('../desktop/updates.cjs')

async function generate(directory) {
  const file=path.join(directory,installer)
  const {size}=await stat(file)
  const hash=createHash('sha512')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  const sha512=hash.digest('base64')
  const data={version:current,files:[{url:installer,sha512,size}],path:installer,
    sha512,releaseDate:new Date().toISOString()}
  await writeFile(path.join(directory,feed),JSON.stringify(data,null,2)+'\n')
}
if(require.main===module) generate('dist').catch(e=>{console.error(e);process.exitCode=1})
module.exports=generate
