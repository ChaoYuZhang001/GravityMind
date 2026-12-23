/**
 * Numerical check on the actual large graphs. Reference forces are accumulated
 * independently in node order, never obtained by calling the tree with θ = 0.
 * Validate field and contact separately so contact cannot hide field error.
 */
import { build } from 'esbuild'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const dest = process.env.EVIDENCE || 'artifacts/evidence'
await mkdir(dest, { recursive: true })
const code = await build({
  stdin: {
    contents:
      "export { Physics } from './src/engine/physics.ts'; export { stressGraph } from './src/core/samples.ts'",
    resolveDir: process.cwd(),
  },
  target: 'node22',
  platform: 'node',
  format: 'esm',
  bundle: true,
  write: false,
})
const { Physics, stressGraph } = await import(
  'data:text/javascript;base64,' + Buffer.from(code.outputFiles[0].contents).toString('base64')
)
const report = {
  treeSHA256: createHash('sha256')
    .update(await readFile('src/engine/tree.ts'))
    .digest('hex'),
  method:
    'Initial positions in the public seeded stress graph. Independent direct 2D sum for each target, including every source except itself. Acceleration field and contact validated separately. No springs or time integration.',
  theta: 0.84,
  G: 18,
  K: 119,
  epsilon: 32,
  contact: 0.128,
  sample:
    'All targets for N=2400. For larger graphs, 512 targets at the midpoints of equal index ranges.',
  results: [],
}
for (const n of [2400, 5000, 10000, 20000]) {
  const graph = stressGraph(n)
  const p = new Physics(graph)
  const { x, y, charge: q, mass: m, radius: r, tree } = p
  const targets = n === 2400 ? n : 512
  const fx = new Float64Array(n),
    fy = new Float64Array(n),
    cx = new Float64Array(n),
    cy = new Float64Array(n)
  tree.build(p)
  tree.solve(fx, fy, 0.84, 18, 119, 32, 0)
  const fieldVisits = tree.visits
  tree.solve(cx, cy, 0.84, 0, 0, 32, 0.128)
  const visits = tree.visits
  const ax = new Float64Array(n),
    ay = new Float64Array(n)
  tree.solve(ax, ay, 0.84, 18, 119, 32, 0.128)
  assert.equal(visits, tree.visits)
  assert.ok(visits < (n * (n - 1)) / 10)
  let err = 0,
    norm = 0,
    totalErr = 0,
    totalNorm = 0,
    peak = 0,
    maxContactError = 0,
    contacts = 0
  for (let k = 0; k < targets; k++) {
    const i = Math.floor(((k + 0.5) * n) / targets)
    let ex = 0,
      ey = 0,
      sepX = 0,
      sepY = 0
    for (let j = 0; j < n; j++) {
      if (i === j) continue
      const dx = x[j] - x[i],
        dy = y[j] - y[i]
      const square = dx * dx + dy * dy
      const inverse = 1 / Math.pow(square + 1024, 1.5)
      const factor = (18 * m[j] - (119 * q[i] * q[j]) / m[i]) * inverse
      ex += dx * factor
      ey += dy * factor
      const rad = r[i] + r[j]
      if (square >= rad * rad) continue
      contacts++
      const distance = Math.sqrt(square)
      assert.ok(distance > 1e-5)
      const push = (0.128 * (rad - distance) * m[j]) / (m[j] + m[i])
      sepX -= (dx / distance) * push
      sepY -= (dy / distance) * push
    }
    const err2 = (fx[i] - ex) ** 2 + (fy[i] - ey) ** 2
    err += err2
    norm += ex ** 2 + ey ** 2
    peak = Math.max(peak, Math.sqrt(err2))
    maxContactError = Math.max(maxContactError, Math.hypot(cx[i] - sepX, cy[i] - sepY))
    totalErr += (ax[i] - ex - sepX) ** 2 + (ay[i] - ey - sepY) ** 2
    totalNorm += (ex + sepX) ** 2 + (ey + sepY) ** 2
  }
  const result = {
    nodes: n,
    targets,
    exactPairsForTargets: (n - 1) * targets,
    fieldRmsRelative: Math.sqrt(err / norm),
    maxAbsoluteFieldError: peak,
    contactPairsForTargets: contacts,
    maxAbsoluteContactError: maxContactError,
    fullRmsRelative: Math.sqrt(totalErr / totalNorm),
    directAllTargets: n * (n - 1),
    fieldVisits,
    visitsWithContact: visits,
    cells: tree.cells,
    depth: tree.maxDepth,
  }
  console.log(result)
  assert.ok(result.fieldRmsRelative < 0.1)
  assert.ok(maxContactError < 1e-10)
  assert.ok(result.fullRmsRelative < 0.1)
  report.results.push(result)
}
await writeFile(dest + '/accuracy.json', JSON.stringify(report, null, 2) + '\n')
