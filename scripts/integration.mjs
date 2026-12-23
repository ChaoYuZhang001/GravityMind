/**
 * More browser tests for the shipped file. Uses separate profiles and temporary
 * documents. CAPABILITY tests deliberately switch off specific browser APIs.
 */
import { strict as assert } from 'node:assert'
import { writeFile, readFile } from 'node:fs/promises'
import { launch, session, evidence } from './harness.mjs'
const web = process.argv.includes('--webkit')
const engine = web ? 'webkit' : 'chrome'
const browser = await launch(web)
const passed = []
const pass = (name) => {
  passed.push(name)
  console.log('PASS', name)
}
const load = async (h, g) => {
  await h.p
    .locator('#input-file')
    .setInputFiles({
      name: 'concepts.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(g)),
    })
  await h.p.waitForFunction((n) => window.GravityMind.snapshot().name === n, g.name)
}
const dataset = {
  name: '跨主题验证',
  format: 'gravitymind',
  version: 1,
  nodes: Array.from({ length: 380 }, (_, i) => ({
    id: 'q' + i,
    title:
      ['支持弹性工作时间', '禁止弹性工作时间', '风力发电', '太阳能发电', '碳排放', '碳减排'][i] ??
      '视野 ' + (i % 38) + ' 案例 ' + i,
    x: ((i % 20) - 9.5) * 130,
    y: (Math.floor(i / 20) - 9) * 103,
    mass: 2,
    charge: (i % 4) - 1,
    tags: i < 6 ? [] : ['项目' + (i % 23)],
    color: ['teal', 'blue', 'purple', 'rose', 'orange'][i % 5],
  })),
  edges: [{ id: 'kept', from: 'q10', to: 'q16', kind: 'attract', reason: '手动决策' }],
  exclusions: [['q4', 'q5']],
}
const same = (edge, a, b) => [edge.from, edge.to].sort().join('|') === [a, b].sort().join('|')
let h
try {
  h = await session(browser)
  const { p, start, metric, click, wait, errors, doc } = h
  const traffic = []
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) traffic.push(r.url().split('?')[0])
  })
  await start()
  await load(h, dataset)
  await p.waitForFunction(
    () =>
      window.GravityMind.metrics().visible === 380 && window.GravityMind.metrics().simulation.tick > 3,
  )
  assert.equal((await metric()).history, 1)
  await click('settings', '#top')
  await click('relink', '#side')
  await p.waitForFunction(() => window.GravityMind.metrics().revision === 2, null, { timeout: 90000 })
  const g = await doc()
  assert.ok(g.edges.length > 400)
  assert.ok(g.edges.some((e) => same(e, 'q0', 'q1') && e.kind === 'conflict'))
  assert.ok(g.edges.some((e) => same(e, 'q2', 'q3') && e.kind === 'attract'))
  assert.ok(!g.edges.some((e) => same(e, 'q4', 'q5')))
  assert.equal(g.edges.find((e) => e.id === 'kept').reason, '手动决策')
  pass('380 nodes through the semantic worker, explicit connection and manual suppression preserved')
  await click('close')
  await click('undo', '#top')
  assert.equal((await doc()).edges.length, 1)
  await click('redo', '#top')
  assert.deepEqual((await doc()).edges, g.edges)
  pass('undo and redo restore the exact graph before and after asynchronous analysis')
  const pending = p.waitForEvent('download')
  await click('file')
  await click('png', '#popover')
  const dl = await pending
  const png = await readFile(await dl.path())
  assert.equal(png.readUInt32BE(0), 0x89504e47)
  assert.equal(png.readUInt32BE(16), 1440)
  assert.ok(png.length > 32000)
  await writeFile(evidence + '/dense-export-' + engine + '.png', png)
  pass('export dense GPU graph to PNG')
  const redux = {
    ...dataset,
    name: '批量导入测试',
    nodes: dataset.nodes.slice(0, 6),
    edges: [],
    exclusions: [],
  }
  await load(h, redux)
  await click('settings', '#top')
  await p.locator('#side [data-act=steps][data-value="5"]').click()
  await p.locator('#side [data-key=reduced]').click()
  await click('close')
  await click('infer', '#top')
  await p.waitForFunction(
    () => document.querySelector('.reaction-title')?.textContent === '推演完成',
    null,
    { timeout: 60000 },
  )
  const nodes = (await doc()).nodes
  assert.equal(nodes.length, 11)
  for (let i = 7; i < 11; i++) assert.equal(nodes[i].trace.parents[0], nodes[i - 1].id)
  assert.deepEqual(
    nodes.slice(-5).map((n) => n.trace.depth),
    [1, 2, 3, 4, 5],
  )
  pass('five-step derivation follows previous results in reduced-motion mode')
  assert.deepEqual(traffic, [])
  assert.deepEqual(errors, [])
  pass('all recorded operations offline without external network requests')
  await p.context().close()

  h = await session(browser, 1280, 760)
  await h.p.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      if (type === 'webgl2') return null
      return orig.call(this, type, ...rest)
    }
    Object.defineProperty(window, 'Worker', { value: undefined })
    Object.defineProperty(window, 'indexedDB', { value: undefined })
  })
  await h.start()
  await load(h, dataset)
  await h.p.waitForFunction(() => window.GravityMind.metrics().simulation.tick >= 5)
  const state = await h.metric()
  assert.equal(state.storage, 'LocalStorage')
  assert.equal(state.backend, 'Canvas 2D')
  assert.equal(state.simulation.worker, false)
  assert.equal(state.nodes, 380)
  assert.equal(state.visible, 380)
  await h.wait(1250)
  await h.p.reload({ waitUntil: 'load', timeout: 90000 })
  await h.p.waitForFunction(() => window.GravityMind?.metrics().rendered > 3)
  assert.equal((await h.doc()).name, dataset.name)
  assert.deepEqual(h.errors, [])
  pass(
    'Canvas 2D, main-thread physics and localStorage recovery when three browser capabilities are absent',
  )
  await h.p.context().close()
  await writeFile(
    evidence + '/integration-' + engine + '.json',
    JSON.stringify({ engine, browser: browser.version(), tests: passed }, null, 2) + '\n',
  )
} catch (e) {
  console.error(e)
  await h?.shot(engine + '-integration-failure').catch(() => {})
  process.exitCode = 1
} finally {
  await browser.close()
}
