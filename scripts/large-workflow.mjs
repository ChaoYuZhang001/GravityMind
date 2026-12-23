/**
 * A non-performance acceptance run. Start with 2,400 disconnected user ideas,
 * rebuild semantics, cancel and repeat, derive new ideas and exercise durable
 * history, the native file download, and reimport. No app clock replacement.
 */
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { evidence, fileURL, launch, session } from './harness.mjs'
const web = process.argv.includes('--webkit')
const name = web ? 'webkit' : 'chrome'
const label = '工作方式与公共空间'
const titles = [
  '支持弹性工作时间',
  '禁止弹性工作时间',
  '太阳能发电',
  '风力发电',
  'Allow remote work',
  'Ban remote work',
  '增加公共交通预算',
  '降低公共交通预算',
  '自行车出行',
  '共享单车',
]
const streams = [
  '城市街区',
  '气候观察',
  '产品设计',
  '课堂教学',
  '正念训练',
  '研究实验',
  '社区规划',
  '水资源',
  '协作工具',
  '阅读记录',
  '用户访谈',
  '环境治理',
]
const g = {
  format: 'gravitymind',
  version: 1,
  name: label,
  nodes: Array.from({ length: 2400 }, (_, i) => {
    const topic = streams[Math.floor(i / 20) % streams.length]
    return {
      id: 'k' + i,
      title: titles[i] ?? topic + ' · 样本 ' + i,
      x: ((i % 60) - 29.5) * 140,
      y: (Math.floor(i / 60) - 19.5) * 100,
      mass: 1 + (i % 10) * 0.3,
      charge: ((i % 7) - 3) * 0.5,
      tags: i < 10 ? [] : [topic, '专题' + Math.floor(i / 20)],
      color: ['teal', 'blue', 'orange', 'purple', 'rose'][i % 5],
    }
  }),
  edges: [{ id: 'manual', from: 'k50', to: 'k77', kind: 'attract', reason: '跨领域的人工注记' }],
  exclusions: [['k8', 'k9']],
}
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
// Imported objects may have different key order. Keep all values and array order.
const graphKey = (doc) =>
  sha(
    JSON.stringify([doc.name, doc.nodes, doc.edges, doc.exclusions], (_key, v) => {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return v
      return Object.fromEntries(
        Object.keys(v)
          .sort()
          .map((key) => [key, v[key]]),
      )
    }),
  )
