// Offline coverage for interrupted browser downloads. Only synthetic model bytes.
import {readPart,layerReader} from '../web/xload.js'
import {matrixEngine} from '../web/simd.js'
import {half} from '../web/xlsr.js'
import app from '../dist/server/index.js'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
const MiB=1048576
const info=x=>[createHash('sha256').update(x).digest('hex'),x.length]
const data=Uint8Array.from({length:MiB+77},(_,i)=>i%251)
const small=new Uint8Array([1,7,22])
const [hash]=info(data), url='/encoder/'+hash
const messages=[],progress=s=>messages.push(s),delay=async()=>{}
const get=cache=>readPart(cache,info(data),'XLS-R sample',progress,delay)
const invalid=()=>{throw new TypeError('body lost after HTTP 200')}
const paths=[]
globalThis.fetch=async (path,opt)=>{
  assert.equal(opt.credentials,'omit')
  assert.equal(opt.method,undefined)
  assert.equal(opt.body,undefined)
  paths.push(path)
  if(paths.length===1)return {ok:true,arrayBuffer:invalid}
  if(paths.length===2)return new Response(data.subarray(0,12))
  if(paths.length===4)return new Response('',{status:503})
  if(path===url+'/0')return new Response(data.subarray(0,MiB))
  if(path===url+'/1')return new Response(data.subarray(MiB))
  throw Error(path)
}
let stored
const cache={match:async()=>stored?stored.clone():{arrayBuffer:invalid},put:async(_,v)=>{stored=v}}
assert.deepEqual(new Uint8Array(await get(cache)),data)
assert.deepEqual(paths,[url,url,url+'/0',url+'/1',url+'/1'])
assert.ok(messages.some(s=>s.includes('smaller')))
assert.deepEqual(new Uint8Array(await get(cache)),data)
assert.equal(paths.length,5)
let tries=0,deleted=false
globalThis.fetch=async()=>{if(!tries++)throw new TypeError('connection interrupted');return new Response(data)}
assert.deepEqual(new Uint8Array(await get({
  match:async()=>new Response(new Uint8Array(data.length)),
  delete:async()=>{deleted=true},put:async()=>{throw Error('storage full')}
})),data)
assert.equal(deleted,true)
assert.equal(tries,2)
globalThis.fetch=async path=>new Response(new Uint8Array(path===url?data.length:path.endsWith('/0')?MiB:77))
await assert.rejects(get(),/failed verification/)
tries=0
globalThis.fetch=async()=>{tries++;return new Response('',{status:404})}
await assert.rejects(get(),/HTTP 404/)
assert.equal(tries,1)
globalThis.fetch=async()=>{throw new TypeError('network error')}
await assert.rejects(get(),/Section 1 of 2.*Tap Retry/)
let active=0,peak=0
globalThis.fetch=async path=>{
  peak=Math.max(peak,++active)
  await new Promise(done=>setImmediate(done))
  active--
  return new Response(path===url?data:small)
}
const layer=layerReader({layers:[[info(data),info(small)],[info(small)]]},null,progress,delay)
const buffer=await layer(0)
assert.equal(peak,1)
assert.deepEqual(new Uint8Array(buffer).slice(data.length),small)
assert.equal(await layer(1),buffer)
assert.deepEqual(new Uint8Array(buffer,0,3),small)
// Verify the fixed-size server routes, including the short final section.
const [key,total]=JSON.parse(readFileSync('web/encoder.json')).layers[0][1]
const serve=(suffix,method='GET')=>app.fetch(new Request('https://local.test/encoder/'+key+suffix,{method}),{BUCKET:{
  async get(k,{range}){
    assert.equal(k,'encoder/v1/'+key)
    assert.deepEqual(range,{offset:2*MiB,length:total-2*MiB})
    return {size:total,body:new Uint8Array(range.length)}
  }
}})
const last=await serve('/2')
assert.equal(last.status,200)
assert.equal((await last.arrayBuffer()).byteLength,total-2*MiB)
for(const path of ['/3','/7','/-1','/0/0','/10','/02'])assert.equal((await serve(path)).status,404)
assert.equal((await serve('/0','POST')).status,405)
const mat=await matrixEngine(half)
const weights=Uint16Array.from({length:64},(_,i)=>[0x3c00,0xc000,0x3a00,0x0001,0x3800][i%5])
const bias=new Float32Array(16),x=new Float32Array([1,2,3,4])
assert.deepEqual(mat(x,weights,4,16,bias),mat(x,Float32Array.from(weights,i=>half[i]),4,16,bias))
console.log('PASS interrupted bodies, small sections, retries, cache failures, checksums, serial reads, shared buffer, section bounds and 16-bit matrices')
