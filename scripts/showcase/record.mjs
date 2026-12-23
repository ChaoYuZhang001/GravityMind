/**
 * Storyboard. Only Playwright mouse, keyboard, touch, download and upload actions
 * can change an idea, link, notebook, setting or point of view in these takes.
 * Run from the repository root. See scripts/showcase/README.md.
 */
import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { launch } from '../harness.mjs'
import { Take, selector as q } from './camera.mjs'
import { fps } from './media.mjs'

const plan = JSON.parse(await readFile(new URL('./plan.json', import.meta.url)))
const preview = process.argv.includes('--preview')
const wanted = process.argv
  .find((v) => v.startsWith('--take='))
  ?.slice(7)
  .split(',')
const near = (x, y) => ({ x, y })
const side = (act) => q(act, '#side')
const top = (act) => q(act, '#top')
const menu = (act) => q(act, '#popover')
const escape = async (t) => t.key('Escape')

async function place(t, target, show = false) {
  t.pointer = await t.position(target)
  t.visible = show
  await t.page.mouse.move(t.pointer.x, t.pointer.y)
}
async function slider(t, key, v, duration = 0.66, approach = 0.46) {
  const el = key === 'time' ? '#scrub' : '#side input[data-range="' + key + '"]'
  const { start, end } = await t.page.evaluate(
    ({ el, v }) => {
      const input = document.querySelector(el),
        r = input.getBoundingClientRect()
      const half = 7
      const point = (value) => ({
        x: r.x + half + ((r.width - 2 * half) * (value - input.min)) / (input.max - input.min),
        y: r.y + r.height / 2,
      })
      return { start: point(+input.value), end: point(v) }
    },
    { el, v },
  )
  t.events.push({ frame: t.frame, control: key, aim: v, start, end })
  await t.fly(start, approach)
  await t.drag(end, duration, 0)
}
async function mature(t) {
  await t.wait(1.45)
  await t.hit('#run', 0.18, 0.05)
  await t.wait(10.65)
  await t.hit(side('finishInference'), 0.2, 0.24)
  await t.wait(0.73)
  assert.equal((await t.s.metric()).nodes, 24)
}
async function dark(t) {
  await t.hit(q('layers', '#corner'), 0.16)
  await t.hit('#popover [data-key=dark]', 0.18)
  await escape(t)
}
async function sky(t) {
  await t.wait(1.4)
  await dark(t)
  await t.hit(top('file'), 0.15)
  await t.hit(menu('samples'), 0.2, 0.32)
  await t.hit('dialog [data-act=stress][data-value="2400"]', 0.21)
  await t.wait(3.25)
  const m = await t.s.metric()
  assert.equal(m.nodes, 2400)
  assert.equal(m.visible, 2400)
}
async function hero(t, factor) {
  const c = await t.position('@core')
  const pivot = near(c.x + (1047 - c.x) / (1 - factor), c.y + (388 - c.y) / (1 - factor))
  await place(t, pivot)
  return pivot
}

