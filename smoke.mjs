import {verifyTouchPicker} from './tests/touch.mjs'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {catalog,editor,verifyEditor,verifyPanel} from './tests/editor.mjs'
import {verifyPresets} from './tests/parity.mjs'
import {server} from './server.mjs'
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  await verifyTouchPicker(browser,'http://127.0.0.1:'+server.address().port)
 const page=await browser.newPage({viewport:{width:1360,height:860}})
 const errors=[]
 page.on('pageerror',e=>{errors.push(e);console.log(e)})
 page.on('console',msg=>console.log(msg.text()))
 page.setDefaultTimeout(5000)
 await page.addInitScript(()=>{
   // Inspect the actual Canvas2D sweep. The full background disk starts
   // each frame, followed by the foreground arc only when progress is positive.
   const arc=CanvasRenderingContext2D.prototype.arc
   CanvasRenderingContext2D.prototype.arc=function(x,y,r,start,end,...rest){
     if(Math.abs(start+Math.PI/2)<1e-5&&this.lineWidth===2*r){
       const fraction=(end-start)/(2*Math.PI)
       window.sweep=fraction>=.999999?0:fraction
     }
     return arc.call(this,x,y,r,start,end,...rest)
   }
   const connect=AudioWorkletNode.prototype.connect
   AudioWorkletNode.prototype.connect=function(dest){
     // Capture the real preset messages without duplicating the UI preset table.
     const send=this.port.postMessage.bind(this.port)
     this.port.postMessage=(message,...args)=>{
       if(message.state)window.lastState=structuredClone(message.state)
       send(message,...args)
     }
     const meter=this.context.createAnalyser()
     connect.call(this,meter)
     const a=new Float32Array(2048)
     window.peak=0
     setInterval(()=>{meter.getFloatTimeDomainData(a);window.peak=Math.max(window.peak,...a)},20)
     return connect.call(this,dest)
   }
 })
 // Capture the exact text runs passed to the renderer without a production test API.
 await page.route('**/web/host.js',async route=>{
   const response=await route.fetch()
   const body=(await response.text()).replace('opts.afterFrame(frame)',
     'window.labelsDrawn=frame.runs.map(r=>r.text); opts.afterFrame(frame)')
   await route.fulfill({response,body})
 })
 const {button,click,pads,lit,choose,last,tempo,waitText,labels}=editor(page)
 await page.goto('http://127.0.0.1:'+server.address().port)
 await click(button(/^(Play|Stop)$/))
 await page.waitForFunction(()=>window.peak>.05&&window.labelsDrawn.some(t=>/^0[1-4]\.0[1-4]$/.test(t)&&t!=='01.01'))
 await page.waitForFunction(()=>window.sweep>0&&window.sweep<1)
 console.log('Peak',await page.evaluate(()=>window.peak))
 if(process.env.SCREEN)await page.screenshot({path:process.env.SCREEN})
 await page.keyboard.press('Space')
 assert.equal(await button('Play').isVisible(),true)
 assert.equal(await page.evaluate(()=>window.sweep),0)
 await click('Clear')
 await click(pads.first())
 assert.equal(await lit.count(),1)
 await click('Undo');await click('Undo')
 await verifyEditor(page)
 await verifyPanel(page)
 const save=async selector=>{
   const done=page.waitForEvent('download')
   await click(selector)
   return (await done).path()
 }
 const options=catalog.map(p=>p.id)
 assert.equal(options.length,18)
 const presets=[]
 const masks=new Set()
 for(const id of options){
   await choose(id)
   presets.push(await page.evaluate(()=>window.lastState))
   const hits=await lit.evaluateAll(pads=>pads.map(b=>b.ariaLabel).join(','))
   assert(hits)
   masks.add(hits)
 }
 assert.equal(masks.size,options.length)
 assert.deepEqual(presets.map(s=>s.preset),options)
 verifyPresets(presets)
 await choose(4)
 await choose(7)
 assert.equal(await tempo.inputValue(),'104')
 assert.equal(String((await last()).division),'8')
 await click('Undo')
 assert.equal(String((await last()).preset),'4')
 assert.equal(await tempo.inputValue(),'112')
 assert.equal(String((await last()).division),'16')
 await choose(10)
 const jazz=await save('Save')
 await click('Clear')
 assert.equal(String((await last()).preset),'3')
 await page.locator('#project').setInputFiles(jazz)
 await page.waitForFunction(()=>window.lastState.preset===10)
 assert.equal(String((await last()).division),'8')
 const legacy=JSON.parse(await readFile(jazz,'utf8'))
 delete legacy.state.division
 legacy.state.preset=3
 await page.locator('#project').setInputFiles({name:'legacy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(legacy))})
 await page.waitForFunction(()=>window.lastState.division===16)
 assert.equal((await last()).preset,10)
 assert.equal(String((await last()).division),'16')
 await choose(0)
 console.log(options.length,'distinct presets, undo, jazz save and legacy project load passed')
 const wav=await save('Export WAV')
 const data=await readFile(wav)
 assert.equal(data.length,44+4*Math.round(48000*240/116))
 for(let c=0;c<2;c++){
   let power=0
   for(let i=44+2*c;i<data.length;i+=4)power+=data.readInt16LE(i)**2
   assert(power>1e8)
 }
 await page.locator('#file').setInputFiles({name:'loop.wav',mimeType:'audio/wav',buffer:data})
 await page.waitForFunction(()=>window.labelsDrawn.some(t=>t.includes('Loaded')))
 const voice=()=>pads.first().evaluate(el=>el.ariaLabel.split(/ step /)[0])
 assert.equal(await voice(),'loop.wav')
 await click('Undo')
 assert.equal(await voice(),'Kick')
 await click('Redo')
 assert.equal(await voice(),'loop.wav')
 await click('+')
 const project=await save('Save')
 assert.equal(await voice(),'loop.wav')
 await click('Clear')
 await page.locator('#project').setInputFiles(project)
 await page.waitForFunction(()=>window.lastState.bpm===117&&window.lastState.preset===0)
 assert.equal(await voice(),'loop.wav')
 assert.equal((await last()).bpm,117)
 assert(await button('Undo').isDisabled())
 assert(await button('Redo').isDisabled())
 await page.setViewportSize({width:900,height:750})
 await page.waitForFunction(()=>document.querySelector('[aria-label="Play"]')?.getBoundingClientRect().left===36)
 await click(button(/^(Play|Stop)$/))
 await waitText('01.02')
 assert.equal(await page.locator('#error').textContent(),'')
 assert.deepEqual(errors,[])
 console.log('Playback, resize, edit, WAV, sample and project round trip passed')
}finally{await browser.close();server.close()}
