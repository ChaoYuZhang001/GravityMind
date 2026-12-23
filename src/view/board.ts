import { clamp, emptyGraph, radiusOf, seeded, type Graph, type Point } from '../core/model'
import { Simulation } from '../engine/bridge'
import { Lens, type Bounds, ease } from './lens'
import { DenseLayer } from './dense'
import { Materials, dot, palette, TAU, tile } from './material'
import {
  drawBond,
  drawField,
  drawLabel,
  drawSphere,
  nearCurve,
  onCurve,
  updateCurve,
  type Body,
  type Bond,
} from './paint'

export interface Display {
  dark: boolean
  grid: boolean
  labels: boolean
  map: boolean
  lines: boolean
  ornaments: boolean
  reduced: boolean
  rotate: boolean
  simulate: boolean
}
export const defaults: Display = {
  dark: false,
  grid: true,
  labels: true,
  map: true,
  lines: true,
  ornaments: true,
  reduced: false,
  rotate: true,
  simulate: true,
}
type Rectangle = { a: Point; b: Point }
type Flash = { t: number; id: string; inputs: string[]; hue: string }
const sparks = Array.from(
  { length: 75 },
  ((rng) => () => ({
    angle: rng() * TAU,
    r: 0.42 + rng(),
    life: 0.62 + rng() * 0.45,
    size: 0.9 + rng() * 2.8,
  }))(seeded(19)),
)
const blank = () => ({ left: -50, top: -50, right: 50, bottom: 50 })
const cropTitle = (s: string, max = 14) =>
  [...s].length > max ? [...s].slice(0, max - 1).join('') + '…' : s
