import {matrixEngine} from './simd.js'

const F=Float32Array
export const half=F.from({length:65536},(_,i)=>{
  const e=(i>>10)&31,m=i&1023
  return (i&32768?-1:1)*(e===0?m*2**-24:e===31?NaN:(1+m/1024)*2**(e-15))
})

// Expand one layer at a time. A 64-value quantization block is interleaved
// across sixteen channels to feed the SIMD kernel without another transpose.
function unpackLayer(buffer){
  const n=new DataView(buffer).getUint32(0,true)
  const desc=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,n)))
  const start=4*Math.ceil((4+n)/4), dict=Object.create(null)
  for(const [key,[offset,len,kind]] of Object.entries(desc)){
    const at=start+offset
    if(kind==='f32'){dict[key]=new F(buffer,at,len);continue}
    if(kind==='f16'){
      // Expand directly into Wasm memory when this matrix is used.
      dict[key]=new Uint16Array(buffer,at,len)
      continue
    }
    const out=dict[key]=new F(len)
    if(kind==='q8'){
      const data=new Int8Array(buffer,at,len), scales=new F(buffer,at+len,len/64)
      for(let i=0;i<len;i+=1024)for(let j=0;j<1024;j++)
        out[i+j]=data[i+j]*scales[(i>>6)+(j&15)]
    } else throw Error('Invalid encoder format.')
  }
  return dict
}

function normalize(x,w,key,eps=1e-5){
  const weight=w[key+'.weight'], bias=w[key+'.bias'], n=weight.length
  for(let t=0;t<x.length;t+=n){
    let mean=0,v=0
    for(let i=0;i<n;i++)mean+=x[t+i]
    mean/=n
    for(let i=0;i<n;i++)v+=(x[t+i]-mean)**2
    const inv=1/Math.sqrt(eps+v/n)
    for(let i=0;i<n;i++)x[t+i]=(x[t+i]-mean)*inv*weight[i]+bias[i]
  }
  return x
}
function gelu(data){
  // erf polynomial for GELU. The activation is applied in place.
  for(let i=0;i<data.length;i++){
    const x=data[i], a=Math.abs(x)*Math.SQRT1_2, t=1/(1+.3275911*a)
    const erfc=(((((1.061405429*t-1.453152027)*t+1.421413741)*t-.284496736)*t+.254829592)*t)*Math.exp(-a*a)
    data[i]=.5*x*(x<0?erfc:2-erfc)
  }
  return data
}
function residual(x,y){
  for(let i=0;i<x.length;i++)x[i]+=y[i]
  return x
}
function linear(mat,w,key,x){
  const b=w[key+'.bias'], weights=w[key+'.matrix']
  return mat(x,weights,weights.length/b.length,b.length,b)
}
function features(mat,w,z,trace){
  let x=new F(z.length)
  // The feature extractor normalizes over the entire waveform.
  let mean=0,variance=0
  for(const v of z)mean+=v
  mean/=z.length
  for(const v of z)variance+=(v-mean)**2
  const inv=1/Math.sqrt(variance/z.length+1e-7)
  for(let i=0;i<z.length;i++)x[i]=(z[i]-mean)*inv
  const kernels=[10,3,3,3,3,2,2]
  for(let i=0;i<7;i++){
    const d=i?512:1, k=kernels[i]*d, step=(i?2:5)*d, rows=1+Math.floor((x.length-k)/step)
    const block=256, patches=new F(Math.min(rows,block)*k)
    const output=new F(rows*512)
    for(let start=0;start<rows;start+=block){
      const count=Math.min(block,rows-start)
      for(let t=0;t<count;t++){
        const at=(t+start)*step
        patches.set(x.subarray(at,at+k),t*k)
      }
      output.set(linear(mat,w,'c'+i,patches.subarray(0,count*k)),start*512)
    }
    x=gelu(normalize(output,w,'n'+i))
    trace?.(x)
  }
  return linear(mat,w,'proj',normalize(x,w,'norm'))
}
function position(mat,w,h){
  // 16-group convolution, 64 zero frames to the left, drop the last output.
  const out=new F(h.length), patches=new F(99*128*64)
  for(let g=0;g<16;g++){
    patches.fill(0)
    for(let r=0;r<99;r++)for(let t=0;t<128;t++){
      const row=r+t-64
      if(row<0||row>=99)continue
      const a=row*1024+g*64
      patches.set(h.subarray(a,a+64),(r*128+t)*64)
    }
    const part=linear(mat,w,'p'+g,patches)
    for(let r=0;r<99;r++)out.set(part.subarray(r*64,r*64+64),r*1024+64*g)
  }
  return residual(h,gelu(out))
}
function attention(mat,w,h){
  const a=normalize(h.slice(),w,'a')
  const q=linear(mat,w,'q',a), k=linear(mat,w,'k',a), v=linear(mat,w,'v',a)
  const out=new F(a.length), scores=new Float64Array(99)
  for(let head=0;head<16;head++)for(let row=0;row<99;row++){
    const p=row*1024+head*64
    let max=-Infinity,sum=0
    for(let j=0;j<99;j++){
      const s=j*1024+head*64
      let dot=0
      for(let i=0;i<64;i++)dot+=q[p+i]*k[s+i]
      scores[j]=dot/8
      max=Math.max(max,scores[j])
    }
    for(let j=0;j<99;j++)sum+=(scores[j]=Math.exp(scores[j]-max))
    for(let j=0;j<99;j++){
      const s=j*1024+head*64,scale=scores[j]/sum
      for(let i=0;i<64;i++)out[p+i]+=v[s+i]*scale
    }
  }
  residual(h,linear(mat,w,'out',out))
  const hidden=gelu(linear(mat,w,'up',normalize(h.slice(),w,'f')))
  return residual(h,linear(mat,w,'down',hidden))
}

