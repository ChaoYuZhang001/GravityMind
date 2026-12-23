import { Physics, standard, type Order, type Response } from './physics'

/** The worker owns the integrator. At most two position arrays can be in flight. */
let solver: Physics | undefined,
  epoch = 0,
  running = false,
  forces = standard,
  quiet = 0
let available: Float32Array[] = []
let timer: number | undefined,
  last = 0,
  rate = 0
function schedule(ms = 0) {
  if (timer === undefined && running && available.length && solver?.length) {
    const interval = solver.length > 4200 ? 32 : 16.66667
    timer = self.setTimeout(
      tick,
      Math.max(ms, last ? Math.round(last + interval - performance.now()) : 0),
    )
  }
}
function tick() {
  timer = undefined
  if (!running || !solver || !available.length) return
  const t = performance.now(),
    speed = solver.step(forces)
  const data = solver.pack(available.pop()!)
  const ms = performance.now() - t
  const { cells, visits, maxDepth: depth } = solver.tree
  const delta = t - last
  if (last && delta > 0) rate = rate ? 1000 / (850 / rate + 0.15 * delta) : 1000 / delta
  last = t
  const out: Response = {
    epoch,
    data,
    stats: { cells, visits, depth, speed, tick: solver.tick, ms, hz: rate },
  }
  self.postMessage(out, { transfer: [data.buffer] })
  quiet = speed < 0.012 ? quiet + 1 : 0
  // Converged layouts sleep. Force edits resume the existing integrator.
  if (quiet >= 12) running = false
  schedule(1)
}
self.onmessage = (event: MessageEvent<Order>) => {
  const m = event.data
  if (m.type === 'recycle') {
    if (solver && m.data.length === solver.length * 2 && available.length < 2) available.push(m.data)
  } else {
    if (m.type === 'reset') {
      epoch = m.epoch
      solver = new Physics(m.graph, m.initial)
      available = [new Float32Array(solver.length * 2), new Float32Array(solver.length * 2)]
      last = rate = 0
    }
    quiet = 0
    forces = m.forces
    running = m.running
    if (!running) {
      self.clearTimeout(timer)
      timer = undefined
    }
  }
  schedule()
}
