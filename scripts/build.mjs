import { build } from 'esbuild'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const ascii = (s) => JSON.stringify(s).replaceAll('<', '\\u003c')
const compile = async (entry, define = {}) =>
  (
    await build({
      entryPoints: [entry],
      bundle: true,
      minify: true,
      write: false,
      target: ['chrome103', 'safari16', 'firefox108'],
      format: 'iife',
      charset: 'utf8',
      define,
      legalComments: 'none',
    })
  ).outputFiles[0].text

export async function bundle() {
  const [worker, semantic] = await Promise.all([
    compile('src/engine/worker.ts'),
    compile('src/engine/analyze.ts'),
  ])
  const [css, script, base, license] = await Promise.all([
    compile('src/style.css'),
    compile('src/app.ts', { __WORKER__: ascii(worker), __ANALYZER__: ascii(semantic) }),
    readFile('src/index.html', 'utf8'),
    readFile('node_modules/lucide/LICENSE', 'utf8'),
  ])
  const html = base
    .replace('/*CSS*/', () => css)
    .replace('/*APP*/', () => script.replace(/<\/script/gi, '<\\/script'))
    .replace('/*LICENSE*/', () => license)
  await mkdir('dist', { recursive: true })
  await writeFile('dist/index.html', html)
  console.log(
    'GravityMind  ·  dist/index.html  ·  ' + (Buffer.byteLength(html) / 1024).toFixed(1) + ' KiB',
  )
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) await bundle()