export async function encode(z,load,trace){
  if(z.length!==32000)throw Error('Expected two seconds at 16 kHz.')
  const mat=await matrixEngine(half)
  let h=features(mat,unpackLayer(await load(0)),z,trace)
  trace?.(h)
  let pos=unpackLayer(await load(1))
  const norm={'n.weight':pos['norm.weight'].slice(),'n.bias':pos['norm.bias'].slice()}
  h=position(mat,pos,h)
  pos=null
  for(let i=0;i<24;i++){h=attention(mat,unpackLayer(await load(i+2)),h);trace?.(h)}
  return pool(h,norm,trace)
}

// Load each encoder layer once per recording. Each window has its own hidden state.
export async function encodeMany(windows,load,progress){
  const mat=await matrixEngine(half)
  let layer=unpackLayer(await load(0))
  const states=windows.map(z=>features(mat,layer,z).slice())
  layer=unpackLayer(await load(1))
  const norm={'n.weight':layer['norm.weight'].slice(),'n.bias':layer['norm.bias'].slice()}
  for(let i=0;i<states.length;i++)states[i]=position(mat,layer,states[i])
  for(let k=0;k<24;k++){
    layer=unpackLayer(await load(k+2))
    for(let i=0;i<states.length;i++){
      if(i%5===0)progress('XLS-R layer '+(k+1)+'/24 · window '+(i+1)+'/'+states.length)
      states[i]=attention(mat,layer,states[i])
    }
  }
  return states.map(h=>pool(h,norm))
}
function pool(h,norm,trace){
  normalize(h,norm,'n')
  trace?.(h)
  const pooled=new F(2048)
  for(let i=0;i<1024;i++){
    let mean=0,v=0
    for(let j=i;j<h.length;j+=1024)mean+=h[j]
    mean/=99
    for(let j=i;j<h.length;j+=1024)v+=(h[j]-mean)**2
    pooled[i]=mean
    pooled[1024+i]=Math.sqrt(v/99)
  }
  if(!pooled.every(Number.isFinite))throw Error('Invalid XLS-R features.')
  return pooled
}

export function xlsrScore(w,pooled){
  const norm=new F(2048)
  for(let i=0;i<2048;i++)norm[i]=(pooled[i]-w.mean[i])/w.std[i]
  let score=w['3.bias'][0]
  for(let j=0;j<256;j++){
    let x=w['0.bias'][j]
    for(let i=0;i<2048;i++)x+=w['0.weight'][j*2048+i]*norm[i]
    score+=Math.max(0,x)*w['3.weight'][j]
  }
  if(!Number.isFinite(score))throw Error('Invalid XLS-R score.')
  return Math.fround(score)
}
