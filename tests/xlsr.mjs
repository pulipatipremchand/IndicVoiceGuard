// The full model is verified by the CPU workflow, and locally with check_xlsr.py.
// These offline tests cover the loader, route restrictions and SIMD memory layout.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {newLoader} from '../web/xload.js'
import {matrixEngine} from '../web/simd.js'
import {unpack} from '../web/inference.js'
import {xlsrScore} from '../web/xlsr.js'
import app from '../dist/server/index.js'
const base='https://site.example'
const manifest=JSON.parse(readFileSync('web/encoder.json'))
const request=(path,method='GET')=>app.fetch(new Request(base+path,{method}),{BUCKET:{get:async()=>null}})
assert.equal(manifest.layers.length,26)
assert.equal(manifest.layers.flat().reduce((n,x)=>n+x[1],0),manifest.size)
assert.equal(manifest.bits,16)
const allowed='/encoder/'+manifest.layers[0][0][0]
for (const method of ['PUT','POST','DELETE','PATCH'])assert.equal((await request(allowed,method)).status,405)
assert.equal((await request('/encoder/unknown')).status,404)
assert.equal((await request(allowed)).status,503)
assert.equal((await request('/xlsr-license.txt')).status,200)
const w=unpack(await(await request('/weights/XLSR.ivg')).arrayBuffer())
assert.equal(w.mean.length,2048)
assert.ok(Number.isFinite(xlsrScore(w,new Float32Array(2048))))
assert.throws(()=>xlsrScore(w,new Float32Array(2048).fill(NaN)),/Invalid/)
let corrupt=true, hits=0
globalThis.fetch=async (path,opts)=>{
  assert.equal(opts.credentials,'omit')
  assert.equal(opts.mode,'same-origin')
  assert.equal(opts.redirect,'error')
  assert.equal(opts.body,undefined)
  if(path==='/encoder.json'&&!corrupt)return request(path)
  hits++
  return new Response('wrong data')
}
await assert.rejects(newLoader(()=>{}),/version/)
corrupt=false
const load=await newLoader(()=>{},async()=>{})
await assert.rejects(load(0),/Incomplete transfer/)
assert.equal(hits,6)
const mat=await matrixEngine()
for(const [m,k,n] of [[7,5,32],[5,1024,64],[2,8192,64]]){
  const a=Float32Array.from({length:m*k},(_,i)=>Math.sin(i*.123))
  const b=Float32Array.from({length:n*k},(_,i)=>Math.cos(i/5))
  const c=mat(a,b,k,n,new Float32Array(n))
  for(let i=0;i<m;i++)for(let j=0;j<n;j++){
    let s=0
    for(let d=0;d<k;d++)s=Math.fround(s+Math.fround(a[i*k+d]*b[(j>>4)*16*k+d*16+j%16]))
    assert.equal(c[n*i+j],s)
  }
}
console.log('PASS encoder routes, corrupted downloads, classifier checks and SIMD layout')
