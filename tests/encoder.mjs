// Compare the deployed JS/Wasm implementation with the independent CPU model.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {segment} from '../web/inference.js'
import {encode} from '../web/xlsr.js'
const dir=process.argv[2]
const config=JSON.parse(readFileSync(dir+'/manifest.json'))
const ref=JSON.parse(readFileSync('xlsr-reference.json'))
const result={}
async function load(index){
  return Uint8Array.from(Buffer.concat(config.layers[index].map(([id,length])=>{
    const p=readFileSync(dir+'/'+id)
    assert.equal(p.length,length)
    assert.equal(createHash('sha256').update(p).digest('hex'),id)
    return p
  }))).buffer
}
for(const [length,v] of Object.entries(ref)){
  const n=Number(length), z=Float32Array.from({length:n},(_,i)=>
    (n===32000 ? i*647%12345-6172 :
     n===6144 ? Math.round(Math.sin(i*.07)*11000+Math.sin(i*.21)*2200) :
     (i*1234567+i*i*4253)%65521-32760)/32768)
  const start=performance.now()
  const h=await encode(segment(n===44500?z.subarray(6250,38250):z),load,n===32000 && config.bits===16 ? a=>{
    const m=a.reduce((x,y)=>x+y,0)/a.length
    console.log('TRACE JS',a.length,m,Math.sqrt(a.reduce((x,y)=>x+(y-m)**2,0)/a.length),JSON.stringify(Array.from(a.slice(0,4))))
  }:undefined)
  result[length]=Array.from(h)
  let d=0,s=0
  for(let i=0;i<h.length;i++){d+=(v[i]-h[i])**2;s+=v[i]**2}
  const error=Math.sqrt(d/s)
  console.log('Encoder',config.bits,length,'relative error',error,'milliseconds',Math.round(performance.now()-start))
  assert.ok(Number.isFinite(error))
}
writeFileSync('embeddings-'+config.bits+'.json',JSON.stringify(result))
writeFileSync('manifest-'+config.bits+'.json',JSON.stringify(config))
