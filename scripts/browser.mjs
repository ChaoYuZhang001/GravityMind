import { strict as assert } from 'node:assert'
import { readFile, writeFile } from 'node:fs/promises'
import { launch, session, evidence } from './harness.mjs'
const web = process.argv.includes('--webkit'),
  mobileOnly = process.argv.includes('--mobile')
const label = web ? 'webkit' : 'chrome',
  browser = await launch(web)
const completed = []
let active
const ok = (s) => {
  console.log('PASS', s)
  completed.push(s)
}
const checks = async () => {
  const h = (active = await session(browser))
  const { p, start, errors, click, coords, metric, doc, choose, shot, wait } = h
  await p.addInitScript(() => {
    window.heard = []
    window.addEventListener('gravitymind:cue', (e) => window.heard.push(e.detail.cue))
  })
  await start()
  const waitReady = async () =>
    p.waitForFunction(() => window.GravityMind && window.GravityMind.metrics().rendered > 8)
  await waitReady()
  const menu = async (act) => {
    await click('file')
    await click(act, '#popover')
  }
  const seen = () => p.locator('#side').getAttribute('data-panel')
  const selected = async () => (await metric()).selection
  const count = async () => (await metric()).nodes
  const read = async (id) => (await doc()).nodes.find((n) => n.id === id)
  const submit = async () => p.locator('dialog form [type=submit]').click()
  const esc = async () => p.keyboard.press('Escape')
  const add = async (title, data = {}) => {
    await p.keyboard.press('n')
    await p.locator('#create-form [name=title]').fill(title)
    if (data.body) await p.locator('#create-form [name=body]').fill(data.body)
    if (data.tags) await p.locator('#create-form [name=tags]').fill(data.tags)
    if (data.color) await p.locator('dialog [data-value=' + data.color + ']').click()
    await submit()
    await p.waitForSelector('#side[data-panel=node]')
    const id = (await selected())[0]
    await click('close')
    return id
  }
  const download = async (act) => {
    const pending = p.waitForEvent('download')
    await menu(act)
    const dl = await pending
    assert.equal(await dl.failure(), null)
    return readFile(await dl.path())
  }
  const goNew = async (name) => {
    await menu('new')
    await p.locator('#name-form [name=name]').fill(name)
    await submit()
    await p.waitForFunction((n) => window.GravityMind.snapshot().name === n, name)
  }
  await p.waitForFunction(() => window.GravityMind.metrics().simulation.tick >= 2)
  await wait(1250)
  const first = await doc()
  assert.equal(first.nodes.length, 21)
  assert.equal(first.edges.length, 24)
  assert.equal(first.edges.filter((e) => e.kind === 'conflict').length, 1)
  assert.ok((await metric()).simulation.worker)
  assert.equal((await metric()).visible, 21)
  assert.equal(await p.locator('canvas#field').isVisible(), true)
  ok('offline file, dynamic 21-node graph and physics worker')
  await choose('mind')
  assert.equal(await seen(), 'node')
  assert.equal((await selected())[0], 'mind')
  await p.locator('.node-title').fill('认知增强与学习')
  await p.locator('.node-title').press('Enter')
  assert.equal((await read('mind')).title, '认知增强与学习')
  await p.locator('[data-edit=body]').fill('检索、记忆与理解')
  await p.locator('[data-edit=tags]').fill('认知，学习  知识')
  await p.locator('[data-edit=tags]').press('Enter')
  assert.deepEqual((await read('mind')).tags, ['认知', '学习', '知识'])
  const m = p.locator('#side input[data-range=mass]')
  await m.press('ArrowRight')
  assert.equal((await read('mind')).mass, 7.6)
  await p.locator('#side input[data-range=charge]').press('Home')
  assert.equal((await read('mind')).charge, -5)
  await p.locator('[data-act=color][data-value=teal]').click()
  await click('glyphs')
  await p.locator('[data-act=glyph][data-value=flask]').click()
  assert.equal((await read('mind')).color, 'teal')
  assert.equal((await read('mind')).glyph, 'flask')
  await click('pin', '#side')
  assert.equal((await read('mind')).pinned, true)
  ok('edit title, notes, tags, mass, signed charge, pigment, symbol and pin')
  await click('close')
  await wait(390)
  const point = await coords('mind')
  await p.mouse.move(point.x, point.y)
  await p.mouse.down()
  await p.mouse.move(point.x + 66, point.y + 43, { steps: 8 })
  await p.mouse.up()
  const moved = await read('mind')
  assert.ok(moved.x > first.nodes[1].x + 28)
  await click('undo', '#top')
  assert.ok((await read('mind')).x < moved.x - 22)
  await click('redo', '#top')
  assert.equal((await read('mind')).x, moved.x)
  await choose('mind')
  await click('duplicate', '#side')
  assert.equal(await count(), 22)
  await click('delete', '#side')
  assert.equal(await count(), 21)
  await click('undo', '#top')
  assert.equal(await count(), 22)
  await click('redo', '#top')
  assert.equal(await count(), 21)
  ok('drag, undo/redo, duplicate, delete and restore')
  // Isolate camera motion from continuing semantic attraction of the edited nodes.
  await click('simulate')
  await click('search')
  await p.locator('#query').fill('自主决策')
  await p.locator('#query').press('Enter')
  assert.deepEqual(await selected(), ['agent'])
  await click('close')
  await click('fit')
  await wait(650)
  const c = await coords('core')
  await p.mouse.move(c.x, c.y)
  const z = (await metric()).view.zoom
  await p.mouse.wheel(0, -154)
  await p.waitForFunction((z) => window.GravityMind.metrics().view.zoom > z, z)
  await wait(340)
  const ca = await coords('core')
  assert.ok(Math.abs(c.x - ca.x) < 4 && Math.abs(c.y - ca.y) < 4)
  await click('hand', '#tools')
  await p.mouse.move(500, 335)
  await p.mouse.down()
  await p.mouse.move(605, 395, { steps: 6 })
  await p.mouse.up()
  await wait(160)
  assert.ok((await coords('core')).x > c.x + 70)
  await click('pointer', '#tools')
  await click('fit')
  await wait(580)
  ok('search, cursor-anchored wheel zoom, hand pan and fit')
  await click('box', '#tools')
  await p.mouse.move(107, 140)
  await p.mouse.down()
  await p.mouse.move(610, 366, { steps: 10 })
  await p.mouse.up()
  assert.ok((await selected()).length >= 2)
  assert.equal(await seen(), 'multi')
  await click('close')
  await click('link', '#tools')
  await choose('memory')
  await choose('search')
  await p.locator('[data-act=formKind][data-value=conflict]').click()
  await p.locator('#link-form [name=reason]').fill('时间资源互斥')
  await submit()
  const newEdge = (await doc()).edges.find((e) => e.reason === '时间资源互斥')
  assert.equal(newEdge.kind, 'conflict')
  assert.equal(await p.locator('#workspace').evaluate((el) => el.scrollTop), 0)
  await choose('memory')
  await p.locator('#side button[data-act=edge][data-id="' + newEdge.id + '"]').click()
  assert.equal(await seen(), 'edge')
  await p.locator('[data-act=changeKind][data-value=derive]').click()
  assert.equal((await doc()).edges.find((e) => e.id === newEdge.id).kind, 'derive')
  await click('deleteEdge', '#side')
  assert.ok(!(await doc()).edges.some((e) => e.id === newEdge.id))
  assert.ok((await doc()).exclusions.length)
  await click('simulate')
  ok('marquee, create/edit/remove connection and respect suppression')
  await click('timeline')
  await p.locator('#frames [data-value="3"]').click()
  assert.equal((await metric()).revision, 4)
  await click('latest', '#time')
  assert.equal((await metric()).revision, (await metric()).history)
  await click('timeline')
  await p.locator('#scrub').press('Home')
  assert.equal(await count(), 1)
  await click('play', '#time')
  await p.waitForFunction(() => window.GravityMind.metrics().revision > 1)
  await click('play', '#time')
  const rev = (await metric()).revision
  await wait(1490)
  assert.equal((await metric()).revision, rev)
  await p.locator('#scrub').press('End')
  assert.equal((await metric()).revision, (await metric()).history)
  ok('timeline, seek, playback, pause and return to present')
  await menu('samples')
  await click('example', 'dialog')
  await wait(550)
  await click('infer', '#top')
  await p.waitForFunction(() => window.GravityMind.metrics().nodes >= 22)
  await click('pauseInference', '#side')
  const mark = await count()
  await wait(1720)
  assert.equal(await count(), mark)
  await click('pauseInference', '#side')
  await p.waitForFunction(
    () => document.querySelector('.reaction-title')?.textContent === '推演完成',
    null,
    { timeout: 90000 },
  )
  assert.equal(await count(), 24)
  const all = await doc()
  const tail = all.nodes.slice(-3)
  assert.deepEqual(
    tail.map((n) => n.trace.depth),
    [1, 2, 3],
  )
  assert.equal(tail[2].trace.parents[0], tail[1].id)
  assert.ok((await p.evaluate(() => window.heard)).includes('bloom'))
  await wait(750)
  await shot(label + '-cascade')
  await p.locator('.outcome').last().click()
  assert.ok(await p.locator('.trace').isVisible())
  await click('close')
  await click('undo', '#top')
  assert.equal(await count(), 23)
  await click('redo', '#top')
  assert.equal(await count(), 24)
  ok('three-step reaction, pause/resume, provenance, reversible steps')
  const png = await download('png')
  assert.equal(png.readUInt32BE(0), 0x89504e47)
  assert.ok(png.length > 35000)
  const exported = await download('export'),
    parsed = JSON.parse(exported)
  assert.deepEqual(parsed.nodes, all.nodes)
  assert.deepEqual(parsed.edges, all.edges)
  await goNew('真实交互测试')
  assert.equal(await count(), 0)
  const a = await add('支持远程办公', { body: '团队需要弹性工作', tags: '效率,办公', color: 'teal' })
  const other = await add('禁止远程办公')
  const g1 = await doc()
  assert.equal(g1.edges.length, 1)
  assert.equal(g1.edges[0].kind, 'conflict')
  assert.equal(g1.edges[0].source, 'semantic')
  assert.equal((await read(a)).color, 'teal')
  assert.ok(g1.edges[0].from === other || g1.edges[0].to === other)
  const c1 = await add('太阳能发电'),
    c2 = await add('风力发电')
  const edges = (await doc()).edges
  assert.ok(
    edges.some((e) => [c1, c2].includes(e.from) && [c1, c2].includes(e.to) && e.kind === 'attract'),
  )
  await wait(1000)
  ok('create notes, automatic contradiction and semantic attraction')
  const libraryDoc = await doc()
  await p.reload({ timeout: 90000 })
  await waitReady()
  assert.deepEqual((await doc()).nodes, libraryDoc.nodes)
  assert.equal((await metric()).history, 5)
  await menu('library')
  assert.ok((await p.locator('.book-row').count()) >= 3)
  await esc()
  ok('local autosave, complete revision recovery and separate workbooks')
  await p
    .locator('#input-file')
    .setInputFiles({ name: 'valid.gravitymind.json', mimeType: 'application/json', buffer: exported })
  await p.waitForFunction(() => window.GravityMind.metrics().nodes === 24)
  const imported = await doc()
  assert.deepEqual(imported.nodes, all.nodes)
  assert.deepEqual(imported.edges, all.edges)
  assert.equal((await metric()).history, 1)
  await p
    .locator('#input-file')
    .setInputFiles({
      name: 'wrong.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"version":0}'),
    })
  await p.waitForSelector('#toast.error')
  assert.equal((await metric()).nodes, 24)
  assert.equal((await doc()).name, imported.name)
  ok('PNG download, JSON round trip and invalid document isolation')
  await click('sound', '#top')
  const before = await p.evaluate(() => window.heard.length)
  await click('layers', '#corner')
  await p.locator('#popover [data-key=dark]').click()
  assert.equal(await p.locator('html').evaluate((el) => el.classList.contains('dark')), true)
  await esc()
  assert.equal(before, await p.evaluate(() => window.heard.length))
  await click('sound', '#top')
  assert.ok((await p.evaluate(() => window.heard)).includes('on'))
  await click('simulate')
  assert.ok((await p.locator('#sim-label').textContent()).includes('暂停'))
  await click('simulate')
  await click('focus', '#tools')
  assert.ok(await p.locator('#top').isHidden())
  await esc()
  assert.ok(await p.locator('#top').isVisible())
  ok('Web Audio, mute, layer switches, dark appearance, physics pause and focus')
  await menu('samples')
  await p.locator('[data-act=stress][data-value="2400"]').click()
  await p.waitForFunction(
    () => {
      const m = window.GravityMind.metrics()
      return m.visible === 2400 && m.simulation.tick > 5
    },
    null,
    { timeout: 100000 },
  )
  const big = await metric()
  assert.equal(big.nodes, 2400)
  assert.ok(big.edges > 2400)
  await click('stats')
  await p.waitForSelector('#plot')
  await wait(1250)
  await shot(label + '-2400-dark')
  await click('close')
  await wait(820)
  await p.keyboard.press('/')
  await p.locator('#query').fill('认知科学')
  await p.locator('#query').press('Enter')
  assert.ok((await selected()).length === 1)
  await click('close')
  ok('2,400-node graph, system panel and search in dense mode')
  assert.deepEqual(errors, [])
  ok('no page or console errors')
  await p.close()
}
const mobile = async () => {
  const h = (active = await session(browser, 390, 844, 2))
  const { p, start, errors, click, coords, metric, shot, wait } = h
  await start()
  await wait(1750)
  assert.equal((await metric()).visible, 21)
  await shot(label + '-portrait')
  const center = await coords('core')
  await p.touchscreen.tap(center.x, center.y)
  await p.waitForSelector('#side[data-panel=node]')
  const bounds = await p.locator('#side').boundingBox()
  assert.ok(bounds.width <= 390 && bounds.y > 200)
  await click('close')
  await click('fit')
  await wait(650)
  if (!web) {
    const client = await p.context().newCDPSession(p)
    const old = (await metric()).view.zoom
    for (let i = 0; i <= 10; i++) {
      await client.send('Input.dispatchTouchEvent', {
        type: i ? 'touchMove' : 'touchStart',
        touchPoints: [
          { x: 151 - i * 7, y: 346, id: 0 },
          { x: 226 + i * 7, y: 411, id: 1 },
        ],
      })
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    assert.ok((await metric()).view.zoom > old * 1.4)
    await click('fit')
    await wait(650)
  }
  await click('add', '#tools')
  await p.touchscreen.tap(163, 257)
  await p.locator('#create-form input[name=title]').fill('移动端灵感')
  await p.locator('dialog form [type=submit]').click()
  assert.equal((await metric()).nodes, 22)
  await click('close')
  await p.setViewportSize({ width: 844, height: 390 })
  await wait(640)
  assert.ok((await metric()).visible >= 20)
  await p.setViewportSize({ width: 390, height: 844 })
  await wait(620)
  await click('settings', '#top')
  await click('close')
  assert.deepEqual(errors, [])
  ok(
    web
      ? 'WebKit mobile viewport, touch creation and rotation'
      : 'portrait high DPI, touch selection, two-finger pinch, creation and rotation',
  )
  await p.close()
}
try {
  if (!mobileOnly) await checks()
  await mobile()
  console.log(label, browser.version(), 'passed', completed.length)
  await writeFile(
    evidence + '/qa-' + label + '.json',
    JSON.stringify({ engine: label, version: browser.version(), tests: completed }, null, 2),
  )
} catch (e) {
  console.error('FAILED after', completed.length, e)
  if (active && !active.p.isClosed()) {
    console.log(await active.metric().catch(() => null))
    await active.shot(label + '-test-failure').catch(() => {})
  }
  process.exitCode = 1
} finally {
  await browser.close()
}
