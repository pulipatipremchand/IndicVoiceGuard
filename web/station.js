'use strict'
async function health(){
 if(checking)return
 checking=true
 const previous=online
 try{online=!!(await voiceLink.status()).online}
 catch{online=false}
 checking=false
 $('status').textContent=online?(voiceLink.busy?'Busy':'Connected'):'On device'
 $('status').className=online?'ok':'link'
 if(page==='system'&&(!$('pairCode')||!$('pairCode').value&&document.activeElement!==$('pairCode'))&&(previous!==online||!$('station')||voiceLink.active))showSystem()
 if($('engines'))$('engines').innerHTML=registry()
 if(page==='analyze'&&!job&&previous!==online)updateLink()
}
function explain(e){return e.name==='TimeoutError'||e instanceof TypeError?'Connection interrupted. Check your model PC and internet connection.':e.message}
function updateLink(){
 const el=$('bridge')
 if(!el)return
 if(onDevice){
   el.textContent='No sign-in needed. Your browser downloads the selected models and analyzes '+(fullScan?'the full recording':'the middle two seconds')+' locally. Decoding can affect scores.'
   return
 }
 el.textContent=online?(voiceLink.active?'This computer will process your recording locally.':'Your browser encrypts audio before sending it to your connected PC through the private relay.'):'Connect your PC to run the four detection models. You can select a file or record here first.'
 const button=$('run')
 if(!job&&button){
  button.disabled=online&&!files.length
  button.innerHTML=online?['Analyze audio','Compare all models','Analyze batch'][mode]+icon('wave'):'Connect model PC'
 }
}
function showSystem(){
 const here=voiceLink.active
 const ready=`<p>Choose Model PC under Analyze to use all four models.</p><p>${voiceLink.localOnly?'This connection works in this tab only. Keep the connector window open on this PC.':here?'Keep this tab and the connector open. Only devices signed in to the same account can use the remote relay.':'This device can send recordings to your computer for analysis. Keep the connector and its browser tab open there.'}</p>
   <div class="shortcuts"><a href="#analyze" class="action">Analyze audio</a>${here?`<button id="unlink" ${voiceLink.busy||job?'disabled':''}>Disconnect</button>`:''}</div>`
 const setup=`<p>Use the Windows computer with IndicVoiceGuard installed on drive E.</p>
   <ol class="instructions"><li>Download and extract the Windows connector.</li>
   <li>Run <b>Connect_PC.cmd</b> and wait for the file checks.</li>
   <li>In the site tab on that PC, enter the code from the console. Allow local network access if prompted.</li></ol>
   <a class="action download" href="/IndicVoiceGuard_Connect.zip" download>${icon('layers')} Download connector</a>
   <form id="pair"><label for="pairCode">Private connection code</label>
    <div class="pairInput"><input id="pairCode" type="password" autocomplete="off" maxlength="28" placeholder="20 characters" required><button class="action">Connect this PC</button></div>
    <p id="pairError" role="alert">${esc(voiceLink.warning)}</p></form>
    <p>Keep this tab and the connector open. The pairing code stays on this PC.</p>`
 main.innerHTML=head('Model connection','All four models work in compatible browsers. Connect your Windows PC for the original full-precision XLS-R model.')+`
 <div class="station" id="station"><section>
   <div class="row"><h2>${here?'This PC is connected':online?'Your PC is connected':'Connect your model PC'}</h2>
     <button id="refresh" class="link">Refresh</button></div>
   ${here||online?ready:setup}</section>
  <section><h2>Detection models</h2><div id="engines">${registry()}</div>
    <p class="relayNote">Local pairing works without a ChatGPT account. Optional remote access uses an encrypted relay and requires the same account on both devices. Only analyze recordings you have permission to use.</p>
    ${online?'':'<a href="/signin-with-chatgpt?return_to=%2F%23system" target="_top" class="sub-link">Sign in for remote PC access</a>'}
    <a href="#sample" class="sub-link">View a saved comparison</a>
  </section></div>`
 $('refresh').onclick=async()=>{await health();if(page==='system')showSystem()}
 if($('unlink'))$('unlink').onclick=()=>voiceLink.disconnect()
 if($('pair'))$('pair').onsubmit=async event=>{
   event.preventDefault()
   const b=event.target.querySelector('button')
   b.disabled=true;b.textContent='Connecting…'
   try{
    await voiceLink.connect($('pairCode').value)
    if(page==='system')showSystem()
    if(!job){onDevice=false;reset()}
    notice('Model PC connected.')
   }catch(e){if($('pairError'))$('pairError').textContent=e.message}
   finally{b.disabled=false;b.textContent='Connect this PC'}
 }
}
function showSample(){
 const r=sampleComparison
 main.innerHTML=`<div class="sample-note">${icon('clock')}<div><b>Saved comparison · 16 Dec 2026</b><p>Archived output from the 18.175-second reference recording. This report is separate from your current session.</p></div><a href="#analyze" class="action">New analysis</a></div>
 <div id="detail">${result(r)}</div><div id="exports"></div>`
 reportActions(r,$('exports'))
}


const sampleComparison={"time": "2026-12-16T20:46:02+05:30", "mode": "Compare models", "seconds": 13.089709999971092, "files": ["Reference recording.wav"], "data": {"success": true, "predictions": [{"Model": "V4_Multi_XLSR", "Native_Score": -5.827922344207764, "Experimental_Label": 0, "Score_Type": "logit", "Calibrated": false, "Label": "genuine"}, {"Model": "V4_Multi_CRNN", "Native_Score": -9.877617835998535, "Experimental_Label": 0, "Score_Type": "logit", "Calibrated": false, "Label": "genuine"}, {"Model": "V4_Multi_SVM", "Native_Score": -1.497840755691783, "Experimental_Label": 0, "Score_Type": "decision_function", "Calibrated": false, "Label": "genuine"}, {"Model": "V4_Multi_RawNet2", "Native_Score": -5.474922180175781, "Experimental_Label": 0, "Score_Type": "logit", "Calibrated": false, "Label": "genuine"}], "calibrated": false}, "source": "Archived V4.19-E comparison"}
