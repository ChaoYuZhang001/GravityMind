import {
  Physics,
  standard,
  type Forces,
  type Order,
  type Response,
  type State,
  type Stats,
} from './physics'
import type { Graph } from '../core/model'
declare const __WORKER__: string

/** Transfer double-buffered positions. Graph edits bump an epoch so stale messages cannot move a new graph. */
export class Simulation {
  private worker?: Worker
  private epoch = 0
  private state?: State
  private local?: Physics
  private timer?: number
  private quiet = 0
  private running = true
  forces = { ...standard }
  target = new Float32Array(0)
  stats: Stats = { visits: 0, ms: 0, cells: 0, depth: 0, speed: 0, hz: 0, tick: 0 }
  lastUpdate = 0
  get threaded() {
    return !!this.worker
  }
  constructor() {
    let url = ''
    try {
      url = URL.createObjectURL(new Blob([__WORKER__], { type: 'text/javascript' }))
      const worker = (this.worker = new Worker(url, { name: 'GravityMind · Barnes-Hut' }))
      worker.onmessage = (e: MessageEvent<Response>) => {
        const { epoch, stats, data } = e.data
        if (epoch !== this.epoch) return
        this.stats = stats
        this.lastUpdate = performance.now()
        this.target.set(data)
        this.send({ type: 'recycle', data }, [data.buffer])
      }
      worker.onerror = () => this.fallback()
    } catch {
      this.fallback()
    } finally {
      if (url) URL.revokeObjectURL(url)
    }
  }
  private send(m: Order, transfer: Transferable[] = []) {
    this.worker?.postMessage(m, transfer)
  }
  private fallback() {
    this.worker?.terminate()
    this.worker = undefined
    if (this.state) this.local = new Physics(this.state.graph, this.target)
    this.schedule()
  }
  private schedule() {
    if (this.worker || !this.running || this.timer !== undefined || !this.local?.length) return
    this.timer = window.setTimeout(() => {
      this.timer = undefined
      const p = this.local
      if (!p || !this.running) return
      const start = performance.now(),
        speed = p.step(this.forces)
      p.pack(this.target)
      const now = performance.now()
      this.stats = {
        speed,
        ms: now - start,
        hz: 1000 / Math.max(1, now - this.lastUpdate),
        tick: p.tick,
        visits: p.tree.visits,
        cells: p.tree.cells,
        depth: p.tree.maxDepth,
      }
      this.lastUpdate = now
      this.quiet = speed < 0.012 ? this.quiet + 1 : 0
      if (this.quiet < 12) this.schedule()
    }, 24)
  }
  reset(graph: Graph, initial: Float32Array, running: boolean) {
    this.target = initial.slice()
    this.quiet = 0
    this.running = running
    this.stats = { visits: 0, ms: 0, cells: 0, depth: 0, speed: 0, hz: 0, tick: 0 }
    this.state = {
      type: 'reset',
      graph: { nodes: graph.nodes, edges: graph.edges },
      epoch: ++this.epoch,
      initial: this.target,
      forces: this.forces,
      running,
    }
    if (this.worker) this.send(this.state)
    else this.fallback()
  }
  drive(running: boolean, forces: Forces = this.forces) {
    this.forces = forces
    this.running = running
    this.quiet = 0
    if (this.worker) this.send({ type: 'drive', running, forces })
    else this.schedule()
  }
}
