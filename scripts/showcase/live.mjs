/**
 * Record the performance inspector independently of all frame-stepped shots.
 * This page has no instrumentation that changes timers, rAF, performance.now or the worker.
 * The built-in 10-second benchmark finishes before screen capture begins. The
 * interactive live readouts remain visible. Preserve every source timestamp.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { strict as assert } from 'node:assert'
import { launch, session } from '../harness.mjs'
import { work, fps, encode } from './media.mjs'
const plan = JSON.parse(await readFile(new URL('./plan.json', import.meta.url)))
const length = plan.scenes.find((s) => s.id === 'live').length + plan.overlap
const count = Math.round(length * fps)
const browser = await launch()
const [width, height, scale] = process.argv.includes('--retina') ? [1440, 810, 4 / 3] : [1920, 1080, 1]
const name = process.env.LIVE_TAKE || 'live'
const h = await session(browser, width, height, scale)
const { p, wait, start, metric, click, errors } = h
const cdp = await p.context().newCDPSession(p)
let encoder
try {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: scale,
    mobile: false,
    screenWidth: width,
    screenHeight: height,
  })
  await start()
  await click('layers', '#corner')
  await p.locator('#popover [data-key=dark]').click()
  await p.keyboard.press('Escape')
  await click('file')
  await click('samples', '#popover')
  await p.locator('dialog [data-value="2400"]').click()
  await p.waitForFunction(() => window.GravityMind.metrics().simulation.tick > 10, null, {
    timeout: 120000,
  })
  await wait(3200)
  await click('stats', '#hud')
  await wait(950)
  console.log('live test begins', new Date().toISOString())
  await p.evaluate(() => {
    window.benchFrames = []
    window.stopSampling = GravityMind.observeFrames((f) => window.benchFrames.push(f))
  })
  await click('benchmark', '#side')
  await p.mouse.move((width - 346) / 2, height / 2 + 16)
  await p.waitForFunction(
    () => document.querySelector('#bench-result')?.textContent.includes('P95'),
    null,
    { timeout: 60000 },
  )
  await wait(730)
  const test = await p.evaluate(() => {
    window.stopSampling()
    return { result: document.querySelector('#bench-result').innerText, frames: window.benchFrames }
  })
  const before = await metric()
  console.log('live test', test.result, 'before capture', before.fps, before.backend)
  assert.equal(before.visible, 2400)
  assert.equal(before.simulation.worker, true)
  await writeFile(work + '/' + name + '-measurement.json', JSON.stringify(test))
  await p.screenshot({ path: work + '/' + name + '-measurement.png' })
  await wait(450)
  const data = [],
    times = []
  let done, fail
  const enough = new Promise((resolve, reject) => {
    done = resolve
    fail = reject
  })
  const timer = setTimeout(
    () => fail(new Error('Insufficient compositor frames ' + data.length)),
    150000,
  )
  let last = 0
  cdp.on('Page.screencastFrame', (msg) => {
    void cdp.send('Page.screencastFrameAck', { sessionId: msg.sessionId }).catch(() => {})
    if (data.length >= count) return
    const i = data.length
    if (i > 0 && msg.metadata.timestamp <= times.at(-1)) return
    data.push(Buffer.from(msg.data, 'base64'))
    times.push(msg.metadata.timestamp)
    if (i % 60 === 0) console.log('live captured', i, Math.round((times.at(-1) - times[0]) * 1000), 'ms')
    if (i === count - 1) {
      clearTimeout(timer)
      done()
      return
    }
    // A slow manual zoom gesture. No benchmark is active while recording.
    const u = (i + 1) / (count - 1),
      z = -0.103 * (1 - Math.cos(u * Math.PI * 2))
    if (!process.argv.includes('--stationary')) {
      void p.mouse.wheel(0, (last - z) / 0.00165).catch(fail)
      last = z
    }
  })
  try {
    await cdp.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 98,
      maxWidth: 1920,
      maxHeight: 1080,
      everyNthFrame: 1,
    })
    await enough
  } finally {
    clearTimeout(timer)
    await cdp.send('Page.stopScreencast')
  }
  const after = await metric()
  assert.equal(after.visible, 2400)
  assert.deepEqual(errors, [])
  await p.context().close()
  const duration = times.at(-1) - times[0]
  console.log(
    'wall clock',
    duration,
    'seconds,',
    ((count - 1) / duration).toFixed(2),
    'capture frames/s',
  )
  encoder = encode(name, 'jpeg')
  for (const frame of data) await encoder.put(frame)
  const stream = await encoder.finish()
  assert.equal(+stream.nb_frames, count)
  const report = {
    id: 'live',
    description:
      'Direct Chrome screencast of the live dashboard after the wall-clock 10 s zoom test. Each consecutive source frame used once in order at 60 fps. Includes screen capture overhead in the live readout.',
    frames: count,
    css: [width, height],
    deviceScaleFactor: scale,
    pixels: [stream.width, stream.height],
    browser: browser.version(),
    timestamps: times,
    sourceSeconds: duration,
    test: test.result,
    before,
    after,
    errors,
    cues: [],
  }
  await writeFile(work + '/' + name + '.json', JSON.stringify(report, null, 2))
  console.log('live done', stream.width, stream.height, stream.nb_frames)
  assert.equal(stream.width, 1920)
  assert.equal(stream.height, 1080)
} catch (e) {
  encoder?.stop()
  console.error(e)
  process.exitCode = 1
} finally {
  await browser.close()
}
