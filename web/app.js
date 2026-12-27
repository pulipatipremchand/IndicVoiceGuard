'use strict';
const $=s=>document.getElementById(s), main=$('main')
const paths={
mic:'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1M12 19v3m-4 0h8',
csv:'M3 5h18v14H3zM3 10h18M3 15h18M9 5v14m6-14v14',
wave:'M2 10v4m4-8v12M10 3v18m4-14v10m4-12v14m4-9v4',
sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5M18.5 18.5L20 20M4 20l1.5-1.5M18.5 5.5L20 4',
moon:'M21 14A10 10 0 0 1 10 3a9.5 9.5 0 1 0 11 11Z',
upload:'M12 16V3m-5 5 5-5 5 5M3 14v5q0 2 2 2h14q2 0 2-2v-5',
layers:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
compare:'M3 4h6v16H3zM15 4h6v16h-6z',
shield:'M12 2l9 4v6q0 6-9 10-9-4-9-10V6zM8 12l3 3 5-6',
arrow:'M4 12h16m-6-6 6 6-6 6',close:'M6 6l12 12M6 18 18 6',
net:'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10',
svm:'M4 20 20 4M5 5h3v3H5zM16 16h3v3h-3z',
pulse:'M1 12h5l4-9 4 18 4-9h5',check:'M4 12l5 5L20 6',
clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2'}
function icon(k){return `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[k]}"/></svg>`}
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const names=['XLS-R','CRNN','SVM','RawNet2'], ids=names.map(n=>'V4_Multi_'+n.replace('-',''))
const info=['Multilingual transformer','Convolutional recurrent network','Support vector machine','Raw waveform network']
const modes=['Single file','Compare models','Batch'], symbols=['wave','compare','layers']
let fullScan=false,onDevice=true,progressText="",includeXlsr=false
let page,model=2,mode=0,files=[],job=null,report=null,log=[],message='',urls=[],generation=0,system=null,online=null

function theme(light){
 document.body.classList.toggle('light',light)
 $('theme').innerHTML=icon(light?'moon':'sun')
 $('theme').title=light?'Dark mode':'Light mode'
 try{localStorage.setItem('ivg-light',String(light))}catch{}
}
let light=false
try{light=localStorage.getItem('ivg-light')==='true'}catch{}
theme(light)
$('theme').onclick=()=>theme(!document.body.classList.contains('light'))
let checking=false
function art(){
 let lines=''
 for(let i=0;i<46;i++){
 let d=''
 for(let x=0;x<=720;x+=4){
 const t=i/45,y=99+Math.sin(x*.017+t*3)*Math.sin(x*.0065-1.2)*77+Math.cos(.026*x-t*5)*16+(t-.5)*34
 d+=(x?'L':'M')+x+' '+y.toFixed(1)
 }
 lines+=`<path d="${d}" stroke="url(#spectrum)" opacity="${.34+.32*Math.cos(i*.18)}"/>`
 }
 return `<svg class="art" aria-hidden="true" viewBox="0 0 720 200" preserveAspectRatio="none"><defs><linearGradient id="spectrum"><stop stop-color="#adce77" stop-opacity="0"/><stop offset=".45" stop-color="#b8dc77"/><stop offset=".73" stop-color="#efb267"/><stop offset="1" stop-color="#f38763"/></linearGradient></defs>${lines}</svg>`
}
const mesh=art()
function head(title,sub){return `<div class="hero">${mesh}<div><h1>${title}</h1><p>${sub}</p></div></div>`}
const raw=d=>`<details><summary>Source data</summary><pre>${esc(JSON.stringify(d,null,2))}</pre></details>`
function expectedIds(r){return r.processing==='browser'&&!r.includeXlsr ? ids.slice(1) : ids}
function sourceLabel(r){return r.processing==='browser'?'This device':r.source?'Saved example':'Model PC'}
function reset(){report=null;message=''}
function paint(){
 generation++
 urls.forEach(u=>URL.revokeObjectURL(u));urls=[]
 if(page==='dashboard')return dashboard()
 if(page==='research')return research()
 if(page==='history')return historyPage()
 if(page==='system')return showSystem()
 if(page==='sample')return showSample()
 const lock=job?'disabled':'',batch=mode===2,compare=mode===1
 const four=!onDevice||includeXlsr
 const usingXlsr=onDevice&&(compare?includeXlsr:model===0)
 const bars=Array.from({length:21},(_,i)=>`<i style="height:${5+Math.abs(Math.sin(i*4.2)*Math.sin(i*.22))*36}px"></i>`).join('')
 main.innerHTML=head('Voice analysis','Check a recording for signs of synthetic speech.')+
 `<div class="modes">${modes.map((m,i)=>`<button ${lock} aria-pressed="${mode===i}" data-mode="${i}">${icon(symbols[i])}${m}</button>`).join('')}</div>
 <div class="grid"><section><div class="row"><h2>Audio input</h2><small>${batch?files.length+' / 10 files':'1 file maximum'}</small></div>
 <input type="file" hidden id="input" accept=".wav,.mp3,.mp4,.m4a" ${batch?'multiple':''}>
 <button class="drop ${files.length?'compact':''}" id="drop" ${lock}>
 ${files.length?icon('upload')+(batch?'Add files':'Replace file'):`<span class="sound"><span>${bars}</span><b>${icon('upload')}</b><span>${bars}</span></span>
 <strong>Drop ${batch?'recordings':'a recording'} here</strong><span>or <u>browse files</u> on your device</span>
 <span class="types">${['WAV','MP3','MP4','M4A'].map(x=>'<em>'+x+'</em>').join('')}</span>`}</button>
 ${files.map((f,i)=>{const url=URL.createObjectURL(f);urls.push(url);return `<div class="file"><div class="row"><strong>${esc(f.name)}</strong><small class="file-stats">${(f.size/1048576).toFixed(2)} MiB</small><button ${lock} data-remove="${i}" aria-label="Remove ${esc(f.name)}">${icon('close')}</button></div><audio preload="metadata" controls src="${url}"></audio><small></small></div>`}).join('')}
 <button class="record-input" id="record" ${lock}>${icon('mic')} Record voice <small>60 s max</small></button>
 <div class="hint">Up to 25 MiB and 60 seconds per file. MP4 uses audio only. Compression may affect detection.</div></section>
 <section>
 <div class="target" role="group" aria-label="Processing location">
 <button data-target="device" aria-pressed="${onDevice}" ${lock}>This device</button>
 <button data-target="pc" aria-pressed="${!onDevice}" ${lock}>Model PC</button>
 </div>
 <div class="row"><h2>Detection model${compare?'s':''}</h2><small>${compare?(four?'All four':'All three'):'Choose one'}</small></div>
 <div class="models">${names.map((n,i)=>compare&&!four&&i===0?'':`<button data-model="${i}" aria-pressed="${compare||model===i}" ${compare?'disabled':lock}>${icon(['wave','net','svm','pulse'][i])}<span><strong>${n}</strong><small>${info[i]}</small></span><b>${compare||model===i?icon('check'):''}</b></button>`).join('')}</div>
 ${onDevice&&compare?`<label class="include-x"><input type="checkbox" id="includeXlsr" ${includeXlsr?'checked':''} ${lock}> Include XLS-R · 634 MB</label>`:''}
 ${onDevice?`<p class="device-hint">${usingXlsr?'XLS-R downloads about 634 MB on first use. Keep this tab open. If a transfer stops, Retry reuses verified parts saved by your browser.':'Audio stays on this device.'}</p>`:''}
 ${usingXlsr?'<p class="device-hint">Optimized 16-bit encoder. Scores can differ from the full-precision PC model. <a class="link" href="/xlsr-license.txt" target="_blank" rel="noopener">Model license</a></p>':''}
 <label class="include-x"><input type="checkbox" id="fullScan" ${fullScan?'checked':''} ${lock}> Scan full recording · Experimental</label>
 <p class="device-hint">${fullScan?'Overlapping 2-second windows, up to 60 seconds. Longer clips take more time, especially with XLS-R. '+(onDevice?'':'Each usable window is sent to your model PC. Stop takes effect after the current request.'):'Quick check uses the middle two seconds.'}</p>
 <button id="run"  class="primary" ${job||!files.length?'disabled':''}>${job?'Analyzing… <span id="timer"></span>':['Analyze audio',four?'Compare all models':'Compare three models','Analyze batch'][mode]+icon('arrow')}</button>
 ${job&&(usingXlsr||fullScan)?'<button id="stopX" class="link">Stop analysis</button>':''}
 </section></div>
 <div class="privacy">${icon('shield')} <span id="bridge"></span></div>
 <div role="alert" id="error">${esc(message)}${!job&&onDevice&&files.length&&message.includes('Tap Retry')?'<button class="action" id="retryDownload">Retry</button>':''}</div><div id="result" aria-live="polite">${job?'<div class="processing"><span class="scan"></span><span id="progressText">'+esc(progressText)+'</span></div>':report?result(report):''}</div><div id="exports"></div>
 <footer>Research prototype · Model scores are uncalibrated. <a href="#research/limitations">Read limitations</a></footer>`
 main.querySelectorAll('[data-target]').forEach(b=>b.onclick=()=>{
   if(job || onDevice===(b.dataset.target==='device'))return
   onDevice=b.dataset.target==='device'

   reset();paint()
   main.querySelector('[data-target="'+b.dataset.target+'"]').focus({preventScroll:true})
 })
 main.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{
 const next=+b.dataset.mode
 if(next===mode)return
 if(files.length>1&&next!==2){$('error').textContent='Remove extra recordings before switching to a single recording.';return}
 mode=next;reset();paint()})
 main.querySelectorAll('[data-model]').forEach(b=>b.onclick=()=>{model=+b.dataset.model;reset();paint();main.querySelector('[data-model="'+model+'"]').focus({preventScroll:true})})
 main.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{files.splice(+b.dataset.remove,1);reset();paint()})
 main.querySelectorAll('audio').forEach(a=>{
 a.onloadedmetadata=()=>{
   const detail=a.parentElement.querySelector('.file-stats')
   if(detail&&Number.isFinite(a.duration))detail.textContent=detail.textContent.split(' · ')[0]+' · '+a.duration.toFixed(1)+' s'
   if(a.duration>60)a.nextElementSibling.textContent='Over 60 seconds. Trim this recording before analysis.'}
 a.onerror=()=>a.nextElementSibling.textContent='Audio preview unavailable in this browser.'
 })
 $('fullScan').onchange=e=>{fullScan=e.target.checked;reset();paint();$('fullScan').focus({preventScroll:true})}
 if($('includeXlsr'))$('includeXlsr').onchange=e=>{includeXlsr=e.target.checked;reset();paint();$('includeXlsr').focus({preventScroll:true})}
 if($('retryDownload'))$('retryDownload').onclick=run
 if($('stopX'))$('stopX').onclick=()=>deviceAnalysis.stop()
 const drop=$('drop')
 drop.onclick=()=>$('input').click()
 $('input').onchange=e=>choose([...e.target.files])
 drop.ondragover=e=>{e.preventDefault();if(!job)drop.classList.add('drag')}
 drop.ondragleave=()=>drop.classList.remove('drag')
 drop.ondrop=e=>{e.preventDefault();drop.classList.remove('drag');choose([...e.dataTransfer.files])}
 $('run').onclick=()=>{if(!onDevice&&!online){location.hash='system';return}run()}
 updateLink()
 $('record').onclick=()=>openMic()
 if(report)reportActions(report,$('exports'))
}
function choose(list){
 if(job||activeMic||!list.length)return
 const next=mode===2?[...files,...list]:list
 if(next.length>(mode===2?10:1))message=mode===2?'Select up to 10 files.':'Use Batch for more than one recording.'
 else if(next.some(f=>!f.size||f.size>25*1048576||!/[.](wav|mp3|mp4|m4a)$/i.test(f.name)))message='Choose a nonempty WAV, MP3, MP4 or M4A file up to 25 MiB.'
 else{files=next;reset()}
 paint()
 if(message){$('error').scrollIntoView({block:'nearest'});notice(message,true)}
 else notice(list.length===1?'Recording selected.':list.length+' recordings selected.')
}
window.ondragover=window.ondrop=e=>e.preventDefault()
setInterval(()=>{if(job&&$('timer'))$('timer').textContent=Math.floor((Date.now()-job)/1000)+'s'},500)
async function run(){
 if(job||activeMic||!files.length)return
 if([...main.querySelectorAll('audio')].some(a=>Number.isFinite(a.duration)&&a.duration>60.05)){$('error').textContent='Trim recordings to 60 seconds or less.';return}
 reset();job=Date.now();$('notice').hidden=true
 const progress = text=>{progressText=text;if($('progressText'))$('progressText').textContent=text}
 progress(onDevice?'Preparing audio on this device…':'Waiting for the connected PC…')
 paint()
 const form=new FormData()
 files.forEach(f=>form.append(mode===2?'files':'file',f))
 if(mode!==1)form.append('model',ids[model])
 try{
 const data=fullScan ? await deviceAnalysis.scan(files,mode,names[model],progress,includeXlsr,onDevice?null:pcWindow) : onDevice ? await deviceAnalysis.run(files,mode,names[model],progress,includeXlsr) : await voiceLink.predict(form,mode,model,files)
 if(!(data.predictions?.length||data.results?.length))throw Error(data.error?.message||data.error||'No predictions returned. Check the recording and try again.')
 report={time:new Date().toISOString(),processing:onDevice?'browser':'pc',includeXlsr:onDevice&&(mode===1?includeXlsr:model===0),mode:modes[mode],files:files.map(f=>f.name),seconds:(Date.now()-job)/1000,data}
 log.unshift(report);log.length=Math.min(20,log.length)
 }catch(e){message=explain(e)}
 finally{
  job=null
  if(page==='analyze'){paint();$(message?'error':'result').scrollIntoView({block:'nearest'})}
  else if(page==='history'||page==='dashboard')paint()
  const review=report&&fileOutcomes(report).some(x=>['Failed','Incomplete','Unclassified'].includes(x.outcome))
  if(!message||page!=='analyze')notice(message||(review?'Report ready. Some files need review.':'Analysis report ready.'),!!message||!!review)
  health()
 }
}
async function pcWindow(samples){
 const file=new File([wavBlob([samples],16000)],'window.wav',{type:'audio/wav'})
 const form=new FormData()
 form.append('file',file)
 if(mode!==1)form.append('model',ids[model])
 const reply=await voiceLink.predict(form,mode===1?1:0,model,[file])
 if(!reply.predictions?.length)throw Error(reply.error?.message||reply.error||'No PC result for this window.')
 return reply.predictions
}
function scanResult(r){
 const time=w=>Number(w.start.toFixed(4))+'–'+Number(w.end.toFixed(4))+' s'
 const label=w=>w.quiet?'Too quiet':w.flag?'Flagged':'No flag'
 return `<section class="window-report"><div class="row"><h2>Full recording scan</h2><button class="action" id="save">Save JSON</button></div>
 <p>${sourceLabel(r)} · ${r.seconds.toFixed(1)} s elapsed · Experimental</p>
 <p>A flag means at least one model marked a window synthetic. Overlapping windows can flag the same sound. These scores cannot establish authenticity or the percentage of altered audio.</p>
 ${r.data.results.map(row=>{
 const title='<h3>'+esc(r.files[row.index])+'</h3>'
 if(!row.success)return title+'<p>'+esc(row.error)+'</p>'
 const ws=row.windows
 return title+`<strong>${row.flagged} flagged · ${row.scored} of ${ws.length} windows scored</strong>
 <div class="window-strip" aria-hidden="true">${ws.map(w=>`<i class="${w.quiet?'quiet':w.flag?'flag':''}" title="${time(w)} · ${label(w)}"></i>`).join('')}</div>
 <small>Windows in order · Orange flagged · Green no flag · Gray skipped</small>
 <p>${r.data.models.map(m=>esc(m)+' flagged '+ws.filter(w=>w.predictions.some(p=>p.Model==='V4_Multi_'+m.replace('-','')&&p.Label==='synthetic')).length).join(' · ')}</p>
 <details open><summary>Window scores</summary><div class="window-list">
 ${ws.map(w=>`<div><b>${time(w)} · ${label(w)}${w.clipping?' · Possible clipping':''}${w.end-w.start<1.99999?' · Padded':''}</b>
 ${page==='analyze'?`<button class="link" data-seek="${w.start}" data-track="${row.index}">Listen from here</button>`:''}
 ${w.predictions.map(p=>`<small>${esc(p.Model.replace('V4_Multi_',''))} · ${esc(p.Label)} · ${p.Native_Score.toFixed(4)} ${esc(p.Score_Type)}</small>`).join('')}</div>`).join('')}
 </div></details>`
 }).join('')}
 <p>Windows advance by one second, with the final window aligned to the end. Short clips are padded. Very quiet windows are skipped. Noise can still be scored. Scores are uncalibrated.</p></section>`
}
function result(r){
 if(r.data.scan)return scanResult(r)
 // IndicVoiceGuard V4.19-F2-R1. All visual and playback state belongs to this report.
 const batch=Array.isArray(r.data.results)
 const multi=!batch && (r.mode===modes[1] || r.data.predictions?.length>1)
 const list=batch?r.data.results:[{...r.data,index:0}]
 const words={human:'Genuine',machine:'Synthetic',unknown:'Unclassified',failed:'Failed',mixed:'Mixed'}
 const label=p=>String(p?.Label??'').trim().toLowerCase()
 function kind(p){
   return label(p)==='genuine'?'human':label(p)==='synthetic'?'machine':'unknown'
 }
 const name=p=>{
   const i=ids.indexOf(p?.Model)
   return i>=0?names[i]:String(p?.Model||'Unknown model').replace(/^V4_Multi_/,'')
 }
 const number=x=>typeof x==='number'||typeof x==='string'&&x.trim()!==''?Number(x):NaN
 const score=p=>{
   const v=number(p?.Native_Score)
   if(!Number.isFinite(v))return '—'
   return Math.abs(v)>0 && Math.abs(v)<.0001?v.toExponential(3):v.toFixed(4)
 }
 const type=p=>String(p?.Score_Type||'Unavailable').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase())
 const shortFile=i=>r.files[i]||'Recording '+(Number(i)+1)
 const fmt=i=>/\.(wav|mp3|m4a|mp4)$/i.exec(shortFile(i))?.[1].toUpperCase()
 const format=i=>fmt(i)==='MP4'?'MP4 · Audio track':fmt(i)||'Audio'
 const elapsed=Number.isFinite(number(r.seconds))?number(r.seconds).toFixed(1)+' s':'—'
 const stamp=new Date(r.time)
 const when=isNaN(stamp.getTime())?'':stamp.toLocaleString(undefined,{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})
 const rows=[]
 function add(x,i){
   const predictions=Array.isArray(x?.predictions)?x.predictions:[]
   const err=String(x?.error?.message||x?.error||'No prediction returned')
   if(!x||x.success===false||!predictions.length){
     rows.push({i,p:null,k:'failed',err});return
   }
   for(const p of predictions)rows.push({i,p,k:kind(p),err:''})
 }
 if(batch){
   const byIndex=new Map(list.map((x,j)=>[Number(x?.index??j),x]))
   r.files.forEach((_,i)=>add(byIndex.get(i),i))
   for(const [i,x] of byIndex)if(!(i>=0&&i<r.files.length&&Number.isInteger(i)))add(x,i)
 }else add(list[0],0)
 if(!rows.length)add(null,0)
 const first=rows[0].p
 const count=k=>rows.filter(x=>x.k===k).length
 const human=count('human'),machine=count('machine'),valid=human+machine
 const expected=expectedIds(r)
 const complete=multi?expected.every(id=>rows.some(x=>x.p?.Model===id))&&rows.length===expected.length&&valid===expected.length:false
 let tone=rows[0].k
 let verdict=tone==='human'?'Likely genuine':tone==='machine'?'Likely synthetic':tone==='failed'?'Analysis failed':'Inconclusive'
 let sub=valid?name(first)+' classified this recording as '+label(first)+' speech.':rows[0].err||'The model returned an unrecognized label.'
 if(multi){
   tone=human&&machine?'mixed':complete?rows[0].k:count('failed')===rows.length?'failed':'unknown'
   verdict=tone==='mixed'?'Models disagree':complete?(expected.length===3?'All three models agree':'All four models agree'):tone==='failed'?'Comparison failed':'Partial comparison'
   sub=complete?(expected.length===3?'All three models':'All four models')+' classified this recording as '+label(first)+' speech.':
     valid?human+' genuine and '+machine+' synthetic predictions. Review each model below.':'No recognized prediction was returned.'
 }
 if(batch){
   tone=!valid?'failed':valid<rows.length?'mixed':'batch'
   verdict=!valid?'No files classified':valid+' of '+rows.length+' files classified'
   sub=valid===rows.length?'Each label describes one recording.':'Review the file list for errors or unrecognized labels.'
 }
 const glyphs={
  download:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  print:'M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 11.5h1',
  record:'M5 2h10l4 4v16H5zM14 2v5h5M8 13v2m3-4v6m3-7v8m3-6v4',
  chip:'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3m-6 14v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
  danger:'M12 2l9 4v6q0 6-9 10-9-4-9-10V6zM12 8v5m0 3v.1',
  help:'M12 2l9 4v6q0 6-9 10-9-4-9-10V6zM9.5 9a2.5 2.5 0 1 1 3.4 2.4q-.9.5-.9 1.6M12 16v.1',
  play:'M7 4l12 8-12 8z',pause:'M8 5v14m8-14v14',
  alert:'M12 2 2 21h20zM12 9v5m0 3v.1',
  note:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.1',
  mix:'M5 5h3c5 0 4 14 9 14h4m-4-4 4 4-4 4M5 19h3q2 0 3-3m3-8q1-3 3-3h4m-4-4 4 4-4 4',
  meter:'M4 19V9m5 10V4m6 15v-7m5 7V6',
  song:'M4 15v-3a8 8 0 1 1 16 0v3m-16 0v3q0 2 2 2h2v-7H4m16 2v3q0 2-2 2h-2v-7h4'
 }
 const svg=k=>glyphs[k]?`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${glyphs[k]}"/></svg>`:icon(k)
 const crest={human:'shield',machine:'danger',mixed:'mix',unknown:'help',failed:'alert',batch:'layers'}[tone]
 const fact=(ico,key,v,tip='')=>`<div class="ir-fact"><dt>${svg(ico)}${key}</dt><dd title="${esc(tip||v)}">${esc(v)}</dd></div>`
 const badge=x=>`<span class="ir-badge ir-${x.k}">${svg(x.k==='human'?'check':x.k==='machine'?'alert':x.k==='failed'?'close':'help')}${esc(x.k==='unknown'?x.p?.Label||words.unknown:words[x.k])}</span>`
 const distribution=(batch||multi)?`<div class="ir-counts" aria-label="Classification counts">
  <div class="ir-strip" aria-hidden="true">${rows.map(x=>`<i class="ir-${x.k}"></i>`).join('')}</div>
  <div>${['human','machine','unknown','failed'].filter(k=>count(k)||k==='human'||k==='machine').map(k=>`<span class="ir-${k}"><i></i>${words[k]} <b>${count(k)}</b></span>`).join('')}</div></div>`:''
 const stats=!multi&&!batch?
   fact('chip','Detection model',name(first))+fact('pulse','Native score',score(first),first?.Native_Score)+fact('meter','Score type',type(first))+fact('clock','Analysis time',elapsed):
   fact(batch?'layers':'compare',batch?'Recordings':'Models returned',batch?r.files.length:new Set(rows.map(x=>x.p?.Model).filter(Boolean)).size)+
   fact('clock','Analysis time',elapsed)+fact('chip','Processing',sourceLabel(r))
 const listing=batch||multi?`<div class="ir-list">
  <h3>${batch?'File results':'Model results'}</h3>
  ${rows.map(x=>`<div class="ir-line">
   <div class="ir-id">${svg(batch?'record':'chip')}<div><b>${esc(batch?shortFile(x.i):name(x.p))}</b>
   <small>${esc(batch?(format(x.i)+(x.p?' · '+name(x.p):'')):info[ids.indexOf(x.p?.Model)]||'Model output')}</small></div></div>
   ${badge(x)}<div class="ir-value">${x.err?esc(x.err):`<small>${esc(type(x.p))}</small> <b title="${esc(x.p?.Native_Score)}">${score(x.p)}</b>`}</div>
   </div>`).join('')}</div>`:''
 const live=page==='analyze' && r===report && files.length===r.files.length
 const fileTag=i=>`<div class="ir-file">${svg('record')}<b>${esc(shortFile(i))}</b><span>${esc(format(i))}</span></div>`
 const inspector=live?`<div class="ir-inspector">
   <div class="ir-ihead">
   ${batch?`<label class="ir-pick">${svg('song')}<select aria-label="Inspect recording">${r.files.map((f,i)=>`<option value="${i}">${i+1} · ${esc(f)}</option>`).join('')}</select></label>`:fileTag(0)}
   <div class="ir-views"><button type="button" data-view="wave" aria-pressed="true">Waveform</button><button type="button" data-view="spec" aria-pressed="false">Spectrogram</button></div></div>
   <div class="ir-player"><button type="button" class="ir-play" disabled aria-label="Play recording">${svg('play')}</button>
    <div class="ir-plot"><canvas width="1400" height="168" aria-hidden="true"></canvas><span class="ir-pin"></span>
    <input type="range" min="0" max="1000" value="0" step="1" disabled aria-label="Seek recording">
    <span class="ir-hint">Reading audio…</span></div>
    <div class="ir-time"><b>0:00</b><small>—</small></div></div>
   <div class="ir-caption"></div>
  </div>`:!batch?fileTag(0):''
 const detail=`<details class="ir-technical"><summary>Technical details</summary>
  <div>${Array.from(new Set(rows.filter(x=>x.p).map(x=>x.p.Model))).map(id=>{
   const p=rows.find(x=>x.p&&x.p.Model===id).p
   return `<p><b>${esc(name(p))}</b> · ${esc(info[ids.indexOf(id)]||id)} · ${esc(type(p))}</p>`
  }).join('')}<p>Scores use model-specific scales. The display rounds scores to four decimal places where possible. Source data retains the original values.</p></div></details>`
 const reportHTML=`<section class="ivgr ir-${tone}" aria-label="Voice authenticity report">
  <div class="ir-top"><div class="ir-title">${svg('wave')}<div><h2>Voice authenticity report</h2><small>${r.data.scan?"Full scan · ":""}${esc(r.mode)} · ${sourceLabel(r)} · ${esc(when)}</small></div></div>
   <div class="ir-actions"><button type="button" id="save">${svg('download')} Save JSON</button><button type="button" class="ir-print" title="Use Save as PDF in the print dialog">${svg('print')} Print / PDF</button></div></div>
  <div class="ir-summary"><div class="ir-call"><div class="ir-seal">${svg(crest)}</div>
   <div><span class="ir-kicker">${batch?'Batch summary':multi?'Model agreement':'Model prediction'}</span>
    <h3>${esc(verdict)}</h3><p>${esc(sub)}</p></div></div>${distribution}</div>
  <dl class="ir-stats">${stats}</dl>
  ${inspector}${listing}
  <div class="ir-foot">${svg('note')}<span>Labels are model estimates. A native score is not a probability. ${multi?'Agreement alone cannot establish authenticity.':'Use other evidence to verify authenticity.'}</span></div>
  ${detail}${raw(r.data)}
 </section>`
 queueMicrotask(()=>{
   const card=main.querySelector?.('.ivgr')
   if(!card)return
   card.querySelector('.ir-print').onclick=()=>printReport(card)
   if(live&&card.querySelector('.ir-inspector'))setupAudio(card)
 })
 return reportHTML


 function printReport(card){
   // An isolated frame prints only the report. No changes to the application's print styles.
   const frame=document.createElement('iframe')
   frame.title='Print voice report'
   frame.style.cssText='position:fixed;left:-200vw;top:0;width:800px;height:1000px;border:none'
   card.appendChild(frame)
   const doc=frame.contentDocument
   doc.title='IndicVoiceGuard · Voice authenticity report'
   const style=doc.createElement('style')
   style.textContent=`
    @page{margin:14mm}*{box-sizing:border-box}
    body{font:10.5pt/1.42 "Segoe UI",sans-serif;color:#23291a;margin:0;overflow-wrap:anywhere}
    body:before{content:"IndicVoiceGuard";font-size:12pt;font-weight:700;color:#486128}
    h2{font-size:19pt;letter-spacing:-.6pt;margin:4pt 0 0}h3{font-size:14pt;margin:0}
    svg,button,iframe,details,input,.ir-pin,.ir-views,.ir-strip,.ir-caption:empty{display:none}
    small,.ir-kicker,.ir-caption{font-size:9pt;color:#54574c}
    .ir-summary,.ir-foot{margin:12pt 0;padding:10pt 0;border-block:1pt solid #acae9e}
    .ir-summary h3{font-size:21pt}p{margin:3pt 0}.ir-stats,.ir-line,.ir-file,.ir-player{display:flex;gap:12pt;justify-content:space-between;align-items:center}
    .ir-counts span{margin-right:14pt}.ir-fact{flex:1}dt{font-size:9pt}dd{font-weight:700;font-size:12pt;margin:0}
    .ir-inspector,.ir-list{margin-top:15pt}.ir-line{padding:8pt 0;border-top:1pt solid #dadccf;break-inside:avoid}
    .ir-id{width:44%}.ir-id small{display:block}.ir-value{width:30%;text-align:right}
    .ir-file b,.ir-id{min-width:0}.ir-file span{flex:none}.ir-plot{width:100%}
    canvas{display:block;width:100%;height:65pt;margin:7pt 0}.ir-time b{display:none}
    .ir-inspector,.ir-summary,.ir-stats,.ir-foot{break-inside:avoid}
   `
   doc.head.append(style)
   const copy=card.cloneNode(true)
   copy.querySelectorAll('iframe,button,input,details,svg').forEach(el=>el.remove())
   const select=card.querySelector('select')
   if(select)copy.querySelector('.ir-pick').textContent=select.selectedOptions[0].textContent
   const canvas=copy.querySelector('canvas')
   if(canvas){
     if(card.querySelector('.ir-hint').hidden){
       const ctx=canvas.getContext('2d')
       ctx.fillStyle='#171b12';ctx.fillRect(0,0,canvas.width,canvas.height)
       ctx.drawImage(card.querySelector('canvas'),0,0)
     }else copy.querySelector('.ir-player').remove()
   }
   doc.body.append(copy)
   frame.contentWindow.onafterprint=()=>setTimeout(()=>frame.remove(),200)
   requestAnimationFrame(()=>{if(frame.isConnected)frame.contentWindow.print()})
   setTimeout(()=>frame.remove(),120000)
 }
 function setupAudio(card){
   const q=s=>card.querySelector(s),plot=q('.ir-plot'),canvas=q('canvas'),hint=q('.ir-hint')
   const play=q('.ir-play'),seek=q('input[type=range]'),timer=q('.ir-time b'),end=q('.ir-time small')
   const views=[...card.querySelectorAll('[data-view]')],caption=q('.ir-caption'),pick=q('.ir-pick select')
   const players=[...main.querySelectorAll('.file audio')]
   const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')
   let audio,token=0,samples,rate,events,view='wave',raf
   function sync(){
     if(!card.isConnected||!audio)return
     const duration=audio.duration,ready=duration>0&&Number.isFinite(duration)&&!audio.error
     const fraction=ready?Math.max(0,Math.min(audio.currentTime/duration,1)):0
     timer.textContent=clock(audio.currentTime||0)
     end.textContent=ready?clock(duration):'—'
     seek.disabled=play.disabled=!ready
     seek.value=Math.round(fraction*1000)
     seek.setAttribute('aria-valuetext',timer.textContent+' of '+end.textContent)
     plot.style.setProperty('--cursor',fraction*100+'%')
     if(!audio.paused&&!audio.ended&&!raf)raf=requestAnimationFrame(()=>{raf=0;sync()})
   }
   function state(){
     play.innerHTML=svg(audio.paused?'play':'pause')
     play.setAttribute('aria-label',audio.paused?'Play recording':'Pause recording')
     sync()
   }
   play.onclick=async()=>{
     if(!audio)return
     if(!audio.paused){audio.pause();return}
     try{await audio.play()}catch{caption.textContent='Playback is unavailable for this format in this browser.'}
   }
   seek.oninput=()=>{if(!seek.disabled){audio.currentTime=audio.duration*seek.value/1000;sync()}}
   function draw(){
     if(!samples)return
     const ctx=canvas.getContext('2d')
     ctx.clearRect(0,0,canvas.width,canvas.height)
     if(view==='wave'){
       const peaks=wavePeaks(samples,280)
       const peak=Math.max(...peaks,.00001)
       const ink=ctx.createLinearGradient(0,0,canvas.width,0)
       ink.addColorStop(0,'#a8c86d');ink.addColorStop(.55,'#d3e88d');ink.addColorStop(1,'#e7ba74')
       ctx.fillStyle=ink
       peaks.forEach((v,i)=>{
         const h=Math.max(2,Math.sqrt(v/peak)*146)
         ctx.fillRect(i*5,84-h/2,3.4,h)
       })
       caption.textContent='Relative amplitude over time · Select a position to seek.'
     }else{
       spectrogram(ctx,samples,rate)
       caption.textContent='Frequency rises from 0 to '+(rate/2000).toFixed(1)+' kHz. Brighter areas show stronger frequencies.'
     }
     hint.hidden=true
     views.forEach(b=>{b.disabled=false;b.setAttribute('aria-pressed',String(b.dataset.view===view))})
   }
   views.forEach(b=>b.onclick=()=>{view=b.dataset.view;draw()})
   async function inspect(index){
     const current=++token
     events?.abort()
     events=new AbortController()
     if(audio&&!audio.paused)audio.pause()
     audio=players[index];samples=null
     hint.hidden=false
     hint.textContent='Reading audio…'
     caption.textContent=''
     views.forEach(b=>b.disabled=true)
     if(!audio){hint.textContent='No local recording available.';return}
     const opts={signal:events.signal}
     for(const ev of ['loadedmetadata','durationchange','play','pause','ended','error'])audio.addEventListener(ev,state,opts)
     for(const ev of ['seeked','timeupdate'])audio.addEventListener(ev,sync,opts)
     state()
     const file=files[index]
     try{
       if(!file||file.size>25*1024*1024||audio.duration>60.1)throw Error()
       const Context=window.OfflineAudioContext||window.webkitOfflineAudioContext
       const decoder=new Context(1,1,16000)
       const bytes=await file.arrayBuffer()
       if(!card.isConnected||current!==token)return
       const decoded=await decoder.decodeAudioData(bytes)
       if(!card.isConnected||current!==token)return
       if(!decoded.length||decoded.duration>61)throw Error()
       rate=decoded.sampleRate
       const mono=new Float32Array(decoded.length)
       for(let ch=0;ch<decoded.numberOfChannels;ch++){
         const x=decoded.getChannelData(ch)
         for(let j=0;j<mono.length;j++)mono[j]+=x[j]/decoded.numberOfChannels
       }
       samples=mono
       draw()
     }catch{
       if(!card.isConnected||current!==token)return
       hint.textContent='No signal preview for this file.'
       caption.textContent='The browser could not draw the audio. The model result is unchanged.'
     }
   }
   if(pick)pick.onchange=()=>inspect(+pick.value)
   inspect(0)
 }
 function wavePeaks(x,n){
   return Array.from({length:n},(_,i)=>{
     let peak=0
     for(let j=Math.floor(i*x.length/n),stop=Math.floor((i+1)*x.length/n);j<stop;j++)peak=Math.max(peak,Math.abs(x[j]))
     return peak
   })
 }
 function spectrogram(ctx,x,rate){
   // Hann-windowed 512-point FFT, sampled uniformly across the browser's decoded audio.
   const n=512,w=700,h=168
   const re=new Float32Array(n),im=new Float32Array(n)
   const win=Array.from(re,(_,j)=>.5-.5*Math.cos(2*Math.PI*j/(n-1)))
   const colors=[[21,25,17],[56,68,34],[129,147,67],[231,165,76],[255,244,183]]
   const img=ctx.createImageData(w,h)
   for(let col=0;col<w;col++){
     const start=Math.round((x.length-1)*col/(w-1))-256
     im.fill(0)
     for(let j=0;j<n;j++)re[j]=(x[start+j]||0)*win[j]
     for(let j=1,k=0;j<n;j++){
       let bit=n>>1
       for(;k&bit;bit>>=1)k^=bit
       k^=bit
       if(j<k){const a=re[k];re[k]=re[j];re[j]=a}
     }
     for(let size=2;size<=n;size*=2){
       const c=Math.cos(-2*Math.PI/size),s=Math.sin(-2*Math.PI/size)
       for(let j=0;j<n;j+=size){
         let a=1,b=0
         for(let l=j;l<j+size/2;l++){
           const z=l+size/2,t=a*re[z]-b*im[z],u=b*re[z]+a*im[z]
           re[z]=re[l]-t;im[z]=im[l]-u;re[l]+=t;im[l]+=u
           const na=a*c-b*s
           b=a*s+b*c;a=na
         }
       }
     }
     for(let row=0;row<h;row++){
       const bin=Math.round(row*(n/2)/(h-1)),idx=((h-row-1)*w+col)*4
       const db=20*Math.log10(Math.hypot(re[bin],im[bin])/128+1e-8)
       const a=Math.max(0,Math.min(3.999,(db+95)/23.75)),i=Math.floor(a)
       for(let k=0;k<3;k++)img.data[idx+k]=colors[i][k]+(colors[i+1][k]-colors[i][k])*(a-i)
       img.data[idx+3]=255
     }
   }
   const scratch=document.createElement('canvas')
   scratch.width=w;scratch.height=h;scratch.getContext('2d').putImageData(img,0,0)
   ctx.drawImage(scratch,0,0,ctx.canvas.width,ctx.canvas.height)
 }
}
function save(r){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:'application/json'}))
 a.download='IndicVoiceGuard-'+Date.now()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
