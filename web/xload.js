// Download one layer at a time and cache only model bytes. No audio goes here.
const cacheName='ivg-encoder-v1'
const options={mode:'same-origin',credentials:'omit',redirect:'error'}
const manifestDigest='54de2c1b1ee262af61b4c2aa1b1ae3d0b2223104351c4417174f4dc1076c8dc8'
async function digest(blob){
  const hash=await crypto.subtle.digest('SHA-256',blob)
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')
}
async function network(url){
  const r=await fetch(url,{...options,signal:AbortSignal.timeout(120000)})
  if(!r.ok)throw Error('XLS-R download interrupted. Check your connection and retry.')
  return r
}
async function part(cache,[key,n]){
  const url='/encoder/'+key
  let hit
  try {hit=await cache?.match(url)}catch{}
  if(hit){
    const data=await hit.arrayBuffer()
    if(data.byteLength===n&&await digest(data)===key)return data
    try{await cache.delete(url)}catch{}
  }
  const data=await (await network(url)).arrayBuffer()
  if(data.byteLength!==n||await digest(data)!==key)throw Error('XLS-R download failed verification. Please retry.')
  try {await cache?.put(url,new Response(data))}catch{}
  return data
}
export async function newLoader(progress){
  const raw=await (await network('/encoder.json')).arrayBuffer()
  if(await digest(raw)!==manifestDigest)throw Error('The XLS-R version changed. Reload the page.')
  const config=JSON.parse(new TextDecoder().decode(raw))
  let cache
  try{cache=await caches.open(cacheName)}catch{}
  return async i=>{
    progress('XLS-R · Loading and processing layer '+(i+1)+' of '+config.layers.length+' on this device…')
    const parts=await Promise.all(config.layers[i].map(info=>part(cache,info)))
    if(parts.length===1)return parts[0]
    const joined=new Uint8Array(parts.reduce((n,p)=>n+p.byteLength,0))
    let offset=0
    for(const p of parts){joined.set(new Uint8Array(p),offset);offset+=p.byteLength}
    return joined.buffer
  }
}
