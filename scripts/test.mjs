import { build } from 'esbuild'
import { mkdir, rm } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
await mkdir('.cache', { recursive: true })
const outfile = '.cache/core.test.mjs'
await build({
  entryPoints: ['tests/core.ts'],
  platform: 'node',
  target: 'node20',
  format: 'esm',
  bundle: true,
  outfile,
  packages: 'external',
})
const r = spawnSync(process.execPath, ['--test', outfile], { stdio: 'inherit' })
await rm(outfile)
process.exitCode = r.status ?? 1