// Dashboard and exports use only the current tab's report history.
let toastTimeout
function notice(text,warning=false){
 const el=$('notice')
 clearTimeout(toastTimeout)
 el.hidden=false
 el.className=warning?'problem':''
 el.textContent=text
 toastTimeout=setTimeout(()=>{el.hidden=true},4800)
}
function fileOutcomes(r){
 if(r.data.scan)return r.data.results.map(x=>({i:x.index,file:r.files[x.index],outcome:x.outcome,error:x.error||'',predictions:[],windows:x.windows}))
 const isBatch=Array.isArray(r.data.results)
 const groups=isBatch?new Map(r.data.results.map((x,i)=>[Number(x?.index??i),x])):null
 return r.files.map((file,i)=>{
  const row=isBatch?groups.get(i):r.data
  const predictions=Array.isArray(row?.predictions)?row.predictions:[]
  const labels=predictions.map(p=>String(p?.Label||'').trim().toLowerCase())
  let outcome='Unclassified'
  if(!row||row.success===false||!predictions.length)outcome='Failed'
  else if(labels.includes('genuine')&&labels.includes('synthetic'))outcome='Mixed'
  else if(r.mode===modes[1]&&(!expectedIds(r).every(id=>predictions.some(p=>p?.Model===id))||predictions.length!==expectedIds(r).length))outcome='Incomplete'
  else if(labels.every(l=>l==='genuine'))outcome='Genuine'
  else if(labels.every(l=>l==='synthetic'))outcome='Synthetic'
  return {file,i,outcome,predictions,error:row?.error?.message||row?.error||(!row?'No result returned':'')}
 })
}
function totals(reports){
 const outs=reports.flatMap(fileOutcomes)
 const genuine=outs.filter(f=>f.outcome==='Genuine').length
 const synthetic=outs.filter(f=>f.outcome==='Synthetic').length
 const review=outs.length-genuine-synthetic
 const times=reports.map(r=>r.seconds).filter(Number.isFinite)
 return {n:outs.length,genuine,synthetic,review,avg:times.length?(times.reduce((s,x)=>s+x,0)/times.length).toFixed(1)+' s':'—'}
}
function csvText(value){
 if(typeof value==='number'&&Number.isFinite(value))return String(value)
 let s=String(value??'').replace(/[\r\n\t]+/g,' ')
 if(/^[\s\u0000-\u001f]*[=+@\-＝＋－＠]/u.test(s))s="'"+s
 return '"'+s.replaceAll('"','""')+'"'
}
function exportData(reports){
 const fields=['Time UTC','Mode','File number','Filename','File outcome','Model','Label','Native score','Score type','Report seconds','Error','Processing']
 const extended=reports.some(r=>r.data.scan)
 if(extended)fields.push('Start seconds','End seconds','Quality','Scope')
 const lines=[fields]
 for(const r of reports){
  for(const entry of fileOutcomes(r)){
   for(const w of entry.windows||[{predictions:entry.predictions}]){
    for(const p of w.predictions.length?w.predictions:[{}]){
    lines.push([r.time,r.mode,entry.i+1,entry.file,entry.outcome,p?.Model,p?.Label,p?.Native_Score,p?.Score_Type,r.seconds,entry.error,sourceLabel(r),...(extended?[w.start,w.end,w.quiet?'Quiet':w.clipping?'Possible clipping':'',r.data.scan?'Full scan':'Center']:[])])
    }
   }
  }
 }
 return '\uFEFF'+lines.map(line=>line.map(csvText).join(',')).join('\r\n')+'\r\n'
}
function downloadCSV(reports){
 if(!reports.length)return
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([exportData(reports)],{type:'text/csv;charset=utf-8'}))
 a.download='IndicVoiceGuard-'+(reports.length===1?'report':'session')+'-'+Date.now()+'.csv'
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),8000)
 notice('CSV download requested.')
}
function bit(k,label,value,note){
 return `<div class="metric"><span>${icon(k)}${label}</span><strong>${esc(value)}</strong><small>${esc(note)}</small></div>`
}
function currentRun(){
 return job?`<a href="#analyze" class="busy-strip">${icon('pulse')} Running ${esc(modes[mode].toLowerCase())} analysis <b id="timer">${Math.floor((Date.now()-job)/1000)}s</b> </a>`:''
}
function recordLine(r){
 const a=fileOutcomes(r)
 const outcome=a.length>1?a.length+' files':a[0]?.outcome||'Unclassified'
 const color=outcome==='Genuine'?'good':outcome==='Synthetic'?'synth':''
 const date=new Date(r.time).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})
 return `<a class="runline" href="#history/${encodeURIComponent(r.time)}">
  ${icon(symbols[modes.indexOf(r.mode)]||'wave')}<span><b>${esc(r.files[0])}${a.length>1?' +'+(a.length-1):''}</b>
   <small>${r.data.scan?"Full scan · ":""}${esc(r.mode)} · ${sourceLabel(r)} · ${esc(date)} · ${r.seconds.toFixed(1)} s</small></span>
  <strong class="${color}">${esc(outcome)}</strong></a>`
}
function registry(){
 return ids.map((id,i)=>{
  return `<div class="engine">${icon(['wave','net','svm','pulse'][i])}<span><b>${names[i]}</b><small>${info[i]}</small></span>
   <small class="good">${i!==0?'Device':'634 MB'}</small></div>`
 }).join('')
}
function dashboard(){
 const s=totals(log)
 main.innerHTML=`<div class="home">
  <div class="welcome">${mesh}
   <div class="eyeline">${icon('shield')} IndicVoiceGuard · Voice analysis</div>
   <h1>Voice dashboard</h1>
   <p>Run all four models in your browser. Choose XLS-R when you’re ready for the larger download.</p>
   <div class="welcome-cta"><a class="launch" href="#analyze">${icon('wave')} ${job?'View analysis':'Analyze audio'} </a>
   <button id="homeRecord" ${job?'disabled':''}>${icon('mic')} Record voice</button></div>
  </div>
  ${currentRun()}
  <div class="home-title"><h2>Session overview</h2><small>${log.length} report${log.length===1?'':'s'} · Latest 20 in this tab</small></div>
  <section class="metrics">
   ${bit('layers','Files submitted',s.n,'Across retained reports')}
   ${bit('check','Genuine',s.genuine,'Model classification')}
   ${bit('pulse','Synthetic',s.synthetic,'Model classification')}
   ${bit('clock','Average time',s.avg,'Per report')}
  </section>
  ${s.review?`<p class="review-note">${s.review} file${s.review===1?' has':'s have'} window-level, mixed or incomplete results. <a href="#history">Review reports</a></p>`:''}
  <div class="home-panels">
   <section><div class="row"><h2>Recent analyses</h2><a class="sub-link" href="#history">History </a></div>
    ${log.length?log.slice(0,4).map(recordLine).join(''):`<div class="empty-home"><div class="sound-mark">${icon('wave')}</div><b>No analyses in this tab yet</b><small>Review a recorded run from all four models.</small><a href="#sample" class="sub-link">View saved comparison</a></div>`}
    <div class="shortcuts"><button data-new="1" ${job?'disabled':''}>${icon('compare')} Compare models</button>
     <button data-new="2" ${job?'disabled':''}>${icon('layers')} Batch analysis</button></div>
   </section>
   <section><div class="row"><h2>Detection models</h2><a class="sub-link" href="#system">Status </a></div>
    <div id="engines">${registry()}</div></section>
  </div>
  <footer>Research prototype · Predictions are estimates. <a href="#research/limitations">Read limitations</a></footer>
 </div>`
 main.querySelectorAll('[data-new]').forEach(b=>b.onclick=()=>{
  if(job)return
  const next=Number(b.dataset.new)
  if(next!==2&&files.length>1)notice('Remove extra files in Analyze before switching to comparison.',true)
  else if(mode!==next){mode=next;reset()}
  location.hash='analyze'
 })
 $('homeRecord').onclick=()=>openMic(true)
}
function reportActions(r,target){
 $('save').onclick=()=>save(r)
 if(r.data.scan){
   main.querySelectorAll('[data-seek]').forEach(b=>b.onclick=()=>{
     const tracks=main.querySelectorAll('audio')
     tracks.forEach(a=>a.pause())
     const a=tracks[+b.dataset.track]
     if(a){a.currentTime=+b.dataset.seek;a.play().catch(()=>notice('Use the audio preview to play this file.',true))}
   })
   target.innerHTML='<button class="save-csv">Export window CSV</button>'
   target.querySelector('button').onclick=()=>downloadCSV([r])
   return
 }
 if(r.mode===modes[2]){
   target.innerHTML=`<button type="button" class="save-csv">${icon('csv')} Export batch CSV</button>`
   target.querySelector('button').onclick=()=>downloadCSV([r])
 }
}
function historyPage(){
 const selected=log.find(r=>'#history/'+encodeURIComponent(r.time)===location.hash)
 main.innerHTML=head('Session history','The latest 20 reports stay in this tab until you reload.')+currentRun()+
 `<section><div class="row"><h2>Reports</h2><div class="hist-tools"><button id="csv" ${log.length?'':'disabled'}>${icon('csv')} Export CSV</button><button id="clear" class="link" ${log.length?'':'disabled'}>Clear history</button></div></div>
 ${log.map(recordLine).join('')||'<p>No reports yet. <a href="#analyze">Analyze a recording</a></p>'}</section>
 <div id="detail">${selected?result(selected):''}</div><div id="exports"></div>`
 $('clear').onclick=()=>{
   if(!window.confirm('Clear the reports in this tab? Your selected files stay in Analyze.'))return
   log=[];report=null
   if(location.hash==='#history')historyPage()
   else location.hash='history'
   notice('Session reports cleared.')
 }
 $('csv').onclick=()=>downloadCSV(log)
 if(selected){
  reportActions(selected,$('exports'))
  requestAnimationFrame(()=>$('detail')?.scrollIntoView({block:'start'}))
 }
}
// A silent AudioWorklet receives only microphone samples. No monitoring or uploads.
const captureModule=`class LocalRecorder extends AudioWorkletProcessor {
 constructor(){
  super()
  this.left=Math.floor(sampleRate*60)
  this.buf=new Float32Array(2048)
  this.used=0
  this.done=false
  this.port.onmessage=e=>{if(e.data==='finish')this.finish()}
 }
 send(){
  if(!this.used)return
  const data=this.buf.slice(0,this.used)
  this.port.postMessage(data,[data.buffer])
  this.used=0
 }
 finish(){
  if(this.done)return
  this.done=true
  this.send()
  this.port.postMessage('end')
 }
 process(inputs,outputs){
  if(this.done)return false
  const x=inputs[0]?.[0]
  if(x){
   for(let i=0;i<x.length&&this.left>0;i++){
    this.buf[this.used++]=x[i]
    this.left--
    if(this.used===this.buf.length)this.send()
   }
   if(!this.left)this.finish()
  }
  return !this.done
 }
}
registerProcessor('ivg-recorder',LocalRecorder)`
function wavBlob(chunks,rate){
 const n=Math.min(chunks.reduce((s,c)=>s+c.length,0),Math.floor(rate*60))
 if(!Number.isFinite(rate)||rate<8000||rate>192000||n===0)throw Error('No usable audio was captured.')
 const buffer=new ArrayBuffer(44+2*n),v=new DataView(buffer)
 function textAt(offset,s){for(let j=0;j<s.length;j++)v.setUint8(offset+j,s.charCodeAt(j))}
 textAt(0,'RIFF');v.setUint32(4,36+n*2,true);textAt(8,'WAVEfmt ');v.setUint32(16,16,true)
 v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,2*rate,true)
 v.setUint16(32,2,true);v.setUint16(34,16,true);textAt(36,'data');v.setUint32(40,n*2,true)
 let j=0
 for(const chunk of chunks){
  for(const x of chunk){
   if(j>=n)break
   const a=Math.max(-1,Math.min(1,x))
   v.setInt16(44+j++*2,Math.round(a*(a<0?32768:32767)),true)
  }
 }
 return new Blob([buffer],{type:'audio/wav'})
}
let activeMic=null
function dismissMic(){
 const rec=activeMic
 if(!rec)return
 activeMic=null
 releaseMic(rec)
 if(rec.url)URL.revokeObjectURL(rec.url)
 rec.dialog.close()
 rec.dialog.remove()
}
function releaseMic(rec){
 clearTimeout(rec.limit);clearTimeout(rec.flush)
 if(rec.node){rec.node.port.onmessage=null;rec.node.disconnect();rec.node.port.close();rec.node=null}
 if(rec.source){rec.source.disconnect();rec.source=null}
 if(rec.stream){rec.stream.getTracks().forEach(t=>t.stop());rec.stream=null}
 if(rec.ctx){rec.ctx.close().catch(()=>{});rec.ctx=null}
}
function micFailure(rec,msg){
 if(activeMic!==rec)return
 releaseMic(rec);rec.chunks=[]
 rec.dialog.querySelector('.mic-text').textContent=msg
 rec.dialog.querySelector('.mic-live').hidden=true
 rec.dialog.querySelector('.begin').hidden=false
 rec.dialog.querySelector('.finish').hidden=true
 rec.dialog.querySelector('.begin').textContent='Try again'
 rec.dialog.querySelector('.begin').focus()
}
function requestStop(rec){
 if(rec!==activeMic||rec.stopping||!rec.node)return
 rec.stopping=true
 rec.dialog.querySelector('.finish').disabled=true
 rec.node.port.postMessage('finish')
 rec.flush=setTimeout(()=>finishMic(rec),750)
}
function finishMic(rec){
 if(rec!==activeMic||rec.finished)return
 rec.finished=true
 releaseMic(rec)
 const d=rec.dialog
 try{
  const blob=wavBlob(rec.chunks,rec.rate)
  rec.chunks=[]
  rec.file=new File([blob],'Voice-'+new Date().toISOString().replace(/[:.]/g,'-')+'.wav',{type:'audio/wav'})
  rec.url=URL.createObjectURL(rec.file)
  d.querySelector('.mic-live').hidden=true
  d.querySelector('.finish').hidden=true
  d.querySelector('.mic-text').textContent='Listen before adding this WAV. Analysis starts only when you request it.'
  const audio=d.querySelector('audio')
  audio.src=rec.url;audio.hidden=false
  d.querySelector('.accept').hidden=false
  d.querySelector('.again').hidden=false
  d.querySelector('.accept').focus()
 }catch{micFailure(rec,'No usable audio was captured. Try recording again.')}
}
async function startMic(rec){
 const d=rec.dialog
 if(rec!==activeMic||rec.ctx)return
 d.querySelector('.begin').hidden=true
 const text=d.querySelector('.mic-text')
 text.textContent='Waiting for microphone access…'
 rec.finished=rec.stopping=false
 try{
  const Ctx=window.AudioContext||window.webkitAudioContext
  if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia||!Ctx||!window.AudioWorkletNode){
   micFailure(rec,'Microphone recording needs a supported browser on localhost or 127.0.0.1. You can still upload a file.')
   return
  }
  rec.ctx=new Ctx()
  if(!rec.ctx.audioWorklet)throw Error('AudioWorklet unavailable')
  await rec.ctx.resume()
  if(rec!==activeMic)return
  const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,noiseSuppression:false,autoGainControl:false,echoCancellation:false},video:false})
  if(rec!==activeMic){stream.getTracks().forEach(t=>t.stop());return}
  rec.stream=stream
  const moduleURL=URL.createObjectURL(new Blob([captureModule],{type:'text/javascript'}))
  try{await rec.ctx.audioWorklet.addModule(moduleURL)}finally{URL.revokeObjectURL(moduleURL)}
  if(rec!==activeMic)return
  rec.rate=rec.ctx.sampleRate
  rec.chunks=[];rec.samples=0
  rec.node=new AudioWorkletNode(rec.ctx,'ivg-recorder',{channelCount:1,channelCountMode:'explicit',outputChannelCount:[1]})
  const node=rec.node
  node.onprocessorerror=()=>{if(rec.node===node)micFailure(rec,'Recording stopped unexpectedly. Please try again.')}
  node.port.onmessage=ev=>{
   if(rec!==activeMic||rec.node!==node)return
   if(ev.data==='end'){finishMic(rec);return}
   const chunk=ev.data
   rec.chunks.push(chunk);rec.samples+=chunk.length
   let peak=0
   for(const x of chunk)peak=Math.max(peak,Math.abs(x))
   d.querySelector('.mic-meter i').style.transform='scaleX('+Math.min(1,Math.sqrt(peak))+')'
   const t=Math.min(60,Math.floor(rec.samples/rec.rate))
   d.querySelector('time').textContent=Math.floor(t/60)+':'+String(t%60).padStart(2,'0')+' / 1:00'
  }
  rec.source=rec.ctx.createMediaStreamSource(stream)
  rec.source.connect(node);node.connect(rec.ctx.destination)
  stream.getAudioTracks().forEach(t=>t.onended=()=>{if(rec.node===node)requestStop(rec)})
  rec.limit=setTimeout(()=>requestStop(rec),60000)
  text.textContent='Recording locally. Capture up to 60 seconds.'
  d.querySelector('.mic-live').hidden=false
  const stop=d.querySelector('.finish')
  stop.disabled=false;stop.hidden=false;stop.focus()
 }catch(e){
  micFailure(rec,e.name==='NotAllowedError'?'Microphone access was denied. Allow it in your browser or upload a file.':e.name==='NotFoundError'?'No microphone found. Connect an input device and try again.':'Microphone unavailable. Check the input device or upload an audio file.')
 }
}
function openMic(fromHome=false){
 if(job||activeMic)return
 const dest=fromHome?0:mode
 if(dest===2&&files.length>=10){notice('Remove a file before adding another recording.',true);return}
 const replace=dest!==2&&files.length>0
 const d=document.createElement('dialog')
 d.className='mic-dialog'
 d.setAttribute('aria-labelledby','mic-heading')
 d.innerHTML=`<div class="row"><h2 id="mic-heading">Record voice</h2><button class="close-mic" aria-label="Close recorder">${icon('close')}</button></div>
  <div class="mic-icon">${icon('mic')}</div>
  <p class="mic-text" role="status">Record up to 60 seconds in this browser. You can listen and discard the recording before analysis.</p>
  <div class="mic-live" hidden><time>0:00 / 1:00</time><div class="mic-meter"><i></i></div></div>
  <audio controls hidden></audio>
  <div class="mic-buttons"><button class="cancel-mic">Cancel</button><button class="again" hidden>Record again</button>
   <button class="begin" autofocus>Start recording</button><button class="finish" hidden>Stop recording</button>
   <button class="accept" hidden>${replace?'Replace selection':dest===2?'Add to batch':'Use recording'}</button></div>`
 const rec=activeMic={dialog:d,chunks:[]}
 document.body.append(d)
 d.querySelector('.begin').onclick=()=>{main.querySelectorAll('audio').forEach(a=>a.pause());startMic(rec)}
 d.querySelector('.finish').onclick=()=>requestStop(rec)
 d.querySelector('.again').onclick=()=>{dismissMic();openMic(fromHome)}
 d.querySelector('.close-mic').onclick=d.querySelector('.cancel-mic').onclick=dismissMic
 d.oncancel=e=>{e.preventDefault();dismissMic()}
 d.querySelector('.accept').onclick=()=>{
  if(!rec.file||job)return
  dismissMic()
  mode=dest
  if(fromHome){
   files=[rec.file];reset();location.hash='analyze'
  }else choose([rec.file])
  notice('Recording ready. Review it before analysis.')
 }
 d.showModal()
}
window.addEventListener('pagehide',dismissMic)
document.addEventListener('visibilitychange',()=>{
 if(document.hidden&&activeMic){
  if(activeMic.node)requestStop(activeMic)
  else if(!activeMic.file)dismissMic()
 }
})
const sections={performance:'Model performance',comparison:'Research comparison',dataset:'Dataset analysis',methodology:'Methodology',overview:'Research overview',limitations:'Scientific limitations',provenance:'Artifact provenance',ablation:'Ablation study','unseen-generators':'Unseen generators',reliability:'Model reliability',visualizations:'Visualizations'}
function fields(obj){
 return Object.entries(obj||{}).map(([k,v])=>`<div class="field"><span>${esc(k.replaceAll('_',' '))}</span><strong>${esc(typeof v==='object'?JSON.stringify(v):v)}</strong></div>`).join('')
}
// V4.19-F4 research module. Compact historical values are recorded aggregates.
const rxData={"saved":{"ablation":{"status":"unavailable","reason":"No verified aggregate research artifact supplied for this section."},"comparison":{"status":"available","data":[{"model_id":"V4_Multi_XLSR","display_name":"Multi XLS-R","role":"Primary detection","architecture":"XLSR","historical_accuracy_percent":97.17,"historical_eer_percent":3.0,"score_type":"logit","calibrated":false,"file_available":true,"historical_results_exploratory":true},{"model_id":"V4_Multi_CRNN","display_name":"Multi CRNN","role":"Balanced detection","architecture":"CRNN","historical_accuracy_percent":93.67,"historical_eer_percent":5.67,"score_type":"logit","calibrated":false,"file_available":true,"historical_results_exploratory":true},{"model_id":"V4_Multi_SVM","display_name":"Multi SVM","role":"Fast CPU detection","architecture":"SVM","historical_accuracy_percent":88.17,"historical_eer_percent":11.67,"score_type":"decision_function","calibrated":false,"file_available":true,"historical_results_exploratory":true},{"model_id":"V4_Multi_RawNet2","display_name":"Multi RawNet2","role":"Waveform detection","architecture":"RawNet2","historical_accuracy_percent":85.67,"historical_eer_percent":15.0,"score_type":"logit","calibrated":false,"file_available":true,"historical_results_exploratory":true}],"scope":"Historical exploratory results","numerical_reproduction_report":[{"Model":"V4_Multi_XLSR","Score_Failures":"0","Label_Failures":"0","Batch_Failures":"0","Metric_Failures":"0","Max_Absolute_Difference":"2.375732421455723e-06","Mean_Absolute_Difference":"4.06114735815059e-07","Passed":"True"},{"Model":"V4_Multi_CRNN","Score_Failures":"0","Label_Failures":"0","Batch_Failures":"0","Metric_Failures":"0","Max_Absolute_Difference":"8.363418579016013e-06","Mean_Absolute_Difference":"7.486345226595786e-07","Passed":"True"},{"Model":"V4_Multi_SVM","Score_Failures":"0","Label_Failures":"0","Batch_Failures":"0","Metric_Failures":"0","Max_Absolute_Difference":"9.274806596071272e-07","Mean_Absolute_Difference":"1.570769422158206e-07","Passed":"True"},{"Model":"V4_Multi_RawNet2","Score_Failures":"0","Label_Failures":"0","Batch_Failures":"0","Metric_Failures":"0","Max_Absolute_Difference":"9.325257873449289e-06","Mean_Absolute_Difference":"1.8495432613461842e-06","Passed":"True"}],"reproduction_scope":"Numerical reproduction only; not independent generalization or calibration"},"dataset":{"status":"partial","data":{"training_samples":1440,"validation_samples":600},"scope":"SVM recorded partitions only; not entire dataset"},"limitations":{"status":"available","data":["Native scores are not calibrated probabilities.","Smoke testing does not establish accuracy.","Historical results are exploratory.","# Scientific Limitations\n\n1. Historical development data has been reused for\n   model comparison and exploratory analysis.\n\n2. Historical training provenance and checkpoint-to-\n   training-manifest binding remain unresolved.\n\n3. Potential indirect speaker/reference dependencies\n   have not been fully eliminated.\n\n4. Independent generalization is not established by\n   numerical reproduction.\n\n5. Final probability calibration and threshold\n   optimization are not approved.\n\n6. Generator diversity and independent speaker\n   coverage remain limited.\n\n7. Standalone raw-audio processing must be validated\n   before claiming operational audio compatibility.\n\n8. The selected primary model is provisional.\n\n9. Application development and deployment remain\n   on hold.\n","Historical deployment-pending statements are superseded by V4.19-B-R1 live smoke testing only."]},"methodology":{"status":"partial","data":{"models":{"V4_Multi_CRNN":{"scope":"exploratory_post_MMS_extension","seed":42,"architecture":"V3 CRNN; 3 frequency-only pooling CNN blocks, 2048-to-128 projection, bidirectional LSTM 128 per direction, temporal mean, 256-to-128-to-1 head","trainable_parameters":652865,"optimizer":"AdamW","learning_rate":0.0003,"batch_size":32,"maximum_epochs":50,"normalization":"own training partition, per mel band","classification_rule":"logit >= 0","threshold_optimization":false,"model":"V4_Multi_CRNN","training_partition":"multi_train","best_epoch":14,"epochs_executed":22},"V4_Multi_RawNet2":{"scope":"exploratory_post_MMS_extension","seed":42,"architecture":"V3 compact RawNet2; 20 fixed Sinc filters of length 129, six residual blocks with filter-wise scaling, two-layer GRU 256, last step, 256-to-128-to-1 head","trainable_parameters":1152505,"optimizer":"AdamW","learning_rate":0.0003,"batch_size":32,"maximum_epochs":50,"normalization":"existing per-recording 2-second center crop and peak 0.95; no fitted scaler","classification_rule":"logit >= 0","threshold_optimization":false,"model":"V4_Multi_RawNet2","training_partition":"multi_train","best_epoch":7,"epochs_executed":15},"V4_Multi_SVM":{"model":"V4_Multi_SVM","architecture":"SVM","training_partition":"multi_train","training_samples":1440,"validation_samples":600,"seed":42,"hyperparameters":{"C":1.0,"break_ties":false,"cache_size":200,"class_weight":"balanced","coef0":0.0,"decision_function_shape":"ovr","degree":3,"gamma":"scale","kernel":"rbf","max_iter":-1,"probability":false,"random_state":42,"shrinking":true,"tol":0.001,"verbose":false},"normalization":"StandardScaler fitted only on own training partition","classification_rule":"native sklearn predict (no threshold tuning)","threshold_optimization":false},"V4_Multi_XLSR":{"model":"V4_Multi_XLSR","experiment":"multi_train","encoder_frozen":true,"encoder_parameters":315438720,"head_parameters":524801,"seed":42,"optimizer":"AdamW","learning_rate":0.0003,"batch_size":32,"maximum_epochs":50,"best_epoch":26,"epochs_executed":34,"classification_rule":"logit >= 0","normalization":"own_training_partition","threshold_optimization":false}},"registries":{"architecture_registry.json":{"V4_Multi_XLSR":{"Input_Shape":[2048],"Normalization":"embedding"},"V4_Multi_CRNN":{"Input_Shape":[128,63,1],"Normalization":"mel"},"V4_Multi_SVM":{"Input_Shape":[336],"Normalization":"native_or_none"},"V4_Multi_RawNet2":{"Input_Shape":[32000],"Normalization":"native_or_none"}},"decision_rule_registry.json":{"Label_Mapping":{"0":"genuine","1":"synthetic"},"SVM":"native predict; decision_function score","Neural":"logit >= 0","Calibrated":false},"preprocessing_registry.json":{"Sample_Rate":16000,"Segment_Samples":32000,"Canonical_PCM16":true,"Other_Formats":"Prototype adapter; validation pending"}}},"scope":"Frozen exploratory configuration; not full research methodology"},"overview":{"status":"available","data":{"project":"IndicVoiceGuard","purpose":"Multilingual audio deepfake detection research prototype"}},"performance":{"status":"available","data":[{"model_id":"V4_Multi_XLSR","display_name":"Multi XLS-R","role":"Primary detection","architecture":"XLSR","historical_accuracy_percent":97.17,"historical_eer_percent":3.0,"score_type":"logit","calibrated":false,"file_available":true,"historical_results_exploratory":true},{"model_id":"V4_Multi_CRNN","display_name":"Multi CRNN","role":"Balanced detection","architecture":"CRNN","historical_accuracy_percent":93.67,"historical_eer_percent":5.67,"score_type":"logit","calibrated":false,"file_available":true,"historical_results_exploratory":true},{"model_id":"V4_Multi_SVM","display_name":"Multi SVM","role":"Fast CPU detection","architecture":"SVM","historical_accuracy_percent":88.17,"historical_eer_percent":11.67,"score_type":"decision_function","calibrated":false,"file_available":true,"historical_results_exploratory":true},{"model_id":"V4_Multi_RawNet2","display_name":"Multi RawNet2","role":"Waveform detection","architecture":"RawNet2","historical_accuracy_percent":85.67,"historical_eer_percent":15.0,"score_type":"logit","calibrated":false,"file_available":true,"historical_results_exploratory":true}],"scope":"Historical exploratory results; not independent test results"},"provenance":{"status":"available","data":{"checkpoint":"V4.19-B-R1","archive_sha256":"8ef99e96c3553e8303b77f42601a594857b52ca653eb50e875f325d04a895779","source":"models.json in checkpoint archive"},"aggregate_artifacts":[{"artifact":"metric_comparison.csv","sha256":"0f6dde8e1ee1a13ecbdfba233c2fce7486483c674065a45ef31cc4580be8e38a","rows":816},{"artifact":"model_reproduction_summary.csv","sha256":"b4ef8f3e791ee87271c1ab4bceebdde91fa1b6ce7f4a6af61fe25d84ac6d287f","rows":4}],"review_checkpoint_sha256":"98240045731db5b764358d5a6c8ff1bb04b25853492acea218ab9408d9897932"},"reliability":{"status":"unavailable","reason":"No verified aggregate research artifact supplied for this section."},"unseen-generators":{"status":"unavailable","reason":"No verified aggregate research artifact supplied for this section."},"visualizations":{"status":"unavailable","reason":"No verified aggregate research artifact supplied for this section."}},"groups":[{"Population_ID":"HISTORICAL_DEV_600","Recordings":600,"Hindi":200,"Tamil":200,"Telugu":200,"Genuine":300,"Synthetic":300,"FreeVC24":150,"XTTS_v2":150,"Dependency_Groups":null,"Usage":["Historical performance","Compression robustness","Repeated compression robustness","Noise robustness","Inference-time feature ablation"],"Confirmatory_Independent_Population":false},{"Population_ID":"EXPLORATORY_RETAINED_531","Recordings":531,"Dependency_Groups":35,"Usage":["Exploratory probability calibration","Exploratory calibrated robustness","Exploratory statistical analysis"],"Confirmatory_Independent_Population":false}],"conditions":["all","freevc24","xtts_v2"],"languages":["overall","hindi","tamil","telugu"],"measures":["Samples","Genuine","Synthetic","Accuracy","Balanced_Accuracy","Precision","Recall","F1","ROC_AUC","Average_Precision","EER","False_Positive_Rate","False_Negative_Rate","True_Negatives","False_Positives","False_Negatives","True_Positives"],"values":[["V4_Multi_XLSR","overall","all",[600.0,300.0,300.0,0.9716666666666667,0.9716666666666667,0.9579288025889967,0.9866666666666667,0.9720853858784894,0.9972888888888889,0.9972820746945377,0.03,0.043333333333333335,0.013333333333333334,287.0,13.0,4.0,296.0]],["V4_Multi_XLSR","overall","freevc24",[450.0,300.0,150.0,0.9688888888888889,0.975,0.9197530864197531,0.9933333333333333,0.9551282051282052,0.9990888888888888,0.9983027337794372,0.013333333333333334,0.043333333333333335,0.006666666666666667,287.0,13.0,1.0,149.0]],["V4_Multi_XLSR","overall","xtts_v2",[450.0,300.0,150.0,0.9644444444444444,0.9683333333333333,0.91875,0.98,0.9483870967741935,0.9954888888888889,0.990980445852624,0.03,0.043333333333333335,0.02,287.0,13.0,3.0,147.0]],["V4_Multi_XLSR","hindi","all",[200.0,100.0,100.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,0.0,0.0,0.0,100.0,0.0,0.0,100.0]],["V4_Multi_XLSR","hindi","freevc24",[150.0,100.0,50.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,0.0,0.0,0.0,100.0,0.0,0.0,50.0]],["V4_Multi_XLSR","hindi","xtts_v2",[150.0,100.0,50.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,0.0,0.0,0.0,100.0,0.0,0.0,50.0]],["V4_Multi_XLSR","tamil","all",[200.0,100.0,100.0,0.98,0.98,0.98,0.98,0.98,0.9988999999999999,0.9989420301920302,0.02,0.02,0.02,98.0,2.0,2.0,98.0]],["V4_Multi_XLSR","tamil","freevc24",[150.0,100.0,50.0,0.98,0.98,0.9607843137254902,0.98,0.9702970297029703,0.999,0.9981818181818183,0.02,0.02,0.02,98.0,2.0,1.0,49.0]],["V4_Multi_XLSR","tamil","xtts_v2",[150.0,100.0,50.0,0.98,0.98,0.9607843137254902,0.98,0.9702970297029703,0.9987999999999999,0.9977818181818183,0.02,0.02,0.02,98.0,2.0,1.0,49.0]],["V4_Multi_XLSR","telugu","all",[200.0,100.0,100.0,0.935,0.935,0.8990825688073395,0.98,0.937799043062201,0.9875999999999999,0.9876496845960074,0.07,0.11,0.02,89.0,11.0,2.0,98.0]],["V4_Multi_XLSR","telugu","freevc24",[150.0,100.0,50.0,0.9266666666666666,0.9450000000000001,0.819672131147541,1.0,0.9009009009009009,0.998,0.9964570655848548,0.02,0.11,0.0,89.0,11.0,0.0,50.0]],["V4_Multi_XLSR","telugu","xtts_v2",[150.0,100.0,50.0,0.9133333333333333,0.925,0.8135593220338984,0.96,0.8807339449541285,0.9772,0.9548257961354719,0.08,0.11,0.04,89.0,11.0,2.0,48.0]],["V4_Multi_CRNN","overall","all",[600.0,300.0,300.0,0.9366666666666666,0.9366666666666666,0.904320987654321,0.9766666666666667,0.9391025641025641,0.9830888888888889,0.9817858633593299,0.056666666666666664,0.10333333333333333,0.023333333333333334,269.0,31.0,7.0,293.0]],["V4_Multi_CRNN","overall","freevc24",[450.0,300.0,150.0,0.9244444444444444,0.9383333333333332,0.8258426966292135,0.98,0.8963414634146342,0.9920222222222222,0.9857487729720298,0.03666666666666667,0.10333333333333333,0.02,269.0,31.0,3.0,147.0]],["V4_Multi_CRNN","overall","xtts_v2",[450.0,300.0,150.0,0.9222222222222223,0.935,0.8248587570621468,0.9733333333333334,0.8929663608562691,0.9741555555555556,0.9397750338920768,0.07333333333333333,0.10333333333333333,0.02666666666666667,269.0,31.0,4.0,146.0]],["V4_Multi_CRNN","hindi","all",[200.0,100.0,100.0,0.925,0.925,0.897196261682243,0.96,0.927536231884058,0.974,0.9729558736944474,0.09,0.11,0.04,89.0,11.0,4.0,96.0]],["V4_Multi_CRNN","hindi","freevc24",[150.0,100.0,50.0,0.9266666666666666,0.9450000000000001,0.819672131147541,1.0,0.9009009009009009,0.9974,0.9947547238857262,0.02,0.11,0.0,89.0,11.0,0.0,50.0]],["V4_Multi_CRNN","hindi","xtts_v2",[150.0,100.0,50.0,0.9,0.905,0.8070175438596491,0.92,0.8598130841121495,0.9506,0.8788648386289132,0.11,0.11,0.08,89.0,11.0,4.0,46.0]],["V4_Multi_CRNN","tamil","all",[200.0,100.0,100.0,0.93,0.9299999999999999,0.8981481481481481,0.97,0.9326923076923077,0.9795,0.977623208583027,0.06,0.11,0.03,89.0,11.0,3.0,97.0]],["V4_Multi_CRNN","tamil","freevc24",[150.0,100.0,50.0,0.9066666666666666,0.915,0.8103448275862069,0.94,0.8703703703703703,0.9805999999999999,0.9638424874980949,0.06,0.11,0.06,89.0,11.0,3.0,47.0]],["V4_Multi_CRNN","tamil","xtts_v2",[150.0,100.0,50.0,0.9266666666666666,0.9450000000000001,0.819672131147541,1.0,0.9009009009009009,0.9784,0.9518275128044711,0.06,0.11,0.0,89.0,11.0,0.0,50.0]],["V4_Multi_CRNN","telugu","all",[200.0,100.0,100.0,0.955,0.9550000000000001,0.9174311926605505,1.0,0.9569377990430622,0.9944,0.9940233437868172,0.04,0.09,0.0,91.0,9.0,0.0,100.0]],["V4_Multi_CRNN","telugu","freevc24",[150.0,100.0,50.0,0.94,0.9550000000000001,0.847457627118644,1.0,0.9174311926605505,0.9972,0.9947313823642665,0.04,0.09,0.0,91.0,9.0,0.0,50.0]],["V4_Multi_CRNN","telugu","xtts_v2",[150.0,100.0,50.0,0.94,0.9550000000000001,0.847457627118644,1.0,0.9174311926605505,0.9915999999999999,0.9809533961969681,0.04,0.09,0.0,91.0,9.0,0.0,50.0]],["V4_Multi_SVM","overall","all",[600.0,300.0,300.0,0.8816666666666667,0.8816666666666666,0.8803986710963455,0.8833333333333333,0.8818635607321131,0.9471666666666667,0.9362092485665781,0.11666666666666667,0.12,0.11666666666666667,264.0,36.0,35.0,265.0]],["V4_Multi_SVM","overall","freevc24",[450.0,300.0,150.0,0.9088888888888889,0.9233333333333333,0.8011049723756906,0.9666666666666667,0.8761329305135952,0.9695111111111111,0.9204341452814125,0.08666666666666667,0.12,0.03333333333333333,264.0,36.0,5.0,145.0]],["V4_Multi_SVM","overall","xtts_v2",[450.0,300.0,150.0,0.8533333333333334,0.8400000000000001,0.7692307692307693,0.8,0.7843137254901961,0.9248222222222222,0.8454936852574408,0.14666666666666667,0.12,0.2,264.0,36.0,30.0,120.0]],["V4_Multi_SVM","hindi","all",[200.0,100.0,100.0,0.865,0.865,0.8411214953271028,0.9,0.8695652173913043,0.9328,0.94424441557373,0.11,0.17,0.1,83.0,17.0,10.0,90.0]],["V4_Multi_SVM","hindi","freevc24",[150.0,100.0,50.0,0.8866666666666667,0.915,0.746268656716418,1.0,0.8547008547008547,0.9814,0.9619963729508691,0.07,0.17,0.0,83.0,17.0,0.0,50.0]],["V4_Multi_SVM","hindi","xtts_v2",[150.0,100.0,50.0,0.82,0.815,0.7017543859649122,0.8,0.7476635514018691,0.8842,0.8491239206595389,0.18,0.17,0.2,83.0,17.0,10.0,40.0]],["V4_Multi_SVM","tamil","all",[200.0,100.0,100.0,0.935,0.935,0.9393939393939394,0.93,0.9346733668341709,0.9834999999999999,0.9835403271712417,0.06,0.06,0.07,94.0,6.0,7.0,93.0]],["V4_Multi_SVM","tamil","freevc24",[150.0,100.0,50.0,0.96,0.97,0.8928571428571429,1.0,0.9433962264150944,0.9917999999999999,0.9840679143634454,0.06,0.06,0.0,94.0,6.0,0.0,50.0]],["V4_Multi_SVM","tamil","xtts_v2",[150.0,100.0,50.0,0.9133333333333333,0.8999999999999999,0.8775510204081632,0.86,0.8686868686868687,0.9752,0.9543628148241841,0.06,0.06,0.14,94.0,6.0,7.0,43.0]],["V4_Multi_SVM","telugu","all",[200.0,100.0,100.0,0.845,0.845,0.8631578947368421,0.82,0.841025641025641,0.9227000000000001,0.8801858352605133,0.14,0.13,0.18,87.0,13.0,18.0,82.0]],["V4_Multi_SVM","telugu","freevc24",[150.0,100.0,50.0,0.88,0.885,0.7758620689655172,0.9,0.8333333333333334,0.9382,0.8339053303047084,0.11,0.13,0.1,87.0,13.0,5.0,45.0]],["V4_Multi_SVM","telugu","xtts_v2",[150.0,100.0,50.0,0.8266666666666667,0.8049999999999999,0.74,0.74,0.74,0.9072,0.7374832280416312,0.14,0.13,0.26,87.0,13.0,13.0,37.0]],["V4_Multi_RawNet2","overall","all",[600.0,300.0,300.0,0.8566666666666667,0.8566666666666667,0.8322981366459627,0.8933333333333333,0.8617363344051447,0.9333,0.9362179807596342,0.15,0.18,0.10666666666666667,246.0,54.0,32.0,268.0]],["V4_Multi_RawNet2","overall","freevc24",[450.0,300.0,150.0,0.8755555555555555,0.9033333333333333,0.7326732673267327,0.9866666666666667,0.8409090909090909,0.983111111111111,0.9668649016628067,0.06,0.18,0.013333333333333334,246.0,54.0,2.0,148.0]],["V4_Multi_RawNet2","overall","xtts_v2",[450.0,300.0,150.0,0.8133333333333334,0.81,0.6896551724137931,0.8,0.7407407407407407,0.8834888888888889,0.788240452019632,0.18666666666666668,0.18,0.2,246.0,54.0,30.0,120.0]],["V4_Multi_RawNet2","hindi","all",[200.0,100.0,100.0,0.865,0.865,0.8288288288288288,0.92,0.8720379146919431,0.9343,0.9340524669535457,0.15,0.19,0.08,81.0,19.0,8.0,92.0]],["V4_Multi_RawNet2","hindi","freevc24",[150.0,100.0,50.0,0.8733333333333333,0.905,0.7246376811594203,1.0,0.8403361344537815,0.9878,0.9715351071457752,0.04,0.19,0.0,81.0,19.0,0.0,50.0]],["V4_Multi_RawNet2","hindi","xtts_v2",[150.0,100.0,50.0,0.82,0.825,0.6885245901639344,0.84,0.7567567567567568,0.8807999999999999,0.764623815111549,0.19,0.19,0.16,81.0,19.0,8.0,42.0]],["V4_Multi_RawNet2","tamil","all",[200.0,100.0,100.0,0.91,0.9099999999999999,0.8796296296296297,0.95,0.9134615384615384,0.9587,0.9482987042518292,0.1,0.13,0.05,87.0,13.0,5.0,95.0]],["V4_Multi_RawNet2","tamil","freevc24",[150.0,100.0,50.0,0.9,0.915,0.7868852459016393,0.96,0.8648648648648649,0.966,0.9277750175767973,0.08,0.13,0.04,87.0,13.0,2.0,48.0]],["V4_Multi_RawNet2","tamil","xtts_v2",[150.0,100.0,50.0,0.8933333333333333,0.905,0.7833333333333333,0.94,0.8545454545454545,0.9514,0.8777938169443884,0.12,0.13,0.06,87.0,13.0,3.0,47.0]],["V4_Multi_RawNet2","telugu","all",[200.0,100.0,100.0,0.795,0.795,0.7864077669902912,0.81,0.7980295566502463,0.8894,0.9185643932594421,0.2,0.22,0.19,78.0,22.0,19.0,81.0]],["V4_Multi_RawNet2","telugu","freevc24",[150.0,100.0,50.0,0.8533333333333334,0.89,0.6944444444444444,1.0,0.819672131147541,0.9992,0.998467924528302,0.02,0.22,0.0,78.0,22.0,0.0,50.0]],["V4_Multi_RawNet2","telugu","xtts_v2",[150.0,100.0,50.0,0.7266666666666667,0.7,0.5849056603773585,0.62,0.6019417475728155,0.7796,0.7177578304545512,0.3,0.22,0.38,78.0,22.0,19.0,31.0]]],"ablation":[{"Model":"V4_Multi_CRNN","Group":"baseline","Removed_Fraction":0.0,"Accuracy":0.9366666666666666,"EER":0.056666666666666664,"F1":0.9391025641025641,"ROC_AUC":0.9830888888888889,"Samples":600.0},{"Model":"V4_Multi_CRNN","Group":"mel_band_1","Removed_Fraction":0.3359375,"Accuracy":0.8116666666666666,"EER":0.16666666666666666,"F1":0.7863894139886578,"ROC_AUC":0.9215444444444445,"Samples":600.0,"Flip_Rate":0.195},{"Model":"V4_Multi_CRNN","Group":"mel_band_2","Removed_Fraction":0.3359375,"Accuracy":0.935,"EER":0.06666666666666667,"F1":0.933786078098472,"ROC_AUC":0.9842,"Samples":600.0,"Flip_Rate":0.075},{"Model":"V4_Multi_CRNN","Group":"mel_band_3","Removed_Fraction":0.328125,"Accuracy":0.625,"EER":0.16666666666666666,"F1":0.4,"ROC_AUC":0.9207777777777778,"Samples":600.0,"Flip_Rate":0.415},{"Model":"V4_Multi_CRNN","Group":"time_third_1","Removed_Fraction":0.3333333333333333,"Accuracy":0.9083333333333333,"EER":0.08,"F1":0.9036777583187391,"ROC_AUC":0.9772444444444444,"Samples":600.0,"Flip_Rate":0.09166666666666666},{"Model":"V4_Multi_CRNN","Group":"time_third_2","Removed_Fraction":0.3333333333333333,"Accuracy":0.9183333333333333,"EER":0.08,"F1":0.9162393162393162,"ROC_AUC":0.9771888888888889,"Samples":600.0,"Flip_Rate":0.06833333333333333},{"Model":"V4_Multi_CRNN","Group":"time_third_3","Removed_Fraction":0.3333333333333333,"Accuracy":0.905,"EER":0.08333333333333333,"F1":0.8991150442477877,"ROC_AUC":0.9791000000000001,"Samples":600.0,"Flip_Rate":0.09833333333333333},{"Model":"V4_Multi_RawNet2","Group":"baseline","Removed_Fraction":0.0,"Accuracy":0.8566666666666667,"EER":0.15,"F1":0.8617363344051447,"ROC_AUC":0.9333,"Samples":600.0},{"Model":"V4_Multi_RawNet2","Group":"time_quarter_1","Removed_Fraction":0.25,"Accuracy":0.7816666666666666,"EER":0.18333333333333332,"F1":0.810966810966811,"ROC_AUC":0.8915555555555555,"Samples":600.0,"Flip_Rate":0.14833333333333334},{"Model":"V4_Multi_RawNet2","Group":"time_quarter_2","Removed_Fraction":0.25,"Accuracy":0.8033333333333333,"EER":0.18,"F1":0.8289855072463768,"ROC_AUC":0.8996666666666667,"Samples":600.0,"Flip_Rate":0.13333333333333333},{"Model":"V4_Multi_RawNet2","Group":"time_quarter_3","Removed_Fraction":0.25,"Accuracy":0.81,"EER":0.19333333333333333,"F1":0.831858407079646,"ROC_AUC":0.8931111111111112,"Samples":600.0,"Flip_Rate":0.13},{"Model":"V4_Multi_RawNet2","Group":"time_quarter_4","Removed_Fraction":0.25,"Accuracy":0.79,"EER":0.18666666666666668,"F1":0.8194842406876791,"ROC_AUC":0.9034222222222222,"Samples":600.0,"Flip_Rate":0.13666666666666666},{"Model":"V4_Multi_SVM","Group":"baseline","Removed_Fraction":0.0,"Accuracy":0.8816666666666667,"EER":0.11666666666666667,"F1":0.8818635607321131,"ROC_AUC":0.9471666666666667,"Samples":600.0},{"Model":"V4_Multi_SVM","Group":"mel_all","Removed_Fraction":0.7619047619047619,"Accuracy":0.7766666666666666,"EER":0.10666666666666667,"F1":0.8154269972451791,"ROC_AUC":0.9429777777777778,"Samples":600.0,"Flip_Rate":0.235},{"Model":"V4_Multi_SVM","Group":"mel_mean","Removed_Fraction":0.38095238095238093,"Accuracy":0.86,"EER":0.14,"F1":0.8695652173913043,"ROC_AUC":0.9288666666666666,"Samples":600.0,"Flip_Rate":0.085},{"Model":"V4_Multi_SVM","Group":"mel_std","Removed_Fraction":0.38095238095238093,"Accuracy":0.8633333333333333,"EER":0.12666666666666668,"F1":0.8698412698412699,"ROC_AUC":0.9441,"Samples":600.0,"Flip_Rate":0.12166666666666667},{"Model":"V4_Multi_SVM","Group":"mfcc_all","Removed_Fraction":0.23809523809523808,"Accuracy":0.7783333333333333,"EER":0.22,"F1":0.7975646879756468,"ROC_AUC":0.8627333333333334,"Samples":600.0,"Flip_Rate":0.15333333333333332},{"Model":"V4_Multi_SVM","Group":"mfcc_mean","Removed_Fraction":0.11904761904761904,"Accuracy":0.8983333333333333,"EER":0.09666666666666666,"F1":0.8967851099830795,"ROC_AUC":0.9522666666666667,"Samples":600.0,"Flip_Rate":0.05333333333333334},{"Model":"V4_Multi_SVM","Group":"mfcc_std","Removed_Fraction":0.11904761904761904,"Accuracy":0.81,"EER":0.2,"F1":0.8240740740740741,"ROC_AUC":0.875688888888889,"Samples":600.0,"Flip_Rate":0.10166666666666667},{"Model":"V4_Multi_XLSR","Group":"baseline","Removed_Fraction":0.0,"Accuracy":0.9716666666666667,"EER":0.03,"F1":0.9720853858784894,"ROC_AUC":0.9972888888888889,"Samples":600.0},{"Model":"V4_Multi_XLSR","Group":"mean_pool","Removed_Fraction":0.5,"Accuracy":0.9233333333333333,"EER":0.06666666666666667,"F1":0.9253246753246753,"ROC_AUC":0.9827333333333332,"Samples":600.0,"Flip_Rate":0.055},{"Model":"V4_Multi_XLSR","Group":"std_pool","Removed_Fraction":0.5,"Accuracy":0.9566666666666667,"EER":0.03,"F1":0.9577922077922078,"ROC_AUC":0.996211111111111,"Samples":600.0,"Flip_Rate":0.04833333333333333}],"reliability":[{"Model":"V4_Multi_CRNN","Method":"Isotonic","Family":"Clean","Brier":0.04949233458367431,"NLL":0.2429229186353207,"ECE":0.060499100237556024,"AUROC":0.9729251156680185,"EER_Approx":0.05246472839435656},{"Model":"V4_Multi_CRNN","Method":"Isotonic","Family":"Compression","Brier":0.1303342144643496,"NLL":0.9258662106434934,"ECE":0.13267679308854347,"AUROC":0.9087642720689502,"EER_Approx":0.14251005946827616},{"Model":"V4_Multi_CRNN","Method":"Isotonic","Family":"Noise","Brier":0.29531197063048337,"NLL":3.2288994444951333,"ECE":0.2947126002970046,"AUROC":0.7204913272786123,"EER_Approx":0.308222425315588},{"Model":"V4_Multi_CRNN","Method":"Platt","Family":"Clean","Brier":0.047368416311429386,"NLL":0.17047930142772647,"ECE":0.025373845520968708,"AUROC":0.9785228765636602,"EER_Approx":0.06967927114868344},{"Model":"V4_Multi_CRNN","Method":"Platt","Family":"Compression","Brier":0.1248869032939827,"NLL":0.5277153436866628,"ECE":0.1139514573722084,"AUROC":0.9396876170166854,"EER_Approx":0.1275973737489131},{"Model":"V4_Multi_CRNN","Method":"Platt","Family":"Noise","Brier":0.29077960678461945,"NLL":1.4766037832849295,"ECE":0.2861971017372248,"AUROC":0.7984187277469965,"EER_Approx":0.271028493364559},{"Model":"V4_Multi_CRNN","Method":"Temperature","Family":"Clean","Brier":0.049527745592457956,"NLL":0.17699911508198965,"ECE":0.039821818035980595,"AUROC":0.9790940766550522,"EER_Approx":0.05277174844347976},{"Model":"V4_Multi_CRNN","Method":"Temperature","Family":"Compression","Brier":0.11642962952079111,"NLL":0.44167450669584696,"ECE":0.10540472100107798,"AUROC":0.9350973896155824,"EER_Approx":0.12379452980712477},{"Model":"V4_Multi_CRNN","Method":"Temperature","Family":"Noise","Brier":0.2597999973976168,"NLL":0.9724559404619157,"ECE":0.2531366821080979,"AUROC":0.8088221854115497,"EER_Approx":0.2531577845052455},{"Model":"V4_Multi_CRNN","Method":"Uncalibrated","Family":"Clean","Brier":0.04953167882721923,"NLL":0.17695195816468237,"ECE":0.04803489385624971,"AUROC":0.98676243788199,"EER_Approx":0.05072256811561093},{"Model":"V4_Multi_CRNN","Method":"Uncalibrated","Family":"Compression","Brier":0.12101594246222455,"NLL":0.5206030687511229,"ECE":0.11703758134248547,"AUROC":0.9526570324251252,"EER_Approx":0.11261963468580821},{"Model":"V4_Multi_CRNN","Method":"Uncalibrated","Family":"Noise","Brier":0.27759075006282813,"NLL":1.2853262047220493,"ECE":0.2768771288734394,"AUROC":0.833210287313646,"EER_Approx":0.2389418042306887},{"Model":"V4_Multi_RawNet2","Method":"Isotonic","Family":"Clean","Brier":0.10823384329797187,"NLL":0.4820291790545525,"ECE":0.03550391889227129,"AUROC":0.9203033072485293,"EER_Approx":0.15390986462557837},{"Model":"V4_Multi_RawNet2","Method":"Isotonic","Family":"Compression","Brier":0.12015167814290605,"NLL":0.5029400230645585,"ECE":0.0568064537167314,"AUROC":0.9065488883811555,"EER_Approx":0.1685167202960086},{"Model":"V4_Multi_RawNet2","Method":"Isotonic","Family":"Noise","Brier":0.24603085823387652,"NLL":1.9825886343527763,"ECE":0.22873333920641017,"AUROC":0.7942725290836047,"EER_Approx":0.25889453742312596},{"Model":"V4_Multi_RawNet2","Method":"Platt","Family":"Clean","Brier":0.10429295215352355,"NLL":0.34237790583839744,"ECE":0.023159257518699756,"AUROC":0.9259724681555949,"EER_Approx":0.1600574056091849},{"Model":"V4_Multi_RawNet2","Method":"Platt","Family":"Compression","Brier":0.11481969625015995,"NLL":0.37351709915448034,"ECE":0.04363733270085626,"AUROC":0.9130197127498207,"EER_Approx":0.1666837233360624},{"Model":"V4_Multi_RawNet2","Method":"Platt","Family":"Noise","Brier":0.24051580613691004,"NLL":0.874502028422192,"ECE":0.21878104807700685,"AUROC":0.8047128767540602,"EER_Approx":0.2608156737305078},{"Model":"V4_Multi_RawNet2","Method":"Temperature","Family":"Clean","Brier":0.10792460715815091,"NLL":0.35096255758704087,"ECE":0.05096940221227954,"AUROC":0.9273005083680812,"EER_Approx":0.14868338378934137},{"Model":"V4_Multi_RawNet2","Method":"Temperature","Family":"Compression","Brier":0.11768169318052094,"NLL":0.38210256854260644,"ECE":0.05777520999773259,"AUROC":0.9146404930091455,"EER_Approx":0.16598360655737707},{"Model":"V4_Multi_RawNet2","Method":"Temperature","Family":"Noise","Brier":0.22751994005143977,"NLL":0.7665942252746322,"ECE":0.20319927242160662,"AUROC":0.8098936615829859,"EER_Approx":0.2503877020620323},{"Model":"V4_Multi_RawNet2","Method":"Uncalibrated","Family":"Clean","Brier":0.11158981513035014,"NLL":0.37083839399494556,"ECE":0.07508823378311236,"AUROC":0.9327269092363054,"EER_Approx":0.1507325641172102},{"Model":"V4_Multi_RawNet2","Method":"Uncalibrated","Family":"Compression","Brier":0.12132523737605824,"NLL":0.4065775618177166,"ECE":0.07813559023874872,"AUROC":0.9186674536534594,"EER_Approx":0.16555084315480156},{"Model":"V4_Multi_RawNet2","Method":"Uncalibrated","Family":"Noise","Brier":0.2429339873998742,"NLL":1.0099878913547544,"ECE":0.22857812813625555,"AUROC":0.8220292835246854,"EER_Approx":0.24795914967346397},{"Model":"V4_Multi_SVM","Method":"Isotonic","Family":"Clean","Brier":0.08159552949477654,"NLL":0.3713463846347664,"ECE":0.02789852077495678,"AUROC":0.9434868909579026,"EER_Approx":0.11486833837893412},{"Model":"V4_Multi_SVM","Method":"Isotonic","Family":"Compression","Brier":0.10785828119489686,"NLL":0.45984405845732634,"ECE":0.05785844957040535,"AUROC":0.9250839346800963,"EER_Approx":0.1377076153665518},{"Model":"V4_Multi_SVM","Method":"Isotonic","Family":"Noise","Brier":0.303271896857335,"NLL":2.9606249957530886,"ECE":0.2891718062114742,"AUROC":0.7255966660954666,"EER_Approx":0.3126073380171741},{"Model":"V4_Multi_SVM","Method":"Platt","Family":"Clean","Brier":0.08171854886702694,"NLL":0.2829032695448559,"ECE":0.03687405108964863,"AUROC":0.9509767521562803,"EER_Approx":0.11138401782144286},{"Model":"V4_Multi_SVM","Method":"Platt","Family":"Compression","Brier":0.10553225292560171,"NLL":0.3497848183560291,"ECE":0.06955910284762974,"AUROC":0.9323104091696656,"EER_Approx":0.13785001872266966},{"Model":"V4_Multi_SVM","Method":"Platt","Family":"Noise","Brier":0.28913562685765437,"NLL":1.0827752780692044,"ECE":0.27420967413889663,"AUROC":0.767631518821043,"EER_Approx":0.2905830524932884},{"Model":"V4_Multi_SVM","Method":"Raw_margin","Family":"Clean","Brier":null,"NLL":null,"ECE":null,"AUROC":0.9527331924373108,"EER_Approx":0.11865967898554858},{"Model":"V4_Multi_SVM","Method":"Raw_margin","Family":"Compression","Brier":null,"NLL":null,"ECE":null,"AUROC":0.9341350761282788,"EER_Approx":0.13887460888660408},{"Model":"V4_Multi_SVM","Method":"Raw_margin","Family":"Noise","Brier":null,"NLL":null,"ECE":null,"AUROC":0.7963695474191276,"EER_Approx":0.26833695093391213},{"Model":"V4_Multi_XLSR","Method":"Isotonic","Family":"Clean","Brier":0.027022629132764788,"NLL":0.1619890627150614,"ECE":0.018676803072500917,"AUROC":0.9896255783400926,"EER_Approx":0.03965556634489059},{"Model":"V4_Multi_XLSR","Method":"Isotonic","Family":"Compression","Brier":0.03232397876791192,"NLL":0.2198133055497484,"ECE":0.02717505529705036,"AUROC":0.9850409042732114,"EER_Approx":0.04341319027944378},{"Model":"V4_Multi_XLSR","Method":"Isotonic","Family":"Noise","Brier":0.27481703726292384,"NLL":3.3517879363438126,"ECE":0.28922451085571077,"AUROC":0.7364989718398355,"EER_Approx":0.27098327335732375},{"Model":"V4_Multi_XLSR","Method":"Platt","Family":"Clean","Brier":0.02360610954308489,"NLL":0.08365394408008175,"ECE":0.016363596343476974,"AUROC":0.9955160792825726,"EER_Approx":0.02623236419717828},{"Model":"V4_Multi_XLSR","Method":"Platt","Family":"Compression","Brier":0.028956550886551278,"NLL":0.10480802623620682,"ECE":0.02153946443759796,"AUROC":0.9932431789189086,"EER_Approx":0.036006629094393984},{"Model":"V4_Multi_XLSR","Method":"Platt","Family":"Noise","Brier":0.2708457490609782,"NLL":1.8839625652041225,"ECE":0.2865805014900168,"AUROC":0.8766774242683879,"EER_Approx":0.18007654081224655},{"Model":"V4_Multi_XLSR","Method":"Temperature","Family":"Clean","Brier":0.023945866239000402,"NLL":0.09409224382664765,"ECE":0.022359190175915554,"AUROC":0.9949305991888958,"EER_Approx":0.0241831838693094},{"Model":"V4_Multi_XLSR","Method":"Temperature","Family":"Compression","Brier":0.031295587492641115,"NLL":0.12234218588936982,"ECE":0.03305668922529573,"AUROC":0.992426045454834,"EER_Approx":0.034566332197279816},{"Model":"V4_Multi_XLSR","Method":"Temperature","Family":"Noise","Brier":0.2495439688617934,"NLL":1.6310238535923522,"ECE":0.26187867565710987,"AUROC":0.8578654252584681,"EER_Approx":0.1947432931589269},{"Model":"V4_Multi_XLSR","Method":"Uncalibrated","Family":"Clean","Brier":0.022463273776353834,"NLL":0.07731512739351117,"ECE":0.019804412325143465,"AUROC":0.9974295995887359,"EER_Approx":0.02828154452504711},{"Model":"V4_Multi_XLSR","Method":"Uncalibrated","Family":"Compression","Brier":0.029567480843013288,"NLL":0.10155270907585374,"ECE":0.030262105636276675,"AUROC":0.9960206393633023,"EER_Approx":0.033251381986887776},{"Model":"V4_Multi_XLSR","Method":"Uncalibrated","Family":"Noise","Brier":0.25367097826453766,"NLL":1.821705322263756,"ECE":0.26412759186458523,"AUROC":0.8954989432798309,"EER_Approx":0.16360622417699588}],"bins":{"V4_Multi_CRNN|Isotonic":[[0,236,0.0003472667632554725,0.00847457627118644],[1,20,0.12060431984615791,0.0],[2,15,0.25183299219859584,0.4666666666666667],[3,4,0.3333333333333333,0.25],[5,8,0.5,0.25],[8,58,0.8303984507873842,0.9827586206896551],[9,190,0.9915903288455856,0.9210526315789473]],"V4_Multi_CRNN|Platt":[[0,249,0.005152635241869365,0.008032128514056224],[1,6,0.1504393133998457,0.16666666666666666],[2,7,0.24702393814630813,0.2857142857142857],[3,4,0.3320402566768168,0.0],[4,8,0.44584579098649374,0.375],[5,2,0.5267788175336606,0.5],[6,8,0.6583071528991125,1.0],[7,19,0.7486923574246583,0.7368421052631579],[8,37,0.8583372144078317,0.8918918918918919],[9,191,0.975076523402255,0.9424083769633508]],"V4_Multi_CRNN|Temperature":[[0,229,0.012550990356761582,0.0],[1,12,0.1495075769884652,0.16666666666666666],[2,7,0.2571451920744132,0.0],[3,8,0.3622409362216137,0.0],[4,2,0.44717770077830243,0.0],[5,10,0.5606391912996832,0.3],[6,4,0.6530882369043439,0.5],[7,10,0.7632585998418777,0.4],[8,30,0.8616929057996878,0.8333333333333334],[9,219,0.9715565399104787,0.9497716894977168]],"V4_Multi_CRNN|Uncalibrated":[[0,239,0.005864558938006409,0.008368200836820083],[1,8,0.14835491422872188,0.0],[2,3,0.23839177206348983,0.0],[3,6,0.3404170165331661,0.0],[4,2,0.4417619824218042,0.0],[5,7,0.5620820044598143,0.42857142857142855],[6,5,0.6516025581354927,0.2],[7,3,0.7663733969557341,0.6666666666666666],[8,14,0.8392991557891266,0.2857142857142857],[9,244,0.9870418948195825,0.9508196721311475]],"V4_Multi_RawNet2|Isotonic":[[0,144,0.025126946719410376,0.041666666666666664],[1,70,0.1326532127133933,0.11428571428571428],[2,33,0.25019062086651356,0.3939393939393939],[3,48,0.3543434534380144,0.3541666666666667],[4,16,0.41999670434246755,0.375],[5,2,0.5321839386369518,0.0],[6,17,0.642075512635361,0.7647058823529411],[7,24,0.7533654876508492,0.75],[8,55,0.8745816028489637,0.8909090909090909],[9,122,0.9802059517552808,0.9344262295081968]],"V4_Multi_RawNet2|Platt":[[0,168,0.038644563045638514,0.047619047619047616],[1,43,0.1386793932864065,0.16279069767441862],[2,33,0.2472878198668481,0.30303030303030304],[3,23,0.33341513351806207,0.2608695652173913],[4,24,0.450622709797607,0.375],[5,22,0.546820778730501,0.45454545454545453],[6,18,0.6578898366158288,0.6111111111111112],[7,22,0.7503373231864505,0.7727272727272727],[8,42,0.8531139438344801,0.8571428571428571],[9,136,0.9492926194488643,0.9558823529411765]],"V4_Multi_RawNet2|Temperature":[[0,130,0.047112326246724026,0.03076923076923077],[1,55,0.1432224887377965,0.10909090909090909],[2,29,0.24095108124532894,0.10344827586206896],[3,29,0.35657291322964435,0.27586206896551724],[4,22,0.4487516804982468,0.36363636363636365],[5,19,0.540013036120548,0.5263157894736842],[6,30,0.6510701777250778,0.3333333333333333],[7,22,0.7630807273081218,0.7272727272727273],[8,37,0.860033386442415,0.8108108108108109],[9,158,0.9586127604692473,0.9430379746835443]],"V4_Multi_RawNet2|Uncalibrated":[[0,183,0.026163665743692263,0.0546448087431694],[1,26,0.13609808917632965,0.11538461538461539],[2,20,0.24366807113176772,0.35],[3,20,0.34120215410950455,0.2],[4,16,0.448942059636655,0.3125],[5,15,0.5444607523132433,0.5333333333333333],[6,17,0.6518521792357388,0.29411764705882354],[7,19,0.7546851506933291,0.47368421052631576],[8,21,0.8610036973857754,0.6666666666666666],[9,194,0.9810257948331021,0.9226804123711341]],"V4_Multi_SVM|Isotonic":[[0,239,0.025602622016999435,0.03765690376569038],[1,3,0.1578947368421052,0.0],[3,3,0.3333333333333333,0.0],[5,52,0.543488067319499,0.5192307692307693],[6,13,0.6615384615384615,0.5384615384615384],[7,9,0.7441557254751694,0.6666666666666666],[8,79,0.8408386531305284,0.8860759493670886],[9,133,0.964864131958345,0.9398496240601504]],"V4_Multi_SVM|Platt":[[0,183,0.031528761180790975,0.0273224043715847],[1,47,0.15532159259432043,0.02127659574468085],[2,18,0.24354806154953934,0.16666666666666666],[3,18,0.3567895608428572,0.5555555555555556],[4,18,0.4505296165614811,0.5],[5,18,0.5572631329764015,0.5555555555555556],[6,18,0.6505226049006931,0.6666666666666666],[7,46,0.7518441838978959,0.8695652173913043],[8,39,0.8529998869610509,0.8461538461538461],[9,126,0.9655129399081863,0.9603174603174603]],"V4_Multi_XLSR|Isotonic":[[0,266,0.0003122759317556564,0.0037593984962406013],[1,8,0.15773809523809518,0.375],[3,7,0.3201562566897211,0.2857142857142857],[5,2,0.5233902310053578,0.5],[6,13,0.6551094128376707,0.7692307692307693],[7,1,0.7272727272727273,0.0],[8,11,0.8,0.7272727272727273],[9,223,0.9998368967355514,0.9820627802690582]],"V4_Multi_XLSR|Platt":[[0,265,0.0044144466372264615,0.0],[1,7,0.1468898430155084,0.2857142857142857],[2,5,0.25754466536175546,0.2],[3,5,0.34266514727169123,0.6],[4,5,0.4513864020029665,0.4],[5,1,0.5091117897223505,1.0],[6,2,0.6859712362576587,1.0],[7,7,0.756677321405356,0.7142857142857143],[8,7,0.8650872149568934,0.8571428571428571],[9,227,0.9922680313121877,0.9779735682819384]],"V4_Multi_XLSR|Temperature":[[0,257,0.009452883415017673,0.0],[1,8,0.13643391679042288,0.125],[2,4,0.2430658301577423,0.25],[3,5,0.35671140321817896,0.2],[4,3,0.4486054312011268,0.0],[5,6,0.5425554804591243,0.3333333333333333],[6,3,0.6394002673910232,0.6666666666666666],[7,2,0.7152931534182136,1.0],[8,9,0.8603791566961548,0.7777777777777778],[9,234,0.9937811941810012,0.9743589743589743]],"V4_Multi_XLSR|Uncalibrated":[[0,263,0.005361552005852965,0.0],[1,2,0.13455925920226997,0.0],[2,6,0.25177535435720455,0.3333333333333333],[3,3,0.36652888665808625,0.0],[4,3,0.45472390104489674,0.3333333333333333],[5,5,0.5315092090278094,0.2],[6,3,0.6427516714745946,0.6666666666666666],[7,4,0.7740006064926492,0.75],[8,5,0.8466436384169403,0.8],[9,237,0.9950435373965022,0.9746835443037974]]},"readiness":{"Metadata_Integrity":true,"Consent_Verified":false,"Reference_Eligibility_Verified":false,"Transcript_Verified":false,"Pilot_Reservation_Exclusion_Verified":false,"Novelty_Verified":false,"License_Approved":false,"Protocol_Approved":false},"decision":{"Decision":"DEFER_GENERATION_ON_CURRENT_EVIDENCE","Generation_Approved":false,"Next":"V4.16 exploratory consolidation; revisit generator pilot only with new evidence","Reason":"No pilot-specific consent, reference or transcript evidence supplied; no additional reconstruction or runtime work justified now."},"blockers":[{"Dimension":"Internal","Source":"V4.14.5.8.3","Area":"Training provenance","Classification":"Blocked","Qualification":"Zero verified training and prediction checkpoint bindings","Permitted_Claim":"Historical artifact reproduction only","Prohibited_Claim":"Verified original training lineage"},{"Dimension":"External","Source":"V4.14.5.20","Area":"Independent population","Classification":"Blocked","Qualification":"Maximum verified balanced target 79; clearance false","Permitted_Claim":"Diagnostic feasibility assessment","Prohibited_Claim":"Fresh independent generalization"},{"Dimension":"External","Source":"V4.15.3-B.1","Area":"Unseen generator","Classification":"Blocked","Qualification":"Generation approval false","Permitted_Claim":"Readiness assessment","Prohibited_Claim":"IndicF5 detection performance"},{"Dimension":"Construct","Source":"V4.15.6-C.0","Area":"Feature retraining","Classification":"Blocked","Qualification":"Retraining approval false","Permitted_Claim":"Protocol feasibility audit","Prohibited_Claim":"Retrained feature subset performance"}],"sources":[{"version":"V4.16-J","archive":"V4_16_J_ablation_evidence.zip","sha256":"eeb4850283ad38d1a36045d73dcfeeebad251725b77f11fe2f8c976a1e0a205e","files":{"ablation_metrics.csv":"ed5e580d59f1f5cb4d467b465dd01167efd3c8e82eadd8e626dfdc5bbc0c4b16","overall_sensitivity.csv":"208ed141913056856eb4f7d6aeb0c199033c60a03657ff858051d2d3c0f045ab","V4_16_J_STATUS.json":"6d845ba2668d91ac284fcadc32ad63a7234c661b34f9ad2c5a309a8133fdfcb4","limitations.json":"446e5bf30ba7dc2059f440feb023d455dbfda19302d85421c0a7b1bc1c4c7946","decision.json":"1157ebbd35cfa3aeaf44f75fd05ebc637af0055fdefa59894dfd4c32a5747c98"}},{"version":"V4.16-H","archive":"V4_16_H_calibration_evidence.zip","sha256":"a401ee02ca6fb076d272b219eae6565fa7224e9aa13b06346ef001ff2cc7ec26","files":{"overall_calibration_summary.csv":"c0c245516471cf6d5dfc5893f1d98a0c0863426efa36104522fb0558a4f213e6","reliability_bins.csv":"921df5e3fc89d524c07fea0452a17b55fa36afbe02df208719e3e1d3f3f9adc2","V4_16_H_STATUS.json":"dbadef5c8b9222f2b182a145b0a1545d85065fd5d7ef9650fcbdb5b6be2e7ed9","limitations.json":"3f20fd18b467b91460f56d16b322fbc23ee63b2c748855bf6d40e51b04b739dc","decision.json":"8a466fe069d431ff90989c54b5e38b1fd8a15cd64abd4855538ece8e1a87c48e"}},{"version":"V4.16-M","archive":"V4_16_M_validity_evidence(1).zip","sha256":"f1160371b2c358ebe0d7ac561c1fb120246e6565170c68c3da36d1c04a76dfff","files":{"population_scope_registry.json":"9ad3f21f1532fe358b984d8b0ff9b7e5762f9f832312c10941f0c9cc79ad1b67","unresolved_blockers.csv":"40a39e55ffe1c3fab5a68ddaaaca46df50945606890ad0a409a7ddb75e100112","permitted_claims.json":"4074bcd86455d6951c566870f0d43982324fd430706eaf8abf42f2e25631cc42","prohibited_claims.json":"ca0fb6c9fccd4549d7fe71f032d6cfe1ff4ab219b20083472a67192265a51e49","V4_16_M_STATUS.json":"3055484492e5cd209b85489abb8d7752ed93cc6bc8af92b9c4fdf9f8330acfbd","limitations.json":"53112c7eefe838243ff075b9af144808c2cc3dabbffd429c418e2cce781bc0e7","decision.json":"92ec490c1997453a6f6ca3080668da118934f0219af950993e74b8661d290594"}},{"version":"V4.15.3-B.1","archive":"V4_15_3_B_1_reference_eligibility_evidence.zip","sha256":"fcada15fc8bb0ff9472dd96ecfcd6b943d5629dcc8cb6fa848974c2e35b2ccfa","files":{"gate_assessment.json":"1169208e552d426a231819a8b79cd72b5363e682fb9a127c9cfc4b0f63fa73f3","V4_15_3_B_1_STATUS.json":"48b7861876bb0bdda3cf348975786b067ed0b3516bcf39fa1181c9ac0d4b1606","limitations.json":"836499db5fe83ee0305f96a714b7d8db0dafb188d922128b0ba67531bab6dfee","decision.json":"46f8c2a99d35fe4b356c644c0c8c47e47295efb9250e1893be10ba9cb0f2c505"}},{"version":"V4.19-E","archive":"V4_19_E_evidence_20261216_204438_177515.zip","sha256":"834354f9093d2c96f879ad3aac2c9c398a4a851c000a70fa44d59c9fb9646841","files":{"research_ablation.json":"16c671fa774fd16ba1efa72c6fb007291a0edf1054f4a7c4ddb50c82a53d82ba","research_comparison.json":"165535ee9d4c880574b6b5c80517a337cfbc8a993922c66c3b29aff1eecc43fb","research_dataset.json":"ad95aec32259e5b577f0e90e52b7b4844b3d35e8fab11cab52707e827d01758a","research_limitations.json":"2d5095ea76053b5789ded84f509217ef04ee3220fdd8143d2e2240bab383b85d","research_methodology.json":"c9346af6b8c4bf64557752de24bf84413fcb1b2fc4bdfd71b1bf260c3f90f6a7","research_overview.json":"5210cc7acd3414ea357a37ea5adc8de16d159f28fe116c39450fb63a1195d816","research_performance.json":"d347801ead7c0a0dcf49d1d96228b7cd367e6f605557f6bdd83152585d84cdc9","research_provenance.json":"32af69af368312661eabd2d8a9d19d377825d89d065f91d929c5fbe17d352a2d","research_reliability.json":"24e938736576e8ecdb9cdc524a900358db45a10a186bf95d59c38258fb1e5a22","research_unseen-generators.json":"ada996522f7e5c744144c6df36ac9ba8607918349f438c85c86c756ed1a6a328","research_visualizations.json":"b3938a1078a26f645394472bab22def08e459dc1985d288daaaf66c6a65e17d6","status.json":"eb93dc9d722dfdd2f14ff551885886fe7c2f317d9c5ea693ca934c540fd95a52"}}]}
const rxState={metric:'Accuracy',lang:'overall',gen:'all',id:ids[0],mask:'Accuracy',family:'Clean',method:'Platt',chart:'Accuracy'}
const rxLabels={overall:'All languages',all:'All generators',hindi:'Hindi',tamil:'Tamil',telugu:'Telugu',freevc24:'FreeVC24',xtts_v2:'XTTS v2',ROC_AUC:'ROC AUC',EER:'Equal error rate',F1:'F1 score',EER_Approx:'Approx. EER',Raw_margin:'Raw margin',ECE:'Expected calibration error',NLL:'Negative log likelihood',Brier:'Brier score',mean_pool:'Mean pooling',std_pool:'Standard deviation pooling',baseline:'Unmasked baseline',mel_all:'All mel features',mel_mean:'Mel means',mel_std:'Mel standard deviations',mfcc_all:'All MFCCs',mfcc_mean:'MFCC means',mfcc_std:'MFCC standard deviations'}
function rxName(v){
 if(ids.includes(v))return names[ids.indexOf(v)]
 return Object.hasOwn(rxLabels,v)?rxLabels[v]:String(v??'').replaceAll('_',' ').replace(/^./,s=>s.toUpperCase())
}
const rxCounts=new Set(['Samples','Genuine','Synthetic','True_Positives','True_Negatives','False_Positives','False_Negatives'])
const rxLower=new Set(['EER','False_Positive_Rate','False_Negative_Rate','False_Positives','False_Negatives'])
function rxNum(v){
 if(typeof v==='string'&&v.trim())v=Number(v)
 return Number.isFinite(v)?v:null
}
const rxPct=v=>rxNum(v)===null?'—':(100*Number(v)).toFixed(2)+'%'
const rxInt=v=>rxNum(v)===null?'—':Number(v).toLocaleString('en-IN')
const rxFixed=v=>rxNum(v)===null?'—':Number(v).toFixed(4)
function rxPick(label,key,values){
 return `<label>${esc(label)}<select data-rx="${key}">${values.map(v=>`<option value="${esc(v)}" ${rxState[key]===v?'selected':''}>${esc(rxName(v))}</option>`).join('')}</select></label>`
}
function rxChooser(){
 return rxPick('Language','lang',rxData.languages)+rxPick('Generator','gen',rxData.conditions)
}
function rxBox(title,body,sub=''){
 return `<article class="rx-card"><h3>${esc(title)}</h3>${sub?`<p>${esc(sub)}</p>`:''}${body}</article>`
}
function rxTable(cols,rows){
 return `<div class="rx-table" tabindex="0" role="region" aria-label="${esc(cols.join(', '))}"><table><thead><tr>${cols.map(c=>'<th scope="col">'+esc(c)+'</th>').join('')}</tr></thead><tbody>${rows.map(row=>'<tr>'+row.map((x,i)=>i?'<td>'+esc(x??'—')+'</td>':'<th scope="row">'+esc(x??'—')+'</th>').join('')+'</tr>').join('')}</tbody></table></div>`
}
function rxStats(pairs){
 return `<dl class="rx-stats">${pairs.map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`
}
function rxBars(rows){
 return `<div class="rx-bars">${rows.map(([label,ratio,value],i)=>`<div><span>${esc(label)}</span><b>${esc(value)}</b><div class="rx-track"><i style="width:${Math.min(100,Math.max(0,100*(rxNum(ratio)??0)))}%"></i></div></div>`).join('')}</div>`
}
const rxNote=msg=>`<p class="rx-note">${icon('shield')}<span>${esc(msg)}</span></p>`
const rxLink=(section,text)=>`<a href="#research/${section}">${esc(text)} </a>`
const rxMethods=['Accuracy','Balanced_Accuracy','F1','Precision','Recall','EER','ROC_AUC','Average_Precision','False_Positive_Rate','False_Negative_Rate']
const rxSaved=rxData.values.map(([Model,Language,Generator,values])=>({Model,Language,Generator,...Object.fromEntries(rxData.measures.map((m,i)=>[m,values[i]]))}))
function rxGroup(rows){
 const groups=new Map()
 for(const r of rows){
  if(!ids.includes(r?.Model)||!rxData.measures.includes(r.Metric)||!rxData.conditions.includes(r.Generator)||!rxData.languages.includes(r.Language))continue
  const k=[r.Model,r.Language,r.Generator].join('|')
  if(!groups.has(k))groups.set(k,{Model:r.Model,Language:r.Language,Generator:r.Generator})
  const row=groups.get(k),v=rxNum(r.Historical)
  row[r.Metric]=Object.hasOwn(row,r.Metric)||v===null||v<0||(rxCounts.has(r.Metric)?!Number.isInteger(v):v>1)?null:v
 }
 return [...groups.values()]
}
function rxRow(rows,id,lang=rxState.lang,gen=rxState.gen){
 return rows.find(r=>r.Model===id&&r.Language===lang&&r.Generator===gen)||{}
}
function rxMatrix(row){
 const keys=['True_Negatives','False_Positives','False_Negatives','True_Positives']
 const a=keys.map(k=>rxNum(row[k]))
 if(a.includes(null)||a.reduce((s,x)=>s+x,0)!==row.Samples||a[0]+a[1]!==row.Genuine||a[2]+a[3]!==row.Synthetic)
  return '<p>Complete, consistent counts are unavailable for this selection.</p>'
 return `<div class="rx-matrix"><span>Actual ↓</span><span>Genuine</span><span>Synthetic</span><span>Genuine</span><b>${a[0]}<small>TN</small></b><b>${a[1]}<small>FP</small></b><span>Synthetic</span><b>${a[2]}<small>FN</small></b><b>${a[3]}<small>TP</small></b></div>
 <p>Columns show predictions. Synthetic is the positive class. ${a[1]} genuine recordings were flagged and ${a[2]} synthetic recordings were missed.</p>`
}
function rxPerformance(rows){
 const m=rxState.metric,isCount=rxCounts.has(m),active=rxRow(rows,rxState.id)
 const selected=ids.map(id=>rxRow(rows,id))
 const chart=selected.map((row,i)=>[names[i],isCount?(row.Samples?row[m]/row.Samples:null):row[m],isCount?rxInt(row[m]):rxPct(row[m])])
 const explanation=isCount?'Bar lengths show the share of each model’s selected sample count.':rxLower.has(m)?'Lower values indicate fewer errors.':'Higher values indicate better performance on this development subset.'
 return `<div class="rx-controls">${rxPick('Metric','metric',[...rxMethods,...rxCounts])}${rxChooser()}${rxPick('Inspect model','id',ids)}</div>
 ${rxStats([['Selected model',rxName(rxState.id)],['Recordings',rxInt(active.Samples)],['Genuine',rxInt(active.Genuine)],['Synthetic',rxInt(active.Synthetic)]])}
 <div class="rx-pair">${rxBox(rxName(m)+' by model',rxBars(chart),explanation)}${rxBox(rxName(rxState.id)+' · Confusion matrix',rxMatrix(active),'Counts at the recorded decision rule.')}</div>
 ${rxState.gen!=='all'?rxNote('The generator subsets reuse genuine recordings. Combining their counts would double-count those recordings.'):''}
 ${rxBox('Metric summary',rxTable(['Model','Accuracy','EER','F1','ROC AUC','Samples'],selected.map((row,i)=>[names[i],rxPct(row.Accuracy),rxPct(row.EER),rxPct(row.F1),rxFixed(row.ROC_AUC),rxInt(row.Samples)])),'EER is the equal error rate. The CSV includes all 17 recorded measures for the selected language and generator.')}`
}
function rxVisuals(){
 const m=rxState.chart
 const grid=rxData.languages.map(lang=>`<div class="rx-heat-row"><span>${lang==='overall'?'Overall':esc(rxName(lang))}</span>${ids.map(id=>{
   const v=rxNum(rxRow(rxSaved,id,lang,rxState.gen)[m])
   const ratio=v===null?0:(rxLower.has(m)?1-v:v)
   return `<button type="button" data-matrix="${id}|${lang}" aria-pressed="${rxState.id===id&&rxState.lang===lang}" aria-label="${esc(rxName(lang)+' '+rxName(id)+' '+rxPct(v))}" style="--wash:${Math.round(5+ratio*27)}%">${rxPct(v)}</button>`
 }).join('')}</div>`).join('')
 return `<div class="rx-controls">${rxPick('Measure','chart',rxMethods)}${rxPick('Generator','gen',rxData.conditions)}</div><div class="rx-wide">
 ${rxBox('Performance by language',`<div class="rx-heat"><div class="rx-heat-row"><span></span>${names.map(n=>'<span>'+n+'</span>').join('')}</div>${grid}</div>`,
 'Choose a cell to inspect its confusion matrix. '+(rxLower.has(m)?'Lower is better.':'Higher is better.'))}
 ${rxBox(rxName(rxState.id)+' · '+rxName(rxState.lang),rxMatrix(rxRow(rxSaved,rxState.id,rxState.lang,rxState.gen)),rxName(rxState.gen))}</div>
 ${rxNote('Computed from the historical V4.19-E aggregate counts. Overall includes the three language groups. Generator subsets overlap.')}`
}
function rxDataset(d){
 const g=rxData.groups[0],s=d.data||{}
 const band=(keys,total)=>rxBars(keys.map(key=>[rxName(key),g[key]/total,rxInt(g[key])]))
 return rxStats([['Development set',g.Recordings],['Genuine',g.Genuine],['Synthetic',g.Synthetic],['Languages',3]])+
 `<div class="rx-pair">${rxBox('Language distribution',band(['Hindi','Tamil','Telugu'],g.Recordings),'Share of the 600 historical recordings.')}
 ${rxBox('Synthetic recordings',band(['FreeVC24','XTTS_v2'],g.Synthetic),'Share of the 300 synthetic recordings.')}</div>`+
 rxBox('SVM partitions',rxTable(['Partition','Recordings'],[['Training',rxInt(s.training_samples)],['Validation',rxInt(s.validation_samples)]]),'The registry only provides partition counts for the SVM. These counts do not establish the full dataset size.')+
 rxNote('The 531-recording calibration study has a different scope. Its sample count must stay separate from the development set.')
}
function rxCompare(d){
 const rows=d.numerical_reproduction_report||[]
 const totals=rows.filter(r=>String(r.Passed).toLowerCase()==='true').length
 const fmt=v=>rxNum(v)===null?'—':Number(v).toExponential(3)
 return rxBox('Numerical reproduction',rxTable(['Model','Labels failed','Scores failed','Batches failed','Metrics failed','Max. absolute difference','Check'],rows.map(r=>[rxName(r.Model),r.Label_Failures,r.Score_Failures,r.Batch_Failures,r.Metric_Failures,fmt(r.Max_Absolute_Difference),String(r.Passed).toLowerCase()==='true'?'Passed':'Review'])),totals+' of '+rows.length+' recorded comparisons passed.')+
 rxBox('Archived development performance',rxTable(['Model','Architecture','Accuracy','EER','Score'],(d.data||[]).map(r=>[rxName(r.model_id),r.architecture,rxNum(r.historical_accuracy_percent)===null?'—':r.historical_accuracy_percent+'%',rxNum(r.historical_eer_percent)===null?'—':r.historical_eer_percent+'%',rxName(r.score_type)])))+
 rxNote('Numerical agreement checks whether saved outputs can be reproduced. It does not establish generalization, calibration or independent test accuracy.')
}
function rxAblation(){
 const key=rxState.mask,group=rxData.ablation.filter(r=>r.Model===rxState.id)
 const base=group.find(r=>r.Group==='baseline')
 const diff=r=>(100*(r[key]-base[key]))
 const changes=group.filter(r=>r!==base)
 return `<div class="rx-controls">${rxPick('Model','id',ids)}${rxPick('Measure','mask',['Accuracy','F1','EER','ROC_AUC'])}</div>`+
 rxStats([['Population','DEV600'],['Baseline',rxPct(base[key])],['Masks',changes.length],['Retraining','None']])+
 `<div class="rx-pair">${rxBox(rxName(key)+' by mask',rxBars(group.map(r=>[rxName(r.Group),r[key],rxPct(r[key])])),'The study replaced selected inputs with medians during inference.')}
 ${rxBox('Change from baseline',rxTable(['Mask','Masked','Change (pp)','Labels flipped'],changes.map(r=>[rxName(r.Group),rxPct(r.Removed_Fraction),(diff(r)>0?'+':'')+diff(r).toFixed(2),rxPct(r.Flip_Rate)])),'Change equals the masked value minus the baseline in percentage points. '+(key==='EER'?'An increase in EER indicates more errors.':'A decrease means a lower score.'))}</div>`+
 rxNote('V4.16-J · Mask sizes differ and there was no size-matched random control. These results describe sensitivity to the chosen masks. They cannot establish what retraining without a feature would do.')
}
function rxReliability(){
 const entries=rxData.reliability.filter(r=>r.Model===rxState.id&&r.Family===rxState.family)
 if(!entries.some(r=>r.Method===rxState.method))rxState.method=entries[0].Method
 const bins=rxData.bins[rxState.id+'|'+rxState.method]
 let curve=''
 if(rxState.family==='Clean'&&bins?.length){
  const points=bins.map(([,n,x,y])=>`<circle cx="${32+218*x}" cy="${234-218*y}" r="${3+Math.sqrt(n)*.23}"><title>${esc(n+' samples · '+rxPct(x)+' predicted · '+rxPct(y)+' observed')}</title></circle>`).join('')
  curve=`<div class="rx-pair">${rxBox('Reliability diagram',`<svg class="rx-curve" viewBox="0 0 275 266" role="img" aria-label="Observed synthetic fraction against average predicted probability. Exact values are in the bin table."><path d="M32 16V234H250 M32 125H250 M141 16V234"/><path class="rx-ref" d="M32 234 250 16"/><text x="18" y="237">0</text><text x="10" y="21">1</text><text x="247" y="250">1</text>${points}</svg>`,'Mean probability runs left to right. The observed synthetic fraction rises vertically. The dashed line denotes perfect agreement.')}
   ${rxBox('Clean audio · '+rxName(rxState.method),rxTable(['Bin','Count','Mean probability','Observed'],bins.map(([b,n,x,y])=>[b,n,rxPct(x),rxPct(y)])),'Only populated bins are shown.')}</div>`
 }
 return `<div class="rx-controls">${rxPick('Model','id',ids)}${rxPick('Audio condition','family',['Clean','Compression','Noise'])}${rxState.family==='Clean'?rxPick('Diagram method','method',entries.map(e=>e.Method)):''}</div>`+
 rxNote('V4.16-H · The study used fixed out-of-fold predictions on 531 retained recordings in 35 provisional groups. There was potential indirect exposure for 349 recordings. Live scores remain uncalibrated.')+
 rxBox('Exploratory calibration',rxTable(['Method','ECE','Brier','NLL','ROC AUC','Approx. EER'],entries.map(r=>[rxName(r.Method),rxFixed(r.ECE),rxFixed(r.Brier),rxFixed(r.NLL),rxFixed(r.AUROC),rxPct(r.EER_Approx)])),
 'Lower expected calibration error (ECE), Brier score and negative log likelihood (NLL) are better. '+(rxState.family==='Clean'?'Select a method for the diagram.':'Values are equally weighted averages over conditions.'))+
 (rxState.id===ids[2]?'<p>Raw SVM margins have no probability metrics or calibration diagram.</p>':'')+curve
}
function rxReadiness(){
 return rxStats([['Candidate','IndicF5'],['Generation','Deferred'],['Audio generated','No'],['Performance','Unmeasured']])+
 rxBox('Reference eligibility',rxTable(['Check','Review outcome'],Object.entries(rxData.readiness).map(([k,v])=>[rxName(k),v?'Verified':'Unresolved'])),'V4.15.3-B.1 · The review lacked pilot-specific consent, reference recordings and transcripts.')+
 rxNote('The review established readiness status only. FreeVC24 and XTTS v2 are represented in the historical analysis. Their results cannot establish detection performance on an unseen generator.')
}
function rxMethodsView(d){
 const models=d.data?.models||{},reg=d.data?.registries||{}
 const prep=reg['preprocessing_registry.json']||{}
 const rec=models[rxState.id]||{}
 const shape=reg['architecture_registry.json']?.[rxState.id]?.Input_Shape
 const points=Object.entries(rec).filter(([key])=>!['architecture','model','hyperparameters'].includes(key))
 return `<div class="rx-controls">${rxPick('Inspect model','id',ids)}</div>`+
 rxStats([['Sample rate',prep.Sample_Rate?rxInt(prep.Sample_Rate)+' Hz':'—'],['Segment samples',rxInt(prep.Segment_Samples)],['Input shape',Array.isArray(shape)?shape.join(' × '):'—'],['Seed',rec.seed??'—']])+
 rxBox(rxName(rxState.id)+' · Recorded configuration',rxTable(['Setting','Value'],[...points,...Object.entries(rec.hyperparameters||{})].map(([k,v])=>[rxName(k),typeof v==='object'?JSON.stringify(v):String(v)])),rec.architecture||info[ids.indexOf(rxState.id)])+
 rxNote('Partial methodology · These settings describe the recorded exploratory configuration. Training lineage remains unresolved.')
}
function rxProvenance(d){
 return rxBox('Evidence sources',rxData.sources.map(a=>`<details><summary>${esc(a.version)} · ${a.files?Object.keys(a.files).length:0} files checked</summary>
 <p>${esc(a.archive)}</p><code>${esc(a.sha256)}</code>
 ${Object.entries(a.files).map(([k,v])=>`<p>${esc(k)}</p><code>${esc(v)}</code>`).join('')}</details>`).join(''),'Each included source was checked against its archive’s SHA-256 manifest. Digests establish file integrity only.')+
 rxBox('API checkpoint',rxTable(['Artifact','Rows','SHA-256'],(d.aggregate_artifacts||[]).map(x=>[x.artifact,x.rows,x.sha256])),d.data?.checkpoint||'Registry')
}
function rxOverview(d){
 return rxStats([['Models',4],['Development set',600],['Languages',3],['Recorded metrics',17]])+
 `<div class="rx-pair">${rxBox('Historical development',`<p>Compare four detectors across Hindi, Tamil and Telugu. Filter by generator, inspect classification errors or explore sensitivity to feature masking.</p>${rxLink('performance','Explore performance')}${rxLink('ablation','Inspect masks')}`,d.data?.purpose||'')}
 ${rxBox('Separate exploratory studies',`<p>Calibration uses 531 retained recordings. The unseen-generator study currently contains readiness checks only.</p>${rxLink('reliability','Study calibration')}${rxLink('unseen-generators','Review eligibility')}`)}</div>`+
 rxBox('Evidence index',`<div class="rx-links">${Object.keys(sections).filter(k=>k!=='overview').map(k=>rxLink(k,sections[k])).join('')}</div>`)
}
function rxLimitations(d){
 return rxBox('Interpretation limits',`<ul>${(d.data||[]).filter(v=>typeof v==='string'&&!v.startsWith('#')).map(v=>'<li>'+esc(v)+'</li>').join('')}<li>Indirect speaker and reference dependencies may remain. The primary detector choice is provisional.</li><li>Only the represented languages and generator conditions were measured.</li></ul>`)+
 rxBox('Unresolved research questions',rxTable(['Area','Recorded issue','Supported interpretation'],rxData.blockers.map(x=>[x.Area,x.Qualification,x.Permitted_Claim])),'V4.16-M · Scientific validity review')+
 rxNote('These are development results. No new training, inference or independent test access was required to prepare this dashboard.')
}
const rxOrigin={ablation:'V4.16-J · Masking study',reliability:'V4.16-H · Calibration study','unseen-generators':'V4.15.3-B.1 · Readiness review',visualizations:'V4.19-E · Derived from metric counts'}
function rxBody(s,d,rows){
 switch(s){
  case 'performance':return rxPerformance(rows)
  case 'visualizations':return rxVisuals()
  case 'ablation':return rxAblation()
  case 'reliability':return rxReliability()
  case 'unseen-generators':return rxReadiness()
  case 'comparison':return rxCompare(d)
  case 'dataset':return rxDataset(d)
  case 'methodology':return rxMethodsView(d)
  case 'overview':return rxOverview(d)
  case 'provenance':return rxProvenance(d)
  case 'limitations':return rxLimitations(d)
 }
}
function rxSheet(s,rows,origin){
 const k=rxState.id
 let data=[],study=''
 if(s==='performance'||s==='visualizations'){
  study='Historical development'
  data=rows.filter(r=>r.Generator===rxState.gen&&(s==='visualizations'||r.Language===rxState.lang))
 }else if(s==='ablation'){
  study='DEV600 exploratory median masks'
  data=rxData.ablation.filter(r=>r.Model===k)
 }else if(s==='reliability'){
  study='Retained 531 exploratory OOF'
  data=rxData.reliability.filter(r=>r.Model===k&&r.Family===rxState.family)
 }
 if(!data.length)return ''
 const keys=[...new Set(data.flatMap(row=>Object.keys(row)))]
 const records=[['Source','Population',...keys],...data.map(row=>[origin,study,...keys.map(key=>row[key])])]
 return '\uFEFF'+records.map(row=>row.map(csvText).join(',')).join('\r\n')+'\r\n'
}
function rxMount(s,live,local=false){
 const saved=rxData.saved[s],archived=!!rxOrigin[s],current=live&&['available','partial'].includes(live.status)
 const onlineRows=s==='performance'&&current&&Array.isArray(live.aggregate_metric_report)?rxGroup(live.aggregate_metric_report):[]
 const useApi=!archived&&current&&(s!=='performance'||onlineRows.length>0)
 const d=useApi?live:saved
 const rows=useApi&&s==='performance'?onlineRows:rxSaved
 let source=rxOrigin[s]|| (useApi?'Research API':'V4.19-E archive')
 if(['dataset','limitations','provenance','overview'].includes(s))source+=' + V4.16-M'
 const suffix=local?'Saved snapshot':live?.status==='unavailable'?'No study supplied by API':live?'API record '+String(live.status||'unknown'):'API unreachable'
 const scope=s==='reliability'?'Exploratory · 531 recordings':s==='unseen-generators'?'Readiness only':s==='ablation'||s==='visualizations'||s==='performance'?'Historical · DEV600':'Research evidence'
 const dataForView={ablation:rxData.ablation,reliability:{metrics:rxData.reliability,bins:rxData.bins},'unseen-generators':{review:rxData.readiness,decision:rxData.decision},visualizations:rxSaved,dataset:rxData.groups,limitations:rxData.blockers,provenance:rxData.sources}
 const extra=dataForView[s]||(s==='performance'&&!useApi?rxSaved:undefined)
 const sourceView={display_source:source,section:s,api:live||null,archive:useApi?undefined:saved,supplement:extra}
 const mainTopics=['performance','visualizations','ablation','reliability','comparison']
 const menu=Object.keys(sections).map(k=>`<option value="${k}" ${k===s?'selected':''}>${esc(sections[k])}</option>`).join('')
 main.innerHTML=`<div class="rx">
  <div class="rx-mast"><div><span>${icon('layers')} Research</span><h1>${esc(sections[s])}</h1>
   <p>Exploratory evidence · Independent performance remains unverified.</p></div>
   <label>All sections<select id="topic">${menu}</select></label>
  </div>
  <div class="rx-nav">${mainTopics.map(k=>`<a href="#research/${k}" ${k===s?'aria-current="page"':''}>${esc(({performance:'Performance',visualizations:'Languages',ablation:'Ablation',reliability:'Reliability',comparison:'Reproduction'})[k])}</a>`).join('')}</div>
  <div class="rx-source"><div><strong>${esc(scope)}</strong><small>${esc(source)} · ${esc(suffix)}</small></div>
   ${!local&&!live?'<button id="rxRetry">Retry API</button>':''}
   ${['performance','visualizations','ablation','reliability'].includes(s)?`<button id="rxExport">${icon('csv')} Export CSV</button>`:''}</div>
  <div id="rxPanel"></div>
  <details class="rx-data"><summary>Source data and status</summary><pre>${esc(JSON.stringify(sourceView,null,2))}</pre></details>
  <div class="rx-tail">${rxLink('overview','Research overview')}${rxLink('provenance','Evidence sources')}${rxLink('limitations','Limitations')}</div>
 </div>`
 $('topic').onchange=e=>{location.hash='research/'+e.target.value}
 if($('rxRetry'))$('rxRetry').onclick=()=>paint()
 const panel=$('rxPanel')
 function refresh(){
  panel.innerHTML=rxBody(s,d,rows)
  panel.querySelectorAll('[data-rx]').forEach(select=>select.onchange=()=>{
   const k=select.dataset.rx
   rxState[k]=select.value
   refresh()
   panel.querySelector('[data-rx="'+k+'"]')?.focus({preventScroll:true})
  })
  panel.querySelectorAll('[data-matrix]').forEach(b=>b.onclick=()=>{
   const [selected,language]=b.dataset.matrix.split('|')
   rxState.id=selected;rxState.lang=language
   refresh()
   panel.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true})
  })
 }
 refresh()
 if($('rxExport'))$('rxExport').onclick=()=>{
  const content=rxSheet(s,rows,source)
  if(!content){notice('No rows to export for these filters.',true);return}
  const file=document.createElement('a')
  file.download='IndicVoiceGuard-research-'+s+'.csv'
  file.href=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}))
  file.click();setTimeout(()=>URL.revokeObjectURL(file.href),7000)
 }
}
function research(){
 const part=location.hash.split('/')[1],s=Object.hasOwn(sections,part)?part:'performance'
 rxMount(s,null,true)
}
function route(){
 dismissMic()
 const target=location.hash.slice(1).split('/')[0]
 page=['analyze','history','research','system','sample'].includes(target)?target:'dashboard'
 document.querySelectorAll('header a').forEach(a=>{
  const current=a.hash==='#'+page
  a.classList.toggle('active',current)
  if(current)a.setAttribute('aria-current','page')
  else a.removeAttribute('aria-current')
 })
 document.title=({dashboard:'Dashboard',analyze:'Analyze',history:'History',research:'Research',system:'Model connection',sample:'Saved comparison'})[page]+' · IndicVoiceGuard'
 paint();window.scrollTo(0,0)
}
window.onhashchange=route
route();health();setInterval(()=>{if(!document.hidden&&!voiceLink.active)health()},25000)
window.addEventListener('focus',health)