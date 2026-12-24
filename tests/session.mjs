import assert from 'node:assert/strict'

// Exercise the same command wire format as the page without a DOM or worklet.
export function verifySession(w){
  const size=w.gb_session_size(), ptr=w.blood_alloc(size,16)
  const buf=w.blood_alloc(4096,16), ids=w.blood_alloc(32,16)
  new Uint8Array(w.memory.buffer,ptr,size).fill(0)
  w.gb_session_init(ptr)
  const put=value=>{
    const bytes=new TextEncoder().encode(JSON.stringify(value))
    assert(bytes.length<=4096)
    new Uint8Array(w.memory.buffer,buf,bytes.length).set(bytes)
    return bytes.length
  }
  const command=value=>w.gb_dispatch(ptr,buf,put(value))
  const snapshot=()=>{
    const n=w.gb_snapshot(ptr,buf,4096)
    assert(n<=4096)
    return JSON.parse(new TextDecoder().decode(new Uint8Array(w.memory.buffer,buf,n)))
  }
  const open=data=>w.gb_open_song(ptr,buf,put(data),ids,8)
  const start=snapshot()
  assert.equal(start.preset,0)
  assert.equal(start.undo,0)
  assert.equal(command({LoadSample:{track:0,sample:31}}),1)
  command({LoadSample:{track:0,sample:32}})
  command('Undo')
  command('Play')
  const before=snapshot()
  assert(before.playing&&before.undo===1&&before.redo===1)
  assert.equal(before.tracks[0].sample,31)
  assert.equal(w.gb_uses_sample(ptr,32),1)

  // Rejected commands and files must leave both history branches intact.
  const tracks=start.tracks.map(({sample,...track})=>({...track,name:'voice'}))
  const project={...start,tracks}
  new Uint32Array(w.memory.buffer,ids,8).set([99,0,0,0,0,0,0,0])
  assert.equal(open({...project,preset:999}),-2)
  assert.equal(command({Volume:{track:8,value:.2}}),-1)
  assert.equal(command({Unknown:{}}),-1)
  assert.deepEqual(snapshot(),before)
  command({Master:{value:.4}})
  assert.equal(w.gb_uses_sample(ptr,32),1)
  command({Tempo:{value:137}})
  assert.equal(w.gb_uses_sample(ptr,32),0)
  assert.equal(w.gb_uses_sample(ptr,31),1)
  assert.equal(command('Redo'),0)
  assert.equal(open(project),1)
  const after=snapshot()
  assert.equal(after.undo,0)
  assert.equal(after.redo,0)
  assert.equal(after.playing,false)
  assert.equal(after.tracks[0].sample,99)
  assert.equal(w.gb_uses_sample(ptr,31),0)
  assert.equal(command('Undo'),0)
  w.blood_free(ids,32)
  w.blood_free(buf,4096)
  w.blood_free(ptr,size)
  console.log('Blood session rollback, branch disposal and project reset passed')
}
