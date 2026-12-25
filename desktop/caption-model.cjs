// The only network request for captions is an explicit download of fixed,
// checksum-verified model files. Speech is decoded inside the app.
const fs=require('node:fs/promises')
const path=require('node:path')
const {createHash,randomUUID}=require('node:crypto')
const revision='ff4177021cc41f7db950912b73ea4fdf7d01d8e7'
const files={
  'config.json':'46aeea0a406afbeb563fc8e59ca10609203df4299af6a83f73752fef369efd2d',
  'generation_config.json':'f5c67e5a4f7102f8cb4d058bc95da276bbc19eeec997267c3bb0f25ef68facd1',
  'preprocessor_config.json':'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d',
  'tokenizer.json':'27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566',
  'tokenizer_config.json':'2a4c4281cf9f51ac6ccc406fdc711a087afe6530f671fa7b80953edc498275ce',
  'onnx/encoder_model_quantized.onnx':'2af4a414ca47aa30f61246017e5fe82b0a8d229281d1255ba666a2a7f6b84d19',
  'onnx/decoder_model_merged_quantized.onnx':'25e807a962b6349356d0ea5d0dfe530b7e5bf0e2a484aeca0359d03143faddd3'
}
function modelFile(root,name) {
  return Object.hasOwn(files,name)?path.join(root,'models','whisper-tiny',name):null
}
const digest=b=>createHash('sha256').update(b).digest('hex')
async function captionModel(root,install,signal) {
  for(const [name,hash] of Object.entries(files)) {
    const dest=modelFile(root,name)
    if(await fs.readFile(dest).then(bytes=>digest(bytes)===hash,()=>false)) continue
    if(!install) return false
    const response=await fetch('https://huggingface.co/onnx-community/whisper-tiny/resolve/'+revision+'/'+name,
      {signal:AbortSignal.any([signal,AbortSignal.timeout(180000)])})
    if(!response.ok) throw Error('Unable to download the caption model. Check your internet connection.')
    const bytes=Buffer.from(await response.arrayBuffer())
    if(digest(bytes)!==hash) throw Error('Caption model verification failed. Retry the download.')
    await fs.mkdir(path.dirname(dest),{recursive:true})
    const tmp=dest+'.'+randomUUID()
    try {
      await fs.writeFile(tmp,bytes,{flag:'wx'})
      await fs.rename(tmp,dest)
    } finally {await fs.unlink(tmp).catch(()=>{})}
  }
  return true
}
module.exports={captionModel,modelFile}
