const fs=require('node:fs/promises')
const {spawn}=require('node:child_process')
const path=require('node:path')
const {randomUUID}=require('node:crypto')

function run(exe,args,signal) {
  return new Promise((resolve,reject)=>{
    const child=spawn(exe,['-hide_banner','-nostdin','-loglevel','error','-n',...args],{windowsHide:true,signal})
    child.stdout.resume()
    let message=''
    child.stderr.on('data',chunk=>{message=(message+chunk).slice(-600)})
    // Wait until FFmpeg releases the output file before removing a partial
    // result, including on Windows where an open handle can block unlink.
    let failure
    child.on('error',error=>{failure=error})
    child.on('close',code=>{
      if(failure) reject(failure)
      else if(code===0) resolve()
      else reject(Error('Media processing failed. '+message.trim()))
    })
  })
}

async function makeMp4(exe,webm,dest,duration,signal) {
  const tmp=dest+'.'+randomUUID()+'.part'
  try {
    await run(exe,['-protocol_whitelist','file,pipe','-f','matroska','-i',webm,
      '-map','0:v:0','-map','0:a:0?','-vf','fps=24,tpad=stop_mode=clone:stop_duration=2',
      '-t',String(duration),'-c:v','libx264','-preset','veryfast','-crf','18','-pix_fmt','yuv420p',
      '-c:a','aac','-b:a','160k','-movflags','+faststart','-f','mp4',tmp],signal)
    signal.throwIfAborted()
    await fs.rename(tmp,dest)
  } finally {await fs.unlink(tmp).catch(()=>{})}
}

async function cleanVoice(exe,source,dir,{offset,length,noise,normalize},signal) {
  if(!Number.isFinite(offset)||offset<0||!Number.isFinite(length)||length<=0||length>86400||(!noise&&!normalize))
    throw Error('Choose at least one cleanup option and a valid narration clip.')
  const name=randomUUID()+'.webm'
  const dest=path.join(dir,name)
  await fs.mkdir(dir,{recursive:true})
  const filters=[]
  if(noise) filters.push('highpass=f=75','afftdn=nr=12:nf=-35:tn=1')
  if(normalize) filters.push('loudnorm=I=-16:LRA=7:TP=-1.5')
  filters.push('aresample=48000','apad','atrim=duration='+length)
  try {
    await run(exe,['-protocol_whitelist','file,pipe','-ss',String(offset),'-f','matroska','-i',source,
      '-map','0:a:0','-t',String(length),'-af','atrim=duration='+length+',asetpts=PTS-STARTPTS,'+filters.join(','),
      '-ac','1','-c:a','libopus','-b:a','112k','-f','webm',dest],signal)
    return name
  } catch(error) {await fs.unlink(dest).catch(()=>{});throw error}
}
async function cleanBatch(exe,original,dir,clips,signal,progress) {
  if(!Array.isArray(clips) || !clips.length) throw Error('Select a narration clip.')
  const files=[]
  try {
    for(const options of clips) {
      signal.throwIfAborted()
      const {file}=options
      if(file && !/^[a-f0-9-]{36}\.webm$/.test(file)) throw Error('Select a narration clip.')
      progress(files.length+1,clips.length)
      files.push(await cleanVoice(exe,file?path.join(dir,file):original,dir,options,signal))
    }
    signal.throwIfAborted()
    return files
  } catch(error) {
    for(const file of files) await fs.unlink(path.join(dir,file)).catch(()=>{})
    throw error
  }
}
module.exports={makeMp4,cleanBatch}
