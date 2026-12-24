// Warm, single-threaded throughput. Includes channel copies, excludes host scheduling.
import {Engine} from '../engine.js'
import {Engine as Reference} from './reference.mjs'
import {readFile} from 'node:fs/promises'
const module=await WebAssembly.compile(await readFile(new URL('../core.wasm',import.meta.url)))
const original=process.env.REFERENCE_WASM
  ? await WebAssembly.compile(await readFile(process.env.REFERENCE_WASM)) : module
const rate=48000, blocks=12000
const kit=Array.from({length:8},(_,i)=>Float32Array.from({length:rate},(_,j)=>Math.sin(j*.01*(i+1))))
const state={bpm:137,division:8,swing:.25,master:.8,tracks:kit.map(()=>({mask:65535,volume:.8,pan:0}))}
const engines=[new Reference(original,rate,kit,state),new Engine(module,rate,kit,state)]
engines[0].playing=true
engines[1].play()
const left=new Float32Array(128),right=new Float32Array(128)
function run(e,n){
  const start=performance.now()
  for(let i=0;i<n;i++)e.render(left,right)
  return (performance.now()-start)*1000/n
}
const timings=[[],[]]
for(const e of engines)run(e,3000)
for(let round=0;round<8;round++){
  for(const i of round%2?[1,0]:[0,1])timings[i].push(run(engines[i],blocks))
}
for(const i of [0,1]){
  const times=timings[i].sort((a,b)=>a-b)
  console.log(['JS reference','Blood'][i],((times[3]+times[4])/2).toFixed(2),'µs per 128 frames, eight voices')
}
