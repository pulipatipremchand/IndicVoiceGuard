// Only model bytes reach Cache Storage. Keep the previous cache names so
// a partially downloaded installation can be reused after an update.
const cacheName='ivg-encoder-v1'
const options={mode:'same-origin',credentials:'omit',redirect:'error'}
const manifestDigest='54de2c1b1ee262af61b4c2aa1b1ae3d0b2223104351c4417174f4dc1076c8dc8'
const MiB=1024*1024
const sleep=ms=>new Promise(done=>setTimeout(done,ms))
async function digest(blob){
  if(!globalThis.crypto?.subtle)throw Error('This browser cannot verify model files. Open the secure link in an updated browser.')
  const hash=await crypto.subtle.digest('SHA-256',blob)
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')
}

// Include body consumption in the timeout. A response may have HTTP 200
// even if the connection was lost before all its bytes were received.
async function read(url,size,refresh){
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),120000)
  try{
    const r=await fetch(url,{...options,cache:refresh?'reload':'default',signal:controller.signal})
    if(!r.ok){
      throw Object.assign(Error('HTTP '+r.status),{status:r.status})
    }
    const data=await r.arrayBuffer()
    if(size&&data.byteLength!==size)throw Error('Incomplete transfer')
    return data
  }catch(error){
    if(error instanceof RangeError)throw error
    if(error.status)throw error
    throw Error(controller.signal.aborted?'Timed out':'Incomplete transfer')
  }finally{clearTimeout(timer)}
}

async function transfer(url,size,attempts,label,progress,delay){
  for(let i=0;i<attempts;i++){
    try{return await read(url,size,i>0)}
    catch(e){
      if(e instanceof RangeError)throw e
      const reason=e.status?'HTTP '+e.status:e.message
      if(e.status>=400&&e.status<500&&![408,429].includes(e.status)){
        throw Object.assign(Error(label+' is unavailable ('+reason+'). Reload this page.'),{permanent:true})
      }
      if(i===attempts-1)throw Error(label+' stopped ('+reason+'). Tap Retry to reuse saved model parts.')
      progress(label+' · Retrying '+(i+1)+' of '+(attempts-1)+'…')
      await delay(800*2**i)
    }
  }
}

export async function loadWeights(name,hash,progress){
  const label=name==='XLSR'?'XLS-R classifier':name
  const data=await transfer('/weights/'+name+'.ivg',0,3,label,progress,sleep)
  if(await digest(data)!==hash)throw Error(label+' failed its integrity check. Reload and try again.')
  return data
}

async function smallParts(url,n,label,progress,delay){
  const result=new Uint8Array(n)
  for(let offset=0;offset<n;offset+=MiB){
    const i=offset/MiB
    const piece=label+' · Section '+(i+1)+' of '+Math.ceil(n/MiB)
    progress(piece)
    const bytes=await transfer(url+'/'+i,Math.min(n-offset,MiB),3,piece,progress,delay)
    result.set(new Uint8Array(bytes),offset)
  }
  return result.buffer
}

export async function readPart(cache,[key,n],label,progress,delay=sleep){
  const url='/encoder/'+key
  let cached
  // Both match() and arrayBuffer() may reject if a cache entry was evicted.
  try{const hit=await cache?.match(url);if(hit)cached=await hit.arrayBuffer()}catch{}
  if(cached){
    if(cached.byteLength===n&&await digest(cached)===key)return cached
    try{await cache.delete(url)}catch{}
    cached=null
  }
  let data
  try{data=await transfer(url,n,2,label,progress,delay)}
  catch(e){
    if(e.permanent||e instanceof RangeError)throw e
    progress(label+' · Switching to smaller downloads…')
  }
  if(!data||await digest(data)!==key){
    data=await smallParts(url,n,label,progress,delay)
    if(await digest(data)!==key)throw Error(label+' failed verification. Tap Retry to download it again.')
  }
  try{await cache?.put(url,new Response(data))}catch{}
  return data
}

export async function newLoader(progress,delay=sleep){
  const raw=await transfer('/encoder.json',0,3,'XLS-R file list',progress,delay)
  if(await digest(raw)!==manifestDigest)throw Error('The XLS-R version changed. Reload the page.')
  const config=JSON.parse(new TextDecoder().decode(raw))
  let cache
  try{cache=await caches.open(cacheName)}catch{}
  return layerReader(config,cache,progress,delay)
}

// Only one network request at a time. The inference engine consumes each
// layer synchronously before reading the next one, so reuse the same buffer.
export function layerReader(config,cache,progress,delay=sleep){
  const count=config.layers.reduce((sum,parts)=>sum+parts.length,0)
  const size=parts=>parts.reduce((sum,item)=>sum+item[1],0)
  const joined=new Uint8Array(Math.max(...config.layers.map(size)))
  return async i=>{
    let offset=0
    let index=config.layers.slice(0,i).reduce((sum,parts)=>sum+parts.length,0)
    for(const info of config.layers[i]){
      const label='XLS-R · Part '+(++index)+' of '+count
      progress(label+' · Checking model data…')
      const part=await readPart(cache,info,label,progress,delay)
      joined.set(new Uint8Array(part),offset)
      offset+=part.byteLength
    }
    progress('XLS-R · Processing layer '+(i+1)+' of '+config.layers.length+' on this device…')
    return joined.buffer
  }
}
