import { readFile, readdir, writeFile } from 'node:fs/promises'
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { createServer } from 'node:net'
import { launch, session, evidence, fileURL } from './harness.mjs'
import Ajv from 'ajv/dist/2020.js'
const web = process.argv.includes('--webkit')
// Playwright WebKit's simulated offline switch blocks local file and blob
// loads, including File.text(). A local, closed-path proxy rejects all web
// connections in this isolated browser without intercepting those resources.
let proxyHits = 0
const deny = createServer((socket) => {
  proxyHits++
  socket.destroy()
})
let options = {}
if (web) {
  await new Promise((ok, fail) => deny.once('error', fail).listen(0, '127.0.0.1', ok))
  deny.unref()
  options = { proxy: { server: 'http://127.0.0.1:' + deny.address().port } }
}
const browser = await launch(web, options)
const label = web ? 'webkit' : 'chrome'
const schema = JSON.parse(await readFile('docs/gravitymind-v1.schema.json'))
const valid = new Ajv({ allErrors: true }).compile(schema)
const bytes = await readFile(new URL(fileURL))
const digest = createHash('sha256').update(bytes).digest('hex')
const report = {
  engine: label,
  browser: browser.version(),
  htmlSHA256: digest,
  htmlBytes: bytes.length,
  network: web
    ? 'WebKit with a local rejecting network proxy, request counting enabled'
    : 'browser offline',
  httpRequests: 0,
  samples: [],
  errors: [],
}
try {
  const { p, start, wait, metric, shot, errors, doc, click, choose } = await session(
    browser,
    1440,
    810,
    4 / 3,
  )
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) report.httpRequests++
  })
  if (!web) await p.context().setOffline(true)
  await start()
  await p.waitForFunction(() => GravityMind.metrics().simulation.tick >= 3)
  assert.equal((await metric()).simulation.worker, true)
  await wait(1800)
  assert.equal((await metric()).visible, 21)
  await shot('release-' + label)
  for (const file of (await readdir('examples')).filter((f) => f.endsWith('.gravitymind.json')).sort()) {
    const inBuf = await readFile('examples/' + file),
      raw = JSON.parse(inBuf)
    assert.ok(valid(raw), JSON.stringify(valid.errors))
    await p
      .locator('#input-file')
      .setInputFiles({ name: file, mimeType: 'application/json', buffer: inBuf })
    await p.waitForFunction(
      ({ name, n }) =>
        GravityMind.metrics().history === 1 &&
        GravityMind.metrics().nodes === n &&
        GravityMind.snapshot().name === name,
      { name: raw.name, n: raw.nodes.length },
    )
    await p.waitForFunction(() => GravityMind.metrics().simulation.tick >= 4)
    await wait(2600)
    const m = await metric()
    assert.equal(m.nodes, raw.nodes.length)
    assert.equal(m.edges, raw.edges.length)
    assert.equal(m.visible, m.nodes)
    assert.equal(m.simulation.worker, true)
    const data = await doc()
    assert.ok(valid(data))
    assert.deepEqual(
      data.nodes.map((n) => n.id),
      raw.nodes.map((n) => n.id),
    )
    assert.deepEqual(
      data.edges.map((n) => n.id),
      raw.edges.map((n) => n.id),
    )
    report.samples.push({
      file,
      nodes: m.nodes,
      edges: m.edges,
      visible: m.visible,
      renderer: m.backend,
    })
    if (!web) await shot('sample-' + file.split('.')[0])
    console.log('PASS', file, m.nodes, m.edges, m.backend)
  }
  const first = (await doc()).nodes[0]
  const changed = first.title + ' · 离线修订'
  await choose(first.id)
  await p.locator('.node-title').fill(changed)
  await p.locator('.node-title').press('Enter')
  assert.equal((await doc()).nodes[0].title, changed)
  assert.equal((await metric()).history, 2)
  await click('close', '#side')
  await wait(650)
  await click('file')
  await click('library', '#popover')
  const n = await p.locator('dialog .book-row').count()
  assert.equal(n, report.samples.length + 1)
  report.libraryCount = n
  await p.keyboard.press('Escape')
  await p.reload({ waitUntil: 'load', timeout: 120000 })
  await p.waitForFunction(() => window.GravityMind?.metrics().rendered > 5)
  assert.equal((await metric()).nodes, report.samples.at(-1).nodes)
  assert.equal((await doc()).nodes[0].title, changed)
  assert.equal((await metric()).history, 2)
  report.editedAndRestored = true
  report.proxyHits = proxyHits
  assert.equal(proxyHits, 0)
  assert.deepEqual(errors, [])
  assert.equal(report.httpRequests, 0)
  report.errors = errors
  await writeFile(evidence + '/release-' + label + '.json', JSON.stringify(report, null, 2) + '\n')
  console.log('PASS offline release and recovery', label, digest)
} finally {
  await browser.close()
  if (web) deny.close()
}
