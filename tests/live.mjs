import {verifyTouchPicker} from './touch.mjs'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'

const url=process.argv[2]
if(!url)throw Error("Pass a deployment URL")
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  await verifyTouchPicker(browser,url)
  for(const [width,height] of [[390,844],[1360,860]]){
    const mobile=width<500
    const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile})
    const errors=[],requests=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('response',r=>{
      if(!r.ok() && r.status()!==304)errors.push(r.status()+' '+r.url())
      if(/\.(css|js|wasm)$/.test(r.url()))requests.push(r.url())
    })
    // Confirm real audio reaches the output on a user gesture.
    await page.addInitScript(()=>{
      const connect=AudioWorkletNode.prototype.connect
      AudioWorkletNode.prototype.connect=function(destination){
        const meter=this.context.createAnalyser()
        connect.call(this,meter)
        const data=new Float32Array(meter.fftSize)
        setInterval(()=>{
          meter.getFloatTimeDomainData(data)
          if(data.some(x=>Math.abs(x)>.01))window.hasAudio=true
        },30)
        return connect.call(this,destination)
      }
    })
    await page.goto(url)
    const base=await page.evaluate(()=>document.baseURI)
    for(const name of ['processor.js','core.wasm','panel.wasm','style.css']){
      const asset=await page.request.head(base+name)
      assert.equal(asset.status(),200)
      if(name.endsWith('.wasm'))assert.match(asset.headers()['content-type'],/^application\/wasm/)
    }
    const press=async name=>{
      const control=page.getByRole('button',{name,exact:true}).first()
      await control.waitFor({timeout:10000})
      const {x,y,width,height}=await control.boundingBox()
      const device=mobile?page.touchscreen:page.mouse
      await device[mobile?'tap':'click'](x+width/2,y+height/2)
    }
    await press('Play')
    await page.waitForFunction(()=>window.hasAudio,null,{timeout:8000})
    await press('Stop')
    await page.getByRole('button',{name:'Play',exact:true}).waitFor()
    assert.deepEqual(errors,[])
    assert(requests.every(path=>path.startsWith(base)),requests.join('\n'))
    for(const name of ['core.wasm','panel.wasm'])assert(requests.includes(base+name),name)
    console.log(width+'×'+height,'Drum playback and stop passed',base)
    await page.close()
  }
}finally{await browser.close()}
