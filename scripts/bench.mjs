/**
 * No virtual time, frame caps, screenshot capture or foreground automation during measurement.
 * The benchmark sends ordinary WheelEvents through the application's input path on every
 * rendered frame and counts actual rAF intervals. Run with a visible, active machine.
 */
import { cpus, platform, arch, release, loadavg } from 'node:os'
import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { launch, session, evidence } from './harness.mjs'

const args = process.argv.slice(2)
const arg = (key, defaultValue) =>
  args.find((v) => v.startsWith('--' + key + '='))?.slice(key.length + 3) ?? defaultValue
const web = args.includes('--webkit'),
  seconds = Number(arg('seconds', '15')),
  warmup = Number(arg('warmup', '4'))
const sizes = arg('sizes', '1440x900x1').split(','),
  counts = arg('nodes', '2400,5000,10000').split(',').map(Number)
const out = arg('out', evidence + '/benchmark-' + (web ? 'webkit' : 'chrome') + '.json')
const headless = !args.includes('--headed')
const label = web ? 'WebKit' : 'Chrome'
const browser = await launch(web, { headless })
const cpuLimit = () => {
  if (platform() !== 'darwin') return undefined
  try {
    return (
      Number(
        execFileSync('pmset', ['-g', 'therm'], { encoding: 'utf8' }).match(
          /CPU_Speed_Limit\s*=\s*(\d+)/,
        )?.[1],
      ) || null
    )
  } catch {
    return null
  }
}
const metadata = {
  date: new Date().toISOString(),
  cpu: cpus()[0]?.model,
  threads: cpus().length,
  os: platform() + ' ' + release() + ' ' + arch(),
  engine: label + ' ' + browser.version(),
  headless,
  buildSHA256: createHash('sha256')
    .update(await readFile(process.env.FILE || 'dist/index.html'))
    .digest('hex'),
  documentBytes: (await readFile(process.env.FILE || 'dist/index.html')).length,
  durationSeconds: seconds,
  warmupSeconds: warmup,
  protocol:
    'WheelEvents through live canvas, cosine zoom plus moving focus. Wall-clock rAF samples. All data points and links retained. Browser profiles isolated per scene.',
}
const report = { metadata, results: [] }
console.log(metadata)
try {
  for (const size of sizes) {
    const [w, h, dpr = 1] = size.split('x').map(Number)
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr })
    const page = await ctx.newPage()
    const baseline = await page.evaluate(
      async (len) => {
        const gl = document.createElement('canvas').getContext('webgl2'),
          info = gl?.getExtension('WEBGL_debug_renderer_info')
        const gpu = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : undefined
        await new Promise((r) => requestAnimationFrame(r))
        return await new Promise((resolve) => {
          let start,
            n = 0
          const frame = (t) => {
            if (start == null) start = t
            if (t - start >= len) resolve({ gpu, raf: (n * 1000) / (t - start) })
            else {
              n++
              requestAnimationFrame(frame)
            }
          }
          requestAnimationFrame(frame)
        })
      },
      Math.max(1500, Math.min(5000, seconds * 170)),
    )
    console.log('baseline', size, baseline)
    await ctx.close()
    for (const count of counts) {
      const hnd = await session(browser, w, h, dpr)
      const { p, start, click, metric, errors, shot, wait } = hnd
      const record = { size, requested: count, baseline, loadAvg: loadavg(), speedLimit: cpuLimit() }
      await start()
      if ([2400, 5000, 10000].includes(count)) {
        await click('file')
        await click('samples', '#popover')
        await p.locator('button[data-act=stress][data-value="' + count + '"]').click()
      } else {
        if (!Number.isInteger(count) || count < 1 || count > 20000)
          throw Error('Choose a count between 1 and 20000')
        // Explicitly exercise the open document path for custom counts, including
        // the 20,000-idea import ceiling. Use the same deterministic generator.
        const { build } = await import('esbuild')
        const out = await build({
          entryPoints: ['src/core/samples.ts'],
          platform: 'node',
          target: 'node20',
          format: 'esm',
          bundle: true,
          write: false,
        })
        const module = await import(
          'data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].contents).toString('base64')
        )
        const g = module.stressGraph(count)
        const buffer = Buffer.from(JSON.stringify({ format: 'gravitymind', version: 1, ...g }))
        record.importBytes = buffer.length
        await p
          .locator('#input-file')
          .setInputFiles(
            { name: 'large.gravitymind.json', mimeType: 'application/json', buffer },
            { timeout: 120000 },
          )
      }
      await p.waitForFunction(
        (n) => {
          const m = window.GravityMind.metrics()
          return m.visible === n && m.simulation.tick >= 4
        },
        count,
        { timeout: 120000 },
      )
      await wait(warmup * 1000)
      if (args.includes('--panel')) {
        await click('stats')
        await wait(900)
      }
      record.initial = await metric()
      const data = await p.evaluate(
        async ({ seconds, panel }) => {
          const gm = window.GravityMind
          const el = document.getElementById('field'),
            r = el.getBoundingClientRect()
          const frames = []
          let start,
            prev = 0
          if (panel) document.querySelector('[data-act=benchmark]').click()
          return new Promise((resolve) => {
            const unsub = gm.observeFrames((f) => {
              if (start === undefined) start = f.time
              const t = (f.time - start) / 1000
              frames.push(f)
              if (t >= seconds) {
                unsub()
                resolve(frames)
                return
              }
              if (!panel) {
                const angle = 2 * Math.PI * t * 0.43
                const z = 0.219 * (Math.cos(angle) - 1)
                // A real wheel event enters the same handler used for interactive zoom.
                const wheel = new WheelEvent('wheel', {
                  bubbles: true,
                  cancelable: true,
                  deltaMode: 0,
                  deltaY: (prev - z) / 0.00165,
                  deltaX: 0,
                  clientX: r.left + r.width * (0.5 + 0.046 * Math.sin(angle * 0.5)),
                  clientY: r.top + r.height * (0.5 + 0.036 * Math.cos(angle * 0.5)),
                })
                el.dispatchEvent(wheel)
                prev = z
              }
            })
          })
        },
        { seconds, panel: args.includes('--panel') },
      )
      record.final = await metric()
      const rounded = (n) => Math.round(n * 1000) / 1000
      const stats = (a) => {
        a.sort((x, y) => x - y)
        const at = (p) => rounded(a[Math.floor((a.length - 1) * p)] ?? 0)
        return { min: at(0), median: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1) }
      }
      const frames = data.slice(1),
        dt = data.at(-1).time - data[0].time
      const ticks = frames.filter((f, i) => f.tick !== data[i].tick)
      const detail = {
        intervals: frames.length,
        ms: rounded(dt),
        fps: rounded((frames.length * 1000) / dt),
        frameIntervalMs: stats(frames.map((f) => f.delta)),
        mainThreadDrawMs: stats(frames.map((f) => f.cost)),
        visible: stats(data.map((f) => f.count)),
        zoom: stats(data.map((f) => f.zoom)),
        slowOver25ms: frames.filter((f) => f.delta > 25).length,
        slowOver50ms: frames.filter((f) => f.delta > 50).length,
        workerSteps: frames.at(-1).tick - data[0].tick,
        workerSamples: ticks.length,
        workerMs: stats(ticks.map((f) => f.step)),
        speedLimitEnd: cpuLimit(),
        loadAvgEnd: loadavg(),
      }
      if (args.includes('--raw'))
        await writeFile(
          out.replace(/\.json$/, '') + '-' + count + '-' + size + '-frames.json',
          JSON.stringify(data),
        )
      console.log(label, count, size, detail)
      Object.assign(record, detail, { errors })
      report.results.push(record)
      await writeFile(out, JSON.stringify(report, null, 2) + '\n')
      if (args.includes('--shots')) await shot('bench-' + label + '-' + count + '-' + size)
      if (errors.length || record.visible.min < count || record.zoom.max - record.zoom.min < 0.001)
        process.exitCode = 1
      await p.context().close()
    }
  }
} finally {
  await browser.close()
}
