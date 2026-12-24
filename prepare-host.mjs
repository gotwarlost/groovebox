// Bundle the JS shipped with the exact ui.web package locked by Blood.
// The standalone demo self-starts. Expose the retained window to our audio
// host instead. Fail the build if an upstream update changes these seams.
import {readFile,writeFile,mkdir} from 'node:fs/promises'
const lock=await readFile('package.lock','utf8')
const hash=lock.match(/name: "ui.web"[^}]*hash: "blake3:([a-f0-9]+)"/)?.[1]
if(!hash)throw Error('ui.web is missing from package.lock')
await mkdir('web',{recursive:true})
for(const file of ['host','window','render','abi','editor','trap']){
  let js=await readFile('.tools/.cache/blood/pkgs/'+hash+'/js/'+file+'.js','utf8')
  function replace(pattern,value){
    const next=js.replace(pattern,value)
    if(next===js)throw Error('Review ui.web integration for '+file+' at '+pattern)
    js=next
  }
  if(file==='host'){
    replace(/if \(typeof document !== 'undefined' && document.getElementById\('surface'\)\) \{\s+start\(\).catch\(fail\)\s+\}\s*$/,'')
    // Route Page Up/Down into an open popover even when the trigger is
    // far from the viewport center. Keep the kit's normal scroll handling.
    replace('if (dispatchScroll([Math.round(width * 8), Math.round(height * 8)], 0, sy))',`
        const overlay = lastFrame?.controls.find(c => c.overlay)
        const [x,y,w,h] = overlay?.rect ?? [0,0,width,height]
        if (dispatchScroll([Math.round((x+w/2)*16), Math.round((y+h/2)*16)], 0, sy))`)
    replace("load('surface.wasm')","load('panel.wasm')")
    replace('teardown.announce = announcer.announce','$&\n    opts.connect(ui.api, ui.handle, send)')
    replace('sync(frame, type === ev.down)','$&\n      opts.afterFrame(frame)')
  }
  if(file==='window')replace('get dead() { return dead },','api: e, handle, $&')
  // The distribution omits the demo's GPU shader. Use its Canvas2D backend.
  if(file==='render'){
    replace("if (typeof navigator !== 'undefined' && navigator.gpu)",'if (false)')
    // The locked Canvas2D backend receives StrokeInst records but skips them.
    // Paint base-layer solid arcs and lines after the panel, below popovers.
    const strokes=await readFile('canvas-strokes.js','utf8')
    replace('function createQuadPainter(',strokes+'\n$&')
    replace('      return baseInterleave || ovInterleave\n    }\n    const baseRuns = baseInk', '      if (showShapes) paintStrokes(baseInk ?? ctx, frame, scale)\n$&')
  }
  await writeFile('web/'+file+'.js',js)
}
