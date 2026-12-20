'use strict'
// Per-tab keys only. The PC connector trusts the exact site origin plus a random
// code from the local console. Only encrypted files and results cross the relay.
const voiceLink=(()=>{
 const hostAddress='http://127.0.0.1:18764'
 const route=['/predict','/predict/compare','/predict/batch']
 const rsa={name:'RSA-OAEP',hash:'SHA-256'}
 const aes={name:'AES-GCM',length:256}
 const mime={wav:'audio/wav',mp3:'audio/mpeg',mp4:'video/mp4',m4a:'audio/mp4'}
 const rand=()=>crypto.randomUUID().replaceAll('-','')
 const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b)))
 const unb64=b=>Uint8Array.from(atob(b),c=>c.charCodeAt(0))
 const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
 let active=null,remote=null,warning='',busy=false,timer
 const encoder=new TextEncoder()
 async function seal(key,label,data){
   const iv=crypto.getRandomValues(new Uint8Array(12))
   const out=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(label)},key,data)
   return new Blob([iv,out],{type:'application/octet-stream'})
 }
 async function open(key,label,raw){
   return crypto.subtle.decrypt({name:'AES-GCM',iv:raw.slice(0,12),additionalData:encoder.encode(label)},key,raw.slice(12))
 }
 async function relay(op,body){
   const binary=body instanceof Blob
   const opts=body===undefined?{}:{method:'POST',headers:{'X-IVG':'1','Content-Type':binary?'application/octet-stream':'application/json'},body:binary?body:JSON.stringify(body)}
   const res=await fetch('/relay/'+op,{...opts,cache:'no-store',signal:AbortSignal.timeout(binary?180000:45000)})
   if(op==='status'&&res.status===401)return {online:false,guest:true}
   if(res.status===204)return null
   if(res.headers.get('content-type')?.startsWith('application/octet-stream')&&res.ok)return res.arrayBuffer()
   if(!res.headers.get('content-type')?.includes('json'))throw Error('The optional PC relay is unavailable. Try this device instead.')
   const reply=await res.json()
   if(!res.ok)throw Error(reply.error||'Connection interrupted.')
   return reply
 }
 async function local(path,code,form){
   const r=await fetch(hostAddress+path,{method:'POST',headers:{'X-IVG-Key':code},body:form,
        cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(form?920000:20000)})
   const d=await r.json()
   if(!r.ok)throw Error(d.error?.message||d.detail?.[0]?.msg||d.detail||d.error||'The CPU rejected the request.')
   return d
 }
 function packet(s){return {id:s.id,pub:s.pub}}
 async function status(){
   if(active)return {online:true,here:true,busy}
   remote=await relay('status')
   return remote
 }
 async function receive(s,t){
   const key=await crypto.subtle.unwrapKey('raw',unb64(t.key),s.private,rsa,aes,false,['encrypt','decrypt'])
   let value
   try{
     const f=new FormData()
     for(let i=0;i<t.ext.length;i++){
       const data=await relay('in/'+t.id+'/'+i)
       if(!data)throw Error('Recording unavailable.')
       const binary=await open(key,t.id+'/'+i,data)
       const ext=t.ext[i]
       f.append(t.mode===2?'files':'file',new Blob([binary],{type:mime[ext]}),'recording-'+(i+1)+'.'+ext)
     }
     if(t.mode!==1)f.append('model',ids[t.model])
     if(active!==s)return
     value={data:await local(route[t.mode],s.code,f)}
   }catch(e){value={error:e instanceof TypeError?'The model computer is disconnected.':e.message}}
   await relay('out/'+t.id,await seal(key,t.id+'/result',encoder.encode(JSON.stringify(value))))
 }
 async function ping(s){
   if(active!==s)return
   try{
     if(!busy&&!job && Date.now()-s.lastCheck>30000){
       await local('/ready',s.code)
       s.lastCheck=Date.now()
     }
     const {task}=await relay('host',{...packet(s),busy:busy||!!job})
     if(active!==s)return
     if(task&&!busy&&!job){
       busy=true
       update()
       const alive=setInterval(()=>{if(active===s)relay('host',{...packet(s),busy:true}).catch(()=>{})},35000)
       try{await receive(s,task)}
       finally{clearInterval(alive);busy=false;update()}
     }
     s.misses=0
   }catch(e){
     if(active!==s)return
     if(e instanceof TypeError||++s.misses>=3||e.message.includes('Another tab')){
       await disconnect('Connection interrupted. Check your model PC and reconnect.')
       return
     }
   }
   if(active===s)timer=setTimeout(()=>ping(s),6000)
 }
 function update(){if(typeof health==='function')health()}
 async function connect(value){
   const code=value.toLowerCase().trim().replace(/\s/g,'')
   if(!/^[0-9a-f]{20}$/.test(code))throw Error('Enter the 20 characters shown in the connector window.')
   let d
   try{d=await local('/ready',code)}
   catch(e){throw e instanceof TypeError?Error('Open Connect_PC.cmd on this computer and allow local network access when your browser asks.'):e}
   if(!d.ready)throw Error('Your local backend is still starting.')
   // Local pairing proves possession through the loopback connector. Its
   // code stays in this tab and must never be sent to the public site.
   const state=await status().catch(()=>({guest:true}))
   if(state.guest){
     active={code,localOnly:true}
     warning=''
     update()
     return
   }
   const pair=await crypto.subtle.generateKey({...rsa,modulusLength:2048,publicExponent:new Uint8Array([1,0,1])},false,['wrapKey','unwrapKey'])
   const s={code,id:rand(),pub:b64(await crypto.subtle.exportKey('spki',pair.publicKey)),private:pair.privateKey,misses:0,lastCheck:Date.now()}
   await relay('host',{...packet(s),start:true,busy:true})
   active=s
   warning=''
   timer=setTimeout(()=>ping(s),250)
   update()
 }
 async function disconnect(reason=''){
   const s=active
   clearTimeout(timer)
   active=null
   remote=null
   warning=reason
   if(s&&!s.localOnly)await relay('host',{...packet(s),stop:true}).catch(()=>{})
   update()
 }
 async function predict(form,mode,model,files){
   if(busy)throw Error('Your PC is finishing another analysis. Try again shortly.')
   if(active){
     const current=active
     try{return await local(route[mode],current.code,form)}
     catch(e){
       if(current.localOnly && e instanceof TypeError)await disconnect('Reopen the connector on this PC and reconnect.')
       throw e
     }
   }
   const h=await status()
   if(!h.online)throw Error('Connect the model PC before starting a new analysis.')
   const pub=await crypto.subtle.importKey('spki',unb64(h.pub),rsa,false,['wrapKey'])
   const key=await crypto.subtle.generateKey(aes,true,['encrypt','decrypt'])
   const wrapped=b64(await crypto.subtle.wrapKey('raw',key,pub,rsa))
   const id=rand(),ext=files.map(f=>f.name.split('.').pop().toLowerCase())
   try{
     for(let i=0;i<files.length;i++){
       await relay('in/'+id+'/'+i,await seal(key,id+'/'+i,await files[i].arrayBuffer()))
     }
     await relay('start/'+id,{host:h.id,id,key:wrapped,ext,mode,model})
     const end=Date.now()+1000000
     let lastCheck=Date.now()
     while(Date.now()<end){
       await delay(2400)
       const reply=await relay('out/'+id)
       if(reply){
         const value=JSON.parse(new TextDecoder().decode(await open(key,id+'/result',reply)))
         if(value.error)throw Error(value.error)
         return value.data
       }
       if(Date.now()-lastCheck>30000){
         lastCheck=Date.now()
         if((await status()).id!==h.id)throw Error('The model PC went offline. Reconnect it and retry.')
       }
     }
     throw Error('The model PC took too long. Bring its browser tab to the foreground and try again.')
   } finally {relay('remove/'+id,{}).catch(()=>{})}
 }
 return {status,connect,disconnect,predict,get localOnly(){return !!active?.localOnly},get active(){return !!active},get busy(){return busy},get warning(){return warning}}
})()

