// Only signed-in visitors can access a remote PC. Each account has a separate
// inbox. Media and results arrive encrypted with a per-request browser key.
const MAX_FILE=25*1024*1024+64, KEEP=30*60*1000
const id=/^[0-9a-f]{32}$/
const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}})
const fail=(reason,status=400)=>json({error:reason},status)
const ready=h=>h && Date.now()-h.time<95000
const wipe=(b,p)=>b.delete(['task','out',...Array.from({length:10},(_,i)=>'in'+i)].map(s=>p+s))
async function get(b,k){const o=await b.get(k);return o?o.json():null}
async function clean(b,base){
 const r=await b.list({prefix:base+'jobs/',limit:500})
 const aged=r.objects.filter(x=>Date.now()-x.uploaded.getTime()>KEEP).map(x=>x.key)
 if(aged.length)await b.delete(aged)
}
export async function relay(request,env,url){
 const uid=request.headers.get('oai-authenticated-user-id')
 if(!uid){
   if(request.method==='GET'&&url.pathname==='/relay/status')return json({online:false,guest:true})
   return fail('Sign in on both devices to use the private relay.',401)
 }
 const b=env.BUCKET
 if(!b)return fail('The relay is unavailable.',503)
 const prefix='voice/'+encodeURIComponent(uid)+'/'
 const key=prefix+'host'
 const post=request.method==='POST'
 if(!post && request.method!=='GET')return fail('Method unavailable.',405)
 if(post && (request.headers.get('Origin')!==url.origin || request.headers.get('X-IVG')!=='1'))return fail('Reload the site and try again.',403)
 const [, ,op,j,n]=url.pathname.split('/')
 const len=Number(request.headers.get('Content-Length')||0)
 const host=await get(b,key)
 if(op==='status'&&!post){
   if(!ready(host))return json({online:false})
   return json({online:true,id:host.id,pub:host.pub})
 }
 if(op==='host'&&post){
   if(len>2000)return fail('Bad registration.')
   const h=await request.json()
   if(!id.test(h.id)||!(/^[A-Za-z0-9+/=]{350,800}$/).test(h.pub))return fail('Bad registration.')
   if(h.stop){
     if(host?.id===h.id)await b.delete(key)
     return json({ok:true})
   }
   if(!h.start && host?.id!==h.id && ready(host))return fail('Another tab is connected.',409)
   if(h.start||host?.id!==h.id||Date.now()-host.time>30000){
     await b.put(key,JSON.stringify({id:h.id,pub:h.pub,time:Date.now()}))
     await clean(b,prefix)
   }
   if(h.busy)return json({})
   const list=await b.list({prefix:prefix+'jobs/',limit:500})
   for(const item of list.objects.filter(o=>o.key.endsWith('/task')&&Date.now()-o.uploaded.getTime()<KEEP).sort((a,b)=>a.uploaded-b.uploaded)){
     const task=await get(b,item.key)
     if(task?.host===h.id)return json({task})
   }
   return json({})
 }
 if(!id.test(j))return fail('Invalid job.')
 const p=prefix+'jobs/'+j+'/'
 if(op==='remove'&&post){
   await wipe(b,p)
   return json({ok:true})
 }
 if(op==='start'&&post){
   if(len>4096)return fail('Invalid job.')
   const t=await request.json()
   if(!ready(host)||host.id!==t.host)return fail('Reconnect your model PC.',409)
   if(t.id!==j || !/^[A-Za-z0-9+/=]{300,600}$/.test(t.key) ||
      ![0,1,2].includes(t.mode) || ![0,1,2,3].includes(t.model) ||
      !Array.isArray(t.ext) || !t.ext.length || t.ext.length>(t.mode===2?10:1) ||
      !t.ext.every(e=>['wav','mp3','mp4','m4a'].includes(e)))return fail('Invalid job details.')
   await b.put(p+'task',JSON.stringify({host:t.host,id:j,ext:t.ext,mode:t.mode,model:t.model,key:t.key}))
   return json({ok:true})
 }
 if(op!=='out' && (op!=='in'||!/^\d$/.test(n)))return fail('Unknown request.',404)
 const name=p+(op==='out'?'out':'in'+n)
 if(!post){
   const obj=await b.get(name)
   if(!obj)return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}})
   if(Date.now()-obj.uploaded.getTime()>KEEP){await wipe(b,p);return fail('Request expired.',410)}
   return new Response(obj.body,{headers:{'Content-Type':'application/octet-stream','Cache-Control':'no-store'}})
 }
 const max=op==='out'?256*1024:MAX_FILE
 if(!Number.isSafeInteger(len)||len>max||len<29 || !request.body)return fail('Invalid transfer size.',413)
 if(op==='in'&&!ready(host))return fail('The model PC is offline.',409)
 if(op==='out' && !(await b.head(p+'task')))return fail('Job removed.',410)
 await b.put(name,request.body)
 if(op==='out')await b.delete([p+'task',...Array.from({length:10},(_,i)=>p+'in'+i)])
 return json({ok:true})
}
export default {
 async fetch(request,env){
  const url=new URL(request.url)
  if(url.pathname.startsWith('/encoder/')){
    // Fixed 1 MiB recovery sections keep retries bounded and cacheable.
    const match=/^\/encoder\/([a-f0-9]{64})(?:\/([0-6]))?$/.exec(url.pathname)
    const hash=match?.[1]
    if(!hash||!Object.hasOwn(CHUNKS,hash))return fail('Unknown encoder part.',404)
    const total=CHUNKS[hash]
    const offset=Number(match[2]||0)*1048576
    if(offset>=total)return fail('Unknown encoder section.',404)
    const range=match[2]===undefined?null:{offset,length:Math.min(total-offset,1048576)}
    const key='encoder/v1/'+hash
    const bucket=env.BUCKET
    if(!bucket)return fail('Encoder storage unavailable.',503)
    if(request.method!=='GET')return fail('Method unavailable.',405)
    let part
    try{part=await bucket.get(key,range?{range}:undefined)}
    catch{return fail('Storage temporarily unavailable.',503)}
    if(!part||(part.size!==total&&(!range||part.size!==range.length)))return fail('Encoder part unavailable.',503)
    return new Response(part.body,{headers:{
      'Content-Type':'application/octet-stream','X-Content-Type-Options':'nosniff',
      'Cross-Origin-Resource-Policy':'same-origin','Cache-Control':'public, max-age=31536000, immutable'
    }})
  }
  if(url.pathname.startsWith('/relay/')){
   try{return await relay(request,env,url)}catch{return fail('Model relay error. Refresh your connection.',503)}
  }
  if(url.pathname.startsWith('/weights/')){
   // Only the four verified browser packs are published. No relay access here.
   if(!['/weights/XLSR.ivg','/weights/SVM.ivg','/weights/CRNN.ivg','/weights/RawNet2.ivg'].includes(url.pathname))return fail('Unknown model.',404)
   if(request.method!=='GET')return fail('Method unavailable.',405)
   const pack=FILES[url.pathname]
   if(!Array.isArray(pack))return fail('Model unavailable.',404)
   const bytes = typeof Uint8Array.fromBase64==='function' ? Uint8Array.fromBase64(pack[1]) : decodeBytes(pack[1])
   return new Response(bytes,{headers:{'Content-Type':pack[0],'Cache-Control':'private, no-store',
     'Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff'}})
  }
  const item=FILES[url.pathname==='/'?'/index.html':url.pathname]
  if(!Array.isArray(item))return new Response('Not found',{status:404})
  const [type,source]=item
  const headers={'Content-Type':type,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}
  const zip=type==='application/zip'
  if(zip)headers['Content-Disposition']='attachment; filename="IndicVoiceGuard_Connect.zip"'
  return new Response(zip?Uint8Array.from(atob(source),c=>c.charCodeAt(0)):source,{headers})
 }
}


function decodeBytes(encoded){
 const text=atob(encoded)
 const bytes=new Uint8Array(text.length)
 for(let i=0;i<bytes.length;i++)bytes[i]=text.charCodeAt(i)
 return bytes
}
