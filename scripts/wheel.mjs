/**
 * Playwright trusted-input cross-check. A separate renderer session is opened.
 * The browser handles real DevTools wheel events. Never replace the app clock.
 * Unlike bench.mjs the event rate depends on the Playwright round-trip latency.
 */
import { strict as assert } from 'node:assert'
import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { cpus, loadavg, release, platform, arch } from 'node:os'
import { launch, session, fileURL, evidence } from './harness.mjs'
const val = (k, f) =>
  process.argv
    .find((a) => a.startsWith('--' + k + '='))
    ?.split('=')
    .slice(1)
    .join('=') ?? f
const web = process.argv.includes('--webkit')
const length = Number(val('seconds', 60)),
  count = Number(val('nodes', 2400))
const [width, height, dpr] = val('size', '1920x1080x1').split('x').map(Number)
const name = val('out', evidence + '/wheel-' + (web ? 'webkit' : 'chrome'))
const browser = await launch(web)
const h = await session(browser, width, height, dpr)
const meta = {
  engine: (web ? 'WebKit ' : 'Chrome ') + browser.version(),
  width,
  height,
  dpr,
  count,
  seconds: length,
  date: new Date().toISOString(),
  cpu: cpus()[0].model,
  os: platform() + ' ' + release() + ' ' + arch(),
  load: loadavg(),
  build: createHash('sha256')
    .update(await readFile(new URL(fileURL)))
    .digest('hex'),
  method:
    'Unmodified rAF, Playwright mouse.wheel trusted browser input, cosine zoom at the centre, full graph in view, no screen recorder on the measured page.',
}
const { p, start, wait, click, metric, errors } = h
try {
  await start()
  await click('file')
  await click('samples', '#popover')
  await p.locator('button[data-act=stress][data-value="' + count + '"]').click()
  await p.waitForFunction(
    (n) => GravityMind.metrics().visible === n && GravityMind.metrics().simulation.tick >= 4,
    count,
    { timeout: 120000 },
  )
  await wait(4800)
  await p.mouse.move(width * 0.5, height * 0.5)
  await wait(500)
  const initial = await metric()
  console.log('START', meta.engine, width, height, count, initial.backend, meta.build)
  await p.evaluate(() => {
    window.runFrames = []
    window.inputLog = []
    window.unhook = GravityMind.observeFrames((f) => window.runFrames.push(f))
    window.addEventListener(
      'wheel',
      (e) => {
        window.inputLog.push([performance.now(), e.deltaY, e.isTrusted])
      },
      { capture: true, passive: true },
    )
  })
  const begin = performance.now()
  let previous = 0,
    calls = 0
  while (true) {
    const t = (performance.now() - begin) / 1000
    if (t >= length) break
    const z = 0.233 * (Math.cos(2 * Math.PI * t * 0.44) - 1)
    await p.mouse.wheel(0, (previous - z) / 0.00165)
    previous = z
    calls++
  }
  const data = await p.evaluate(() => {
    window.unhook()
    return { frames: window.runFrames, wheel: window.inputLog }
  })
  const final = await metric()
  const frames = data.frames
  const n = frames.length - 1
  assert.ok(n >= 10)
  const seconds = (frames.at(-1).time - frames[0].time) / 1000
  const f = (v) => Math.round(v * 1000) / 1000
  const spread = (values) => {
    values.sort((a, b) => a - b)
    const at = (p) => f(values[Math.floor(p * (values.length - 1))])
    return { min: at(0), median: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1) }
  }
  const times = frames.slice(1).map((r) => r.delta)
  const measurements = {
    intervals: n,
    seconds: f(seconds),
    fps: f(n / seconds),
    intervalMs: spread(times),
    over25ms: times.filter((d) => d > 25).length,
    over50ms: times.filter((d) => d > 50).length,
    mainDrawMs: spread(frames.map((row) => row.cost)),
    visible: spread(frames.map((row) => row.count)),
    zoom: spread(frames.map((row) => row.zoom)),
    physicsSteps: frames.at(-1).tick - frames[0].tick,
    calls,
    received: data.wheel.length,
    trusted: data.wheel.filter((v) => v[2]).length,
    loadAtEnd: loadavg(),
    errors,
  }
  console.log(measurements)
  await writeFile(name + '.json', JSON.stringify({ meta, initial, final, measurements }, null, 2) + '\n')
  await writeFile(name + '-raw.json', JSON.stringify(data))
  assert.ok(measurements.received > length)
  assert.equal(measurements.trusted, measurements.received)
  assert.equal(measurements.visible.min, count)
  assert.ok(measurements.zoom.max > measurements.zoom.min * 1.29)
  assert.equal(initial.nodes, final.nodes)
  assert.equal(initial.edges, final.edges)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
