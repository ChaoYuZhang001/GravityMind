import type { Board, FrameRecord } from '../view/board'
import type { Camera } from '../core/model'
import { $, byAct } from './common'
import { icon } from './icons'

type Recorder = (entry: FrameRecord) => void
export class Monitor {
  private watchers = new Set<Recorder>()
  private points: number[] = []
  private frames: FrameRecord[] = []
  private start = 0
  private lastDisplay = 0
  private prior?: Camera
  private base?: Camera
  private counter = 0
  active = false
  constructor(
    private board: Board,
    private changed: () => void,
  ) {
    board.onFrame = (frame) => {
      for (const cb of this.watchers) cb(frame)
      if (this.active) this.benchFrame(frame)
    }
  }
  observe(cb: Recorder) {
    this.watchers.add(cb)
    return () => this.watchers.delete(cb)
  }
  get summary() {
    const b = this.board,
      s = b.engine.stats
    return {
      fps: b.fps,
      visible: b.visible,
      rendered: b.rendered,
      nodes: b.bodies.length,
      edges: b.bonds.length,
      frameMs: b.frameCost,
      backend: b.accelerated ? 'WebGL 2' : 'Canvas 2D',
      simulation: {
        ...s,
        worker: b.engine.threaded,
        settled: performance.now() - b.engine.lastUpdate > 500,
      },
      view: { ...b.lens.camera },
    }
  }
  update() {
    const b = this.board,
      s = this.summary,
      st = s.simulation
    if (!$('#plot')) return
    $('#fps').textContent = b.fps.toFixed(1)
    $('#renderer').textContent = s.backend
    $('#visible-count').textContent = b.visible.toLocaleString('en-US')
    $('#workerState').textContent = st.worker ? 'Web Worker' : '主线程'
    $('#cells').textContent = st.cells.toLocaleString('en-US') + ' / ' + st.depth
    $('#reduced-pairs').textContent = st.visits.toLocaleString('en-US')
    $('#solve-ms').textContent = st.ms.toFixed(2) + ' ms'
    $('#paint-ms').textContent = b.frameCost.toFixed(2) + ' ms'
    $('#hz').textContent = !b.prefs.simulate
      ? '已暂停'
      : st.settled
        ? '已收敛'
        : st.hz.toFixed(1) + ' Hz'
    if (b.fps) this.points.push(b.fps)
    if (this.points.length > 52) this.points.shift()
    const plot = $<HTMLCanvasElement>('#plot'),
      ctx = plot.getContext('2d')!
    const width = plot.width,
      height = plot.height
    ctx.clearRect(0, 0, width, height)
    const cap = Math.max(72, Math.max(...this.points) * 1.07)
    ctx.lineWidth = 1
    ctx.strokeStyle = '#95a3be30'
    for (let j = 1; j <= 3; j++) {
      ctx.beginPath()
      ctx.moveTo(0, (height * j) / 4)
      ctx.lineTo(width, (height * j) / 4)
      ctx.stroke()
    }
    if (!this.points.length) return
    const g = ctx.createLinearGradient(0, 0, 0, height)
    g.addColorStop(0, '#3563fa54')
    g.addColorStop(1, '#3563fa00')
    ctx.beginPath()
    const step = width / 51
    for (let i = 0; i < 52; i++) {
      const idx = i - (52 - this.points.length),
        value = this.points[Math.max(idx, 0)]
      const x = i * step,
        y = height - 8 - (value * (height - 16)) / cap
      if (!i) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.lineWidth = 3
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#4375ff'
    ctx.stroke()
    ctx.lineTo(width, height)
    ctx.lineTo(0, height)
    ctx.closePath()
    ctx.fillStyle = g
    ctx.fill()
  }
  run() {
    if (this.active) {
      this.stop()
      return
    }
    this.active = true
    this.frames = []
    const b = this.board
    this.prior = { ...b.lens.camera }
    b.fit(0)
    this.base = { ...b.lens.camera }
    this.start = performance.now() + 680
    this.counter = 0
    $('#bench-result').hidden = false
    $('#bench-result').textContent = '准备连续缩放，测试结束后恢复视角…'
    byAct('benchmark').innerHTML = icon('stop', 15) + '停止测试'
  }
  private benchFrame(frame: FrameRecord) {
    const t = (frame.time - this.start) / 1000
    if (t < 0) return
    if (t >= 10) {
      this.stop(true)
      return
    }
    if (document.hidden || !$('#bench-result')) {
      this.stop()
      return
    }
    this.frames.push(frame)
    const b = this.board,
      c = this.base!
    const scale = 0.74 + 0.24 * Math.cos(t * 2.82)
    const z = c.zoom * scale
    const side = b.side,
      bottom = b.bottom
    const center = b.lens.world({ x: (b.lens.width - side) / 2, y: (b.lens.height - bottom) / 2 }, c)
    center.x += (Math.sin(t * 1.7) * 19) / c.zoom
    center.y += (Math.cos(t * 1.23) * 14) / c.zoom
    b.lens.focus(center, z, side, 0, bottom)
    if (b.prefs.simulate && this.counter++ % 5 === 0) {
      const f = b.engine.forces
      b.engine.drive(true, {
        ...f,
        gravity: 1 + 0.62 * Math.sin(2 * t),
        electricity: 1 + 0.55 * Math.cos(t * 2.5),
      })
    }
    if (frame.time - this.lastDisplay > 260) {
      this.lastDisplay = frame.time
      $('#bench-result').textContent =
        `连续缩放中 · ${(10 - t).toFixed(1)} 秒 · 已采集 ${this.frames.length} 帧`
    }
  }
  stop(finished = false) {
    if (!this.active) return
    this.active = false
    const b = this.board
    if (this.prior) b.lens.set(this.prior, b.prefs.reduced ? 0 : 300)
    this.changed()
    if (!$('#bench-result')) return
    byAct('benchmark').innerHTML = icon('activity', 16) + '运行 10 秒缩放测试'
    if (!finished || this.frames.length < 3) {
      $('#bench-result').hidden = true
      return
    }
    const all = this.frames.slice(1)
    const dt = all.map((t) => t.delta).sort((a, b) => a - b),
      p95 = dt[Math.floor(dt.length * 0.95)]
    const count = Math.min(...all.map((t) => t.count))
    const fps = (1000 * all.length) / (all.at(-1)!.time - this.frames[0].time)
    $('#bench-result').innerHTML =
      `平均 ${fps.toFixed(1)} FPS · 帧间隔 P95 ${p95.toFixed(1)} ms<br>全程至少可见 ${count.toLocaleString('en-US')} 个节点`
  }
}
