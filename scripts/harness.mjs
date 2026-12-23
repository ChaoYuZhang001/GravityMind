import { chromium, webkit } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

export const evidence = process.env.EVIDENCE || 'artifacts/evidence'
export const fileURL = pathToFileURL(process.env.FILE || 'dist/index.html').href
export async function launch(web = false, extra = {}) {
  await mkdir(evidence, { recursive: true })
  return await (web ? webkit : chromium).launch({
    headless: true,
    timeout: 120000,
    ...(web
      ? {}
      : process.env.CHROME_PATH
        ? { executablePath: process.env.CHROME_PATH }
        : { channel: 'chrome' }),
    ...extra,
  })
}
export async function session(browser, width = 1440, height = 900, scale = 1, opts = {}) {
  const p = await browser.newPage({
    viewport: { width, height },
    acceptDownloads: true,
    deviceScaleFactor: scale,
    ...(width < 600 ? { isMobile: true, hasTouch: true } : {}),
    ...opts,
  })
  p.setDefaultTimeout(45000)
  const errors = []
  p.on('pageerror', (e) => {
    console.error(e)
    errors.push(e.message)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') {
      console.error(m.text())
      errors.push(m.text())
    } else if (m.type() === 'warning' || process.env.DEBUG_GM) console.log(m.text())
  })
  const start = async () => {
    await p.goto(fileURL, { timeout: 120000, waitUntil: 'load' })
    await p.waitForFunction(() => !!window.GravityMind, undefined, { timeout: 60000 })
  }
  const control = (act, scope = '') =>
    p.locator(scope + ' button[data-act="' + act + '"]:visible').first()
  const click = async (act, scope = '') => control(act, scope).click()
  const coords = (id) => p.evaluate((id) => window.GravityMind.locate(id), id)
  const metric = () => p.evaluate(() => window.GravityMind.metrics())
  const doc = () => p.evaluate(() => window.GravityMind.snapshot())
  async function choose(id, extra = {}) {
    const { x, y } = await coords(id)
    await p.mouse.click(x, y, extra)
  }
  const shot = async (n) => p.screenshot({ path: evidence + '/' + n + '.png', timeout: 90000 })
  const wait = (ms) => p.waitForTimeout(ms)
  return { p, start, errors, control, click, coords, metric, doc, choose, shot, wait }
}
