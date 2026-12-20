// Local integration test with in-memory storage, two clients and a stub CPU.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import app from '../dist/server/index.js'
const map=new Map(),sent=[],modeCalls=[]
const base='https://site.example'
const env={BUCKET:{
 async get(k){const v=map.get(k);return v?{body:v,uploaded:new Date(),json:()=>JSON.parse(v.toString())}:null},
 async put(k,v){const bytes=Buffer.from(await new Response(v).arrayBuffer());map.set(k,bytes);sent.push(bytes)},
 async head(k){return map.has(k)},
 async list({prefix}){return {objects:[...map.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key,uploaded:new Date()}))}},
 async delete(ks){for(const k of [].concat(ks))map.delete(k)}
}}
const ids=['XLSR','CRNN','SVM','RawNet2'].map(s=>'V4_Multi_'+s)
const code='a'.repeat(20)
const trial='Local-only sample, an artificial test payload'
const network=who=>async(url,options={})=>{
 if(url.startsWith('http://127.0.0.1:18764/')){
  assert.equal(options.headers['X-IVG-Key'],code)
  if(url.endsWith('/ready'))return Response.json({ready:true})
  const form=options.body
  modeCalls.push(url.split('18764')[1])
  const items=form.getAll(url.endsWith('batch')?'files':'file')
  assert.equal(items.length,url.endsWith('batch')?2:1)
  for(const f of items)assert.equal(await f.text(),trial)
  if(!url.endsWith('compare'))assert.equal(form.get('model'),ids[2])
  return Response.json({success:true,stamp:'stub inference response'})
 }
 const h=new Headers(options.headers)
 h.set('Origin',base)
 if(who)h.set('oai-authenticated-user-id',who)
 if(options.body)h.set('Content-Length',options.body.size||Buffer.byteLength(options.body))
 return app.fetch(new Request(base+url,{...options,headers:h}),env)
}
const program=readFileSync('web/connection.js','utf8')
const make=new Function('fetch','ids','job','setTimeout',program+'\nreturn voiceLink')
const client=who=>make(network(who),ids,false,(fn,t)=>setTimeout(fn,Math.min(28,t)))
const host=client('me'),phone=client('me'),other=client('another')
assert.deepEqual(await (await app.fetch(new Request(base+'/relay/status'),env)).json(),{online:false,guest:true})
assert.equal((await app.fetch(new Request(base+'/'),env)).status,200)
assert.equal((await app.fetch(new Request(base+'/IndicVoiceGuard_Connect.zip'),env)).status,200)
assert.equal((await phone.status()).online,false)
await host.connect(code)
assert.equal((await phone.status()).online,true)
assert.deepEqual(await client(null).status(),{online:false,guest:true})
assert.equal((await network(null)('/relay/in/'+'b'.repeat(32)+'/0',{method:'POST',body:'x'.repeat(32)})).status,401)
assert.equal((await other.status()).online,false)
for(const mode of [0,1,2]){
 const fs=Array.from({length:mode===2?2:1},()=>new File([trial],'private-original.wav'))
 const data=await phone.predict(null,mode,2,fs)
 assert.equal(data.stamp,'stub inference response')
}
await host.disconnect()
assert.deepEqual(modeCalls,['/predict','/predict/compare','/predict/batch'])
assert.equal(map.size,0)
for(const b of sent)for(const v of [trial,'private-original.wav','stub inference response',code])assert(!b.includes(v))
console.log('PASS user isolation, encrypted single, comparison and batch jobs, results, cleanup')


// A visitor cannot claim the signed-in host or write to its queue. Anyone
// using their own local Windows connector can still run private predictions.
const guest=client(null)
assert.equal((await guest.status()).online,false)
assert.equal((await network(null)('/relay/host',{method:'POST',body:'{}'})).status,401)
assert.equal((await network(null)('/relay/out/'+'b'.repeat(32))).status,401)
const writes=sent.length
await guest.connect(code)
assert.equal(guest.localOnly,true)
assert.equal((await guest.status()).here,true)
assert.equal((await phone.status()).online,false)
const form=new FormData()
form.append('file',new File([trial],'test.wav'))
assert.equal((await guest.predict(form,1,0,[])).stamp,'stub inference response')
await guest.disconnect()
assert.equal(sent.length,writes)
assert.equal(map.size,0)
console.log('PASS local PC mode without account, private relay remains isolated')
