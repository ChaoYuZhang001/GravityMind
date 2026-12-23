/* Build an offline, self-contained frame inspector from the actual verified logs. */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const target = resolve(root, 'verification')
const file = (n) => resolve(target, 'benchmarks', n + '.json')
const json = (n) => JSON.parse(readFileSync(file(n)))
const read = (n) => readFileSync(resolve(here, n), 'utf8')
const sha = createHash('sha256')
  .update(readFileSync(resolve(root, 'dist/index.html')))
  .digest('hex')
const tests = []
function prepare({ label, meta, entry, log, rawFile, mode }) {
  const raw = json(rawFile)
  const frames = raw.frames ?? raw
  const events = raw.wheel
  const start = frames[0].time
  const dt = frames.at(-1).time - start
  const steps = frames.at(-1).tick - frames[0].tick
  const deltas = frames
    .slice(1)
    .map((f) => f.delta)
    .sort((a, b) => a - b)
  const p = (q) => deltas[Math.floor((deltas.length - 1) * q)]
  const count = entry.initial.nodes
  assert.equal(Math.min(...frames.map((f) => f.count)), count)
  const info = {
    label,
    engine: meta.engine,
    mode,
    id: log + '-' + count,
    size: entry.size ?? meta.size ?? [meta.width, meta.height, meta.dpr].join('x'),
    count,
    edges: entry.initial.edges,
    steps,
    fps: (deltas.length * 1000) / dt,
    stepHz: (steps * 1000) / dt,
    duration: dt / 1000,
    intervals: deltas.length,
    over25: deltas.filter((d) => d > 25).length,
    median: p(0.5),
    p95: p(0.95),
    max: p(1),
    date: meta.date,
    visits: entry.initial.simulation.visits,
    backend: entry.initial.backend,
    load: entry.loadAvg ?? meta.load,
    trusted: events?.filter((a) => a[2]).length,
    firstInputMs: events?.[0]?.[0] - start,
    log: log + '.json',
    raw: rawFile + '.json',
    // Times and intervals in tenths of a millisecond, zoom in 1/100 of a percent.
    trace: frames
      .slice(1)
      .map((f) => [
        Math.round((f.time - start) * 10),
        Math.round(f.delta * 10),
        Math.round(f.cost * 10),
        Math.round(f.zoom * 10000),
        f.tick - frames[0].tick,
      ]),
  }
  tests.push(info)
}
for (const key of ['wheel-chrome', 'wheel-webkit']) {
  const entry = json(key)
  prepare({ label: '滚轮输入', meta: entry.meta, entry, log: key, rawFile: key + '-raw', mode: 'wheel' })
}
for (const [log, label] of [
  ['scale-1', '移动焦点'],
  ['retina', '高分屏'],
  ['capacity', '导入上限'],
  ['webkit-scale', '移动焦点'],
  ['panel-scale', '内置测试'],
]) {
  const { metadata, results } = json(log)
  for (const t of results)
    prepare({
      label,
      meta: metadata,
      entry: t,
      log,
      rawFile: log + '-' + t.requested + '-' + t.size + '-frames',
      mode: log === 'panel-scale' ? 'panel' : 'auto',
    })
}
for (const key of ['endurance-chrome', 'endurance-repeat']) {
  if (!existsSync(file(key))) continue
  const entry = json(key)
  prepare({
    label: key === 'endurance-chrome' ? '深色长测' : '长测复测',
    meta: entry.metadata,
    entry,
    log: key,
    rawFile: key + '-raw',
    mode: 'endurance',
  })
}
const html = read('report.html')
  .replace('/*STYLE*/', () => read('style.css'))
  .replace('/*CODE*/', () => read('chart.js'))
  .replace('<!--RUNS-->', () => JSON.stringify({ sha, tests }).replaceAll('<', '\\u003c'))
writeFileSync(resolve(target, 'index.html'), html)
console.log(
  'verification/index.html',
  tests.length,
  'runs,',
  tests.reduce((s, t) => s + t.trace.length, 0),
  'frame intervals',
)
