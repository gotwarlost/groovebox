// Browser ABI for core/exports.blood. One instance owns an entire engine,
// including all its storage. Discarding it releases the whole WASM heap.
const BLOCK = 4096
const TRACKS = 8

export class Engine {
  constructor(module, rate, kit, state) {
    const w = this.w = new WebAssembly.Instance(module).exports
    w.__wasm_call_ctors()
    this.handle = w.blood_alloc(w.gb_size(), 16)
    w.gb_init(this.handle, rate)
    this.controlsPtr = w.blood_alloc(TRACKS * 5 * 8, 16)
    this.leftPtr = w.blood_alloc(BLOCK * 4, 16)
    this.rightPtr = w.blood_alloc(BLOCK * 4, 16)
    this.eventsPtr = w.blood_alloc(BLOCK * 8, 16)
    this.stride = 0
    this.reserve(Math.max(1, ...kit.map(a => a.length)))
    kit.forEach((a, i) => this.load(i, a))
    this.set(state)
    this.stop()
  }

  // Only sample imports can grow memory after initialization. Rebuild views
  // after allocation and preserve the other slots without restarting voices.
  reserve(stride) {
    const w = this.w
    const ptr = w.blood_alloc(TRACKS * stride * 4, 16)
    if (!ptr) throw Error('Cannot allocate sample bank')
    const bank = new Float32Array(w.memory.buffer, ptr, TRACKS * stride)
    if (this.stride) {
      for (let i = 0; i < TRACKS; i++) {
        const old = this.bankPtr + i * this.stride * 4
        bank.set(new Float32Array(w.memory.buffer, old, this.stride), i * stride)
      }
      w.blood_free(this.bankPtr, TRACKS * this.stride * 4)
    }
    this.bankPtr = ptr
    this.stride = stride
    this.refreshViews()
  }

  refreshViews() {
    const memory = this.w.memory.buffer
    this.bank = new Float32Array(memory, this.bankPtr, TRACKS * this.stride)
    this.controls = new Float64Array(memory, this.controlsPtr, TRACKS * 5)
    this.events = new Uint32Array(memory, this.eventsPtr, BLOCK * 2)
    this.left = new Float32Array(memory, this.leftPtr, BLOCK)
    this.right = new Float32Array(memory, this.rightPtr, BLOCK)
    this.left128 = this.left.subarray(0, 128)
    this.right128 = this.right.subarray(0, 128)
  }

  load(i, a) {
    if (a.length > this.stride) this.reserve(a.length)
    this.bank.set(a, i * this.stride)
    this.w.gb_sample(this.handle, i, a.length)
  }

  set(s) {
    const c = this.controls
    s.tracks.forEach((t, i) => {
      const k = i * 5
      c[k] = t.mask
      c[k+1] = t.volume
      c[k+2] = t.pan
      c[k+3] = Number(!!t.mute)
      c[k+4] = Number(!!t.solo)
    })
    this.w.gb_set(this.handle, s.bpm,
      s.division ?? 16, s.swing, s.master, this.controlsPtr, c.length)
  }

  play() { this.w.gb_play(this.handle) }
  stop() { this.w.gb_stop(this.handle) }
  hit(i) { this.w.gb_hit(this.handle, i) }

  // Offline rendering runs in Blood on a copy of the current engine.
  wav() {
    const w = this.w
    const length = this.stride * TRACKS
    const size = w.gb_wav(this.handle, this.bankPtr, length, 0, 0)
    try {
      return temporary(w, size, ptr => {
        if (w.gb_wav(this.handle, this.bankPtr, length, ptr, size) !== size)
          throw Error('WAV export failed')
        return new Uint8Array(w.memory.buffer, ptr, size).slice()
      })
    } finally {
      if (this.bank.buffer !== w.memory.buffer) this.refreshViews()
    }
  }

