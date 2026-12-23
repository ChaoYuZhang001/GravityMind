import { clamp, LIMITS, radiusOf, type Graph } from '../core/model'
import { BarnesHut } from './tree'

export interface Forces {
  gravity: number
  electricity: number
  bonds: number
}
export const standard: Forces = { gravity: 1, electricity: 1, bonds: 1 }
export interface Stats {
  cells: number
  visits: number
  depth: number
  ms: number
  speed: number
  tick: number
  hz: number
}
export type State = {
  type: 'reset'
  graph: Pick<Graph, 'nodes' | 'edges'>
  forces: Forces
  epoch: number
  running: boolean
  initial?: Float32Array
}
export type Order =
  | State
  | { type: 'drive'; running: boolean; forces: Forces }
  | { type: 'recycle'; data: Float32Array }
export type Response = { epoch: number; data: Float32Array; stats: Stats }

type Spring = { a: number; b: number; rest: number; power: number; repel: boolean; custom: boolean }
export class Physics {
  readonly tree = new BarnesHut()
  readonly x: Float64Array
  readonly y: Float64Array
  readonly vx: Float64Array
  readonly vy: Float64Array
  readonly mass: Float64Array
  readonly charge: Float64Array
  readonly radius: Float64Array
  private readonly ax: Float64Array
  private readonly ay: Float64Array
  private readonly homeX: Float64Array
  private readonly homeY: Float64Array
  private readonly pinned: Uint8Array
  private readonly springs: Spring[] = []
  private readonly stiffness: Float64Array
  readonly length: number
  tick = 0
  constructor(graph: Pick<Graph, 'nodes' | 'edges'>, initial?: Float32Array) {
    const L = (this.length = graph.nodes.length),
      buf = () => new Float64Array(L)
    this.x = buf()
    this.y = buf()
    this.mass = buf()
    this.charge = buf()
    this.radius = buf()
    this.ax = buf()
    this.ay = buf()
    this.vx = buf()
    this.vy = buf()
    this.homeX = buf()
    this.homeY = buf()
    this.pinned = new Uint8Array(L)
    this.stiffness = buf()
    const ix = new Map<string, number>(),
      occupied = new Map<string, number>()
    for (let i = 0; i < L; i++) {
      const n = graph.nodes[i]
      ix.set(n.id, i)
      this.homeX[i] = n.x
      this.homeY[i] = n.y
      this.x[i] = initial?.[2 * i] ?? n.x
      this.y[i] = initial?.[2 * i + 1] ?? n.y
      // Separate perfectly coincident imported points before constructing the tree.
      const key = this.x[i] + ',' + this.y[i],
        k = occupied.get(key) ?? 0
      occupied.set(key, k + 1)
      if (k && !n.pinned) {
        this.x[i] += Math.sqrt(k) * 14 * Math.cos(k * 2.39996)
        this.y[i] += Math.sqrt(k) * 14 * Math.sin(k * 2.39996)
      }
      this.pinned[i] = +n.pinned
      this.mass[i] = n.mass
      this.charge[i] = n.charge
      this.radius[i] = radiusOf(n) + (L > 320 ? 6 : 32)
      this.stiffness[i] = L > 320 ? 0.0027 : 0.006
    }
    for (const e of graph.edges) {
      const a = ix.get(e.from),
        b = ix.get(e.to)
      if (a === undefined || b === undefined || a === b) continue
      const repel = e.kind === 'conflict',
        custom = e.rest !== undefined
      const rest = e.rest ?? (repel ? 320 : this.radius[a] + this.radius[b] + (L > 320 ? 26 : 42))
      const power = e.strength * (repel ? 0.025 : custom ? 0.014 : 0.032)
      this.springs.push({ a, b, rest, power, repel, custom })
      if (!custom) {
        this.stiffness[a] = Math.min(this.stiffness[a], 0.0024)
        this.stiffness[b] = Math.min(this.stiffness[b], 0.0024)
      }
    }
  }
  step(forces: Forces = standard) {
    const { x, y, vx, vy, ax, ay, mass, pinned, homeX, homeY, stiffness } = this
    this.tree.build(this)
    this.tree.solve(
      ax,
      ay,
      this.length > 1500 ? 0.84 : 0.72,
      18 * forces.gravity,
      119 * forces.electricity,
      32,
      0.128,
    )
    for (const { a, b, rest, power, repel, custom } of this.springs) {
      let dx = x[b] - x[a],
        dy = y[b] - y[a],
        len = Math.sqrt(dx * dx + dy * dy)
      if (len < 0.0001) {
        dx = 1
        dy = 0
        len = 1
      }
      let delta = len - rest
      if (repel)
        delta = Math.min(0, delta) - (custom ? 2.4 : 9.5) * Math.min(1, (rest * rest) / (len * len))
      const F = clamp(delta * power * forces.bonds, -7, 7) / len
      const w = pinned[b] ? 1 : pinned[a] ? 0 : mass[b] / (mass[a] + mass[b])
      ax[a] += dx * F * w
      ay[a] += dy * F * w
      ax[b] -= dx * F * (1 - w)
      ay[b] -= dy * F * (1 - w)
    }
    let maxSpeed2 = 0
    for (let i = 0; i < this.length; i++) {
      if (pinned[i]) {
        x[i] = homeX[i]
        y[i] = homeY[i]
        continue
      }
      const a = ax[i] + (homeX[i] - x[i]) * stiffness[i],
        b = ay[i] + (homeY[i] - y[i]) * stiffness[i]
      vx[i] = clamp((vx[i] + a) * 0.823, -14, 14)
      vy[i] = clamp((vy[i] + b) * 0.823, -14, 14)
      maxSpeed2 = Math.max(maxSpeed2, vx[i] * vx[i] + vy[i] * vy[i])
      x[i] = clamp(x[i] + vx[i], -LIMITS.extent, LIMITS.extent)
      y[i] = clamp(y[i] + vy[i], -LIMITS.extent, LIMITS.extent)
    }
    this.tick++
    return Math.sqrt(maxSpeed2)
  }
  pack(data: Float32Array) {
    for (let i = 0; i < this.length; i++) {
      data[2 * i] = this.x[i]
      data[2 * i + 1] = this.y[i]
    }
    return data
  }
}
