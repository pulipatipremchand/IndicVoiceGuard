import {classify, segment, unpack} from './inference.js'

const digests = {
  XLSR:'16e27e030b8488096ac3d0452f8ea02011a11e0549769e7e451cb22535ff9bff',
  SVM:'5ee65d2876e2d45907cdf8e6a56d505405d9fc537f83bedbe441005ba5f67ecd',
  CRNN:'74c542d33324d2e2796773f3e527ce4494cfc66986c5b1e116d24c95703444ab',
  RawNet2:'b95eceda0be1592419230194a7fca1f4ac14ea1d84116ace33d10757b9d1f6ab'
}
const loaded = new Map()
async function weights(name) {
  if (!Object.hasOwn(digests,name)) throw Error('Choose a supported device model.')
  if (!loaded.has(name)) {
    const r = await fetch('/weights/'+name+'.ivg',{cache:'no-store',mode:'same-origin',credentials:'omit',redirect:'error'})
    if (!r.ok || !r.headers.get('content-type')?.includes('application/octet-stream')) {
      throw Error('Model unavailable. Reload the site and try again or use your model PC.')
    }
    const blob = await r.arrayBuffer()
    const sha = new Uint8Array(await crypto.subtle.digest('SHA-256',blob))
    if (Array.from(sha,v=>v.toString(16).padStart(2,'0')).join('') !== digests[name]) {
      throw Error('The model failed its integrity check. Reload and try again.')
    }
    loaded.set(name, unpack(blob))
  }
  return [name,loaded.get(name)]
}
self.onmessage = async ({data:{samples, models}}) => {
  try {
    const xls=models.includes('XLS-R')
    const params=await Promise.all(models.filter(name=>name!=='XLS-R').map(weights))
    const predictions=params.length?classify(samples,params):[]
    if(xls){
      const z=segment(samples)
      const [{encode,xlsrScore},{newLoader},[,head]]=await Promise.all([
        import('./xlsr.js'), import('./xload.js'), weights('XLSR')
      ])
      const load=await newLoader(progress=>self.postMessage({progress}))
      const score=xlsrScore(head,await encode(z,load))
      predictions.unshift({Model:'V4_Multi_XLSR',Native_Score:score,Score_Type:'logit',
        Experimental_Label:Number(score>=0),Calibrated:false,Label:score>=0?'synthetic':'genuine',
        Encoder:'XLS-R 300M · browser 16-bit'})
    }
    self.postMessage({success:true,calibrated:false,predictions})
  } catch(e) {
    self.postMessage({error:e instanceof TypeError ? 'Model download failed. Check your connection and try again.' : e.message})
  }
}
