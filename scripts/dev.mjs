import { createServer } from 'node:http'
import { watch } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { bundle } from './build.mjs'

const port = Number(process.env.PORT || 4176)
let rebuilding = false
let again = false
async function reload() {
  if (rebuilding) {
    again = true
    return
  }
  rebuilding = true
  try {
    await bundle()
  } catch (error) {
    console.error(error)
  }
  rebuilding = false
  if (again) {
    again = false
    await reload()
  }
}

await bundle()
let next
const watchSrc = watch('src', { recursive: true }, () => {
  clearTimeout(next)
  next = setTimeout(reload, 120)
})
const server = createServer(async (req, res) => {
  const path = req.url?.split('?')[0]
  if (!['/', '/index.html'].includes(path)) {
    res.writeHead(404)
    res.end()
    return
  }
  try {
    const data = await readFile('dist/index.html')
    res.writeHead(200, { 'Content-Type': 'text/html; charset=UTF-8', 'Cache-Control': 'no-store' })
    res.end(data)
  } catch {
    res.writeHead(500)
    res.end('Build unavailable')
  }
})
server.listen(port, '127.0.0.1', () =>
  console.log('GravityMind · http://127.0.0.1:' + server.address().port + '/'),
)
process.once('SIGINT', () => {
  watchSrc.close()
  server.close()
})
