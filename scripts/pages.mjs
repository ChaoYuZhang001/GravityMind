// Stage only the reviewed web application, frame inspector and its referenced data.
// This command never pushes a branch, changes repository settings or needs credentials.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const out = resolve(process.argv[2] ?? 'artifacts/pages')
const read = (name) => readFileSync(resolve(project, name))
const app = read('dist/index.html')
const report = read('verification/index.html').toString('utf8')
const summary = JSON.parse(
  report.match(/<script id="runs" type="application\/json">([\s\S]*?)<\/script>/)[1],
)
const sha = createHash('sha256').update(app).digest('hex')
assert.equal(summary.sha, sha, 'Regenerate the measurements and report for this build first.')
// Otherwise Chrome requests /favicon.ico outside this project's Pages path.
const icon = app.toString('utf8').match(/<link rel="icon" href="data:image\/svg\+xml,[^"]+">/)?.[0]
assert.ok(icon, 'Expected the self-contained GravityMind favicon')
const pages = report
  .replace('<title>', () => icon + '\n    <title>')
  .replace('href="../dist/index.html"', 'href="../"')
  .replace(
    'href="README.md"',
    'href="https://github.com/ChaoYuZhang001/GravityMind/blob/main/verification/README.md"',
  )
assert.ok(
  pages.includes(icon) &&
    pages.includes('href="../"') &&
    pages.includes('/blob/main/verification/README.md'),
)
const files = new Map([
  ['.nojekyll', ''],
  ['index.html', app],
  ['verification/index.html', pages],
])
for (const item of summary.tests) {
  for (const name of [item.log, item.raw]) {
    assert.match(name, /^[a-zA-Z0-9_-]+\.json$/)
    const path = 'verification/benchmarks/' + name
    files.set(path, read(path))
  }
}
if (existsSync(out) && !existsSync(resolve(out, '.nojekyll'))) {
  assert.ok(
    readdirSync(out).every((name) => name === '.git'),
    'Select an empty site directory.',
  )
}
for (const [path, bytes] of files) {
  const target = resolve(out, path)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, bytes)
}
console.log('GravityMind Pages ·', files.size, 'files ·', sha)
