'use strict'
// The browser decodes the file locally. Only 16 kHz mono samples reach the compute worker.
const deviceAnalysis = (() => {
  let worker, idle, cancel
  function release() {
    clearTimeout(idle)
    worker?.terminate()
    worker = null
  }
  async function audio(file) {
    if (!file.size || file.size > 25*1024**2 || !/\.(wav|mp3|m4a|mp4)$/i.test(file.name)) {
      throw Error('Choose a supported recording up to 25 MiB.')
    }
    const buffer = await file.arrayBuffer()
    const signature = new DataView(buffer)
    const code = pos => String.fromCharCode(...new Uint8Array(buffer,pos,4))
    const ext = file.name.split('.').pop().toLowerCase()
    if (buffer.byteLength < 12 ||
       (ext==='wav' && (code(0)!=='RIFF' || code(8)!=='WAVE')) ||
       (['mp4','m4a'].includes(ext) && code(4)!=='ftyp') ||
       (ext==='mp3' && !code(0).startsWith('ID3') && (signature.getUint16(0)&0xffe0)!==0xffe0)) {
      throw Error('The file does not match its format. Choose a valid WAV, MP3, MP4 or M4A.')
    }
    let clip
    try {
      const context = new OfflineAudioContext(1,1,16000)
      clip = await context.decodeAudioData(buffer)
    } catch {
      throw Error('This browser could not decode the audio. Try a PCM WAV file or use the model PC.')
    }
    if (!clip.length || clip.duration>60 || clip.numberOfChannels>2 || clip.sampleRate!==16000) {
      throw Error('Choose mono or stereo audio up to 60 seconds long.')
    }
    const mono = clip.getChannelData(0).slice()
    if (clip.numberOfChannels===2) {
      const right = clip.getChannelData(1)
      for (let i = 0; i < mono.length; ++i) mono[i] = (mono[i]+right[i])/2
    }
    return mono
  }
  function predict(samples, models, progress, ranges) {
    return new Promise((resolve,reject)=>{
      clearTimeout(idle)
      worker ??= new Worker('./predict-worker.js?v=425scan',{type:'module'})
      let timer
      const refresh=()=>{clearTimeout(timer);timer=setTimeout(()=>{cancel=null;release();reject(Error('Analysis timed out. Retry with a single recording.'))},models.includes('XLS-R')?1200000:180000)}
      refresh()
      cancel=()=>{clearTimeout(timer);cancel=null;release();reject(Error('Analysis stopped. Verified model downloads can be reused.'))}
      worker.onerror = () => {
        cancel=null
        clearTimeout(timer); release()
        reject(Error('This browser could not start analysis. Reload or use the model PC.'))
      }
      worker.onmessage = ({data})=>{
        if(data.progress){if(ranges)refresh();progress(data.progress);return}
        cancel=null
        clearTimeout(timer)
        idle = setTimeout(release,300000)
        if (data.error) {release();reject(Error(data.error))}
        else resolve(data)
      }
      worker.postMessage({samples,models,ranges},[samples.buffer])
    })
  }
  async function run(selected, mode, choice, progress, includeXlsr=false) {
    const models = mode===1 ? [...(includeXlsr?['XLS-R']:[]),'CRNN','SVM','RawNet2'] : [choice]
    const results = []
    for (const [index,file] of selected.entries()) {
      const prefix = selected.length>1 ? 'File '+(index+1)+' of '+selected.length+' · ' : ''
      let samples
      try {
        progress(prefix+'Reading audio on this device…')
        samples = await audio(file)
      } catch (e) {
        if (mode!==2) throw e
        results.push({index,success:false,error:e.message})
        continue
      }
      progress(prefix+'Running '+models.join(', ')+' on this device…')
      try {
        const row = await predict(samples,models,text=>progress(prefix+text))
        if (mode!==2) return row
        results.push({...row,index})
      } catch (e) {
        if (mode!==2 || !e.message.includes('silent')) throw e
        results.push({index,success:false,error:e.message})
      }
    }
    return {success:true,calibrated:false,results}
  }
  // Coordinates refer to the decoded mono signal, before normalization.
  function plan(samples) {
    const last=Math.max(0,samples.length-32000), windows=[]
    for(let start=0;;start=Math.min(last,start+16000)){
      const end=Math.min(samples.length,start+32000)
      let energy=0,clipped=0
      for(let i=start;i<end;i++){
        const x=samples[i]
        if(!Number.isFinite(x))throw Error('Invalid audio samples.')
        energy+=x*x
        if(Math.abs(x)>=.999)clipped++
      }
      const quiet=Math.sqrt(energy/(end-start))<.0001
      windows.push({start:start/16000,end:end/16000,quiet,clipping:clipped>.01*(end-start),predictions:[]})
      if(start===last)return windows
    }
  }
  let stopped=false
  async function scan(selected,mode,choice,progress,includeXlsr,pc){
    stopped=false
    const check=()=>{if(stopped)throw Error('Scan stopped.')}
    const models=mode===1?[...(includeXlsr||pc?['XLS-R']:[]),'CRNN','SVM','RawNet2']:[choice]
    const results=[]
    for(const [index,file] of selected.entries()){
      check()
      const update=t=>progress('File '+(index+1)+' of '+selected.length+' · '+t)
      update('Preparing windows…')
      let samples,windows
      try{
        samples=await audio(file)
        windows=plan(samples)
      }catch(e){
        check()
        if(mode!==2)throw e
        results.push({index,success:false,outcome:'Failed',error:e.message})
        continue
      }
      check()
      const usable=windows.filter(w=>!w.quiet)
      const ranges=usable.map(w=>[Math.round(w.start*16000),Math.round(w.end*16000)])
      let rows=[]
      if(pc){
        for(const [i,[a,b]] of ranges.entries()){
          update('PC window '+(i+1)+' of '+ranges.length)
          rows.push(await pc(samples.subarray(a,b)))
          check()
        }
      }else if(usable.length){
        rows=(await predict(samples,models,update,ranges)).rows
      }
      check()
      for(const [i,w] of usable.entries()){
        const row=rows?.[i]
        if(!Array.isArray(row)||row.length!==models.length||models.some(m=>!row.some(p=>
          p?.Model==='V4_Multi_'+m.replace('-','')&&Number.isFinite(p.Native_Score)&&['genuine','synthetic'].includes(p.Label))))
          throw Error('Incomplete model output. Retry the scan.')
        w.predictions=row
        w.flag=row.some(p=>p.Label==='synthetic')
      }
      const flagged=usable.filter(w=>w.flag).length
      const outcome=!usable.length?'No usable audio':flagged?'Review flags':usable.length<windows.length?'Partial':'No flags'
      results.push({index,success:true,windows,outcome,flagged,scored:usable.length})
    }
    return {success:true,scan:true,calibrated:false,models,results}
  }
  return {run,scan,stop(){stopped=true;cancel?.()}}
})()
