/** The JSON document is plain data. Runtime indices, physics buffers and UI state never leak into it. */
export const tones = ['blue', 'purple', 'teal', 'orange', 'rose', 'slate'] as const
export type Tone = (typeof tones)[number]
export const glyphs = [
  'none',
  'orbit',
  'brain',
  'cpu',
  'spark',
  'shield',
  'idea',
  'book',
  'user',
  'sprout',
  'globe',
  'heart',
  'flask',
  'layers',
  'compass',
  'target',
] as const
export type Glyph = (typeof glyphs)[number]
export type Relation = 'attract' | 'conflict' | 'derive'
export const relationNames: Record<Relation, string> = {
  attract: '引力',
  conflict: '张力',
  derive: '推导',
}
export type Origin = 'manual' | 'semantic' | 'inference'
export interface Trace {
  rule: string
  parents: string[]
  rationale: string
  depth: number
}
export interface Idea {
  id: string
  title: string
  body: string
  tags: string[]
  x: number
  y: number
  /** Relative mass 0.5…12 and signed electric charge −5…5 */
  mass: number
  charge: number
  color: Tone
  glyph: Glyph
  pinned: boolean
  trace?: Trace
}
export interface Edge {
  id: string
  from: string
  to: string
  kind: Relation
  source: Origin
  strength: number
  reason: string
  /** Optional preferred separation in canvas units for hand arranged springs. */
  rest?: number
  /** Signed relative offset of the control point of a quadratic curve */
  bend?: number
}
export interface Graph {
  name: string
  nodes: Idea[]
  edges: Edge[]
  /** Suppress relinking explicitly dismissed semantic suggestions. */
  exclusions: [string, string][]
}
export type Point = { x: number; y: number }
export type Camera = Point & { zoom: number }
export interface DocumentFile extends Graph {
  format: 'gravitymind'
  version: 1
  view?: Camera
}
export const LIMITS = {
  nodes: 20000,
  edges: 100000,
  extent: 10000000,
  file: 48 * 1024 * 1024,
  title: 100,
  body: 20000,
  tags: 16,
  tag: 32,
} as const
export const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))
export const round2 = (x: number) => Math.round(x * 100) / 100 || 0
export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export const pair = (a: string, b: string) => (a < b ? a + '|' + b : b + '|' + a)
export const makeId = (prefix = 'n') =>
  prefix +
  '-' +
  (globalThis.crypto?.randomUUID?.() ??
    Date.now().toString(36) + '-' + Math.random().toString(36).slice(2))
export const emptyGraph = (name = '未命名画布'): Graph => ({
  name,
  nodes: [],
  edges: [],
  exclusions: [],
})
export const idea = (values: Partial<Idea> & Pick<Idea, 'title' | 'x' | 'y'>): Idea => ({
  id: makeId(),
  body: '',
  tags: [],
  mass: 3,
  charge: 1,
  color: 'blue',
  glyph: 'none',
  pinned: false,
  ...values,
})
export const edge = (from: string, to: string, overrides: Partial<Edge> = {}): Edge => ({
  id: makeId('e'),
  from,
  to,
  kind: 'attract',
  source: 'manual',
  strength: 0.75,
  reason: '',
  ...overrides,
})
export function radiusOf(n: Pick<Idea, 'mass' | 'glyph'>) {
  return 5.5 + n.mass * 3.45 + (n.glyph === 'none' ? 0 : 4.5)
}
export function seeded(seed: number) {
  return () => {
    let t = (seed += 0x6D2B79F5)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export function stringHash(s: string) {
  let value = 2166136261
  for (let i = 0; i < s.length; i++) value = Math.imul(value ^ s.charCodeAt(i), 16777619)
  return value >>> 0
}

export function without(graph: Graph, ids: Set<string>): Graph {
  const keep = (id: string) => !ids.has(id)
  return {
    ...graph,
    nodes: graph.nodes
      .filter((n) => keep(n.id))
      .map((n) => {
        if (!n.trace?.parents.some((id) => ids.has(id))) return n
        const trace = { ...n.trace, parents: n.trace.parents.filter(keep) }
        return { ...n, trace }
      }),
    edges: graph.edges.filter((e) => keep(e.from) && keep(e.to)),
    exclusions: graph.exclusions.filter(([a, b]) => keep(a) && keep(b)),
  }
}
export function setLink(graph: Graph, a: string, b: string, link?: Edge): Graph {
  const key = pair(a, b)
  const edges = graph.edges.filter((e) => pair(e.from, e.to) !== key)
  const exclusions = graph.exclusions.filter(([x, y]) => pair(x, y) !== key)
  if (link) edges.push(link)
  else exclusions.push([a, b])
  return { ...graph, edges, exclusions }
}
export function findFreePoint(
  nodes: Idea[],
  near: Point,
  clearance = 112,
  seed = 0,
  preferred?: Point,
): Point {
  // A deterministic golden-angle search keeps new labels clear of the two antecedents.
  let best = { ...near },
    bestScore = -Infinity
  const steps = nodes.length > 3000 ? 95 : 170
  for (let i = 0; i < steps; i++) {
    const r = 38 * Math.sqrt(i),
      angle = i * 2.39996323 + seed
    const x = near.x + Math.cos(angle) * r,
      y = near.y + Math.sin(angle) * r
    let margin = Infinity
    for (const n of nodes) {
      const dx = (x - n.x) * 0.81,
        dy = y - n.y
      const d2 = dx * dx + dy * dy
      if (d2 > 50000) continue
      margin = Math.min(margin, Math.sqrt(d2) - radiusOf(n) * 0.52)
      if (margin < 25) break
    }
    const score =
      Math.min(margin, clearance) -
      r * 0.22 -
      (preferred ? Math.hypot(x - preferred.x, y - preferred.y) * 0.22 : 0)
    if (score > bestScore) {
      bestScore = score
      best = { x: round2(x), y: round2(y) }
    }
    if (!preferred && margin >= clearance) break
  }
  return {
    x: clamp(best.x, -LIMITS.extent, LIMITS.extent),
    y: clamp(best.y, -LIMITS.extent, LIMITS.extent),
  }
}
export function tagsFrom(value: string) {
  return Array.from(
    new Set(
      value
        .split(/[，,、;；#\s]+/u)
        .filter(Boolean)
        .map((t) => t.slice(0, LIMITS.tag)),
    ),
  ).slice(0, LIMITS.tags)
}
