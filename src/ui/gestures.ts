import { clamp, LIMITS, type Point } from '../core/model'
import { type Board } from '../view/board'

export type Tool = 'pointer' | 'hand' | 'box' | 'add' | 'link'
type Gesture = 'pan' | 'move' | 'marquee' | 'wire' | 'add' | 'tap' | 'pinch'
interface Intent {
  mode: Gesture
  pointer: number
  p: Point
  anchor: Point
  id: string
  edge: string
  moved: boolean
  origins: Map<string, Point>
  extend: boolean
  pinch?: { zoom: number; length: number }
}
export interface Commands {
  before: () => boolean
  select: (id: string, extend: boolean) => void
  selectMany: (ids: string[], extend: boolean) => void
  edge: (id: string) => void
  create: (p: Point) => void
  move: (ids: Map<string, Point>) => void
  link: (a: string, b: string) => void
  pickSource: (id: string) => void
  menu: (p: Point, screen: Point, id: string, edge: string) => void
  hover: (id: string, edge: string) => void
  edit: (id: string) => void
  tool: (tool: Tool) => void
  clear: () => void
}
const middle = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export class Gestures {
  tool: Tool = 'pointer'
  space = false
  private active?: Intent
  private touches = new Map<number, Point>()
  private lastTap?: { time: number; p: Point; id: string }
  private hold?: number
  private get canvas() {
    return this.board.canvas
  }
  constructor(
    private board: Board,
    private action: Commands,
    mini: HTMLCanvasElement,
  ) {
    const el = this.canvas
    el.addEventListener('pointerdown', (e) => this.down(e))
    el.addEventListener('pointermove', (e) => this.motion(e))
    el.addEventListener('pointerup', (e) => this.end(e))
    el.addEventListener('pointercancel', () => this.cancel())
    el.addEventListener('lostpointercapture', (e) => {
      if (this.active?.pointer === e.pointerId && !this.touches.size) this.cancel()
    })
    el.addEventListener('pointerleave', () => {
      if (!this.active) this.over('', '')
    })
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault()
      if (!this.active) this.context(this.local(e))
    })
    el.addEventListener('dblclick', (e) => {
      e.preventDefault()
      if (this.tool !== 'pointer' || this.space) return
      const p = this.local(e),
        id = board.hit(p)
      if (id) this.action.edit(id)
      else if (!board.hitLink(p)) this.action.create(board.lens.world(p))
    })
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        if (this.active) return
        const lens = board.lens
        const rate = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? lens.height : 1
        if (e.shiftKey || (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.5)) {
          const a = lens.world({ x: 0, y: 0 }, lens.destination)
          const b = lens.world(
            {
              x: (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * rate,
              y: e.shiftKey ? 0 : e.deltaY * rate,
            },
            lens.destination,
          )
          lens.set(
            {
              x: lens.destination.x + b.x - a.x,
              y: lens.destination.y + b.y - a.y,
              zoom: lens.destination.zoom,
            },
            board.prefs.reduced ? 0 : 95,
          )
        } else
          lens.zoomAt(
            Math.exp(clamp(-e.deltaY * rate * (e.ctrlKey ? 0.009 : 0.00165), -1.1, 1.1)),
            this.local(e),
            board.prefs.reduced ? 0 : e.ctrlKey ? 62 : 125,
          )
        this.over('', '')
      },
      { passive: false },
    )
    // Safari exposes trackpad pinches as gesture events, not as Ctrl+wheel.
    let prior = 1
    el.addEventListener('gesturestart', (e) => {
      e.preventDefault()
      prior = 1
    })
    el.addEventListener('gesturechange', (e) => {
      e.preventDefault()
      if (this.touches.size > 1) return
      const event = e as Event & { scale: number; clientX: number; clientY: number }
      board.lens.zoomAt(event.scale / prior, this.local(event), 0)
      prior = event.scale
    })
    let navigating = false
    const relocate = (e: PointerEvent) => {
      const rect = mini.getBoundingClientRect(),
        p = board.mapWorld(e.clientX - rect.x, e.clientY - rect.y)
      board.lens.focus(p, board.lens.camera.zoom, 0, e.type === 'pointerdown' ? 155 : 0)
    }
    mini.addEventListener('pointerdown', (e) => {
      mini.setPointerCapture(e.pointerId)
      navigating = true
      relocate(e)
    })
    mini.addEventListener('pointermove', (e) => {
      if (navigating) relocate(e)
    })
    mini.addEventListener('lostpointercapture', () => (navigating = false))
    window.addEventListener('blur', () => {
      this.space = false
      this.cancel()
    })
  }
  private local(event: { clientX: number; clientY: number }): Point {
    const r = this.canvas.getBoundingClientRect()
    return { x: event.clientX - r.left, y: event.clientY - r.top }
  }
  private context(p: Point) {
    const r = this.canvas.getBoundingClientRect(),
      id = this.board.hit(p)
    this.action.menu(
      this.board.lens.world(p),
      { x: p.x + r.x, y: p.y + r.y },
      id,
      id ? '' : this.board.hitLink(p),
    )
  }
  private down(e: PointerEvent) {
    if (e.button !== 0 && e.button !== 1) return
    if (!this.action.before()) return
    const b = this.board,
      p = this.local(e)
    this.canvas.focus({ preventScroll: true })
    this.canvas.setPointerCapture(e.pointerId)
    this.touches.set(e.pointerId, p)
    clearTimeout(this.hold)
    this.over('', '')
    if (this.touches.size >= 2) {
      if (this.active?.mode === 'move') this.rollback()
      const [a, c] = [...this.touches.values()]
      const center = middle(a, c)
      b.lens.stop()
      this.active = {
        mode: 'pinch',
        pointer: e.pointerId,
        p: center,
        anchor: b.lens.world(center),
        id: '',
        edge: '',
        moved: true,
        origins: new Map(),
        extend: false,
        pinch: { zoom: b.lens.camera.zoom, length: Math.max(1, distance(a, c)) },
      }
      b.box = undefined
      return
    }
    const isTouch = e.pointerType === 'touch'
    const id = b.hit(p, isTouch),
      edge = id ? '' : b.hitLink(p),
      extend = e.shiftKey || e.metaKey || e.ctrlKey
    const mode: Gesture =
      this.space || e.button === 1 || this.tool === 'hand'
        ? 'pan'
        : this.tool === 'add'
          ? 'add'
          : this.tool === 'link'
            ? 'wire'
            : this.tool === 'box' || (extend && !id)
              ? 'marquee'
              : id
                ? 'move'
                : edge
                  ? 'tap'
                  : 'pan'
    b.lens.stop()
    const g = (this.active = {
      mode,
      pointer: e.pointerId,
      p,
      anchor: b.lens.world(p),
      id,
      edge,
      moved: false,
      origins: new Map<string, Point>(),
      extend,
    })
    if (mode === 'move') {
      const ids = b.selected.has(id) ? b.selected : new Set([id])
      for (const v of ids) g.origins.set(v, b.position(v))
    }
    if (mode === 'wire' && !b.source && id) this.action.pickSource(id)
    if (isTouch && mode !== 'wire' && mode !== 'add' && mode !== 'marquee')
      this.hold = window.setTimeout(() => {
        if (!this.active?.moved) {
          this.cancel()
          this.context(p)
        }
      }, 580)
    this.cursor()
  }
  private motion(e: PointerEvent) {
    const p = this.local(e),
      b = this.board,
      g = this.active
    if (this.touches.has(e.pointerId)) this.touches.set(e.pointerId, p)
    if (!g) {
      if (e.pointerType === 'touch') return
      const id = b.hit(p)
      this.over(id, id ? '' : b.hitLink(p))
      if (b.source) b.linkPointer = p
      return
    }
    if (g.mode === 'pinch') {
      if (this.touches.size < 2 || !g.pinch) return
      const [a, c] = [...this.touches.values()]
      b.lens.drag(g.anchor, middle(a, c), (g.pinch.zoom * distance(a, c)) / g.pinch.length)
      return
    }
    if (e.pointerId !== g.pointer) return
    if (!g.moved && distance(p, g.p) < (e.pointerType === 'touch' ? 6 : 3)) return
    g.moved = true
    clearTimeout(this.hold)
    if (g.mode === 'pan') b.lens.drag(g.anchor, p)
    if (g.mode === 'move') {
      b.dragged = true
      const v = b.lens.world(p),
        limit = LIMITS.extent
      for (const [id, origin] of g.origins)
        b.offset(id, {
          x: clamp(origin.x + v.x - g.anchor.x, -limit, limit),
          y: clamp(origin.y + v.y - g.anchor.y, -limit, limit),
        })
    }
    if (g.mode === 'marquee') b.box = { a: g.p, b: p }
    if (g.mode === 'wire') {
      b.linkPointer = p
      this.over(b.hit(p), '')
    }
    this.cursor()
  }
  private end(e: PointerEvent) {
    this.touches.delete(e.pointerId)
    clearTimeout(this.hold)
    const g = this.active,
      b = this.board,
      p = this.local(e)
    if (!g || (g.mode !== 'pinch' && g.pointer !== e.pointerId)) return
    if (g.mode === 'pinch' && this.touches.size === 1) {
      const [pointer, start] = [...this.touches][0]
      this.active = { ...g, mode: 'pan', moved: true, anchor: b.lens.world(start), p: start, pointer }
      return
    }
    this.active = undefined
    b.dragged = false
    this.cursor()
    if (g.mode === 'add') {
      this.action.create(b.lens.world(p))
      return
    }
    if (g.mode === 'wire') {
      const target = b.hit(p, e.pointerType === 'touch')
      if (b.source && target && target !== b.source) this.action.link(b.source, target)
      else if (!g.moved && !target) this.action.tool('pointer')
      return
    }
    if (g.moved) {
      if (g.mode === 'move') {
        const next = new Map<string, Point>()
        for (const id of g.origins.keys()) next.set(id, b.position(id))
        this.action.move(next)
      } else if (g.mode === 'marquee' && b.box) {
        const ids = b.selectInBox(b.box)
        b.box = undefined
        this.action.selectMany(ids, g.extend)
      }
      return
    }
    if (e.pointerType === 'touch') {
      const now = performance.now(),
        prev = this.lastTap
      this.lastTap = { time: now, p, id: g.id }
      if (prev && prev.id === g.id && now - prev.time < 330 && distance(prev.p, p) < 26) {
        this.lastTap = undefined
        if (g.id) this.action.edit(g.id)
        else this.action.create(b.lens.world(p))
        return
      }
    }
    if (this.space || this.tool === 'hand' || e.button === 1) return
    if (g.id) this.action.select(g.id, g.extend || this.tool === 'box')
    else if (g.edge) this.action.edge(g.edge)
    else this.action.clear()
  }
  private over(id: string, edge: string) {
    if (this.board.hovered === id && this.board.hoveredLink === edge) return
    this.board.hovered = id
    this.board.hoveredLink = edge
    this.action.hover(id, edge)
    this.cursor()
  }
  private rollback() {
    if (!this.active) return
    for (const [id, p] of this.active.origins) if (this.board.body(id)) this.board.offset(id, p)
    this.board.dragged = false
  }
  cancel() {
    this.rollback()
    clearTimeout(this.hold)
    this.active = undefined
    this.board.box = undefined
    this.touches.clear()
    this.cursor()
  }
  cursor() {
    const dragging = this.active?.moved && (this.active.mode === 'pan' || this.active.mode === 'move')
    this.canvas.style.cursor = dragging
      ? 'grabbing'
      : this.space || this.tool === 'hand'
        ? 'grab'
        : this.tool !== 'pointer'
          ? 'crosshair'
          : this.board.hovered || this.board.hoveredLink
            ? 'pointer'
            : 'default'
  }
}
