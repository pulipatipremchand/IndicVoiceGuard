'use strict'
// The browser decodes the file locally. Only 16 kHz mono samples reach the compute worker.
const deviceAnalysis = (() => {
  let worker, idle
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
  function predict(samples, models) {
    return new Promise((resolve,reject)=>{
      clearTimeout(idle)
      worker ??= new Worker('./predict-worker.js',{type:'module'})
      const timer = setTimeout(()=>{release();reject(Error('Analysis timed out. Retry with a single recording.'))},180000)
      worker.onerror = () => {
        clearTimeout(timer); release()
        reject(Error('This browser could not start analysis. Reload or use the model PC.'))
      }
      worker.onmessage = ({data})=>{
        clearTimeout(timer)
        idle = setTimeout(release,300000)
        if (data.error) reject(Error(data.error))
        else resolve(data)
      }
      worker.postMessage({samples,models},[samples.buffer])
    })
  }
  async function run(selected, mode, choice, progress) {
    const models = mode===1 ? ['CRNN','SVM','RawNet2'] : [choice]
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
        const row = await predict(samples,models)
        if (mode!==2) return row
        results.push({...row,index})
      } catch (e) {
        if (mode!==2 || !e.message.includes('silent')) throw e
        results.push({index,success:false,error:e.message})
      }
    }
    return {success:true,calibrated:false,results}
  }
  return {run}
})()
