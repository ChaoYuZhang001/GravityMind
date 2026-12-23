import { clamp, LIMITS, type Camera, type Point } from '../core/model'
export type Bounds = { left: number; top: number; right: number; bottom: number }
export const ease = (t: number) => 1 - Math.pow(1 - t, 3)
const safeZoom = (v: number) => clamp(v, 0.00001, 12)
const safe = (v: number) => clamp(v, -LIMITS.extent, LIMITS.extent)
export class Lens {
  width = 1
  height = 1
  portrait = false
  camera: Camera = { x: 0, y: 0, zoom: 1 }
  destination: Camera = { x: 0, y: 0, zoom: 1 }
  private tween?: { start: number; span: number; from: Camera }
  onChange = () => {}
  resize(w: number, h: number, rotate: boolean) {
    this.width = w
    this.height = h
    this.portrait = rotate && w / h < 0.73
  }
  get busy() {
    return !!this.tween
  }
  screen(p: Point, c = this.camera): Point {
    const u = (p.x - c.x) * c.zoom,
      v = (p.y - c.y) * c.zoom
    return { x: this.width / 2 + (this.portrait ? -v : u), y: this.height / 2 + (this.portrait ? u : v) }
  }
  world(p: Point, c = this.camera): Point {
    const u = (p.x - this.width / 2) / c.zoom,
      v = (p.y - this.height / 2) / c.zoom
    return { x: c.x + (this.portrait ? v : u), y: c.y + (this.portrait ? -u : v) }
  }
  set(c: Camera, span = 0) {
    this.destination = { x: safe(c.x), y: safe(c.y), zoom: safeZoom(c.zoom) }
    if (span > 0) this.tween = { start: performance.now(), span, from: { ...this.camera } }
    else {
      this.camera = { ...this.destination }
      this.tween = undefined
    }
    this.onChange()
  }
  stop() {
    this.destination = { ...this.camera }
    this.tween = undefined
  }
  advance(now: number) {
    const a = this.tween
    if (!a) return
    const p = clamp((now - a.start) / a.span, 0, 1),
      v = ease(p)
    const { from: f } = a,
      to = this.destination
    // Interpolating the zoomed translation holds a wheel gesture's focus point still.
    const z = f.zoom * (to.zoom / f.zoom) ** v
    const k = f.zoom === to.zoom ? v : (z - f.zoom) / (to.zoom - f.zoom)
    this.camera = {
      x: ((1 - k) * f.x * f.zoom + k * to.x * to.zoom) / z,
      y: ((1 - k) * f.y * f.zoom + k * to.y * to.zoom) / z,
      zoom: z,
    }
    if (p === 1) {
      this.camera = { ...to }
      this.tween = undefined
    }
  }
  zoomAt(factor: number, where: Point = { x: this.width / 2, y: this.height / 2 }, span = 230) {
    const dest = this.destination
    const zoom = safeZoom(dest.zoom * factor)
    const before = this.world(where, dest),
      after = this.world(where, { ...dest, zoom })
    this.set({ zoom, x: dest.x + before.x - after.x, y: dest.y + before.y - after.y }, span)
  }
  drag(anchor: Point, screen: Point, zoom = this.camera.zoom) {
    const z = safeZoom(zoom),
      pos = this.world(screen, { x: 0, y: 0, zoom: z })
    this.set({ x: anchor.x - pos.x, y: anchor.y - pos.y, zoom: z })
  }
  focus(p: Point, zoom = this.camera.zoom, side = 0, span = 420, bottom = 0) {
    const pos = this.world(
      { x: (this.width - side) / 2, y: (this.height - bottom) / 2 },
      { x: 0, y: 0, zoom },
    )
    this.set({ x: p.x - pos.x, y: p.y - pos.y, zoom }, span)
  }
  fit(bounds: Bounds, side = 0, span = 450, cap = 1.7, bottom = 0) {
    const horizontal = this.width - side,
      vertical = this.height - bottom
    const w = bounds.right - bounds.left,
      h = bounds.bottom - bounds.top
    const portrait = this.portrait
    const scale = Math.min(
      (horizontal - (horizontal < 650 ? 45 : 210)) / Math.max(100, portrait ? h : w),
      (vertical - (portrait ? 155 : 181)) / Math.max(100, portrait ? w : h),
      cap,
    )
    const z = safeZoom(scale > 0.975 && scale < 1.065 ? 1 : Math.max(0.00001, scale))
    const bias = portrait ? 12 : 23
    this.focus(
      { x: (bounds.left + bounds.right) / 2, y: (bounds.top + bounds.bottom) / 2 },
      z,
      side,
      span,
      bottom + 2 * bias,
    )
  }
}
