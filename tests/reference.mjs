export class Engine {
  constructor(module, rate, kit, state) {
    this.rate=rate
    this.w=new WebAssembly.Instance(module).exports
    this.w.__wasm_call_ctors()
    this.out=this.w.blood_alloc(4096*8,16)
    this.ptr=new Uint32Array(8)
    this.len=new Uint32Array(8)
    this.pos=new Uint32Array(8)
    this.left=new Float32Array(8)
    this.right=new Float32Array(8)
    kit.forEach((a,i)=>this.load(i,a))
    this.set(state)
    this.stop()
  }
  load(i,a){
    if(this.ptr[i]) this.w.blood_free(this.ptr[i],this.len[i]*4)
    this.ptr[i]=this.w.blood_alloc(a.length*4,16)
    this.len[i]=this.pos[i]=a.length
    new Float32Array(this.w.memory.buffer,this.ptr[i],a.length).set(a)
    this.buf=new Float32Array(this.w.memory.buffer,this.out,8192)
  }
  set(s){
    this.s=s
    this.tempo=s.bpm
    const solo=s.tracks.some(t=>t.solo)
    s.tracks.forEach((t,i)=>{
      const gain=t.mute || (solo&&!t.solo)?0:t.volume*0.93
      const angle=(1+t.pan)*Math.PI/4
      this.left[i]=gain*Math.cos(angle)
      this.right[i]=gain*Math.sin(angle)
    })
  }
  stop(){this.playing=false; this.pos.set(this.len); this.step=0; this.until=0}
  hit(i){this.pos[i]=0; if(i===2)this.pos[3]=this.len[3]}
  render(l,r,tick){
    let at=0
    while(at<l.length){
      if(this.playing && this.until<=0){
        for(let i=7;i>=0;i--){
          const track=this.s.tracks[i]
          const bits=track.mask
          if(bits & (1<<(this.step%32)))this.hit(i)
        }
        if(tick)tick(this.step,at)
        // Eighth-note swing stretches two consecutive sixteenths together.
        const phase=this.s.division===8 ? this.step>>1 : this.step
        this.until+=this.w.gb_frames(this.rate,this.tempo,this.s.swing,phase)
        // Remove floating-point dust at exact sample boundaries (e.g. triplet swing).
        const nearest=Math.round(this.until)
        if(Math.abs(this.until-nearest)<1e-8)this.until=nearest
        this.step=(this.step+1)%16
      }
      const count=Math.min(4096,l.length-at,this.playing?Math.ceil(this.until):Infinity)
      this.buf.fill(0,0,count*2)
      for(let i=0;i<8;i++){
        if(this.pos[i]>=this.len[i])continue
        this.w.gb_mix(this.ptr[i],this.len[i],this.pos[i],this.left[i],this.right[i],this.out,count*2)
        this.pos[i]+=count
      }
      for(let j=0;j<count;j++){
        l[at+j]=Math.tanh(this.buf[2*j]*this.s.master)
        r[at+j]=Math.tanh(this.buf[2*j+1]*this.s.master)
      }
      at+=count
      if(this.playing)this.until-=count
    }
  }
}
