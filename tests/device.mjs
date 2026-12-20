// Exercise the built worker response, public model packs and inferencer in Node.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {classify, segment} from '../web/inference.js'
import app from '../dist/server/index.js'
const expected = JSON.parse(readFileSync('tests/expected.json','utf8'))
const models = ['CRNN','SVM','RawNet2']
const origin = 'https://site.example'
const request = (url, signed=false) => app.fetch(new Request(origin+url, {
  headers: signed ? {'oai-authenticated-user-id':'test'} : {}
}), {})
for (const name of [...models,'XLSR']) {
  const path='/weights/'+name+'.ivg'
  assert.equal((await request(path)).status,200)
  assert.equal((await request(path,true)).status,200)
  assert.equal((await app.fetch(new Request(origin+path,{method:'POST'}),{})).status,405)
}
for (const key of ['model.joblib','best_crnn_model.pth','model.safetensors','unknown']) {
  assert.equal((await request('/weights/'+key)).status,404)
}
for(const key of ['/','/app.js','/device.js','/predict-worker.js','/inference.js','/station.js','/encoder.json','/xlsr.js','/xload.js','/simd.js','/style.css','/connection.js']){
  const page=await request(key)
  assert.equal(page.status,200)
  assert.equal(page.headers.has('location'),false)
}
assert.throws(()=>segment(new Float32Array(16000)), /silent/)
assert.throws(()=>segment(new Float32Array(960001)), /60 seconds/)
assert.throws(()=>segment(new Float32Array([NaN])), /invalid/)
assert.throws(()=>classify(new Float32Array([1]),[['XLS-R',{}]]),/PC/)
const requests = []
let last
globalThis.self = {postMessage(value){last=value}}
let corrupt = true
globalThis.fetch = async (path,options) => {
  assert.equal(options.credentials,'omit')
  assert.equal(options.method??'GET','GET')
  assert.equal(options.body,undefined)
  assert.match(path,/^\/weights\/(SVM|CRNN|RawNet2)\.ivg$/)
  requests.push(path)
  const res = await request(path)
  assert.equal(res.status,200)
  assert.equal(res.headers.get('cache-control'),'private, no-store')
  if (corrupt) return new Response('damaged',{headers:res.headers})
  return res
}
await import('../web/predict-worker.js')
await self.onmessage({data:{samples:new Float32Array([1]),models:['SVM']}})
assert.match(last.error,/integrity/)
corrupt = false
function fixture(n) {
  return Float32Array.from({length:n},(_,i)=>
    (n===32000 ? i*647%12345-6172 :
      n===6144 ? Math.round(Math.sin(i*.07)*11000+Math.sin(i*.21)*2200) :
      (i*1234567+i*i*4253)%65521-32760)/32768)
}
let worst = 0
for (const [n,reference] of Object.entries(expected)) {
  await self.onmessage({data:{samples:fixture(+n),models}})
  assert.equal(last.success,true,last.error)
  assert.equal(last.calibrated,false)
  assert.equal(last.predictions.length,3)
  for(const [i,p] of last.predictions.entries()){
    const delta = Math.abs(p.Native_Score-reference[i])
    worst = Math.max(worst,delta)
    console.log(n,p.Model,p.Native_Score,'reference',reference[i], 'delta',delta.toExponential(2))
    assert.ok(delta<.001)
    assert.equal(p.Model,'V4_Multi_'+models[i])
    assert.equal(p.Label,reference[i]>=0?'synthetic':'genuine')
  }
}
assert.equal(requests.length,4)
const {onmessage} = self
// Simulate browser audio decoding and worker transport only. Actual scores
// are produced by the real classifier and local weight packs above.
class LocalWorker {
  async postMessage(data){await onmessage({data}); this.onmessage({data:last})}
  terminate(){}
}
class Decode {
  async decodeAudioData(b) {
    const values = b.byteLength===13 ? new Float32Array(6000) : fixture(32000)
    return {length:values.length,numberOfChannels:1,sampleRate:16000,duration:values.length/16000,getChannelData:()=>values}
  }
}
const code=readFileSync('web/device.js','utf8')
const api=new Function('Worker','OfflineAudioContext','setTimeout',code+'\nreturn deviceAnalysis')(LocalWorker,Decode,(f,ms)=>setTimeout(f,ms).unref())
const accepted=new File(['RIFFabcdWAVE'],'valid.wav')
const invalid=new File(['bogus'],'bad.mp3')
const silent=new File(['RIFFabcdWAVEs'],'silent.wav')
await assert.rejects(api.run([invalid],0,'SVM',()=>{}),/format/)
const batch=await api.run([accepted,invalid,silent,accepted],2,'SVM',()=>{})
assert.deepEqual(batch.results.map(r=>r.success),[true,false,false,true])
assert.deepEqual(batch.results[0].predictions,batch.results[3].predictions)
const single=await api.run([accepted],0,'SVM',()=>{})
const comp=await api.run([accepted],1,'SVM',()=>{})
assert.deepEqual(single.predictions[0],comp.predictions[1])
assert.deepEqual(single.predictions,batch.results[0].predictions)
console.log('PASS 9 scores, max delta',worst,'plus anonymous access, corrupt packs, cache, comparisons, single and batch handling')
