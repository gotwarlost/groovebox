import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Engine} from './engine.js'
const load=async name=>WebAssembly.compile(await readFile(new URL(name+'.wasm',import.meta.url)))
// Read the actual accessibility projection of the retained surface.
const {openWindow}=await import('./web/window.js')
const {EV}=await import('./web/abi.js')
const panel=await openWindow(await readFile(new URL('panel.wasm',import.meta.url)),1360,860,true)
for(const width of [1360,900,320,390,1000]){
  const frame=panel.step(performance.now(),EV.resize,0,width*16,860*16)
  const pads=frame.controls.filter(c=>/ step \d+$/.test(c.name))
  const header=frame.controls.filter(c=>/^(GitHub.*|Open|Save|Export WAV)$/.test(c.name))
  assert.equal(header.length,4)
  let right=0
  for(const {rect:[x,,w]} of header){
    assert(x>=right && w>0 && x+w<=width-10)
    right=x+w
  }
  const columns=pads.length/8
  assert(Number.isInteger(columns)&&columns>0&&columns<=16)
  if(width>=900)assert.equal(columns,16)
  if(width===390)assert(columns<16)
  for(let i=0;i<pads.length;i++){
    const [x,y,w,h]=pads[i].rect
    assert(x>=0&&w>0&&x+w<=width+.1&&h>0)
    assert(w>=(width<760?36:28)-.1)
    if(i%columns){
      const [left,top,size]=pads[i-1].rect
      assert.equal(y,top)
      assert(x>left+size)
    }else if(i)assert(y>pads[i-1].rect[1])
  }
}
panel.close()
const module=await load('core')
const w=new WebAssembly.Instance(module).exports
w.__wasm_call_ctors()
const p=w.blood_alloc(48000*4,16)
const kit=Array.from({length:8},(_,i)=>{
  w.gb_voice(i,48000,p,48000)
  const a=new Float32Array(w.memory.buffer,p,48000).slice()
  assert(a.every(Number.isFinite)&&a.some(v=>Math.abs(v)>.05))
  return a
})
const state={bpm:127,swing:.27,master:.8,tracks:kit.map(()=>({volume:.5,pan:0,mask:0x7799}))}
const engine=new Engine(module,48000,kit,state)
const a=new Float32Array(128*4000),b=new Float32Array(a.length)
engine.play()
engine.render(a,b)
assert.deepEqual(a,b)
engine.stop();engine.play()
const ticks=[]
for(let i=0;i<a.length;i+=128){
  const buf=new Float32Array(128)
  engine.render(buf,new Float32Array(128),n=>ticks.push(n))
  assert.deepEqual(buf,a.subarray(i,i+128))
}
assert(ticks.length>80&&ticks.every((v,i)=>v===i%16))
console.log('Blood grid, voices and block-by-block playback match offline output')

// At 120 BPM, triplet swing puts the "and" at frame 16000 of each 24000-frame beat.
for(const [division,offset] of [[8,16000],[16,12000]]){
 const impulses=kit.map(()=>Float32Array.of(1))
 const probe=new Engine(module,48000,impulses,{...state,division,bpm:120,swing:1/3,
   tracks:state.tracks.map((t,i)=>({...t,mask:i===0?0x5555:0}))})
 const left=new Float32Array(96001)
 probe.play()
 probe.render(left,new Float32Array(left.length))
 const hits=[]
 left.forEach((sample,i)=>{if(sample)hits.push(i)})
 assert.deepEqual(hits,[0,offset,24000,24000+offset,48000,48000+offset,72000,72000+offset,96000])
}
console.log('Eighth and sixteenth swing preserve the bar and place offbeats correctly')

// The worklet reports the next boundary after each 128-frame block.
// Check its prediction against actual onsets across multiple loops.
for(const timing of [{swing:.32,division:8},{swing:.1,division:16}]){
  const e=new Engine(module,48000,kit,{...state,...timing})
  const l=new Float32Array(128),r=new Float32Array(128)
  let next=0,events=0
  e.play()
  for(let at=0;at<240000;at+=128)e.render(l,r,(_,offset)=>{
    assert(Math.abs(at+offset-next)<1)
    next=at+128+e.w.gb_remaining(e.handle)
    events++
  })
  assert(events>32)
}

const {verifyChanges}=await import('./tests/parity.mjs')
verifyChanges()

const {verifyMusic}=await import('./tests/music.mjs')
await verifyMusic(w)

const {verifySession}=await import('./tests/session.mjs')
verifySession(w)

const {verifyFiles}=await import('./tests/files.mjs')
verifyFiles(w)
