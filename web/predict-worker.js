import {newLoader,loadWeights} from './xload.js'
import {encode,encodeMany,xlsrScore} from './xlsr.js'
import {classify, segment, unpack} from './inference.js?v=426all'

const digests = {
  XLSR:'16e27e030b8488096ac3d0452f8ea02011a11e0549769e7e451cb22535ff9bff',
  SVM:'5ee65d2876e2d45907cdf8e6a56d505405d9fc537f83bedbe441005ba5f67ecd',
  CRNN:'74c542d33324d2e2796773f3e527ce4494cfc66986c5b1e116d24c95703444ab',
  RawNet2:'b95eceda0be1592419230194a7fca1f4ac14ea1d84116ace33d10757b9d1f6ab'
}
const loaded = new Map()
const progress=text=>self.postMessage({progress:text})
async function weights(name) {
  if (!Object.prototype.hasOwnProperty.call(digests,name)) throw Error('Choose a supported device model.')
  if (!loaded.has(name)) {
    const blob=await loadWeights(name,digests[name],progress)
    loaded.set(name,unpack(blob))
  }
  return [name,loaded.get(name)]
}
self.onmessage = async ({data:{samples, models, ranges}}) => {
  try {
    if(!ranges && samples.length>32000) throw Error('Full recording scan requires window ranges.')
    const xls=models.includes('XLS-R')
    const params=await Promise.all(models.filter(name=>name!=='XLS-R').map(weights))
    const clips=ranges?ranges.map(([a,b])=>samples.subarray(a,b)):[samples]
    const rows=clips.map((clip,i)=>{
      if(ranges)progress('Window '+(i+1)+' of '+clips.length)
      return params.length?classify(clip,params):[]
    })
    if(xls){
      const [,head]=await weights('XLSR')
      const load=await newLoader(progress)
      const vectors=ranges?await encodeMany(clips.map(clip=>segment(clip)),load,progress):[await encode(segment(samples),load)]
      vectors.forEach((vector,i)=>{
        const score=xlsrScore(head,vector)
        rows[i].unshift({Model:'V4_Multi_XLSR',Native_Score:score,Score_Type:'logit',
          Experimental_Label:Number(score>=0),Calibrated:false,Label:score>=0?'synthetic':'genuine',
          Encoder:'XLS-R 300M · browser 16-bit'})
      })
    }
    self.postMessage({success:true,calibrated:false,...(ranges?{rows}:{predictions:rows[0]})})
  } catch(e) {
    const memory=e instanceof RangeError||/out of memory|allocation failed/i.test(e.message)
    const message=memory?'This device ran out of memory. Close other tabs and try again, or choose SVM.':
      e instanceof TypeError?'The browser could not process this model. Reload the page or try another browser.':e.message
    self.postMessage({error:message})
  }
}
