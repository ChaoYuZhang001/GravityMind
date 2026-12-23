/**
 * Orchestrate the real browser takes and post-production. All working files
 * are scoped to FILM_DIR. Run from the GravityMind project root.
 */
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { work, FF, PROBE } from './media.mjs'
const env = { ...process.env, FILM_DIR: work, FFMPEG: FF, FFPROBE: PROBE }
const node = process.execPath
const python = process.env.PYTHON || 'python3'
const step = (executable, ...args) => {
  console.log('·', args.join(' '), new Date().toISOString())
  const result = spawnSync(executable, args, { stdio: 'inherit', env })
  if (result.error) throw result.error
  if (result.status !== 0)
    throw Error('Film step failed with status ' + result.status + ' / ' + args.join(' '))
}
const js = (filename) => step(node, 'scripts/showcase/' + filename + '.mjs')
const py = (filename) => step(python, 'scripts/showcase/' + filename + '.py')
for (const command of [FF, PROBE]) {
  const check = spawnSync(command, ['-version'], { encoding: 'utf8' })
  if (check.error || check.status !== 0) throw Error('Missing executable ' + command)
  console.log(check.stdout.split('\n')[0])
}
py('prepare-fonts')
if (!process.argv.includes('--post-only')) {
  step(node, 'scripts/build.mjs')
  step(node, 'scripts/test.mjs')
  js('live')
  js('record')
}
const digest = createHash('sha256')
  .update(readFileSync(process.env.FILE || 'dist/index.html'))
  .digest('hex')
const plan = JSON.parse(readFileSync(new URL('./plan.json', import.meta.url)))
for (const scene of plan.scenes)
  for (const name of [scene.id, scene.pair].filter(Boolean)) {
    const record = JSON.parse(readFileSync(work + '/' + name + '.json'))
    if (record.errors.length || (!scene.wall && record.htmlSHA256 !== digest))
      throw Error('Mismatched take ' + name)
  }
py('graphics')
py('check-titles')
py('score')
py('compose')
py('quality')
py('align')
console.log('Ready to inspect', work + '/showcase.mp4')
