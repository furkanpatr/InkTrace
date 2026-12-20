const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {pathToFileURL} = require('node:url')

;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 try {
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true})
  await page.context().setOffline(true)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>{
   window.messages=[]
   window.webkit={messageHandlers:{ink:{postMessage:m=>window.messages.push(m)}}}
  })
  await page.goto(pathToFileURL(path.join(__dirname,'Web','index.html')).href)
  await page.waitForFunction(()=>window.InkIOS && gray && !busy,null,{timeout:120000})
  assert(await page.evaluate(()=>prediction?.length===w*h))
  await page.tap('#upload')
  assert.equal(await page.evaluate(()=>messages.pop().action),'pick')
  await page.check('#realism')
  const src=fs.readFileSync(path.join(__dirname,'../chelsea.png')).toString('base64')
  await page.evaluate(src=>InkIOS.receive(src,'image/png'),src)
  assert(await page.evaluate(()=>!sample && w===451 && h===300 && !busy))
  await page.tap('#save')
  await page.waitForFunction(()=>messages.some(m=>m.action==='share'))
  assert(await page.evaluate(()=>messages.pop().data===outputCanvas().toDataURL().split(',')[1]))
  await page.tap('#printSettings summary')
  await page.check('#multiPrint')
  await page.fill('#widths','5-15-5')
  await page.tap('#printBtn')
  await page.waitForSelector('#confirmPrint')
  assert(await page.evaluate(()=>!messages.some(m=>m.action==='pdf') &&
    document.querySelector('#printPreview').scrollWidth<=document.querySelector('#printPreview').clientWidth))
  await page.tap('#confirmPrint')
  await page.waitForFunction(()=>messages.some(m=>m.action==='pdf'))
  assert.deepEqual(await page.evaluate(()=>{
   const job=messages.pop()
   return [job.action,job.bitmaps.length,job.sheets.flat().map(t=>t.bitmap)]
  }),['pdf',2,[0,1,1]])
  assert.deepEqual(errors,[])
  console.log('Offline iOS bridge payloads OK')
 }finally{await browser.close()}
})()
