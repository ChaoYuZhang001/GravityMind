import { writeFile, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { strict as assert } from 'node:assert'
import { session, fileURL } from '../harness.mjs'
import { work, fps, encode } from './media.mjs'

/**
 * The application is opened from the same dist/index.html that is shipped.
 * Use an isolated page, a deterministic visual clock and Chrome's real compositor.
 * No mock graph, graphics, input handlers, physics worker or synthesized UI frames.
 * Runtime statistics are a separate wall-clock take (live.mjs).
 */
function installClock({ touch, pacePhysics }) {
  const epoch = 9000
  let now = epoch,
    seq = 0
  const timers = new Map(),
    frames = new Map(),
    animations = new WeakMap(),
    finished = new WeakSet()
  Object.defineProperty(performance, 'now', { value: () => now })
  window.requestAnimationFrame = (fn) => {
    frames.set(++seq, fn)
    return seq
  }
  window.cancelAnimationFrame = (id) => frames.delete(id)
  window.setTimeout = (handler, delay = 0, ...args) => {
    if (typeof handler !== 'function') throw new TypeError('Expected timer function')
    timers.set(++seq, { handler, at: now + Math.max(0, delay), args })
    return seq
  }
  window.clearTimeout = (id) => timers.delete(id)
  // In the seed shot, avoid fast-forwarding the integration while the compositor
  // writes a lossless frame. The production worker has a two-buffer back-pressure
  // mechanism. Deliver one real result at each video tick, without altering it.
  const physicsQueue = []
  if (pacePhysics) {
    const NativeWorker = window.Worker
    window.Worker = class ClockedWorker extends NativeWorker {
      set onmessage(fn) {
        if (this.name !== 'GravityMind · Barnes-Hut') {
          super.onmessage = fn
          return
        }
        super.onmessage = (ev) => physicsQueue.push(() => fn.call(this, ev))
      }
      constructor(url, options) {
        super(url, options)
        this.name = options?.name
      }
    }
  }
  const cues = []
  window.addEventListener('gravitymind:cue', (e) =>
    cues.push({ time: (now - epoch) / 1000, ...e.detail }),
  )
  let cursor,
    lastDialog,
    clicked = -999,
    origin = [0, 0],
    cx = -100,
    cy = -100,
    held = false
  const createPointer = () => {
    cursor = document.createElement('div')
    cursor.id = 'capture-pointer'
    cursor.setAttribute('aria-hidden', 'true')
    cursor.setAttribute('popover', 'manual')
    cursor.style.cssText =
      'width:100vw;height:100vh;margin:0;position:fixed;inset:0;pointer-events:none;background:none;overflow:hidden;border:none;outline:none;padding:0;z-index:2147483646;'
    cursor.innerHTML = `<div id="capture-ring" style="position:absolute;border:1.6px solid #306cff;background:#306cff28;left:-23px;top:-23px;border-radius:50%;width:46px;height:46px"></div>
      <div id="capture-arrow" style="position:absolute;top:-2px;left:-2px;transform-origin:3px 3px;filter:drop-shadow(0px 2px 3px #101e4a4d)">
        <svg viewBox="0 0 28 32" width="24" height="28"><path d="M3 2.4 23 17l-8.7.75L20 27.4l-5.3 2.7-5.2-10.2-6.1 6.5Z" fill="#17233d" stroke="white" stroke-width="2.1" stroke-linejoin="round"/></svg>
      </div><div id="capture-touches"></div>`
    document.body.append(cursor)
  }
  const mark = (visible, fingers) => {
    if (!cursor) createPointer()
    const d = document.querySelector('dialog[open]')
    if (d !== lastDialog || !cursor.matches(':popover-open')) {
      if (cursor.matches(':popover-open')) cursor.hidePopover()
      cursor.showPopover()
      lastDialog = d
    }
    const arrow = document.getElementById('capture-arrow')
    arrow.style.opacity = visible && !touch ? 1 : 0
    arrow.style.transform = `translate3d(${cx}px,${cy}px,0) scale(${held ? 0.83 : 1})`
    const ring = document.getElementById('capture-ring'),
      dt = (now - clicked) / 500
    ring.style.opacity = visible && dt >= 0 && dt < 1 ? (1 - dt) ** 1.2 : 0
    ring.style.transform = `translate3d(${origin[0]}px,${origin[1]}px,0) scale(${0.3 + Math.min(1, dt)})`
    const f = document.getElementById('capture-touches')
    f.innerHTML = (fingers || [])
      .map(
        (a) =>
          `<div style="position:absolute;top:${a.y - 16}px;left:${a.x - 16}px;width:32px;height:32px;border-radius:50%;background:#306cff4a;border:2px solid white;box-shadow:0 0 0 1px #366cff80,0 3px 7px #173d913b"></div>`,
      )
      .join('')
  }
  addEventListener(
    'pointermove',
    (e) => {
      cx = e.clientX
      cy = e.clientY
    },
    true,
  )
  addEventListener(
    'pointerdown',
    (e) => {
      clicked = now
      origin = [(cx = e.clientX), (cy = e.clientY)]
      held = true
    },
    true,
  )
  addEventListener('pointerup', () => (held = false), true)
  window.captureStage = {
    cues,
    draw({ time, visible, fingers }) {
      now = epoch + time
      physicsQueue.shift()?.()
      let rounds = 0
      while (rounds++ < 30) {
        const due = [...timers].filter(([, t]) => t.at <= now).sort((a, b) => a[1].at - b[1].at)
        if (!due.length) break
        for (const [id, t] of due) if (timers.delete(id)) t.handler(...t.args)
      }
      const tasks = [...frames]
      frames.clear()
      for (const [, fn] of tasks) fn(now)
      mark(visible, fingers)
      // Keep CSS transitions at the same sample time as graph rendering.
      for (const a of document.getAnimations()) {
        if (finished.has(a)) continue
        if (!animations.has(a)) {
          animations.set(a, now)
          a.pause()
        }
        const t = now - animations.get(a)
        const end = a.effect?.getComputedTiming().endTime
        a.currentTime = t
        if (t >= end && end !== Infinity) {
          a.finish()
          finished.add(a)
        }
      }
    },
  }
}
export const selector = (act, scope = '') => scope + ' button[data-act="' + act + '"]'
const ease = (t) => t * t * t * (10 + t * (-15 + 6 * t))
export class Take {
  constructor(browser, id, options = {}) {
    this.browser = browser
    this.id = id
    this.width = options.mobile ? 390 : 1440
    this.height = options.mobile ? 844 : 810
    this.scale = options.mobile ? 2 : 4 / 3
    this.mobile = !!options.mobile
    this.frame = 0
    this.visible = false
    this.pointer = { x: this.width * 0.78, y: this.height * 0.68 }
    this.fingers = []
    this.format = process.env.CAP_FMT || 'png'
    this.preview = !!options.preview
    this.stride = Number(process.env.PREVIEW_STRIDE || 6)
    this.testFrames = options.testFrames ?? []
    this.extra = 0
    this.origin = 0
    this.events = []
    this.bytes = 0
    this.lastLog = 0
  }
  async open() {
    const s = (this.s = await session(this.browser, this.width, this.height, this.scale))
    const p = (this.page = s.p)
    await p.addInitScript(installClock, { touch: this.mobile, pacePhysics: this.id === 'seed' })
    this.cdp = await p.context().newCDPSession(p)
    // DevTools applies device metrics per session. Mirror the Playwright context
    // on the capture session, avoiding Chrome downsampling a Retina viewport.
    await this.cdp.send('Emulation.setDeviceMetricsOverride', {
      mobile: this.mobile,
      width: this.width,
      height: this.height,
      deviceScaleFactor: this.scale,
      screenWidth: this.width,
      screenHeight: this.height,
    })
    await p.goto(fileURL, { waitUntil: 'load', timeout: 120000 })
    const limit = Date.now() + 90000
    while (!(await p.evaluate(() => !!window.GravityMind))) {
      if (Date.now() > limit) throw new Error('Timed out waiting for the offline app')
      await p.waitForTimeout(40)
    }
    await p.evaluate(async () => {
      await document.fonts.ready
    })
    await p.mouse.move(this.pointer.x, this.pointer.y)
    this.lastLog = Date.now()
    if (!this.preview) this.encoder = encode(this.id, this.format)
    return this
  }
  async raw(format = this.format) {
    const config = format === 'png' ? { format, optimizeForSpeed: true } : { format, quality: 98 }
    const data = await this.cdp.send('Page.captureScreenshot', {
      ...config,
      fromSurface: true,
      clip: { x: 0, y: 0, width: this.width, height: this.height, scale: 1 },
      captureBeyondViewport: false,
    })
    const pixels = Buffer.from(data.data, 'base64')
    if (format === 'png') {
      assert.equal(pixels.readUInt32BE(16), Math.round(this.width * this.scale))
      assert.equal(pixels.readUInt32BE(20), Math.round(this.height * this.scale))
    }
    return pixels
  }
  async draw(n = 1) {
    await this.page.evaluate((arg) => window.captureStage.draw(arg), {
      time: ((this.frame + this.origin) * 1000) / fps,
      visible: this.visible,
      fingers: this.fingers,
    })
    if (this.s.errors.length) throw Error(this.s.errors.join('\n'))
    if (!this.preview) {
      const data = await this.raw()
      this.bytes += data.length
      await this.encoder.put(data)
      if (this.frame % 120 === 119) {
        const period = (Date.now() - this.lastLog) / 1000
        console.log(
          'captured',
          this.id,
          this.frame + 1,
          'frames · ' +
            period.toFixed(1) +
            's / 120 · ' +
            (this.bytes / 1048576).toFixed(1) +
            ' MiB piped',
        )
        this.lastLog = Date.now()
      }
    } else if (this.testFrames.includes(this.frame)) {
      const file = work + '/' + this.id + '-check-' + this.frame + '.jpg'
      await writeFile(file, await this.raw('jpeg'))
    }
    this.frame += n
  }
  async until(seconds) {
    const end = Math.round(seconds * fps)
    if (this.frame > end + 1) throw new Error(`${this.id}: storyboard overrun at ${this.frame} > ${end}`)
    while (this.frame < end) {
      const next = this.testFrames.find((v) => v > this.frame) ?? Infinity
      await this.draw(this.preview ? Math.min(this.stride, end - this.frame, next - this.frame) : 1)
    }
  }
  async wait(seconds) {
    await this.until(this.frame / fps + seconds)
  }
  async preroll(seconds) {
    const prev = this.preview,
      list = this.testFrames
    this.preview = true
    this.testFrames = []
    await this.wait(seconds)
    this.origin += this.frame
    this.frame = 0
    this.preview = prev
    this.testFrames = list
  }
  async loadUnrecorded(fn) {
    const prev = this.preview,
      list = this.testFrames
    this.preview = true
    this.testFrames = []
    await fn()
    this.origin += this.frame
    this.frame = 0
    this.preview = prev
    this.testFrames = list
    await this.page.evaluate(() => (window.captureStage.cues.length = 0))
    this.lastLog = Date.now()
  }
  async position(target, dx = 0, dy = 0) {
    if (typeof target === 'string') {
      if (target.startsWith('@')) {
        const item = await this.s.coords(target.slice(1))
        if (!item) throw new Error('Missing node ' + target)
        return { x: item.x + dx, y: item.y + dy }
      }
      const pos = await this.page.evaluate((sel) => {
        const element = [...document.querySelectorAll(sel)].find((el) => el.getClientRects().length)
        if (!element) return null
        const rect = element.getBoundingClientRect()
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
      }, target)
      if (!pos) throw Error('Visible control missing ' + target + ' at ' + this.id + '/' + this.frame)
      return { x: pos.x + dx, y: pos.y + dy }
    }
    return { x: target.x + dx, y: target.y + dy }
  }
  async path(seconds, fn) {
    const count = Math.max(1, Math.round(seconds * fps)),
      begin = this.frame
    const step = this.preview ? Math.min(4, this.stride) : 1
    while (this.frame - begin < count) {
      let n = Math.min(step, count - (this.frame - begin))
      const check = this.testFrames.find((v) => v > this.frame)
      if (check) n = Math.min(n, check - this.frame)
      const progress = (this.frame - begin + n) / count
      await fn(ease(progress), progress)
      await this.draw(n)
    }
  }
  async fly(target, duration = 0.6, curve = 0.095) {
    const end = await this.position(target),
      start = this.pointer
    const dx = end.x - start.x,
      dy = end.y - start.y
    this.visible = true
    await this.path(duration, async (u) => {
      const bump = Math.sin(u * Math.PI) * curve
      await this.page.mouse.move(start.x + dx * u - dy * bump, start.y + dy * u + dx * bump)
    })
    this.pointer = end
    return end
  }
  async hit(target, move = 0.58, pause = 0.18) {
    const pos = await this.fly(target, move)
    await this.wait(0.064)
    const intended = typeof target === 'string' ? target : null
    const info = await this.page.evaluate((p) => {
      const el = document.elementFromPoint(p.x, p.y)
      return [
        el?.closest('[data-act]')?.dataset.act ?? el?.id ?? el?.tagName,
        el?.closest('button')?.getAttribute('aria-label'),
      ]
    }, pos)
    this.events.push({ frame: this.frame, target: intended, hit: info, at: pos })
    await this.page.mouse.down()
    await this.wait(0.0833)
    await this.page.mouse.up()
    await this.wait(pause)
  }
  async tap(target) {
    const point = await this.position(target)
    this.visible = true
    this.events.push({ frame: this.frame, tap: target })
    await this.page.touchscreen.tap(point.x, point.y)
    await this.wait(0.34)
  }
  async drag(target, duration = 0.8, curve = 0.04) {
    await this.page.mouse.down()
    await this.wait(0.08)
    await this.fly(target, duration, curve)
    await this.wait(0.06)
    await this.page.mouse.up()
    await this.wait(0.17)
  }
  async wheel(factor, duration = 0.95) {
    // Feed the production wheel listener with a smooth, trackpad-like delta sequence.
    let prior = 0
    await this.path(duration, async (v) => {
      const z = Math.log(factor) * v
      await this.page.mouse.wheel(0, (prior - z) / 0.00165)
      prior = z
    })
    await this.wait(0.19)
  }
  async key(key) {
    await this.page.keyboard.press(key)
    await this.wait(0.12)
  }
  async type(s, step = 0.09) {
    for (const char of s) {
      await this.page.keyboard.insertText(char)
      await this.wait(step)
    }
  }
  async marker(name) {
    const p = this.page
    const state = await p.evaluate(() => ({
      doc: document.querySelector('#title').textContent,
      side: document.querySelector('#side').dataset.panel,
      modal: document.querySelector('dialog[open]')?.dataset.mode,
      reaction: document.querySelector('.reaction-title')?.textContent,
      metrics: window.GravityMind.metrics(),
      canvas: document.getElementById('field').getBoundingClientRect().toJSON(),
    }))
    const { nodes, edges, visible, revision, selection } = state.metrics
    assert.equal(state.metrics.simulation.worker, true)
    delete state.metrics
    this.events.push({
      frame: this.frame,
      name,
      state: { ...state, nodes, edges, visible, revision, selection },
    })
    console.log(
      this.id,
      (this.frame / fps).toFixed(2),
      name,
      nodes,
      edges,
      visible,
      revision,
      state.side || '-',
      state.modal || '-',
    )
    return { nodes, edges, visible, revision, selection, ...state }
  }
  async end(seconds) {
    await this.until(seconds)
    assert.equal(this.frame, Math.round(seconds * fps))
    const cues = await this.page.evaluate(() => window.captureStage.cues)
    const synced = cues
      .map((c) => ({ ...c, time: c.time - this.origin / fps }))
      .filter((c) => c.time > -0.06)
    const stream = this.encoder ? await this.encoder.finish() : null
    if (stream) {
      assert.equal(+stream.nb_frames, this.frame)
      assert.equal(stream.width, this.mobile ? 780 : 1920)
      assert.equal(stream.height, this.mobile ? 1688 : 1080)
    }
    const htmlSHA256 = createHash('sha256')
      .update(await readFile(new URL(fileURL)))
      .digest('hex')
    const report = {
      id: this.id,
      htmlSHA256,
      source: this.format,
      frames: this.frame,
      cues: synced,
      events: this.events,
      errors: this.s.errors,
      physicsDelivery: this.id === 'seed' ? 'one worker response per video tick' : 'wall clock',
      browser: this.browser.version(),
      css: [this.width, this.height],
      deviceScaleFactor: this.scale,
      pixels: stream ? [stream.width, stream.height] : null,
      description:
        'Unmodified offline application, Playwright input, deterministic 60 Hz animation clock. One Chromium compositor capture for each video frame. Runtime metrics captured separately on wall clock.',
    }
    await writeFile(
      work + '/' + this.id + (this.preview ? '-preview' : '') + '.json',
      JSON.stringify(report, null, 2),
    )
    await this.page.context().close()
    console.log(this.id, 'completed:', this.frame, 'frames,', synced.length, 'audio events')
  }
  async fail() {
    this.encoder?.stop()
    try {
      await writeFile(work + '/' + this.id + '-failure.jpg', await this.raw('jpeg'))
      await writeFile(work + '/' + this.id + '-failure.json', JSON.stringify(this.events, null, 2))
    } catch {}
    await this.page.context().close()
  }
}
