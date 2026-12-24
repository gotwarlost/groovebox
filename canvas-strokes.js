// Included in ui.web/render.js by prepare-host.mjs. Layout follows
// ui/gpu/abi.blood stroke_inst (ctrl, end_w, arc, ink, meta).
function paintStrokes(ctx, frame, scale) {
  const count = validCount(frame.strokes, frame.strokeCount, STRIDE.stroke)
  if (!count) return
  const data = new DataView(frame.strokes.buffer, frame.strokes.byteOffset, count * STRIDE.stroke)
  const clips = validCount(frame.clips, frame.clipCount, STRIDE.clip)
  const f = p => data.getFloat32(p, true)
  const half = p => decodeHalf(data.getUint16(p, true))
  for (let p = 0; p < data.byteLength; p += STRIDE.stroke) {
    const kind = data.getUint32(p + 60, true)
    if ((data.getUint32(p + 56, true) & QUAD_OVERLAY) || (kind !== 0 && kind !== 2)) continue
    const alpha = half(p + 46)
    if (!(alpha > 0)) continue
    ctx.save()
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    const slot = data.getUint32(p + 48, true)
    if (slot !== NO_CLIP) {
      const c = readClipSlot(frame.clips, clips, slot)
      clip(ctx, c.rect, c.radii)
    }
    const channel = offset => linToSrgbByte(half(p + offset) / alpha)
    ctx.strokeStyle = 'rgba(' + [channel(40), channel(42), channel(44), alpha].join(',') + ')'
    ctx.lineWidth = 2 * f(p + 24)
    ctx.lineCap = 'butt'
    ctx.beginPath()
    if (kind === 2) {
      ctx.arc(f(p), f(p+4), f(p+16), f(p+8), f(p+12), f(p+12) < f(p+8))
    } else {
      ctx.moveTo(f(p), f(p+4))
      ctx.lineTo(f(p+16), f(p+20))
    }
    ctx.stroke()
    ctx.restore()
  }
}
