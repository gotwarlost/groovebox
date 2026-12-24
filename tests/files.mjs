import assert from 'node:assert/strict'
import {readProject,writeProject} from '../engine.js'

// The PCM16 WAV wire format, independent of the Blood encoder.
export function referenceWav(l,r,frames,rate){
  const out=Buffer.alloc(44+4*frames)
  out.write('RIFF',0)
  out.write('WAVEfmt ',8)
  out.write('data',36)
  for(const [offset,x] of [[4,frames*4+36],[16,16],[24,rate],[28,rate*4],[40,frames*4]])out.writeUInt32LE(x,offset)
  for(const [offset,x] of [[20,1],[22,2],[32,4],[34,16]])out.writeUInt16LE(x,offset)
  for(let i=0;i<frames;i++){
    out.writeInt16LE(Math.trunc(l[i]*32767),44+i*4)
    out.writeInt16LE(Math.trunc(r[i]*32767),46+i*4)
  }
  return out
}

export function verifyFiles(w){
  const size=w.gb_session_size(),session=w.blood_alloc(size,16)
  const scratch=w.blood_alloc(4096,16)
  new Uint8Array(w.memory.buffer,session,size).fill(0)
  w.gb_session_init(session)
  const snapshot=()=>{
    const n=w.gb_snapshot(session,scratch,4096)
    return JSON.parse(Buffer.from(w.memory.buffer,scratch,n).toString())
  }
  const encode=file=>Buffer.from(JSON.stringify(file))
  const samples=Array(8).fill(null)
  const names=['Kick','Snare','Closed hat','Open hat','Clap','Rim','Tom','Sub']
  const {playing,undo,redo,tracks,...timing}=snapshot()
  const state={...timing,tracks:tracks.map(({sample,...track},i)=>({...track,name:names[i]}))}
  const file={version:1,state,samples}
  const save=rows=>JSON.parse(Buffer.from(writeProject(w,session,rows)).toString())
  const rows=names.map(name=>({name,stock:true}))
  const defaults=save(rows)
  assert.deepEqual(defaults,file)
  readProject(w,session,encode(defaults),24)
  const stale=structuredClone(file)
  stale.state.preset=3
  readProject(w,session,encode(stale),24)
  assert.deepEqual(save(rows),file)
  stale.state.preset=0
  stale.state.tracks[7].mask^=1
  readProject(w,session,encode(stale),24)
  assert.equal(snapshot().preset,3)
  assert.equal(save(rows).state.preset,3)

  const imported=Float32Array.of(0,-0,0.375,-0.5,1,-1,1e-28)
  const name='ताल 🥁 "kick".wav'
  state.tracks[5].name=name
  samples[5]=Buffer.from(imported.buffer).toString('base64')
  const restored=readProject(w,session,encode(file),24)
  assert.deepEqual(restored.get(29),{name,pcm:imported})
  rows[5]=restored.get(29)
  assert.deepEqual(save(rows),file)

  const initial=snapshot()
  const reject=bytes=>{
    assert.throws(()=>readProject(w,session,bytes,52))
    assert.deepEqual(snapshot(),initial)
  }
  const invalid=structuredClone(file)
  invalid.state.bpm=201
  invalid.samples[7]='?'
  reject(encode(invalid))
  assert.deepEqual(save(rows),file)
  const overflow=structuredClone(defaults)
  overflow.state.tracks[0].mask=65536
  reject(encode(overflow))
  reject(Buffer.from('{"version":1'))
  reject(encode({...file,version:2}))
  reject(encode({...file,samples:[]}))
  reject(encode({...file,state:{...state,preset:999}}))
  for(const bad of ['', 'not-base64!', 'AAA=', 'AACAfw==', 'AADAfw==',Buffer.alloc(480001*4).toString('base64')]){
    const invalid=structuredClone(file)
    invalid.samples[7]=bad
    reject(encode(invalid))
  }
  const legacy=structuredClone(file)
  delete legacy.state.division
  readProject(w,session,encode(legacy),40)
  assert.deepEqual(save(rows),file)
  if(process.env.TEST_LARGE_PROJECT){
    const pcm=Float32Array.from({length:480000},(_,i)=>Math.sin(i/7))
    const large=structuredClone(file)
    large.samples.fill(Buffer.from(pcm.buffer).toString('base64'))
    const bank=readProject(w,session,encode(large),48)
    assert.deepEqual(save([...bank.values()]),large)
  }
  w.blood_free(scratch,4096)
  w.blood_free(session,size)
  console.log('Project round trip, legacy defaults, Unicode, PCM bytes and atomic rejection passed')
}
