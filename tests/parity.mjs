import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {referenceWav} from './files.mjs'
import {Engine} from '../engine.js'
import {Engine as Reference} from './reference.mjs'

const module = await WebAssembly.compile(await readFile(new URL('../core.wasm',import.meta.url)))
// Optionally pair the original JS engine with the exact pre-migration binary.
const baseline = process.env.REFERENCE_WASM
  ? await WebAssembly.compile(await readFile(process.env.REFERENCE_WASM)) : module
const rate = 48000
const w = new WebAssembly.Instance(baseline).exports
w.__wasm_call_ctors()
const ptr = w.blood_alloc(rate*4,16)
const kit = Array.from({length:8},(_,i)=>{
  w.gb_voice(i,rate,ptr,rate)
  return new Float32Array(w.memory.buffer,ptr,rate).slice()
})
const stock = {
  bpm:137, division:8, swing:1/3, master:.82,
  tracks:kit.map((_,i)=>({mask:0xffff,pan:(i-3)/4,volume:.85,solo:false,mute:false}))
}
let frames=0, events=0, maxError=0
function pair(state, bank=kit) {
  const js=new Reference(baseline,rate,bank,state)
  const blood=new Engine(module,rate,bank,state)
  const call=(method,...args)=>{js[method](...args);blood[method](...args)}
  const play=()=>{js.playing=true;blood.play()}
  const compare=(n,block=128,wavFrames=0)=>{
    const before=blood.w.memory.buffer
    const a=new Float32Array(n), b=new Float32Array(n)
    const l=new Float32Array(n), r=new Float32Array(n)
    const expected=[], actual=[]
    js.render(a,b,(step,offset)=>expected.push([step,offset]))
    for(let at=0;at<n;at+=block){
      blood.render(l.subarray(at,at+block),r.subarray(at,at+block),
        (step,offset)=>actual.push([step,at+offset]))
    }
    assert.equal(blood.w.memory.buffer,before,'WASM memory grew while rendering')
    assert.deepEqual(actual,expected,'step or frame offset differs')
    for(let i=0;i<n;i++){
      const delta=Math.max(Math.abs(a[i]-l[i]),Math.abs(b[i]-r[i]))
      if(!(delta<=1e-6))assert.fail('PCM mismatch at frame '+i+': '+[a[i],l[i],b[i],r[i]])
      maxError=Math.max(maxError,delta)
    }
    if(wavFrames){
      const wav=blood.wav()
      const expectedWav=referenceWav(a,b,wavFrames,rate)
      assert.equal(Buffer.compare(wav,expectedWav),0,'WAV bytes differ for '+state.preset+' at '+state.bpm)
    }
    frames+=n
    events+=actual.length
  }
  return {call,play,compare}
}

export function verifyPresets(states){
  const before=frames
  let runs=0
  for(const s of states){
    for(const bpm of [s.bpm,80,200]){
      const state={...s,bpm}
      const duration=240/bpm
      const p=pair(state)
      p.play()
      p.compare(Math.ceil(rate*duration)+257,128,Math.round(rate*duration))
      runs++
    }
  }
  console.log(states.length,'presets,',runs,'timing variants with identical WAV bytes,',frames-before,'stereo frames')
  report()
}

function report(){
  console.log('JS vs Blood:',frames,'stereo frames,',events,'exact step offsets, max PCM error',maxError)
}

export function verifyChanges(){
  const p=pair(stock)
  p.call('hit',3);p.compare(333)
  p.call('hit',2);p.compare(413)
  p.play();p.compare(rate*8+27,193)
  const mix=structuredClone(stock)
  mix.tracks[1].solo=true
  mix.tracks[1].pan=-1
  mix.tracks[0].solo=true
  mix.tracks[0].mute=true
  mix.master=.32
  mix.division=16
  mix.bpm=189
  p.call('set',mix);p.compare(15001,4096)
  // Grow the sample bank while an unrelated track is still sounding.
  p.call('load',0,new Float32Array(480000).fill(.1))
  p.compare(315,63)
  mix.tracks[0].mute=false
  mix.tracks[0].pan=1
  p.call('set',mix);p.call('hit',0);p.compare(9201,1024)
  p.call('load',1,Float32Array.of(-.5,.5));p.compare(6101)
  p.call('stop');p.compare(511)
  p.play();p.compare(12345)
  p.call('set',{...stock,bpm:123});p.compare(172181)
  p.call('stop');p.call('set',{...stock,bpm:181});p.play();p.compare(93001)
  p.call('set',stock);p.compare(81003,8192)
  report()
}
