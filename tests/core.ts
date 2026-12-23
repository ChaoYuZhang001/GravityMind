import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Physics } from '../src/engine/physics'
import { sampleStory, stressGraph } from '../src/core/samples'
import { seeded, edge, idea, emptyGraph, without, setLink } from '../src/core/model'
import { autoLink, classify } from '../src/core/semantics'
import { History, makeBook } from '../src/core/history'
import { parseDocument, readJSON, toJSON } from '../src/core/format'
import { derive } from '../src/core/inference'

const plain = (title: string, x = 0, y = 0) => idea({ x, y, title })
const g = sampleStory().at(-1)!.graph
test('Barnes–Hut θ=0 and approximate mixed charge acceleration versus independent all-pairs', () => {
  const random = seeded(89),
    length = 512
  const bodies = new Physics({
    nodes: Array.from({ length }, () =>
      idea({
        title: 'q',
        x: random() * 1400,
        y: random() * 830,
        mass: 1 + random() * 8,
        charge: random() * 8 - 4,
      }),
    ),
    edges: [],
  })
  const { tree, x, y, mass: m, charge: q } = bodies
  const directX = new Float64Array(length),
    directY = new Float64Array(length)
  const ax = directX.slice(),
    ay = directY.slice()
  for (let i = 0; i < length; i++) {
    for (let j = 0; j < length; j++)
      if (j !== i) {
        const dx = x[j] - x[i],
          dy = y[j] - y[i]
        const f = (18 * m[j] - (119 * q[i] * q[j]) / m[i]) / Math.pow(dx * dx + dy * dy + 32 * 32, 1.5)
        directX[i] += f * dx
        directY[i] += f * dy
      }
  }
  tree.build(bodies)
  for (const theta of [0, 0.72, 0.84]) {
    tree.solve(ax, ay, theta, 18, 119, 32, 0)
    let error = 0,
      norm = 0
    for (let i = 0; i < length; i++) {
      error += (directX[i] - ax[i]) ** 2 + (directY[i] - ay[i]) ** 2
      norm += directX[i] ** 2 + directY[i] ** 2
    }
    const ratio = Math.sqrt(error / norm)
    console.log({ theta, relativeRMS: ratio, interactions: tree.visits })
    assert.ok(ratio < (theta === 0 ? 1e-12 : 0.06))
    if (theta) assert.ok(tree.visits < 0.4 * length * (length - 1))
  }
})
test('finite results with empty, coincident and pinned particles', () => {
  for (const count of [0, 1, 180]) {
    const solver = new Physics({
      nodes: Array.from({ length: count }, (_, i) =>
        idea({ title: 'x', x: 0, y: 0, pinned: i % 2 === 0 }),
      ),
      edges: [],
    })
    for (let i = 0; i < 40; i++) assert.ok(Number.isFinite(solver.step()))
    assert.ok(solver.tree.maxDepth <= 28)
    if (count) assert.equal(solver.x[0], 0)
  }
})
test('charge sign changes direction, larger source mass increases acceleration', () => {
  const acceleration = (m: number, q: number, electricity = 1) => {
    const p = new Physics({
      nodes: [
        idea({ title: 'a', mass: 1, x: 0, y: 0, charge: 3 }),
        idea({ title: 'b', x: 200, y: 0, charge: q, mass: m }),
      ],
      edges: [],
    })
    p.step({ gravity: 1, electricity, bonds: 1 })
    return p.vx[0]
  }
  assert.ok(acceleration(2, 3) < 0)
  assert.ok(acceleration(2, -3) > 0)
  assert.ok(acceleration(3, 0, 0) > acceleration(2, 0, 0))
})
test('semantic spring pulls distant concepts together, contradictions repel', () => {
  for (const kind of ['attract', 'conflict'] as const) {
    const d = kind === 'attract' ? 600 : 100,
      nodes = [plain('a'), plain('b', d)]
    const p = new Physics({ nodes, edges: [edge(nodes[0].id, nodes[1].id, { kind })] })
    for (let i = 0; i < 100; i++) p.step()
    const separation = p.x[1] - p.x[0]
    assert.ok(kind === 'attract' ? separation < 300 : separation > 230)
  }
})
test('classify Chinese synonyms, polar propositions and English negation', () => {
  for (const [a, b, kind] of [
    ['太阳能', '风力发电', 'attract'],
    ['共享单车', '地铁通勤', 'attract'],
    ['人工智能', '机器学习', 'attract'],
    ['允许远程办公', '禁止远程办公', 'conflict'],
    ['支持自动驾驶', '反对自动驾驶', 'conflict'],
    ['应该开放数据', '不应该开放数据', 'conflict'],
    ['提高教育预算', '降低教育预算', 'conflict'],
    ['Allow remote work', 'Ban remote work', 'conflict'],
    ['数据公开', '保护隐私', 'conflict'],
    ['自主决策', '人类监督', 'conflict'],
    ['水母', '高楼', undefined],
    ['支持地铁', '禁止吸烟', undefined],
  ])
    assert.equal(classify(plain(a), plain(b))?.kind, kind, a + ' / ' + b)
})
test('automatic links respect manual overrides and suppressions', () => {
  const a = plain('太阳能'),
    b = plain('风力发电')
  const doc = autoLink({ ...emptyGraph(), nodes: [a, b] })
  assert.equal(doc.edges.length, 1)
  assert.equal(autoLink(setLink(doc, a.id, b.id)).edges.length, 0)
  const e = edge(a.id, b.id, { kind: 'conflict' })
  assert.deepEqual(autoLink(setLink(doc, a.id, b.id, e)).edges, [e])
})
test('three-step reaction uses the previous result as a premise and preserves provenance', () => {
  let graph = g,
    last
  for (let i = 1; i <= 3; i++) {
    const r = derive(graph, i, last)!
    assert.ok(r.child.trace)
    if (last) assert.ok(r.child.trace.parents.includes(last))
    assert.equal(r.child.trace.depth, i)
    graph = r.graph
    last = r.child.id
  }
  assert.equal(graph.nodes.length, g.nodes.length + 3)
  assert.equal(graph.edges.length, g.edges.length + 6)
  assert.deepEqual(readJSON(toJSON(graph)).graph, graph)
  const removed = without(graph, new Set(['agent', graph.nodes.at(-2)!.id]))
  assert.deepEqual(readJSON(toJSON(removed)).graph, removed)
})
test('undo, redo, scrub, branch, history bound', () => {
  const h = new History(makeBook(sampleStory())),
    i = h.last
  assert.ok(h.go(0))
  assert.equal(h.current.nodes.length, 1)
  assert.ok(h.go(i))
  assert.equal(h.current.nodes.length, g.nodes.length)
  h.go(i - 1)
  h.commit({ ...g, name: 'branch' }, 'branch')
  assert.equal(h.cursor, i)
  assert.equal(h.current.name, 'branch')
  assert.equal(h.go(i + 1), false)
  for (let j = 0; j < 165; j++) h.commit({ ...g, name: String(j) }, 'change')
  assert.equal(h.frames.length, 120)
})
test('valid round trip, malformed and dangling references rejected', () => {
  const view = { x: 24, y: 19, zoom: 1.24 }
  assert.deepEqual(readJSON(toJSON(g, view)), { graph: g, view })
  for (const alter of [
    (d: any) => (d.version = 2),
    (d: any) => (d.nodes[0].mass = -2),
    (d: any) => (d.nodes[0].x = Infinity),
    (d: any) => d.nodes.push(d.nodes[0]),
    (d: any) => (d.edges[0].from = 'missing'),
    (d: any) => d.edges.push(d.edges[0]),
    (d: any) => (d.nodes[0].color = 'red;'),
    (d: any) => (d.nodes[0].id = 'x|y'),
  ]) {
    const data = JSON.parse(toJSON(g))
    alter(data)
    assert.throws(() => parseDocument(data))
  }
  assert.throws(() => readJSON('{'))
})
test('stress scene has valid topology, stable integrator and subquadratic work', () => {
  const scene = stressGraph(2400)
  assert.deepEqual(readJSON(toJSON(scene)).graph, scene)
  const p = new Physics(scene)
  const ts = []
  for (let i = 0; i < 80; i++) {
    const t = performance.now(),
      speed = p.step()
    if (i >= 15) ts.push(performance.now() - t)
    assert.ok(Number.isFinite(speed))
  }
  ts.sort((a, b) => a - b)
  console.log('2400, ms', { p50: ts[32], p95: ts[61], visits: p.tree.visits, quadratic: 2400 * 2399 })
  assert.ok(p.tree.visits < 2400 * 2399 * 0.17)
})
import { readFileSync } from 'node:fs'
import Ajv from 'ajv/dist/2020.js'
import { Lens } from '../src/view/lens'
test('open schema agrees with the sample, minimal document, 2400-node graph and generated trace', () => {
  const schema = JSON.parse(readFileSync('docs/gravitymind-v1.schema.json', 'utf8'))
  const valid = new Ajv().compile(schema)
  const minimal = JSON.parse(readFileSync('examples/minimal.gravitymind.json', 'utf8'))
  for (const data of [
    minimal,
    JSON.parse(toJSON(g)),
    JSON.parse(toJSON(derive(g)!.graph)),
    JSON.parse(toJSON(stressGraph(2400))),
  ]) {
    assert.ok(valid(data), JSON.stringify(valid.errors))
    const { graph } = parseDocument(data)
    assert.ok(valid(JSON.parse(toJSON(graph))))
  }
  assert.equal(valid({ ...minimal, nodes: [{ ...minimal.nodes[0], mass: 0 }] }), false)
})
test('zoom keeps arbitrary off-center points under the cursor in both orientations', () => {
  for (const portrait of [false, true]) {
    const l = new Lens()
    l.resize(portrait ? 390 : 1420, 805, true)
    l.set({ x: 322, y: -234, zoom: 0.31 })
    const cursor = { x: 182.3, y: 632.74 }
    const anchor = l.world(cursor)
    for (const factor of [1.45, 0.7, 2.1]) {
      l.zoomAt(factor, cursor, 300)
      for (let i = 0; i < 6; i++) {
        l.advance(performance.now() + i * 70)
        const px = l.screen(anchor)
        assert.ok(Math.abs(px.x - cursor.x) + Math.abs(px.y - cursor.y) < 1e-6)
      }
    }
    l.drag(anchor, { x: 50, y: 67 }, 1.3)
    assert.ok(Math.abs(l.screen(anchor).y - 67) < 1e-6)
  }
})
test('derived node avoids the conflict midpoint and does not cover its badge', () => {
  const e = g.edges.find((e) => e.kind === 'conflict')!
  const a = g.nodes.find((n) => n.id === e.from)!,
    b = g.nodes.find((n) => n.id === e.to)!
  const badge = {
    x: (a.x + b.x - (b.y - a.y) * e.bend!) / 2,
    y: (a.y + b.y + (b.x - a.x) * e.bend!) / 2,
  }
  const first = derive(g)!
  assert.ok(Math.hypot(first.child.x - badge.x, first.child.y - badge.y) > 84)
  const second = derive(first.graph, 2, first.child.id)!
  const third = derive(second.graph, 3, second.child.id)!
  for (const n of [first.child, second.child, third.child]) {
    for (const other of third.graph.nodes) {
      if (n.id !== other.id) assert.ok(Math.hypot(n.x - other.x, n.y - other.y) > 81)
    }
  }
})
test('repeated layout from one revision yields identical results', () => {
  const a = new Physics(g),
    b = new Physics(g)
  for (let i = 0; i < 95; i++) {
    a.step()
    b.step()
  }
  assert.deepEqual(a.x, b.x)
  assert.deepEqual(a.y, b.y)
  assert.ok(a.step() < 0.016)
})