export class Board {
  lens = new Lens()
  engine = new Simulation()
  graph = emptyGraph()
  prefs: Display = { ...defaults }
  bodies: Body[] = []
  bonds: Bond[] = []
  indices = new Map<string, number>()
  positions = new Float32Array(0)
  selected = new Set<string>()
  hovered = ''
  hoveredLink = ''
  selectedLink = ''
  source = ''
  linkPointer?: Point
  box?: Rectangle
  dragged = false
  fps = 0
  frameCost = 0
  visible = 0
  rendered = 0
  side = 0
  bottom = 0
  onStats = () => {}
  onFrame: ((frame: FrameRecord) => void) | undefined
  private gpu?: DenseLayer
  private dense = false
  private gpuUnavailable = false
  private ctx: CanvasRenderingContext2D
  private materials = new Materials()
  private dpr = 1
  private gpuDpr = 1
  private overlayPainted = false
  private start = 0
  private flash?: Flash
  private focusParent?: { ids: string[]; at: number }
  private mapCamera = { x: 0, y: 0, scale: 1 }
  private lastMap = 0
  private last = 0
  private lastStats = 0
  private frames = 0
  private opening = false
  private transition?: { from: Float32Array; sizes: Float32Array; at: number }
  endTransition() {
    this.transition = undefined
  }
  private covered = new Set<string>()
  private reveal = new Set<string>()
  private widths = new Map<string, number>()
  private savedGrid = ''
  private raf = 0
  private get w() {
    return this.lens.width
  }
  private get h() {
    return this.lens.height
  }
  get accelerated() {
    return this.dense && !!this.gpu && !this.gpu.lost
  }
  constructor(
    public canvas: HTMLCanvasElement,
    private gpuCanvas: HTMLCanvasElement,
    private map: HTMLCanvasElement,
    private grid: HTMLElement,
  ) {
    this.ctx = canvas.getContext('2d', { alpha: true })!
    this.resize()
    new ResizeObserver(() => {
      const changed = this.resize()
      if (changed && this.bodies.length) this.fit(0)
    }).observe(canvas)
  }
  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas
    if (!(w && h)) return false
    const dpr = Math.min(2.5, window.devicePixelRatio || 1)
    if (
      this.w === w &&
      this.h === h &&
      this.dpr === dpr &&
      this.lens.portrait === (this.prefs.rotate && w / h < 0.73)
    )
      return false
    this.dpr = dpr
    this.canvas.width = Math.round(w * dpr)
    this.canvas.height = Math.round(h * dpr)
    // In very dense views the GPU draws point sprites. Bound the colour buffer on
    // Retina panels while all editing controls and the detail overlay stay native.
    this.gpuDpr = Math.min(dpr, Math.max(1, Math.sqrt(2120000 / (w * h))))
    this.gpuCanvas.width = Math.round(w * this.gpuDpr)
    this.gpuCanvas.height = Math.round(h * this.gpuDpr)
    this.lens.resize(w, h, this.prefs.rotate)
    this.redrawMap()
    return true
  }
  setGraph(g: Graph, mode: 'open' | 'edit' | 'seek' | 'replace' | 'reaction' = 'edit') {
    const now = performance.now(),
      old = this.indices,
      oldPos = this.positions
    this.graph = g
    const n = g.nodes.length,
      prior = this.bodies
    this.positions = new Float32Array(n * 2)
    this.indices = new Map()
    this.dense = n > 320
    this.canvas.parentElement?.classList.toggle('large-graph', this.dense)
    this.bodies = g.nodes.map((node, i) => {
      this.indices.set(node.id, i)
      const j = old.get(node.id),
        prev = j !== undefined && mode !== 'open' && mode !== 'replace' ? prior[j] : null
      const stay =
        prev && mode !== 'seek' && prev.n.x === node.x && prev.n.y === node.y && j !== undefined
      const x = stay ? oldPos[j! * 2] : node.x,
        y = stay ? oldPos[j! * 2 + 1] : node.y
      this.positions[2 * i] = x
      this.positions[2 * i + 1] = y
      const size = radiusOf(node)
      const born =
        this.dense || this.prefs.reduced || mode === 'replace' || prev
          ? 0
          : now +
            (mode === 'open' ? Math.min(490, Math.hypot(x, y) * 0.78) : mode === 'reaction' ? 360 : 0)
      return {
        n: node,
        i,
        x,
        y,
        r: size,
        size,
        born,
        title: cropTitle(node.title),
        labelX: 0,
        labelY: 0,
        labelW: 0,
        labelH: 0,
        inside: true,
      }
    })
    this.transition = undefined
    if (mode === 'seek' && !this.dense && !this.prefs.reduced) {
      const from = this.positions.slice(),
        sizes = new Float32Array(n)
      for (const b of this.bodies) {
        const j = old.get(b.n.id)
        sizes[b.i] = b.size
        if (j === undefined) continue
        from[2 * b.i] = oldPos[j * 2]
        from[2 * b.i + 1] = oldPos[j * 2 + 1]
        sizes[b.i] = prior[j].size
      }
      this.transition = { from, sizes, at: now }
    }
    this.bonds = g.edges.map((e) => ({
      a: this.body(e.from)!,
      b: this.body(e.to)!,
      e,
      cx: 0,
      cy: 0,
      mx: 0,
      my: 0,
    }))
    this.widths.clear()
    if (this.dense) {
      if (!this.gpu && !this.gpuUnavailable) {
        try {
          this.gpu = new DenseLayer(this.gpuCanvas)
        } catch {
          this.gpuUnavailable = true
        }
      }
      this.gpu?.setGraph(g, this.indices)
    }
    this.gpuCanvas.hidden = !this.accelerated
    this.engine.reset(g, this.positions, this.prefs.simulate)
    this.start = now
    this.opening = mode === 'open' && !this.dense && !this.prefs.reduced
    this.hovered = ''
    this.hoveredLink = ''
    this.redrawMap()
    this.project(1)
  }
  startFrames() {
    if (this.raf) return
    const loop = (time: number) => {
      this.raf = requestAnimationFrame(loop)
      const before = performance.now()
      const delta = this.last ? Math.max(0, time - this.last) : 0
      if (delta > 700) {
        this.frames = 0
        this.lastStats = time
      }
      this.last = time
      this.lens.advance(time)
      if (this.transition && !this.dragged) {
        const transition = this.transition,
          u = ease(clamp((time - transition.at) / 370, 0, 1))
        const target = this.engine.target,
          pos = this.positions
        for (let i = 0; i < pos.length; i++) pos[i] = transition.from[i] * (1 - u) + target[i] * u
        if (u === 1) this.transition = undefined
      } else if (!this.dragged && this.prefs.simulate) {
        const f = 1 - Math.exp(-Math.max(4, delta) / 36)
        const target = this.engine.target,
          pos = this.positions
        for (let i = 0; i < pos.length; i++) pos[i] += (target[i] - pos[i]) * f
      }
      this.render(time)
      const cost = performance.now() - before
      this.frameCost = this.frameCost * 0.92 + cost * 0.08
      this.frames++
      this.rendered++
      if (!this.lastStats) this.lastStats = time
      if (time - this.lastStats >= 600) {
        this.fps = (this.frames * 1000) / (time - this.lastStats)
        this.frames = 0
        this.lastStats = time
        this.onStats()
      }
      this.onFrame?.({
        time,
        delta,
        cost,
        count: this.visible,
        zoom: this.lens.camera.zoom,
        tick: this.engine.stats.tick,
        step: this.engine.stats.ms,
      })
    }
    this.raf = requestAnimationFrame(loop)
  }
  redrawMap() {
    this.lastMap = -Infinity
  }
  apply() {
    if (this.resize()) this.fit(0)
    this.grid.hidden = !this.prefs.grid
    this.engine.drive(this.prefs.simulate)
    this.redrawMap()
  }
  body(id: string) {
    return this.bodies[this.indices.get(id) ?? -1]
  }
  position(id: string): Point {
    const i = this.indices.get(id)!
    return { x: this.positions[2 * i], y: this.positions[2 * i + 1] }
  }
  offset(id: string, p: Point) {
    const i = this.indices.get(id)!
    this.positions[2 * i] = p.x
    this.positions[2 * i + 1] = p.y
  }
  bounds(ids?: Set<string>): Bounds {
    if (!this.bodies.length) return blank()
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity
    for (const b of this.bodies) {
      if (ids && !ids.has(b.n.id)) continue
      const x = this.positions[b.i * 2],
        y = this.positions[b.i * 2 + 1],
        r = b.size
      const rx = Math.max(r + 10, Math.min(94, 7 * b.title.length + 5)),
        ry = r + 17
      left = Math.min(left, x - rx)
      right = Math.max(right, x + rx)
      top = Math.min(top, y - ry)
      bottom = Math.max(bottom, y + ry)
    }
    return left === Infinity ? blank() : { left, top, right, bottom }
  }
  fit(span = 420, ids?: Set<string>) {
    if (!this.bodies.length) {
      this.lens.set({ x: 0, y: 0, zoom: 1 }, span)
      return
    }
    this.lens.fit(
      this.bounds(ids),
      this.side,
      this.prefs.reduced ? 0 : span,
      ids ? 2.1 : this.bodies.length < 7 ? 1.14 : 1.5,
      this.bottom,
    )
  }
  hit(p: Point, coarse = false) {
    let best = '',
      min = Infinity
    const label = coarse ? 6 : 2
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i]
      if (!b.inside) continue
      const d = (p.x - b.x) ** 2 + (p.y - b.y) ** 2
      if (d < min && d < Math.max(coarse ? 21 : 8, b.r + (coarse ? 8 : 5)) ** 2) {
        min = d
        best = b.n.id
      }
      if (
        !best &&
        b.labelW &&
        Math.abs(b.labelX - p.x) < b.labelW / 2 + label &&
        Math.abs(b.labelY - p.y) < b.labelH / 2 + label
      )
        best = b.n.id
    }
    return best
  }
  hitLink(p: Point) {
    if (!this.prefs.lines || (this.dense && this.lens.camera.zoom < 0.4)) return ''
    for (const l of this.bonds) {
      if (l.e.kind === 'conflict' && (l.mx - p.x) ** 2 + (l.my - p.y) ** 2 < 260) return l.e.id
      if (nearCurve(l, p, l.e.kind === 'conflict' ? 8 : 5)) return l.e.id
    }
    return ''
  }
  selectInBox({ a, b }: Rectangle) {
    return this.bodies
      .filter(
        (n) =>
          n.x >= Math.min(a.x, b.x) &&
          n.x <= Math.max(a.x, b.x) &&
          n.y >= Math.min(a.y, b.y) &&
          n.y <= Math.max(a.y, b.y),
      )
      .map((b) => b.n.id)
  }
  ignite(id: string, parents: string[]) {
    this.flash = {
      t: performance.now(),
      id,
      inputs: parents,
      hue: palette[this.body(id)!.n.color].solid,
    }
    this.focusParent = undefined
  }
  prime(ids: string[]) {
    this.focusParent = { ids, at: performance.now() }
  }
  clearEffects() {
    this.focusParent = undefined
    this.flash = undefined
  }
  private project(scale: number) {
    const { width, height, camera: c, portrait } = this.lens
    const z = c.zoom * scale
    this.visible = 0
    for (const b of this.bodies) {
      const x = (this.positions[2 * b.i] - c.x) * z,
        y = (this.positions[2 * b.i + 1] - c.y) * z
      b.x = width * 0.5 + (portrait ? -y : x)
      b.y = height * 0.5 + (portrait ? x : y)
      b.r = clamp(b.size * z, this.dense ? 1.8 : 2.2, 300)
      b.labelW = 0
      const buffer = b.r * 3 + 58
      b.inside = b.x >= -buffer && b.x <= width + buffer && b.y >= -buffer && b.y <= height + buffer
      if (b.x >= 0 && b.x <= width && b.y >= 0 && b.y <= height) this.visible++
    }
  }
  private updateGrid() {
    if (!this.prefs.grid) return
    const { x, y, zoom: z } = this.lens.camera,
      p = this.lens.portrait
    const s = z / Math.pow(2, Math.round(Math.log2(z)))
    const u = -((p ? -y : x) * z) % (24 * s),
      v = -((p ? x : y) * z) % (24 * s)
    const key = `translate3d(${u.toFixed(2)}px,${v.toFixed(2)}px,0) scale(${s.toFixed(4)})`
    if (this.savedGrid !== key) {
      this.grid.style.transform = key
      this.savedGrid = key
    }
  }
  private render(now: number) {
    const { prefs: p, ctx, lens } = this,
      z = lens.camera.zoom,
      d = this.dpr
    const t = p.reduced || !p.simulate ? 1540 : now
    this.updateGrid()
    const intro = this.opening ? clamp((now - this.start) / 1120, 0, 1) : 1
    const sceneZoom = 1 - 0.125 * (1 - ease(intro))
    this.project(sceneZoom)
    if (this.transition) {
      const u = ease(clamp((now - this.transition.at) / 370, 0, 1))
      for (const b of this.bodies)
        b.r = clamp((this.transition.sizes[b.i] * (1 - u) + b.size * u) * z, 2.2, 300)
    }
    const dim = this.selected.size > 0 || !!this.selectedLink
    const dense = this.dense,
      gpu = this.accelerated
    if (gpu) {
      this.gpu!.draw(lens.camera, this.positions, lens.portrait, dim, this.gpuDpr, p.lines)
      if (p.labels && z >= 0.09 && z < 0.44)
        this.gpu!.atlas.draw(this.bodies, p.dark, this.w, this.h, z, dim)
      if (
        z < 0.4 &&
        !dim &&
        !this.hovered &&
        !this.hoveredLink &&
        !this.box &&
        !this.source &&
        !this.flash &&
        !this.focusParent
      ) {
        if (this.overlayPainted) {
          ctx.clearRect(0, 0, this.w, this.h)
          this.overlayPainted = false
        }
        if (p.map && now - this.lastMap > 105) this.drawMap(now)
        return
      }
    } else if (!this.gpuCanvas.hidden) this.gpuCanvas.hidden = true
    ctx.setTransform(d, 0, 0, d, 0, 0)
    ctx.clearRect(0, 0, this.w, this.h)
    this.overlayPainted = true
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.imageSmoothingQuality = 'medium'
    this.reveal.clear()
    if (dim) for (const id of this.selected) this.reveal.add(id)
    const focus = this.selectedLink || this.hoveredLink
    if (dense && !gpu) this.drawOverviewFallback(ctx)
    if (!dense || z >= 0.4 || dim || focus)
      for (let j = 0; j < this.bonds.length; j++) {
        const l = this.bonds[j],
          { a, b, e } = l
        const isFocus = focus === e.id
        const attached = (dim && (this.selected.has(a.n.id) || this.selected.has(b.n.id))) || isFocus
        if (attached) {
          this.reveal.add(a.n.id)
          this.reveal.add(b.n.id)
        }
        if (!p.lines) continue
        if (dense && z < 0.4 && !attached) continue
        if (!a.inside && !b.inside && !isFocus && !dense) {
          if (
            Math.max(a.x, b.x) < -120 ||
            Math.min(a.x, b.x) > this.w + 120 ||
            Math.max(a.y, b.y) < -120 ||
            Math.min(a.y, b.y) > this.h + 120
          )
            continue
        }
        updateCurve(l)
        if (dense && !attached && ((!a.inside && !b.inside) || e.kind === 'attract')) continue
        const highlight = attached || this.hovered === a.n.id || this.hovered === b.n.id
        const birth = Math.max(a.born, b.born)
        const fade =
          (dim && !attached ? 0.32 : 1) * (birth ? ease(clamp((now - birth + 100) / 520, 0, 1)) : 1)
        drawBond(ctx, l, t, j, z, highlight, p.ornaments && !p.reduced && !dense, fade, dense)
      }
    if (this.linkPointer && this.source) {
      const a = this.body(this.source),
        b = this.linkPointer
      if (a) {
        ctx.setLineDash([6, 4])
        ctx.lineWidth = 1.8
        ctx.strokeStyle = '#3365ff'
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.stroke()
        ctx.setLineDash([])
      }
    }
    if (!dense || z >= 0.5) {
      for (const b of this.bodies) {
        if (!b.inside) continue
        const { n } = b,
          opacity = dim && !this.reveal.has(n.id) ? 0.37 : 1
        const s = b.born ? ease(clamp((now - b.born) / 500, 0, 1)) : 1
        if (!dense || b.r > 16)
          drawField(
            ctx,
            b,
            t,
            this.materials,
            s,
            opacity,
            p.ornaments && n.glyph !== 'none' && n.mass > 5.5,
          )
      }
    }
    const compact = this.w < 650
    this.covered.clear()
    if (!dense || z >= 0.42 || this.hovered || dim || this.source)
      for (const b of this.bodies) {
        if (!b.inside) continue
        const id = b.n.id,
          active = this.selected.has(id),
          hover = this.hovered === id
        if (dense && z < 0.42 && !active && !hover && id !== this.source) continue
        const opacity = dim && !this.reveal.has(id) && !hover ? 0.37 : 1
        const progress = b.born ? clamp((now - b.born) / 550, 0, 1) : 1
        const u = progress - 1
        const scale = (hover ? 1.08 : 1) * (1 + 2.45 * u ** 3 + 1.45 * u ** 2)
        if (progress === 1) b.born = 0
        if (!dense || active || hover || b.r >= 9)
          drawSphere(
            ctx,
            b,
            this.materials,
            scale,
            opacity * clamp(progress * 3, 0, 1),
            active,
            hover,
            this.source === id,
          )
      }
    // Labels are the only LOD-cullable information; high-mass and selected labels win ties.
    if (!dense || z >= 0.09 || this.hovered || dim) {
      for (let pass = 0; pass < 3; pass++) {
        for (const b of this.bodies) {
          if (!b.inside) continue
          const id = b.n.id,
            isActive = this.selected.has(id) || this.hovered === id
          const hub = b.n.glyph !== 'none' || b.n.mass >= 6
          if ((isActive ? 0 : hub ? 1 : 2) !== pass) continue
          if (
            !isActive &&
            (!p.labels || z < (dense ? (hub ? 0.09 : 0.88) : hub ? 0.205 : compact ? 0.33 : 0.46))
          )
            continue
          if (dense && !isActive && z < 0.44 && (b.n.mass < 9 || b.n.glyph === 'none')) continue
          if ((compact || dense || z < 0.76) && !this.spaceFor(b, isActive, z)) continue
          const fade =
            (dim && !this.reveal.has(id) && !isActive ? 0.48 : 1) *
            (b.born ? clamp((now - b.born - 110) / 380, 0, 1) : 1)
          if (dense && z < 0.44 && !isActive) {
            if (gpu) continue
            const alpha = fade * clamp((z - 0.09) / 0.027, 0, 0.96)
            if (alpha) this.drawGroupLabel(b, alpha)
          } else if (fade) drawLabel(ctx, b, fade, z, isActive, compact, p.dark)
        }
      }
    }
    if (this.box) {
      const { a, b } = this.box
      ctx.beginPath()
      ctx.rect(a.x, a.y, b.x - a.x, b.y - a.y)
      ctx.fillStyle = '#426fff16'
      ctx.fill()
      ctx.strokeStyle = '#386afa'
      ctx.lineWidth = 1
      ctx.stroke()
    }
    if (!p.reduced) this.effects(now)
    if (p.map && now - this.lastMap > (this.dense ? 92 : 48)) this.drawMap(now)
    if (intro >= 1) this.opening = false
  }
  private drawGroupLabel(b: Body, opacity: number) {
    const ctx = this.ctx,
      x = b.x,
      y = b.y + b.r + 14
    ctx.font = '550 11px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const w = ctx.measureText(b.title).width + 14
    ctx.globalAlpha = opacity
    ctx.beginPath()
    ctx.roundRect(x - w / 2, y - 9, w, 18, 5)
    ctx.fillStyle = this.prefs.dark ? '#1b2437ee' : '#ffffffeb'
    ctx.fill()
    ctx.lineWidth = 0.8
    ctx.strokeStyle = palette[b.n.color].edge + '84'
    ctx.stroke()
    ctx.fillStyle = this.prefs.dark ? palette[b.n.color].light : '#26344a'
    ctx.fillText(b.title, x, y + 0.6)
    ctx.globalAlpha = 1
    b.labelW = w
    b.labelH = 18
    b.labelX = x
    b.labelY = y
  }
  private spaceFor(b: Body, force: boolean, z: number) {
    const key = b.title + '|' + (z > 0.9)
    let w = this.widths.get(key)
    if (!w) {
      w = Math.min(280, b.title.length * (z < 0.9 ? 11 : 15) + 6)
      this.widths.set(key, w)
    }
    const x1 = Math.floor((b.x - w / 2) / 20),
      x2 = Math.floor((b.x + w / 2) / 20),
      y = Math.floor((b.y + b.r + 15) / 20)
    if (!force) for (let k = x1; k <= x2; k++) if (this.covered.has(k + ',' + y)) return false
    for (let k = x1; k <= x2; k++) this.covered.add(k + ',' + y)
    return true
  }
  private drawOverviewFallback(ctx: CanvasRenderingContext2D) {
    if (this.prefs.lines) {
      for (const kind of ['attract', 'conflict', 'derive']) {
        ctx.beginPath()
        for (const { a, b, e } of this.bonds)
          if (e.kind === kind && (a.inside || b.inside)) {
            ctx.moveTo(a.x, a.y)
            ctx.lineTo(b.x, b.y)
          }
        ctx.lineWidth = 1
        ctx.strokeStyle = kind === 'conflict' ? '#ff596e' : '#94a5cf72'
        ctx.stroke()
      }
    }
    for (const b of this.bodies) if (b.inside) dot(ctx, b.x, b.y, b.r, palette[b.n.color].solid)
  }
  private effects(t: number) {
    const ctx = this.ctx
    if (this.focusParent) {
      const f = this.focusParent
      for (const id of f.ids) {
        const b = this.body(id)
        if (!b) continue
        const k = ((t - f.at) / 760) % 1
        ctx.beginPath()
        ctx.arc(b.x, b.y, b.r + ease(Math.max(k, 0)) * 42, 0, TAU)
        ctx.globalAlpha = 1 - k
        ctx.strokeStyle = palette[b.n.color].solid
        ctx.lineWidth = 2
        ctx.stroke()
      }
    }
    ctx.globalAlpha = 1
    const r = this.flash
    if (!r) return
    const b = this.body(r.id)
    if (!b || t - r.t > 1760) {
      this.flash = undefined
      return
    }
    const dt = t - r.t
    for (const link of this.bonds) {
      if (link.b !== b || !r.inputs.includes(link.a.n.id)) continue
      for (let i = 0; i < 26; i++) {
        const u = (dt - i * 7) / 440
        if (u < 0 || u >= 1) continue
        const p = onCurve(link, u)
        ctx.globalAlpha = (1 - i / 26) * 0.92
        dot(ctx, p.x, p.y, 5 - i * 0.17, r.hue)
        if (i === 0) dot(ctx, p.x, p.y, 2.5, 'white')
      }
    }
    ctx.globalAlpha = 1
    if (dt < 360) return
    const u = clamp((dt - 360) / 1360, 0, 1)
    ctx.globalAlpha = (1 - ease(u)) * 0.27
    dot(ctx, b.x, b.y, (1 - Math.exp(-u * 15)) * (110 + b.r), r.hue)
    for (let j = 0; j < 3; j++) {
      const v = clamp((u - j * 0.125) * 1.34, 0, 1)
      ctx.globalAlpha = (1 - v) * 0.78
      ctx.strokeStyle = r.hue
      ctx.lineWidth = 2 * (1 - v) + 0.5
      ctx.beginPath()
      ctx.arc(b.x, b.y, b.r + ease(v) * (105 - j * 14), 0, TAU)
      ctx.stroke()
    }
    for (const s of sparks) {
      const v = clamp(u / s.life, 0, 1),
        a = s.angle + u * 0.52,
        rr = ease(v) * s.r * 124
      ctx.globalAlpha = 1 - v
      dot(ctx, b.x + Math.cos(a) * rr, b.y + Math.sin(a) * rr, s.size * (1 - v * 0.6), r.hue)
    }
    ctx.globalAlpha = 1
  }
  private drawMap(t: number) {
    this.lastMap = t
    const canvas = this.map,
      w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    if (canvas.width !== w * 2 || canvas.height !== h * 2) {
      canvas.width = w * 2
      canvas.height = h * 2
    }
    const c = canvas.getContext('2d')!
    c.setTransform(2, 0, 0, 2, 0, 0)
    c.clearRect(0, 0, w, h)
    if (!this.bodies.length) return
    const bounds = this.bounds(),
      midX = (bounds.left + bounds.right) / 2,
      midY = (bounds.top + bounds.bottom) / 2
    const a = this.lens.camera,
      portrait = this.lens.portrait
    const rw = portrait ? this.h : this.w,
      rh = portrait ? this.w : this.h
    const k = Math.min((w - 20) / (bounds.right - bounds.left), (h - 18) / (bounds.bottom - bounds.top))
    const scale = Math.min(
      k * 0.94,
      Math.max(k * 0.6, Math.min(((w - 10) * a.zoom) / rw, ((h - 10) * a.zoom) / rh)),
    )
    this.mapCamera = { x: midX, y: midY, scale }
    const x = (a.x - midX) * scale + w / 2,
      y = (a.y - midY) * scale + h / 2
    const width = (rw * scale) / a.zoom,
      height = (rh * scale) / a.zoom
    c.beginPath()
    c.roundRect(x - width / 2, y - height / 2, width, height, 3)
    c.fillStyle = '#386aff09'
    c.fill()
    c.strokeStyle = '#668effaa'
    c.lineWidth = 0.9
    c.stroke()
    if (!this.dense) {
      c.beginPath()
      for (const l of this.bonds) {
        const p = this.position(l.a.n.id),
          q = this.position(l.b.n.id)
        c.moveTo((p.x - midX) * scale + w / 2, (p.y - midY) * scale + h / 2)
        c.lineTo((q.x - midX) * scale + w / 2, (q.y - midY) * scale + h / 2)
      }
      c.strokeStyle = '#909eba60'
      c.lineWidth = 0.65
      c.stroke()
    }
    c.globalAlpha = 0.85
    const step = Math.max(1, Math.floor(this.bodies.length / 1250))
    for (let i = 0; i < this.bodies.length; i += step) {
      const b = this.bodies[i],
        color = palette[b.n.color].solid
      const X = (this.positions[i * 2] - midX) * scale + w / 2,
        Y = (this.positions[i * 2 + 1] - midY) * scale + h / 2
      if (this.dense) {
        c.fillStyle = color
        c.fillRect(X, Y, 1.23, 1.23)
      } else dot(c, X, Y, clamp(b.size * scale * 0.8, 1.65, 5), color)
    }
    c.globalAlpha = 1
  }
  mapWorld(x: number, y: number) {
    const m = this.mapCamera
    return {
      x: (x - this.map.clientWidth / 2) / m.scale + m.x,
      y: (y - this.map.clientHeight / 2) / m.scale + m.y,
    }
  }
  snapshot() {
    this.render(performance.now())
    const t = tile(this.canvas.width, this.canvas.height),
      c = t.getContext('2d')!
    c.fillStyle = this.prefs.dark ? '#101725' : '#f8fafd'
    c.fillRect(0, 0, t.width, t.height)
    if (this.prefs.grid) {
      const u = 24 * this.dpr
      c.fillStyle = this.prefs.dark ? '#2e3647' : '#dce2ed'
      for (let i = (t.width / 2) % u; i < t.width; i += u)
        for (let j = (t.height / 2) % u; j < t.height; j += u) dot(c, i, j, this.dpr * 0.88)
    }
    if (this.accelerated) c.drawImage(this.gpuCanvas, 0, 0, t.width, t.height)
    c.drawImage(this.canvas, 0, 0)
    return new Promise<Blob>((resolve, reject) =>
      t.toBlob((b) => (b ? resolve(b) : reject(new Error('图像编码失败')))),
    )
  }
}
export type FrameRecord = {
  time: number
  delta: number
  cost: number
  count: number
  zoom: number
  tick: number
  step: number
}