const buffer = Buffer.from(JSON.stringify(g))
const browser = await launch(web)
const report = {
  browser: browser.version(),
  engine: name,
  build: sha(await readFile(new URL(fileURL))),
  input: { sha256: sha(buffer), bytes: buffer.length, nodes: g.nodes.length, edges: g.edges.length },
  checks: [],
}
const pass = (message) => {
  console.log('PASS', message)
  report.checks.push(message)
}
try {
  const { p, start, metric, doc, click, wait, errors } = await session(browser, 1920, 1080)
  p.setDefaultTimeout(120000)
  let requests = 0
  p.on('request', (r) => {
    if (/^https?:/i.test(r.url())) requests++
  })
  const file = (b) =>
    p
      .locator('#input-file')
      .setInputFiles({ name: 'workspace.gravitymind.json', mimeType: 'application/json', buffer: b })
  await start()
  await file(buffer)
  await p.waitForFunction(
    () =>
      GravityMind.metrics().nodes === 2400 &&
      GravityMind.metrics().visible === 2400 &&
      GravityMind.metrics().simulation.tick > 3,
  )
  report.rendering = (await metric()).backend
  pass('2,400 ideas imported with one manual edge, one exclusion, all visible')
  await click('settings', '#top')
  // Abort in the same task so this test also covers fast devices.
  const cancelled = await p.locator('#side [data-act="relink"]').evaluate((b) => {
    b.click()
    const running = b.textContent.includes('取消识别')
    b.click()
    return running
  })
  assert.ok(cancelled)
  await p.waitForFunction(() =>
    document.querySelector('#side [data-act=relink]')?.textContent.includes('重新识别'),
  )
  assert.equal((await metric()).revision, 1)
  assert.equal((await metric()).edges, 1)
  pass('semantic analysis cancelled without a partial revision')
  await click('relink', '#side')
  await p.waitForFunction(() => GravityMind.metrics().revision === 2)
  const linked = await doc()
  const same = (a, b) =>
    linked.edges.find((e) => [e.from, e.to].sort().join('|') === [a, b].sort().join('|'))
  const automatic = linked.edges.filter((e) => e.source === 'semantic')
  report.analysis = {
    edges: linked.edges.length,
    semantic: automatic.length,
    conflict: automatic.filter((e) => e.kind === 'conflict').length,
  }
  assert.ok(automatic.length > 2400)
  assert.equal(same('k0', 'k1')?.kind, 'conflict')
  assert.equal(same('k2', 'k3')?.kind, 'attract')
  assert.equal(same('k4', 'k5')?.kind, 'conflict')
  assert.equal(same('k6', 'k7')?.kind, 'conflict')
  assert.ok(!same('k8', 'k9'))
  assert.equal(same('k50', 'k77')?.reason, '跨领域的人工注记')
  pass(
    'CJK and English conflicts, affinity, exclusions and manual overrides after a full semantic rebuild',
  )
  await click('close', '#side')
  await click('undo', '#top')
  assert.equal((await metric()).edges, 1)
  await click('redo', '#top')
  assert.equal(graphKey(await doc()), graphKey(linked))
  pass('whole-graph undo and redo return identical nodes, edges and exclusions')
  await click('infer', '#top')
  await p.waitForFunction(() => document.querySelector('.reaction-title')?.textContent === '推演完成')
  const branched = await doc()
  assert.equal(branched.nodes.length, 2403)
  const children = branched.nodes.slice(-3)
  assert.deepEqual(
    children.map((n) => n.trace.depth),
    [1, 2, 3],
  )
  for (let i = 1; i < 3; i++) assert.ok(children[i].trace.parents.includes(children[i - 1].id))
  report.chain = children.map((n) => ({ title: n.title, rule: n.trace.rule, depth: n.trace.depth }))
  pass('three live reaction steps on the large canvas, previous result used as a premise')
  await click('finishInference', '#side')
  await click('undo', '#top')
  assert.equal((await metric()).nodes, 2402)
  await click('redo', '#top')
  assert.equal(graphKey(await doc()), graphKey(branched))
  await wait(1300)
  await p.waitForFunction(
    () => document.querySelector('[data-act=save]')?.dataset.tip === '已保存到本机',
  )
  await p.reload({ waitUntil: 'load' })
  await p.waitForFunction(
    () => window.GravityMind?.metrics().revision === 5 && window.GravityMind.metrics().rendered > 3,
  )
  assert.equal(graphKey(await doc()), graphKey(branched))
  assert.equal((await metric()).history, 5)
  pass('IndexedDB restores the five-revision book and derived provenance on reload')
  const download = p.waitForEvent('download')
  await click('file')
  await click('export', '#popover')
  const d = await download
  assert.equal(await d.failure(), null)
  const bytes = await readFile(await d.path())
  const saved = JSON.parse(bytes)
  assert.equal(graphKey(saved), graphKey(branched))
  await file(bytes)
  await p.waitForFunction(
    () => GravityMind.metrics().history === 1 && GravityMind.metrics().nodes === 2403,
  )
  const back = await doc()
  // A separate structural comparison also checks every field of every record.
  for (const group of ['nodes', 'edges', 'exclusions']) {
    assert.equal(back[group].length, saved[group].length)
    for (let i = 0; i < saved[group].length; i++) assert.deepEqual(back[group][i], saved[group][i])
  }
  assert.equal(graphKey(back), graphKey(saved))
  report.reorderedKeys = back.nodes.filter(
    (n, i) => JSON.stringify(Object.keys(n)) !== JSON.stringify(Object.keys(saved.nodes[i])),
  ).length
  report.equalFields = true
  report.exported = {
    nodes: back.nodes.length,
    edges: back.edges.length,
    bytes: bytes.length,
    reimportMatches: true,
  }
  pass('native JSON download and reimport into a new one-revision workspace preserve the whole graph')
  report.httpRequests = requests
  report.errors = errors
  assert.equal(requests, 0)
  assert.deepEqual(errors, [])
  await writeFile(evidence + '/large-workflow-' + name + '.json', JSON.stringify(report, null, 2) + '\n')
  console.log('Verified', report.analysis, report.exported)
} finally {
  await browser.close()
}
