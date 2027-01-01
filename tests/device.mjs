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
  await self.onmessage({data:{samples:n==="43333"?fixture(+n).subarray(5666,37666):fixture(+n),models}})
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
await assert.rejects(api.scan([invalid],0,'SVM',()=>{}),/format/)
const batch=await api.scan([accepted,invalid,silent,accepted],2,'SVM',()=>{})
assert.deepEqual(batch.results.map(r=>r.success),[true,false,true,true])
assert.equal(batch.results[2].outcome,'No usable audio')
const single=(await api.scan([accepted],0,'SVM',()=>{})).results[0].windows[0]
const comp=await api.scan([accepted],1,'SVM',()=>{})
assert.deepEqual(single.predictions[0],comp.results[0].windows[0].predictions[1])
assert.deepEqual(single.predictions,batch.results[0].windows[0].predictions)
console.log('PASS 9 scores, max delta',worst,'plus anonymous access, corrupt packs, cache, comparisons, single and batch handling')

// Exercise full scans with deterministic decoded samples, without storing recordings.
let signal
class ScanDecode {
  async decodeAudioData(){
    return {length:signal.length,duration:signal.length/16000,numberOfChannels:1,sampleRate:16000,getChannelData:()=>signal}
  }
}
const scanner=new Function('Worker','OfflineAudioContext','setTimeout',code+'\nreturn deviceAnalysis')(LocalWorker,ScanDecode,(f,t)=>setTimeout(f,t).unref())
const scan=(pc,mode=0)=>scanner.scan([accepted],mode,'SVM',()=>{},false,pc)
for(const [duration,count] of [[1,1],[2,1],[2.1,2],[10,9],[18.175,18],[60,59]]){
  signal=fixture(Math.round(duration*16000))
  const {windows}= (await scan(async clip=>{
    assert.equal(clip.length,Math.min(signal.length,32000))
    return single.predictions
  })).results[0]
  assert.equal(windows.length,count)
  assert.equal(windows[0].start,0)
  assert.equal(windows.at(-1).end,duration)
  for(let i=1;i<count;i++)assert.ok(windows[i].start<=windows[i-1].start+1)
}
signal=fixture(67200)
const comparison=await scan(null,1)
for(const w of comparison.results[0].windows){
  await onmessage({data:{samples:signal.slice(Math.round(w.start*16000),Math.round(w.end*16000)),models}})
  assert.deepEqual(w.predictions,last.predictions)
}
signal=new Float32Array(96000)
signal.set(fixture(16000))
signal.set(fixture(16000),80000)
assert.equal(scanner.run,undefined)
assert.throws(()=>segment(signal),/scan window/)
await onmessage({data:{samples:signal,models}})
assert.match(last.error,/ranges/)
for(const mode of [0,1,2]){
  const result=await scan(null,mode)
  assert.deepEqual(result.results[0].windows.filter(w=>w.predictions.length).map(w=>w.start),[0,4])
}
const edges=(await scan()).results[0]
assert.deepEqual(edges.windows.map(w=>w.predictions.length),[1,0,0,0,1])
signal.fill(0)
assert.equal((await scan()).results[0].outcome,'No usable audio')
signal.fill(1)
assert.ok((await scan(async()=>single.predictions)).results[0].windows.every(w=>w.clipping))
await assert.rejects(scan(async()=>[]),/Incomplete/)
await assert.rejects(scan(async()=>{scanner.stop();return single.predictions}),/stopped/)
signal[0]=NaN
await assert.rejects(scan(),/Invalid/)
signal=fixture(960000)
const start=performance.now()
assert.equal((await scan()).results[0].scored,59)
console.log('PASS full scan, edge coverage, quiet center, invalid input, cancellation, three-model parity. 59 SVM windows in',Math.round(performance.now()-start),'ms')
const appSource=readFileSync('web/app.js','utf8')
assert.doesNotMatch(appSource,/fullScan|deviceAnalysis\.run\(/)
assert.match(appSource,/await deviceAnalysis\.scan\(/)
function fragment(start,end){return appSource.slice(appSource.indexOf(start),appSource.indexOf(end,appSource.indexOf(start)))}
const ui=new Function("const page='analyze'\n"+fragment('const esc=', 'const names=')+fragment('function sourceLabel','function reset')+fragment('function scanResult','function result(')+fragment('function fileOutcomes','function downloadCSV')+'return {scanResult,exportData}')()
const report={processing:'browser',mode:'Compare models',files:['<clip>.wav'],data:comparison,seconds:1}
assert.match(ui.scanResult(report),/&lt;clip&gt;/)
assert.match(ui.scanResult(report),/2.2–4.2 s/)
assert.equal(ui.exportData([report]).trim().split('\r\n').length,13)
console.log('PASS escaped filenames, final timestamps and per-model CSV rows')
