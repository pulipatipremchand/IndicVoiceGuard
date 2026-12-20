// Test the public endpoint and on-device code with a two-second generated signal.
// No inference API, model PC, identity header, cookie or microphone is used.
import assert from 'node:assert/strict'
const host='https://indicvoiceguard.humbledingo33.chatgpt.site'
const download=globalThis.fetch
let chunks=0,total=0,result,interrupted=0,sections=0
globalThis.fetch=async(path,options)=>{
  assert.equal(options.credentials,'omit')
  assert.equal(options.method??'GET','GET')
  assert.equal(options.body,undefined)
  assert.match(path,/^\/(encoder\.json|encoder\/[a-f0-9]{64}(?:\/[0-6])?|weights\/(XLSR|SVM|CRNN|RawNet2)\.ivg)$/)
  // Force the first whole part to fail twice. Real section requests must
  // then reconstruct the same model, verified by its digest and final score.
  if(/^\/encoder\/[a-f0-9]{64}$/.test(path)&&interrupted<2){
    interrupted++
    throw new TypeError('simulated interruption')
  }
  if(/\/[0-6]$/.test(path))sections++
  const r=await download(host+path,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(120000)})
  assert.equal(r.status,200,path+' returned '+r.status)
  if(path.startsWith('/encoder/'))chunks++
  total+=Number(r.headers.get('content-length')||0)
  return r
}
globalThis.self={postMessage(data){if(!data.progress)result=data}}
const start=Date.now()
await import('../web/predict-worker.js')
const samples=Float32Array.from({length:32000},(_,i)=>(i*647%12345-6172)/32768)
await self.onmessage({data:{samples,models:['XLS-R','CRNN','SVM','RawNet2']}})
assert.equal(result.success,true,result.error)
assert.equal(result.predictions.length,4)
const expected=[-5.97246695,-8.4547,-1.2574,-3.3404]
for (const [i,p] of result.predictions.entries()) {
  console.log(p.Model,p.Native_Score)
  assert.ok(Math.abs(expected[i]-p.Native_Score)<.002)
}
assert.ok(chunks>=101)
assert.equal(interrupted,2)
assert.ok(sections>=7)
console.log('PASS real 1 MiB recovery responses',sections)
console.log('PASS four browser scores, verified parts',chunks,'reported bytes',total,'elapsed seconds',(Date.now()-start)/1000)
