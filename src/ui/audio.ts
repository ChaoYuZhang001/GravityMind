export type Cue =
  | 'touch'
  | 'focus'
  | 'new'
  | 'drop'
  | 'connect'
  | 'conflict'
  | 'rewind'
  | 'forward'
  | 'start'
  | 'pulse'
  | 'bloom'
  | 'done'
  | 'delete'
  | 'off'
  | 'on'
  | 'fail'
export type Note = {
  at: number
  hz: number
  end: number
  life: number
  volume: number
  attack: number
  wave: OscillatorType
  pan: number
}
export function phrase(cue: Cue, step = 0) {
  const notes: Note[] = []
  function add(
    hz: number,
    life: number,
    volume: number,
    at = 0,
    end = hz,
    attack = 0.008,
    wave: OscillatorType = 'sine',
    pan = 0,
  ) {
    notes.push({ at, hz, end, life, volume, attack, wave, pan })
  }
  const bell = (hz: number, at = 0, v = 0.048, l = 0.62, pan = 0) => {
    add(hz, l, v, at, hz * 0.998, 0.006, 'sine', pan)
    add(hz * 2.005, l * 0.41, v * 0.28, at, hz * 2, 0.004, 'sine', pan)
    add(hz * 3.01, l * 0.23, v * 0.08, at, hz * 3, 0.003, 'sine', pan)
  }
  switch (cue) {
    case 'touch':
      add(840, 0.064, 0.029, 0, 510, 0.002)
      break
    case 'focus':
      bell([587.33, 659.26, 783.99, 880, 987.77, 1174.66][step % 6], 0, 0.034, 0.28)
      break
    case 'new':
      bell(587.33)
      bell(880, 0.072, 0.039)
      break
    case 'drop':
      add(364, 0.12, 0.052, 0, 172)
      bell(587.33, 0.018, 0.018, 0.18)
      break
    case 'connect':
      bell(587.33, 0, 0.041, 0.34, -0.24)
      bell(880, 0.06, 0.044, 0.45, 0.24)
      break
    case 'conflict':
      add(330, 0.28, 0.036, 0, 294, 0.005, 'triangle')
      add(349, 0.23, 0.018)
      bell(587.33, 0.11, 0.02)
      break
    case 'rewind':
      bell(659, 0.005, 0.026, 0.16)
      bell(440, 0.049, 0.032, 0.22)
      break
    case 'forward':
      bell(440, 0.005, 0.026, 0.16)
      bell(659, 0.049, 0.032, 0.22)
      break
    case 'start':
      ;[293.66, 440, 587.33, 880, 1174.66].forEach((f, i) =>
        bell(f, i * 0.078, 0.041, 1.25, -0.4 + i * 0.2),
      )
      break
    case 'pulse':
      add(110, 0.42, 0.052, 0, 220, 0.052)
      add(440, 0.4, 0.027, 0, 880, 0.071)
      break
    case 'bloom': {
      const root = [293.66, 329.63, 392, 440, 587.33][step % 5]
      add(root / 2, 0.85, 0.061, 0, root / 2, 0.018)
      ;[1, 1.5, 2, 3].forEach((v, i) =>
        bell(root * v, i * 0.05, 0.048 - i * 0.005, 1.6 - i * 0.1, (i - 1.5) * 0.31),
      )
      break
    }
    case 'done':
      ;[293.66, 440, 587.33, 739.99, 880, 1174.66].forEach((f, i) => bell(f, i * 0.074, 0.033, 1.5))
      break
    case 'delete':
      add(440, 0.17, 0.03, 0, 170)
      break
    case 'off':
    case 'fail':
      add(329, 0.17, 0.048, 0, 196)
      break
    case 'on':
      bell(440, 0, 0.043)
      bell(659, 0.07, 0.038)
      break
  }
  return notes
}
export class Sound {
  enabled = true
  private ctx?: AudioContext
  private master?: GainNode
  private unlock() {
    if (!this.enabled) return
    try {
      if (!this.ctx) {
        const c = (this.ctx = new AudioContext())
        this.master = c.createGain()
        this.master.gain.value = 0.78
        this.master.connect(c.destination)
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {})
    } catch {
      /* Audio output is optional, even in a sandboxed file viewer. */
    }
  }
  constructor() {
    const open = () => this.unlock()
    addEventListener('pointerdown', open, { capture: true, once: true })
    addEventListener('keydown', open, { capture: true, once: true })
  }
  set(value: boolean) {
    this.enabled = value
    if (value) this.unlock()
    if (this.master && this.ctx)
      this.master.gain.setTargetAtTime(value ? 0.78 : 0, this.ctx.currentTime, 0.01)
    if (value) this.play('on')
  }
  play(cue: Cue, step = 0) {
    if (!this.enabled) return
    this.unlock()
    const c = this.ctx,
      master = this.master
    if (!c || !master) return
    const notes = phrase(cue, step)
    // The showcase recorder can resynthesize exactly these cues on the video clock.
    window.dispatchEvent(new CustomEvent('gravitymind:cue', { detail: { cue, notes } }))
    const start = c.currentTime + 0.006
    for (const n of notes) {
      const osc = c.createOscillator(),
        gain = c.createGain(),
        pan = c.createStereoPanner()
      const t = start + n.at
      osc.type = n.wave
      osc.frequency.setValueAtTime(n.hz, t)
      osc.frequency.exponentialRampToValueAtTime(n.end, t + n.life)
      gain.gain.setValueAtTime(0.00001, t)
      gain.gain.linearRampToValueAtTime(n.volume, t + n.attack)
      gain.gain.exponentialRampToValueAtTime(0.00001, t + n.life)
      pan.pan.value = n.pan
      osc.connect(gain)
      gain.connect(pan)
      pan.connect(master)
      osc.start(t)
      osc.stop(t + n.life + 0.01)
      osc.onended = () => {
        osc.disconnect()
        gain.disconnect()
        pan.disconnect()
      }
    }
  }
}
