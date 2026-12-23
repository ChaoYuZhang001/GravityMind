/**
 * Verify the published measurements with Node alone. No dependencies, browser,
 * network, image readers or native tools required. FFmpeg checks are separate.
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (file) => readFileSync(resolve(root, file))
const data = (file) => JSON.parse(read('verification/' + file + '.json'))
const bench = (name) => data('benchmarks/' + name)
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const html = read('dist/index.html')
const build = digest(html)
const rounded = (x) => Math.round(x * 1000) / 1000
const rows = []

function recalc(name, frames, count, key = 'time') {
  const dt = frames.at(-1)[key] - frames[0][key]
  const n = frames.length - 1
  const steps = frames.at(-1).tick - frames[0].tick
  assert.ok(dt > 0 && n > 0 && steps > 0)
  const deltas = []
  let moved = 0
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i]
    assert.equal(f.count, count)
    assert.ok(f.cost >= 0 && f.zoom > 0)
    if (i === 0) continue
    const prev = frames[i - 1]
    const elapsed = f[key] - prev[key]
    assert.ok(elapsed >= 0 && f.tick >= prev.tick)
    if (key === 'time') assert.ok(Math.abs(f.delta - elapsed) < 1e-5)
    if (f.zoom !== prev.zoom) moved++
    deltas.push(elapsed)
  }
  assert.ok(moved > 50)
  deltas.sort((a, b) => a - b)
  const p95 = rounded(deltas[Math.floor(0.95 * (n - 1))])
  const fps = rounded((1000 * n) / dt)
  const over25 = deltas.filter((t) => t > 25).length
  rows.push({ name, count, intervals: n, seconds: rounded(dt / 1000), fps, p95, over25, steps })
  return { fps, p95, over25, n, steps }
}
function checkRun(run, count) {
  assert.equal(run.initial.nodes, count)
  assert.equal(run.final.nodes, count)
  assert.equal(run.initial.edges, run.final.edges)
  assert.equal(run.initial.simulation.worker, true)
  assert.equal(run.initial.backend, 'WebGL 2')
  assert.deepEqual(run.errors ?? run.measurements.errors, [])
}

const accuracy = data('accuracy')
assert.equal(accuracy.treeSHA256, digest(read('src/engine/tree.ts')))
assert.deepEqual(
  accuracy.results.map((r) => r.nodes),
  [2400, 5000, 10000, 20000],
)
for (const result of accuracy.results) {
  assert.equal(result.exactPairsForTargets, result.targets * (result.nodes - 1))
  assert.ok(result.maxAbsoluteContactError < 1e-10)
  assert.ok(result.fieldRmsRelative < 0.1)
  assert.ok(result.fullRmsRelative < 0.1)
}
for (const engine of ['chrome', 'webkit']) {
  const flow = data('large-workflow-' + engine)
  assert.equal(flow.build, build)
  assert.equal(flow.checks.length, 7)
  assert.equal(flow.analysis.semantic, 7182)
  assert.equal(flow.exported.reimportMatches, true)
  assert.equal(flow.exported.nodes, 2403)
  assert.equal(flow.exported.edges, 7189)
  assert.deepEqual(flow.errors, [])
  assert.equal(flow.httpRequests, 0)
  const release = data('release-' + engine)
  assert.equal(release.htmlSHA256, build)
  assert.equal(release.htmlBytes, html.length)
  assert.equal(release.editedAndRestored, true)
  assert.equal(release.httpRequests, 0)
  assert.deepEqual(release.errors, [])
  assert.equal(release.samples.length, 4)
  for (const sample of release.samples) {
    const doc = JSON.parse(read('examples/' + sample.file))
    assert.equal(doc.nodes.length, sample.nodes)
    assert.equal(doc.edges.length, sample.edges)
  }
  assert.equal(data('qa-' + engine).tests.length, 14)
  assert.equal(data('integration-' + engine).tests.length, 6)
  const name = 'wheel-' + engine
  const row = bench(name)
  const raw = bench(name + '-raw')
  const m = row.measurements
  assert.equal(row.meta.build, build)
  checkRun(row, row.meta.count)
  const r = recalc(name, raw.frames, row.meta.count)
  assert.equal(r.n, m.intervals)
  assert.equal(r.fps, m.fps)
  assert.equal(r.p95, m.intervalMs.p95)
  assert.equal(r.over25, m.over25ms)
  assert.equal(r.steps, m.physicsSteps)
  assert.equal(raw.wheel.length, m.received)
  assert.equal(raw.wheel.filter((e) => e[2] === true).length, m.trusted)
  assert.equal(m.trusted, m.received)
}

for (const name of ['scale-1', 'retina', 'webkit-scale', 'capacity', 'panel-scale']) {
  const { metadata, results } = bench(name)
  if (metadata.buildSHA256) assert.equal(metadata.buildSHA256, build)
  assert.equal(metadata.documentBytes, html.length)
  for (const test of results) {
    const n = test.requested
    checkRun(test, n)
    const frames = bench([name, n, test.size, 'frames'].join('-'))
    const r = recalc(name, frames, n)
    assert.equal(r.n, test.intervals)
    assert.equal(r.fps, test.fps)
    assert.equal(r.p95, test.frameIntervalMs.p95)
    assert.equal(r.over25, test.slowOver25ms)
    assert.equal(r.steps, test.workerSteps)
  }
}

if (!process.argv.includes('--quick'))
  for (const name of ['endurance-chrome', 'endurance-repeat']) {
    if (
      name === 'endurance-repeat' &&
      !existsSync(resolve(root, 'verification/benchmarks/' + name + '.json'))
    )
      continue
    const test = bench(name)
    const raw = bench(name + '-raw')
    assert.equal(test.metadata.buildSHA256, build)
    checkRun(test, 2400)
    for (const [key, metric] of [
      ['time', 'frameClock'],
      ['submitted', 'afterDraw'],
    ]) {
      const r = recalc(name + ' / ' + metric, raw.frames, 2400, key)
      const m = test.measurements[metric]
      assert.equal(r.fps, m.fps)
      assert.equal(r.p95, m.gapMs.p95)
      assert.equal(r.over25, m.over25ms)
    }
    assert.equal(raw.wheel.filter((e) => e[2]).length, test.measurements.trusted)
  }
console.table(rows)
console.log('Verified benchmark summaries from raw frames. Build SHA-256', build)

if (!process.argv.includes('--bench-only')) {
  const plan = JSON.parse(read('scripts/showcase/plan.json'))
  const film = (f) => data('film/' + f)
  const qa = film('quality')
  const probe = film('ffprobe')
  const score = film('score-timeline')
  const starts = film('final-chapters')
  let duration = 0,
    shotFrames = 0,
    cues = 0
  for (const [i, scene] of plan.scenes.entries()) {
    assert.equal(starts[i].start, duration)
    assert.equal(starts[i].name, scene.id)
    duration += scene.length
    for (const name of [scene.id, scene.pair].filter(Boolean)) {
      const take = film(name)
      assert.deepEqual(take.errors, [])
      if (!scene.wall) assert.equal(take.htmlSHA256, build)
      else {
        assert.equal(take.frames, take.timestamps.length)
        assert.ok(take.timestamps.every((t, i, a) => i === 0 || t > a[i - 1]))
      }
      assert.equal(take.frames, starts[i].frames)
      shotFrames += take.frames
      for (const event of take.cues) {
        const note = score.events[cues++]
        const scheduled = starts[i].start + event.time
        assert.equal(note.source, name)
        assert.equal(note.cue, event.cue)
        assert.equal(note.notes, event.notes.length)
        assert.equal(note.frame, Math.round(scheduled * plan.rate))
        assert.ok(Math.abs(note.time - scheduled) < 0.00001)
      }
    }
  }
  assert.equal(qa.offlineBuildSHA256, build)
  assert.equal(duration, qa.duration)
  assert.equal(shotFrames, qa.video.capturedFramesIncludingTransitionsAndMobile)
  assert.equal(score.events.length, qa.audio.cueCount)
  assert.equal(cues, score.events.length)
  assert.equal(qa.video.frameCount, plan.rate * duration)
  assert.equal(qa.visualAudit.fullyDecoded, plan.rate * duration)
  assert.deepEqual(qa.visualAudit.blackIntervals, [])
  assert.deepEqual(qa.visualAudit.freezeCandidates, [])
  assert.ok(qa.audio.crossCorrelationVsEventMaster.every((t) => Math.abs(t.lagSamples) <= 48))
  assert.equal(probe.streams[0].codec_name, 'h264')
  assert.equal(probe.streams[0].avg_frame_rate, '60/1')
  assert.deepEqual([probe.streams[0].width, probe.streams[0].height], [1920, 1080])
  assert.equal(probe.streams[1].codec_name, 'aac')
  const movie = process.argv.find((v) => v.startsWith('--mp4='))?.slice(6)
  if (movie) assert.equal(digest(readFileSync(movie)), qa.sha256)
  const alignment = film('alignment')
  assert.equal(alignment.samples.length, 16)
  assert.ok(alignment.maxIntendedLumaError < 4)
  const blooms = score.events.filter((e) => e.cue === 'bloom')
  const inspections = alignment.samples.filter((e) => e.source === 'cascade')
  assert.equal(blooms.length, 3)
  assert.equal(inspections.length, 3)
  for (const [i, e] of inspections.entries()) {
    assert.equal(e.finalFrame, blooms[i].frame + 12)
    assert.ok(Math.abs(e.closestOffsetFrames) <= 1)
  }
  const bounds = film('title-bounds')
  assert.equal(bounds.length, 14)
  for (const card of bounds) assert.ok(Math.min(...card.marginsLTRB) >= 40)
  for (const engine of ['chrome', 'webkit']) {
    const playback = film('playback-' + engine)
    assert.equal(playback.mp4SHA256, qa.sha256)
    assert.equal(playback.probes.length, 9)
    assert.ok(playback.probes.every((p) => !p.error && p.atPause > p.actual))
    assert.deepEqual(playback.errors, [])
  }
  console.log('Verified film records', {
    duration,
    shotFrames,
    events: score.events.length,
    mp4Compared: !!movie,
  })
}
