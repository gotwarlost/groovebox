import assert from 'node:assert/strict'

// Use real touch events. Wheel events and PageDown bypass the gesture bridge.
export async function verifyTouchPicker(browser,url){
  const page=await browser.newPage({viewport:{width:375,height:667},isMobile:true,hasTouch:true})
  page.setDefaultTimeout(5000)
  const client=await page.context().newCDPSession(page)
  const button=name=>page.getByRole('button',{name,exact:true}).first()
  async function center(name){
    const {x,y,width,height}=await button(name).boundingBox()
    return {x:x+width/2,y:y+height/2}
  }
  async function tap(name){
    const {x,y}=await center(name)
    await page.touchscreen.tap(x,y)
  }
  async function swipe(name,dy,dx=0,hold=false){
    const {x,y}=await center(name)
    for(let i=0;i<=10;i++){
      await client.send('Input.dispatchTouchEvent',{
        type:i?'touchMove':'touchStart',touchPoints:[{x:x+dx*i/10,y:y+dy*i/10}]
      })
      if(i===0&&hold)await page.waitForTimeout(450)
    }
    await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  }
  try{
    await page.goto(url)
    await button('Kick step 1').waitFor()
    const kick=await center('Kick')
    const pressed=name=>button(name).getAttribute('aria-pressed')
    await swipe('Kick step 6',0,-192)
    assert(!await button('Kick step 1').isVisible())
    assert.deepEqual(await center('Kick'),kick)
    assert.equal(await pressed('Follow'),'false')
    assert(await button('Undo').isDisabled())
    await tap('Follow')
    await swipe(/^Timeline /,0,90)
    await button('Kick step 16').waitFor()
    await tap('Follow')
    const before=await pressed('Kick step 2')
    await tap('Kick step 2')
    assert.notEqual(await pressed('Kick step 2'),before)
    await tap('Undo')
    await swipe('Kick step 2',0,90,true)
    assert.notEqual(await pressed('Kick step 2'),before)
    assert.notEqual(await pressed('Kick step 3'),before)
    await tap('Undo')
    assert.equal(await pressed('Kick step 2'),before)
    assert(await button('Undo').isDisabled())
    await tap('Play')
    await swipe('Kick step 6',0,-160)
    const manual=await button(/^Timeline /).getAttribute('aria-label')
    assert.equal(await pressed('Follow'),'false')
    await page.waitForTimeout(950)
    assert.equal(await button(/^Timeline /).getAttribute('aria-label'),manual)
    await tap('Follow')
    assert.equal(await pressed('Follow'),'true')
    await page.waitForFunction(()=>!document.querySelector('[aria-label="Kick step 1"]'))
    await button('Kick step 1').waitFor()
    await tap('Stop')
    await tap(/Night drive.*▾/)
    await tap('Rock')
    await tap('Classic rock')
    await button(/Classic rock.*▾/).waitFor()
    await swipe('Kick step 2',-150)
    await page.waitForFunction(y=>document.querySelector('[aria-label="Kick step 1"]').getBoundingClientRect().top<y-30,kick.y)
    console.log('Touch editing, timeline swipe, playback follow, picker and page pan passed')
  }finally{await page.close()}
}