const actions = {
  async orbit(t) {
    const mag = 3.42
    await t.loadUnrecorded(async () => {
      await t.wait(1.55)
      await t.key('f')
      await t.wait(0.75)
      await hero(t, mag)
      await t.wheel(mag, 0.58)
      await t.wait(0.4)
    })
    await t.marker('focus mode · orbital opening')
    await t.wheel(1.085, 2.43)
    await t.until(2.82)
    await t.wheel(1 / (mag * 1.085), 1.68)
    await t.key('f')
    await t.until(5.83)
    const a = await t.marker('full notebook')
    assert.equal(a.visible, 21)
  },
  async matter(t) {
    await t.preroll(1.48)
    await place(t, near(683, 439), true)
    await t.hit('@mind', 0.61, 0.33)
    assert.equal((await t.marker('inspect idea')).side, 'node')
    await slider(t, 'mass', 11.5, 0.72, 0.68)
    await slider(t, 'charge', -3.2, 0.75, 0.28)
    const target = (await t.s.doc()).nodes.find((n) => n.id === 'mind')
    assert.ok(target.mass > 11 && target.charge < -2.5)
    await t.marker('change both physical properties')
    await t.hit(side('close'), 0.48, 0.21)
    const pt = await t.position('@memory', -81, 101)
    await t.fly('@memory', 0.78)
    await t.drag(pt, 0.78, -0.24)
    await t.fly(near(571, 298), 0.62)
    await t.marker('pull a connected satellite')
  },
  async seed(t) {
    await t.preroll(1.4)
    await place(t, near(571, 298), true)
    const at = await t.fly(near(682, 237), 0.55)
    t.events.push({ frame: t.frame, doubleClick: at })
    await t.page.mouse.dblclick(at.x, at.y)
    await t.wait(0.42)
    assert.equal((await t.marker('create at pointer')).modal, 'create')
    await t.type('机器学习', 0.156)
    await t.hit('#create-form [name=tags]', 0.42, 0.12)
    await t.type('人工智能', 0.125)
    await t.hit('dialog [data-act=formColor][data-value=orange]', 0.43, 0.13)
    await t.hit('dialog form [type=submit]', 0.56, 0.32)
    const state = await t.marker('semantic neighbours')
    assert.equal(state.nodes, 22)
    assert.ok(state.edges > 24)
    const data = await t.s.doc()
    assert.equal(data.nodes.at(-1).title, '机器学习')
    assert.equal(data.edges.at(-1).source, 'semantic')
    await t.fly(near(1050, 322), 0.42)
    await t.until(6.18)
    await t.hit(side('close'), 0.54, 0.14)
    await t.fly(near(1009, 420), 0.64)
    await t.marker('automatically attracted')
  },
  async tension(t) {
    await t.preroll(1.5)
    const mid = async () => {
      const a = await t.position('@agent'),
        b = await t.position('@human')
      return { x: (a.x + b.x) / 2 + (b.y - a.y) * 0.085, y: (a.y + b.y) / 2 - (b.x - a.x) * 0.085 }
    }
    await place(t, near(1083, 489), true)
    await t.fly(await mid(), 0.44)
    await t.wheel(1.49, 0.87)
    await t.hit(await mid(), 0.19, 0.45)
    assert.equal((await t.marker('red tension · evidence')).side, 'edge')
    await t.fly(near(1201, 365), 0.5)
    await t.until(3.68)
    await t.hit(side('close'), 0.53, 0.12)
    await t.key('0')
    await t.fly(near(1088, 275), 0.64)
    await t.marker('review conflict')
  },
  async cascade(t) {
    await t.preroll(1.54)
    await place(t, near(1088, 275), true)
    await t.hit('#run', 0.48, 0.04)
    await t.fly(near(1068, 229), 0.54)
    await t.until(2.52)
    assert.equal((await t.marker('first hypothesis')).nodes, 22)
    await t.until(5.68)
    assert.equal((await t.marker('second hypothesis')).nodes, 23)
    await t.until(8.84)
    assert.equal((await t.marker('third hypothesis')).nodes, 24)
    await t.until(10.42)
    assert.equal((await t.marker('chain completed')).reaction, '推演完成')
    await t.hit('#side .outcome:last-of-type', 0.47, 0.26)
    await t.fly(near(1145, 664), 0.38)
    assert.equal((await t.marker('inspect provenance')).side, 'node')
    assert.ok(await t.page.locator('.trace').count())
  },
  async time(t) {
    await t.loadUnrecorded(async () => {
      await mature(t)
      await place(t, near(1145, 664), true)
    })
    await t.hit(top('undo'), 0.6, 0.23)
    assert.equal((await t.marker('undo last derivation')).nodes, 23)
    await t.hit(top('redo'), 0.29, 0.21)
    assert.equal((await t.marker('redo last derivation')).nodes, 24)
    await t.hit('.time-title', 0.63, 0.22)
    await t.hit('#timeline-list [data-act=pace][data-value="2"]', 0.31, 0.15)
    await slider(t, 'time', 7, 0.68, 0.38)
    const a = await t.marker('seek to an earlier revision')
    assert.ok(a.revision >= 7 && a.revision < 10)
    await t.hit('#expand', 0.39, 0.12)
    await t.hit('#play', 0.43, 0.12)
    await t.fly(near(449, 625), 0.63)
    await t.until(9.91)
    const b = await t.marker('play through to present')
    assert.equal(b.revision, 13)
    assert.equal(b.nodes, 24)
  },
  async exchange(t) {
    await t.loadUnrecorded(async () => {
      await mature(t)
      await place(t, near(449, 625), true)
    })
    await t.hit(top('file'), 0.58, 0.19)
    const pending = t.page.waitForEvent('download', { timeout: 180000 })
    await t.hit(menu('export'), 0.61, 0.26)
    const d = await pending
    assert.equal(await d.failure(), null)
    const path = await d.path(),
      raw = await readFile(path)
    const saved = JSON.parse(raw)
    await t.marker('export complete')
    await t.fly(near(518, 224), 0.51)
    await t.hit(top('file'), 0.45, 0.24)
    const chooser = t.page.waitForEvent('filechooser', { timeout: 180000 })
    await t.hit(menu('import'), 0.48, 0.09)
    await (
      await chooser
    ).setFiles({ name: d.suggestedFilename(), mimeType: 'application/json', buffer: raw })
    await t.fly(near(689, 320), 0.67)
    await t.wait(0.55)
    const back = await t.s.doc()
    assert.deepEqual(back.nodes, saved.nodes)
    assert.deepEqual(back.edges, saved.edges)
    assert.equal((await t.marker('round trip into a separate document')).revision, 1)
  },
  async scale(t) {
    const factor = 5.75
    await t.loadUnrecorded(async () => {
      await sky(t)
      await place(t, near(701, 421))
      await t.wheel(factor, 0.68)
      await t.wait(0.5)
    })
    const start = await t.marker('inside the main cluster')
    assert.ok(start.visible < 1900)
    await t.wheel(0.83, 0.8)
    await t.wheel(1 / (0.83 * factor), 3.39)
    await t.marker('wide galaxy')
    await t.key('0')
    await t.fly(q('stats', '#hud'), 0.92)
    assert.equal((await t.marker('all 2400 in view')).visible, 2400)
  },
  async wide(t) {
    await t.preroll(1.35)
    await place(t, near(505, 530), true)
    await t.hit('@create', 0.6, 0.45)
    await t.fly(near(1133, 458), 0.59)
    assert.equal((await t.marker('desktop inspector')).side, 'node')
    await t.until(2.47)
    await t.hit(side('close'), 0.45, 0.17)
    await t.fly(near(719, 401), 0.56)
    await t.wheel(1.76, 0.91)
    await t.key('0')
    await t.marker('wheel and fit')
  },
  async phone(t) {
    await t.preroll(1.45)
    await t.wait(0.68)
    await t.tap('@create')
    assert.equal((await t.marker('portrait touch inspector')).side, 'node')
    await t.until(3.03)
    await t.tap(side('close'))
    await t.until(3.83)
    const initial = await t.s.metric()
    const touch = async (type, r) => {
      t.fingers = r
        ? [
            { x: 195 - r, y: 385 - r * 0.31 },
            { x: 195 + r, y: 385 + r * 0.31 },
          ]
        : []
      await t.cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: t.fingers.map((pt, i) => ({ ...pt, id: i + 1, radiusX: 8, radiusY: 8 })),
      })
    }
    await touch('touchStart', 54)
    await t.path(0.9, async (u) => touch('touchMove', 54 + 57 * u))
    assert.ok((await t.s.metric()).view.zoom > initial.view.zoom * 1.75)
    await t.path(0.86, async (u) => touch('touchMove', 111 - 57 * u))
    await touch('touchEnd', 0)
    await t.marker('two-finger pinch')
  },
  async outro(t) {
    await t.loadUnrecorded(async () => {
      await t.wait(1.46)
      await t.key('f')
      await t.wait(0.68)
      await hero(t, 3.35)
    })
    await t.wheel(3.35, 1.42)
    await t.marker('return to the central idea')
    await t.wheel(1.065, 2.11)
  },
}
const browser = await launch(false)
try {
  for (const scene of plan.scenes) {
    if (scene.wall) continue
    for (const id of [scene.id, scene.pair].filter(Boolean)) {
      if (wanted && !wanted.includes(id)) continue
      console.log('begin', id, new Date().toISOString(), preview ? 'rehearsal' : 'capture')
      const testFrames = scene.samples.map((sec) => Math.round(sec * fps))
      const t = new Take(browser, id, { preview, testFrames, mobile: id === 'phone' })
      try {
        await t.open()
        await actions[id](t)
        await t.end(scene.length + (scene === plan.scenes.at(-1) ? 0 : plan.overlap))
      } catch (e) {
        console.error(id, t.frame, e)
        await t.fail()
        process.exitCode = 1
        if (!preview) break
      }
    }
    if (process.exitCode && !preview) break
  }
} finally {
  await browser.close()
}
