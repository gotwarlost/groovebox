import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

export async function verifyMusic(w){
  const expected=JSON.parse(await readFile(new URL('catalog.json',import.meta.url)))
  const n=w.gb_catalog(0,0)
  const ptr=w.blood_alloc(n,16)
  assert.equal(w.gb_catalog(ptr,n),n)
  const catalog=JSON.parse(new TextDecoder().decode(new Uint8Array(w.memory.buffer,ptr,n)))
  assert.equal(w.gb_bpm(20),50)
  assert.equal(w.gb_bpm(100.5),101)
  assert.equal(w.gb_bpm(300),220)
  assert.equal(catalog.custom,3)
  assert.deepEqual(catalog.presets,expected)
  assert.deepEqual(catalog.voices,['Kick','Snare','Closed hat','Open hat','Clap','Rim','Tom','Sub'])

  function validate(state){
    const bytes=new TextEncoder().encode(JSON.stringify(state))
    assert(bytes.length<=n)
    new Uint8Array(w.memory.buffer,ptr,bytes.length).set(bytes)
    return w.gb_validate_music(ptr,bytes.length)
  }
  function saved(p){
    const {group,name,id,masks,...timing}=p
    return {...timing,preset:id,master:.8,tracks:masks.map((mask,i)=>({
      name:catalog.voices[i],mask,volume:.7,pan:0,mute:false,solo:false
    }))}
  }
  for(const item of catalog.presets){
    const state=saved(item),limit=16
    assert.equal(validate(state),0)
    assert.equal(validate({...state,preset:3}),0)
    const invalid=structuredClone(state)
    invalid.tracks[0].mask=2**limit
    assert.equal(validate(invalid),-3)
    for(let j=0;j<32;j++){
      const mask=w.gb_paint(0,limit,j,1)
      assert.equal(mask,j<limit?1<<j:0)
      assert.equal(w.gb_paint(mask,limit,j,0),0)
    }
  }
  const drum=saved(catalog.presets[0])
  assert(validate({...drum,bpm:49})<0&&validate({...drum,bpm:221})<0)
  for(const patch of [{preset:999},{division:12},{master:1.1},{swing:.46},{tracks:[]}]){
    assert(validate({...drum,...patch})<0,JSON.stringify(patch))
  }
  for(const patch of [{mask:1<<16},{mask:-1},{mask:2.5},{mask:2**32},{pan:-1.1},{volume:1.1},{mute:'true'}]){
    const invalid=structuredClone(drum)
    Object.assign(invalid.tracks[0],patch)
    assert(validate(invalid)<0,JSON.stringify(patch))
  }
  w.blood_free(ptr,n)
  console.log('Drum catalog parity, pad edits and invalid music rejection passed')
}
