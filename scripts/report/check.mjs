import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { launch, session } from '../harness.mjs'
const browser = await launch(process.argv.includes('--webkit'))
try {
  for (const [w, h] of [
    [1440, 950],
    [390, 844],
  ]) {
    const { p, shot, errors } = await session(browser, w, h, 1)
    await p.goto(pathToFileURL('verification/index.html').href, { timeout: 90000 })
    await p.waitForSelector('tbody tr')
    assert.equal(await p.locator('#fps').textContent(), '60.00')
    assert.equal(await p.locator('#nodes').textContent(), '2,400')
    assert.equal(await p.evaluate(() => document.body.scrollWidth), w)
    await shot('report-' + w)
    const count = await p.locator('#record option').count()
    assert.ok(count >= 10)
    await p.locator('#record').selectOption('9')
    await p.locator('#peak').click()
    await p.waitForFunction(() => document.querySelector('#readout').textContent.includes('3516.5 ms'))
    await p.keyboard.press('ArrowRight')
    await p.waitForFunction(() => document.querySelector('#curve').getAttribute('aria-valuenow') === '2')
    await shot('report-peak-' + w)
    await p.locator('[data-mode="3"]').click()
    await p.waitForFunction(() =>
      document.querySelector('#curve').getAttribute('aria-valuetext').includes('缩放'),
    )
    await p.locator('tbody tr button').nth(6).click()
    assert.equal(await p.locator('#nodes').textContent(), '20,000')
    await p.waitForFunction(() => document.querySelector('#environment').textContent.includes('24,817'))
    await p.waitForTimeout(750)
    await shot('report-zoom-' + w)
    assert.deepEqual(errors, [])
    console.log(
      'OK',
      browser.version(),
      w,
      count,
      'runs, keyboard, peak markers, trace switch and comparison table.',
    )
    await p.context().close()
  }
} finally {
  await browser.close()
}