  render(left, right, tick) {
    for (let at = 0; at < left.length; at += BLOCK) {
      const size = Math.min(BLOCK, left.length - at)
      const count = this.w.gb_render(this.handle, this.bankPtr, this.bank.length,
        this.leftPtr, size, this.rightPtr, size, this.eventsPtr, this.events.length)
      if (size === 128 || size === BLOCK) {
        left.set(size === 128 ? this.left128 : this.left, at)
        right.set(size === 128 ? this.right128 : this.right, at)
      } else {
        for (let i = 0; i < size; i++) {
          left[at+i] = this.left[i]
          right[at+i] = this.right[i]
        }
      }
      if (tick) for (let j = 0; j < count; j++)
        tick(this.events[2*j], at + this.events[2*j+1])
    }
  }
}

// The file bridge transfers only raw bytes. Blood owns the file format.
// WASM growth invalidates old typed arrays, so create views after allocation.
function temporary(w, size, fn) {
  const ptr = w.blood_alloc(size, 16)
  if (!ptr) throw Error('Cannot allocate file buffer')
  try { return fn(ptr) } finally { w.blood_free(ptr, size) }
}

function checkFile(result) {
  if (result === -2) throw Error('Unknown groove')
  if (result === -3) throw Error('Pattern exceeds 16 steps')
  if (result === -4) throw Error('Invalid sample')
  if (result === -5) throw Error('Project too large')
  if (result <= 0) throw Error('Invalid Pulse project')
  return result
}

// For each track, two uint32 lengths describe its UTF-8 name and PCM bytes.
const PROJECT_ROWS = TRACKS
const TABLE = PROJECT_ROWS * 2 * 4
export function writeProject(w, session, rows) {
  if (rows.length !== PROJECT_ROWS) throw Error('Expected eight tracks')
  const utf8 = new TextEncoder()
  const parts = rows.flatMap(({name, stock, pcm}) => [
    utf8.encode(name),
    stock ? new Uint8Array(0) : new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)
  ])
  const total = parts.reduce((size, part) => size + part.length, 0)
  return temporary(w, TABLE + total, input => {
    new Uint32Array(w.memory.buffer, input, PROJECT_ROWS * 2).set(parts.map(part => part.length))
    const payload = new Uint8Array(w.memory.buffer, input + TABLE, total)
    let at = 0
    for (const part of parts) {
      payload.set(part, at)
      at += part.length
    }
    // Common case needs one encode. Blood returns the exact required size if short.
    let capacity = Math.min(w.gb_project_limit(), 4096 + 2 * total)
    for (;;) {
      const result = temporary(w, capacity, ptr => {
        const n = checkFile(w.gb_project_write(session, input, PROJECT_ROWS * 2,
          input + TABLE, total, ptr, capacity))
        if (n > capacity) return n
        return new Uint8Array(w.memory.buffer, ptr, n).slice()
      })
      if (typeof result !== 'number') return result
      capacity = result
    }
  })
}

export function readProject(w, session, file, base) {
  const n = file.length
  if (!n) throw Error('Invalid Pulse project')
  if (n > w.gb_project_limit()) throw Error('Project too large')
  // Decoded names and audio together fit within the source document length.
  return temporary(w, TABLE + n * 2, ptr => {
    const data = ptr + TABLE
    new Uint8Array(w.memory.buffer, data, n).set(file)
    checkFile(w.gb_project_read(session, data, n, base, ptr, PROJECT_ROWS * 2, data + n, n))
    const sizes = new Uint32Array(w.memory.buffer, ptr, PROJECT_ROWS * 2)
    const payload = new Uint8Array(w.memory.buffer, data + n, n)
    const utf8 = new TextDecoder()
    const imported = new Map()
    let at = 0
    for (let i = 0; i < PROJECT_ROWS; i++) {
      const nameBytes = sizes[2*i], pcmBytes = sizes[2*i+1]
      if (!pcmBytes) continue
      const name = utf8.decode(payload.subarray(at, at + nameBytes))
      at += nameBytes
      const pcm = new Float32Array(payload.slice(at, at + pcmBytes).buffer)
      at += pcmBytes
      imported.set(base + i, {name, pcm})
    }
    return imported
  })
}
