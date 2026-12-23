/**
 * Verify the delivered MP4 through the browser's native file and media path.
 * The temporary offline player is muted so this check never changes system audio.
 */
import assert from 'node:assert/strict'
import { writeFile, rm, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { launch, evidence } from '../harness.mjs'

const web = process.argv.includes('--webkit')
const proof = process.argv.includes('--proof')
const source =
  process.argv.find((a) => a.startsWith('--mp4='))?.slice(6) ||
  resolve(process.env.FILM_DIR || 'artifacts/movie', 'showcase.mp4')
const name = web ? 'webkit' : 'chrome'
const html = resolve(evidence, 'player-' + process.pid + '.html')
const url = pathToFileURL(source).href
const movie = await readFile(source)
const plan = JSON.parse(await readFile(new URL('./plan.json', import.meta.url)))
const expected = plan.scenes.reduce((v, s) => v + s.length, 0)
const result = {
  engine: name,
  mp4SHA256: createHash('sha256').update(movie).digest('hex'),
  sourceBytes: movie.length,
  probes: [],
  errors: [],
}
const browser = await launch(web)
try {
  result.browser = browser.version()
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  p.setDefaultTimeout(65000)
  p.on('pageerror', (err) => result.errors.push(err.message))
  await writeFile(
    html,
    '<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#0b1020}video{width:100vw;height:100vh}</style><video id="movie" preload="auto" playsinline muted src="' +
      url.replaceAll('&', '&amp;').replaceAll('"', '&quot;') +
      '"></video>',
  )
  await p.goto(pathToFileURL(html).href, { waitUntil: 'domcontentloaded' })
  await p.waitForFunction(() => {
    const v = document.querySelector('video')
    return v.readyState >= 2 || !!v.error
  })
  result.metadata = await p.evaluate(() => {
    const v = document.querySelector('video')
    return {
      duration: v.duration,
      width: v.videoWidth,
      height: v.videoHeight,
      canPlayType: v.canPlayType('video/mp4; codecs="avc1.64002a, mp4a.40.2"'),
      error: v.error?.code ?? null,
    }
  })
  console.log(result.engine, result.browser, result.metadata)
  assert.equal(result.metadata.error, null)
  assert.equal(result.metadata.width, 1920)
  assert.equal(result.metadata.height, 1080)
  if (!proof) assert.ok(Math.abs(result.metadata.duration - expected) < 0.025)
  for (const time of proof
    ? [0.2, 6.3, 14.2]
    : [0.2, 17.8, 29.85, 36.06, 45.3, 58.7, 62.4, 67.15, 74.78]) {
    const probe = await p.evaluate(async (t) => {
      const v = document.querySelector('video')
      v.pause()
      v.muted = true
      const seek = new Promise((ok, fail) => {
        v.addEventListener('seeked', ok, { once: true })
        v.addEventListener('error', () => fail(new Error('Media error ' + v.error?.code)), {
          once: true,
        })
      })
      v.currentTime = t
      await seek
      const actual = v.currentTime
      const sample = { target: t, actual, error: v.error?.code ?? null }
      const stats = v.getVideoPlaybackQuality?.()
      await v.play()
      const start = performance.now()
      while (v.currentTime - actual < 0.28 && !v.ended && !v.error) {
        if (performance.now() - start > 45000) throw Error('No playback after seek to ' + t)
        await new Promise((res) => setTimeout(res, 35))
      }
      v.pause()
      sample.atPause = v.currentTime
      sample.error = v.error?.code ?? null
      sample.ready = v.readyState
      if (stats)
        sample.framesSincePlay = v.getVideoPlaybackQuality().totalVideoFrames - stats.totalVideoFrames
      return sample
    }, time)
    console.log('Native seek and playback', probe.target, probe.actual, probe.atPause, probe.error)
    assert.equal(probe.error, null)
    assert.ok(Math.abs(probe.actual - time) < 0.08)
    assert.ok(probe.atPause > probe.actual + 0.1)
    result.probes.push(probe)
  }
  assert.deepEqual(result.errors, [])
  await writeFile(
    resolve(evidence, (proof ? 'proof-' : '') + 'playback-' + name + '.json'),
    JSON.stringify(result, null, 2) + '\n',
  )
} finally {
  await browser.close()
  await rm(html, { force: true })
}
