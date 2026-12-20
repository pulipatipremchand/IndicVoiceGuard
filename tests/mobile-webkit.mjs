// Run against the public build in a clean browser without accounts or private files.
// The iPhone preset emulates viewport and input. This is Linux WebKit, not iOS.
import assert from 'node:assert/strict'
import {webkit,devices} from 'playwright'
const origin='https://indicvoiceguard.humbledingo33.chatgpt.site'
const wav=Buffer.alloc(44+64000)
wav.write('RIFF',0)
wav.writeUInt32LE(wav.length-8,4)
wav.write('WAVEfmt ',8)
wav.writeUInt32LE(16,16)
wav.writeUInt16LE(1,20)
wav.writeUInt16LE(1,22)
wav.writeUInt32LE(16000,24)
wav.writeUInt32LE(32000,28)
wav.writeUInt16LE(2,32)
wav.writeUInt16LE(16,34)
wav.write('data',36)
wav.writeUInt32LE(64000,40)
for(let i=0;i<32000;i++)wav.writeInt16LE(i*647%12345-6172,44+2*i)
const browser=await webkit.launch()
let timer
try{
  const context=await browser.newContext(devices['iPhone 13'])
  const page=await context.newPage()
  // Distinguish site startup requests from model loading and analysis.
  // Never print headers, body content, cookies or URL query parameters.
  let phase='startup'
  const writes=[]
  context.on('request',r=>{
    if(['GET','HEAD'].includes(r.method()))return
    const url=new URL(r.url())
    const bytes=r.postDataBuffer()
    const meta={phase,method:r.method(),host:url.hostname,
      path:url.pathname.replace(/[0-9a-z_-]{24,}/ig,'...').slice(0,90),
      type:(r.headers()['content-type']||'').split(';')[0],size:bytes?.length||0}
    console.log('Request metadata',JSON.stringify(meta))
    writes.push({...meta,containsFixture:!!bytes&&(bytes.includes(wav.subarray(44,172))||bytes.includes('generated.wav'))})
  })
  page.on('pageerror',e=>console.log('WebKit app error',e.message.slice(0,160)))
  page.on('requestfailed',r=>console.log('Request interrupted',new URL(r.url()).pathname,r.failure()?.errorText))
  await page.goto(origin+'/#analyze',{waitUntil:'domcontentloaded',timeout:60000})
  await page.waitForLoadState('networkidle')
  phase='analysis'
  await page.locator('#input').setInputFiles({name:'generated.wav',mimeType:'audio/wav',buffer:wav})
  await page.locator('[data-model="0"]').click()
  assert.equal(await page.locator('[data-target="device"]').getAttribute('aria-pressed'),'true')
  assert.match(await page.locator('.device-hint').first().innerText(),/verified parts/)
  await page.locator('#run').click()
  timer=setInterval(async()=>{
    const state=await page.locator('#progressText').textContent({timeout:1200}).catch(()=>'')
    if(state)console.log('Mobile WebKit',state)
  },15000)
  await page.locator('#error:not(:empty), #result .ir-fact').first().waitFor({state:'attached',timeout:600000})
  const error=await page.locator('#error').textContent()
  assert.equal(error,'',error)
  const value=page.locator('#result .ir-fact').filter({hasText:'Native score'}).locator('dd')
  const score=Number(await value.getAttribute('title'))
  assert.ok(Math.abs(score+5.97246695)<.002,'unexpected score '+score)
  console.log('XLS-R browser score',score)
  assert.ok(!writes.some(r=>r.containsFixture))
  assert.deepEqual(writes.filter(r=>r.phase==='analysis'||r.path.startsWith('/relay/')),[])
  console.log('PASS anonymous XLS-R from generated WAV to result, mobile WebKit, no analysis writes')
}finally{
  clearInterval(timer)
  await browser.close()
}
