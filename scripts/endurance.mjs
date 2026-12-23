/**
 * Longer dark-mode run, starting from the public example file. Compare the
 * browser frame timestamps with an independent performance.now() reading
 * taken just after each draw. This test never invokes the movie clock.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cpus, loadavg, platform, release, arch } from 'node:os'
import { readFile, writeFile } from 'node:fs/promises'
import { launch, session, evidence, fileURL } from './harness.mjs'

const seconds = Number(process.argv.find((k) => k.startsWith('--seconds='))?.split('=')[1] || 120)
assert.ok(Number.isFinite(seconds) && seconds > 1)
const web = process.argv.includes('--webkit')
const output =
  process.argv.find((v) => v.startsWith('--out='))?.slice(6) ||
  evidence + '/endurance-' + (web ? 'webkit' : 'chrome')
const browser = await launch(web)
const metadata = {
  date: new Date().toISOString(),
  engine: (web ? 'WebKit ' : 'Chrome ') + browser.version(),
  os: [platform(), release(), arch()].join(' '),
  cpu: cpus()[0].model,
  load: loadavg(),
  size: '1920x1080x1',
  scene: 'galaxy-2400.gravitymind.json',
  theme: 'dark',
  targetSeconds: seconds,
  input: 'Playwright mouse.wheel on production HTML, trusted browser events',
  buildSHA256: createHash('sha256')
    .update(await readFile(new URL(fileURL)))
    .digest('hex'),
}
const rounded = (v) => Math.round(v * 1000) / 1000
const stats = (v) => {
  v.sort((a, b) => a - b)
  const at = (p) => rounded(v[Math.floor((v.length - 1) * p)])
  return { min: at(0), median: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1) }
}
try {
  const { p, start, metric, wait, click, errors } = await session(browser, 1920, 1080, 1)
  await start()
  await click('layers', '#corner')
  await p.locator('#popover [data-key=dark]').click()
  await p.keyboard.press('Escape')
  await p.locator('#input-file').setInputFiles('examples/' + metadata.scene)
  await p.waitForFunction(
    () => {
      const m = GravityMind.metrics()
      return (
        document.documentElement.classList.contains('dark') &&
        m.visible === 2400 &&
        m.simulation.tick > 4
      )
    },
    undefined,
    { timeout: 120000 },
  )
  await p.mouse.move(960, 540)
  await wait(5000)
  const initial = await metric()
  console.log('start', metadata, initial.backend, initial.nodes, initial.edges)
  await p.evaluate(() => {
    const frames = [],
      wheel = [],
      slowFrames = []
    let observer
    if (PerformanceObserver.supportedEntryTypes?.includes('long-animation-frame')) {
      observer = new PerformanceObserver((list) => {
        for (const e of list.getEntries()) slowFrames.push([e.startTime, e.duration, e.blockingDuration])
      })
      observer.observe({ type: 'long-animation-frame' })
    }
    const listen = (e) => wheel.push([performance.now(), e.deltaY, e.isTrusted])
    window.addEventListener('wheel', listen, { capture: true, passive: true })
    const off = GravityMind.observeFrames((frame) => {
      frame.submitted = performance.now()
      frames.push(frame)
    })
    window.endMeasure = () => {
      off()
      window.removeEventListener('wheel', listen, true)
      observer?.disconnect()
      return { frames, wheel, slowFrames: observer ? slowFrames : undefined }
    }
  })
  const began = performance.now()
  let calls = 0,
    previous = 0,
    next = 30
  for (;;) {
    const elapsed = (performance.now() - began) / 1000
    if (elapsed >= seconds) break
    // Alternate gentle and brisk zoom cycles while keeping every node in view.
    const z = 0.247 * (Math.cos(2 * Math.PI * 0.39 * elapsed + 0.69 * Math.sin(1.26 * elapsed)) - 1)
    await p.mouse.wheel(0, (previous - z) / 0.00165)
    previous = z
    calls++
    if (elapsed >= next) {
      console.log('elapsed', next, 'seconds, sent', calls, 'wheel calls')
      next += 30
    }
  }
  const raw = await p.evaluate(() => window.endMeasure())
  const final = await metric()
  const { frames, wheel } = raw
  assert.ok(frames.length > 10 && wheel.length > 0)
  const intervals = frames.length - 1
  function summary(key) {
    const dt = frames.at(-1)[key] - frames[0][key]
    const gaps = frames.slice(1).map((r, i) => r[key] - frames[i][key])
    return {
      seconds: rounded(dt / 1000),
      fps: rounded((1000 * intervals) / dt),
      gapMs: stats(gaps),
      over25ms: gaps.filter((v) => v > 25).length,
      over50ms: gaps.filter((v) => v > 50).length,
    }
  }
  const measurements = {
    intervals,
    frameClock: summary('time'),
    afterDraw: summary('submitted'),
    mainDrawMs: stats(frames.map((r) => r.cost)),
    visibility: stats(frames.map((r) => r.count)),
    zoom: stats(frames.map((r) => r.zoom)),
    changedZoomFrames: frames.slice(1).filter((r, i) => r.zoom !== frames[i].zoom).length,
    physicsSteps: frames.at(-1).tick - frames[0].tick,
    longAnimationFrameEntries: raw.slowFrames?.length,
    calls,
    browserEvents: wheel.length,
    trusted: wheel.filter((v) => v[2]).length,
    loadAtEnd: loadavg(),
    errors,
  }
  console.log(measurements)
  await writeFile(
    output + '.json',
    JSON.stringify({ metadata, initial, final, measurements }, null, 2) + '\n',
  )
  await writeFile(output + '-raw.json', JSON.stringify(raw))
  assert.equal(measurements.visibility.min, 2400)
  assert.equal(measurements.browserEvents, measurements.trusted)
  assert.ok(measurements.trusted > seconds)
  assert.ok(measurements.zoom.max > measurements.zoom.min * 1.4)
  assert.equal(initial.nodes, final.nodes)
  assert.equal(initial.edges, final.edges)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
