import {EV} from './web/abi.js'
import {start} from './web/host.js'

export async function mount(perform){
  const capacity=64*1024
  const encoder=new TextEncoder(),decoder=new TextDecoder()
  let api,handle,buffer,redraw,controls=[]
  await start({
    captureScroll:true,
    connect(exports,id,send){
      api=exports;handle=id;redraw=send
      buffer=api.blood_alloc(capacity,16)
      if(!buffer)throw Error('Cannot allocate UI bridge')
    },
    afterFrame(frame){
      controls=frame.controls
      const n=api.gb_actions(handle,buffer,capacity)
      if(n>capacity)throw Error('UI action queue overflow')
      if(!n)return
      const actions=JSON.parse(decoder.decode(new Uint8Array(api.memory.buffer,buffer,n)))
      // Finish painting before a command supplies a new snapshot.
      queueMicrotask(()=>actions.forEach(action=>perform(action)))
    }
  })
  const surface=document.getElementById('surface')
  const point=(type,x,y)=>redraw(type,0,Math.round(x*16),Math.round(y*16))
  const position=e=>{
    const box=surface.getBoundingClientRect()
    return [e.clientX-box.left,e.clientY-box.top]
  }
  // The accessibility projection includes the clipped bounds of visible pads.
  // Blood owns the viewport. The host only translates physical gestures.
  function timeline(x,y){
    const pads=controls.filter(c=>/ step \d+$/.test(c.name))
    if(!pads.length||controls.some(c=>c.overlay))return null
    const [left,top,w]=pads[0].rect
    const [right,bottom,rw,rh]=pads.at(-1).rect
    const header=45
    if(x<left||x>right+rw||y<top-header||y>bottom+rh)return null
    return {pitch:w+3,scrollable:controls.some(c=>c.name==='Follow')}
  }
  function shift(delta){
    api.gb_pan(handle,surface.clientWidth,delta)
    redraw()
  }
  let wheel=0,lastWheel=0
  surface.addEventListener('wheel',e=>{
    if(e.ctrlKey||e.metaKey)return
    const dx=e.shiftKey&&!e.deltaX?e.deltaY:e.deltaX
    if(!dx||(!e.shiftKey&&Math.abs(dx)<Math.abs(e.deltaY)))return
    const grid=timeline(...position(e))
    if(!grid?.scrollable)return
    e.preventDefault()
    e.stopImmediatePropagation()
    if(e.timeStamp-lastWheel>250||dx*wheel<0)wheel=0
    lastWheel=e.timeStamp
    wheel+=dx*(e.deltaMode===1?grid.pitch:e.deltaMode===2?surface.clientWidth:1)
    const slots=Math.trunc(wheel/grid.pitch)
    if(slots){wheel-=slots*grid.pitch;shift(slots)}
  },{capture:true,passive:false})

  // Defer touch presses on the timeline until we know whether this is a tap,
  // a pan, or a hold to paint. Mouse dragging stays with the stock host.
  let pan=null
  surface.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0||pan)return
    const [x,y]=position(e)
    const grid=timeline(x,y)
    if(grid){
      api.gb_hold(handle,surface.clientWidth,1)
      pan={id:e.pointerId,x,y,last:y,grid,mode:'mouse'}
      if(e.pointerType!=='touch')return
      e.preventDefault()
      e.stopImmediatePropagation()
      surface.setPointerCapture(e.pointerId)
      pan.mode='pending'
      pan.timer=setTimeout(()=>{
        pan.mode='paint'
        point(EV.down,x,y)
      },360)
      return
    }
    if(e.pointerType!=='touch')return
    const overlay=controls.some(c=>c.overlay)
    const hit=controls.some(({rect:[a,b,w,h]})=>x>=a&&x<a+w&&y>=b&&y<b+h)
    if(overlay||!hit)pan={id:e.pointerId,x,y,last:y,overlay,mode:'page'}
  },true)
  surface.addEventListener('pointermove',e=>{
    if(e.pointerId!==pan?.id||pan.mode==='mouse')return
    const [x,y]=position(e)
    if(pan.grid){
      e.stopImmediatePropagation()
      if(pan.mode==='paint'){point(EV.move,x,y);return}
      if(pan.mode==='pending'){
        if(Math.hypot(x-pan.x,y-pan.y)<7)return
        clearTimeout(pan.timer)
        pan.mode=Math.abs(x-pan.x)>Math.abs(y-pan.y)?'horizontal':'page'
        pan.lastX=pan.x
      }
      if(pan.mode==='horizontal'){
        const slots=Math.round((pan.lastX-x)/pan.grid.pitch)
        if(slots&&pan.grid.scrollable){pan.lastX-=slots*pan.grid.pitch;shift(slots)}
        return
      }
    }
    if(pan.overlay&&!pan.scrolling){
      if(Math.abs(y-pan.y)<7)return
      pan.scrolling=true
      redraw(EV.blur)
    }
    const delta=Math.round((y-pan.last)*16)
    pan.last=y
    if(pan.overlay)e.stopImmediatePropagation()
    if(pan.overlay||pan.grid)point(EV.move,pan.x,pan.y)
    if(delta)redraw(EV.scroll,0,0,delta)
  },true)
  function finish(e){
    if(!pan||(e.type!=='blur'&&e.pointerId!==pan.id))return
    const gesture=pan
    pan=null
    clearTimeout(gesture.timer)
    if(!gesture.grid)return
    if(gesture.mode!=='mouse'){
      if(e.type!=='blur')e.stopImmediatePropagation()
      if(e.type==='pointerup'){
        if(gesture.mode==='pending'){
          point(EV.down,gesture.x,gesture.y)
          point(EV.up,gesture.x,gesture.y)
        }else if(gesture.mode==='paint')point(EV.up,...position(e))
      }else if(gesture.mode==='paint')redraw(EV.blur)
    }
    api.gb_hold(handle,surface.clientWidth,0)
    redraw()
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])surface.addEventListener(type,finish,true)
  window.addEventListener('blur',finish)
  // The stock host leaves modified keys and arrows to the browser.
  // Forward command shortcuts and fader keys to the scene outside text fields.
  window.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.isComposing||e.altKey)return
    // ui.web normally leaves spaces in text fields to the browser.
    if(e.target.matches('input')){
      if(e.key==='Enter'){e.preventDefault();e.target.blur();return}
      if(e.key===' '&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey){
        e.preventDefault()
        if(!e.repeat)redraw(EV.key,0,32)
      }
      return
    }
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault()
      redraw(EV.key,e.shiftKey?2:0,e.key==='ArrowLeft'?63234:63235)
    }
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){
      e.preventDefault()
      redraw(EV.key,1|(e.shiftKey?2:0),122)
    }
  })
  return {
    draw(model){
      const data=encoder.encode(JSON.stringify(model))
      if(data.length>capacity)throw Error('UI snapshot too large')
      new Uint8Array(api.memory.buffer,buffer,data.length).set(data)
      if(!api.gb_update(handle,buffer,data.length))throw Error('Invalid UI snapshot')
      redraw()
    },
    cursor(step,phase){api.gb_cursor(handle,step,phase);redraw()}
  }
}
