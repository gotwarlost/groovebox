import {Engine} from './engine.js'
class Groove extends AudioWorkletProcessor {
  constructor({processorOptions:{module,kit,state}}){
    super()
    const e=this.engine=new Engine(module,sampleRate,kit,state)
    // A 128-frame quantum is shorter than even the fastest supported step.
    this.tick=(step,offset)=>this.port.postMessage({
      step,epoch:this.epoch,start:currentTime+offset/sampleRate,
      end:currentTime+(this.frames+e.w.gb_remaining(e.handle))/sampleRate
    })
    this.port.onmessage=({data:m})=>{
      if(m.state){this.epoch=m.epoch;e.set(m.state)}
      if(m.samples)for(const {index,pcm} of m.samples)e.load(index,pcm)
      if(m.hit!==undefined)e.hit(m.hit)
      if(m.play===false)e.stop()
      if(m.play)e.play()
    }
  }
  process(_,outputs){
    this.frames=outputs[0][0].length
    this.engine.render(outputs[0][0],outputs[0][1],this.tick)
    return true
  }
}
registerProcessor('groove',Groove)
