/**
 * A 2D Barnes–Hut tree using flat, reusable arrays. Four children are allocated
 * contiguously. Child indices always exceed their parent, so the reduction can
 * run backwards without recursion. Leaf lists avoid infinite subdivision of
 * coincident points. Positive and negative charge have independent centroids.
 */
export type Bodies = {
  x: Float64Array
  y: Float64Array
  mass: Float64Array
  charge: Float64Array
  radius: Float64Array
}
export class BarnesHut {
  private cap = 0
  private first = new Int32Array(0)
  private child = new Int32Array(0)
  private next = new Int32Array(0)
  private size = new Float64Array(0)
  private left = new Float64Array(0)
  private top = new Float64Array(0)
  private mass = new Float64Array(0)
  private mx = new Float64Array(0)
  private my = new Float64Array(0)
  private positive = new Float64Array(0)
  private px = new Float64Array(0)
  private py = new Float64Array(0)
  private negative = new Float64Array(0)
  private nx = new Float64Array(0)
  private ny = new Float64Array(0)
  private maxRad = new Float64Array(0)
  private bodies!: Bodies
  cells = 0
  visits = 0
  maxDepth = 0
  private reserve(needed: number) {
    if (needed <= this.cap) return
    this.cap = Math.max(64, this.cap * 2, needed)
    const integers = (a: Int32Array) => {
      const b = new Int32Array(this.cap)
      b.set(a)
      return b
    }
    const reals = (a: Float64Array) => {
      const b = new Float64Array(this.cap)
      b.set(a)
      return b
    }
    this.first = integers(this.first)
    this.child = integers(this.child)
    this.left = reals(this.left)
    this.top = reals(this.top)
    this.size = reals(this.size)
    this.mass = reals(this.mass)
    this.mx = reals(this.mx)
    this.my = reals(this.my)
    this.positive = reals(this.positive)
    this.px = reals(this.px)
    this.py = reals(this.py)
    this.negative = reals(this.negative)
    this.nx = reals(this.nx)
    this.ny = reals(this.ny)
    this.maxRad = reals(this.maxRad)
  }
  private split(c: number) {
    const base = this.cells
    this.reserve(base + 4)
    this.cells += 4
    const h = this.size[c] * 0.5,
      l = this.left[c],
      t = this.top[c]
    this.child[c] = base
    for (let q = 0; q < 4; q++) {
      const b = base + q
      this.size[b] = h
      this.left[b] = l + (q & 1) * h
      this.top[b] = t + (q >> 1) * h
      this.first[b] = -1
      this.child[b] = 0
    }
    const j = this.first[c],
      { x, y } = this.bodies
    this.first[base + (x[j] >= l + h ? 1 : 0) + (y[j] >= t + h ? 2 : 0)] = j
    this.first[c] = -1
  }
  build(b: Bodies) {
    this.bodies = b
    const { x, y, mass, charge, radius } = b,
      n = x.length
    this.reserve(n * 4 + 1)
    if (this.next.length < n) this.next = new Int32Array(n)
    this.cells = 1
    this.maxDepth = 0
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity
    for (let i = 0; i < n; i++) {
      if (x[i] < minX) minX = x[i]
      if (x[i] > maxX) maxX = x[i]
      if (y[i] < minY) minY = y[i]
      if (y[i] > maxY) maxY = y[i]
    }
    const width = n ? Math.max(maxX - minX, maxY - minY, 1) + 0.002 : 1
    this.size[0] = width
    this.left[0] = n ? minX - 0.001 : 0
    this.top[0] = n ? minY - 0.001 : 0
    this.first[0] = -1
    this.child[0] = 0
    for (let i = 0; i < n; i++) {
      let c = 0,
        depth = 0
      for (;;) {
        if (!this.child[c]) {
          if (this.first[c] === -1 || depth >= 28 || this.size[c] < 1e-6) {
            this.next[i] = this.first[c]
            this.first[c] = i
            if (depth > this.maxDepth) this.maxDepth = depth
            break
          }
          this.split(c)
        }
        const h = this.size[c] * 0.5
        c = this.child[c] + (x[i] >= this.left[c] + h ? 1 : 0) + (y[i] >= this.top[c] + h ? 2 : 0)
        depth++
      }
    }
    for (let c = this.cells - 1; c >= 0; c--) {
      const base = this.child[c]
      let m = 0,
        mx = 0,
        my = 0,
        p = 0,
        px = 0,
        py = 0,
        s = 0,
        sx = 0,
        sy = 0,
        rmax = 0
      if (base) {
        for (let k = base; k < base + 4; k++) {
          m += this.mass[k]
          mx += this.mx[k] * this.mass[k]
          my += this.my[k] * this.mass[k]
          p += this.positive[k]
          px += this.px[k] * this.positive[k]
          py += this.py[k] * this.positive[k]
          s += this.negative[k]
          sx += this.nx[k] * this.negative[k]
          sy += this.ny[k] * this.negative[k]
          rmax = Math.max(rmax, this.maxRad[k])
        }
      } else {
        for (let j = this.first[c]; j !== -1; j = this.next[j]) {
          const q = charge[j]
          m += mass[j]
          mx += x[j] * mass[j]
          my += y[j] * mass[j]
          if (q > 0) {
            p += q
            px += x[j] * q
            py += y[j] * q
          }
          if (q < 0) {
            s -= q
            sx -= x[j] * q
            sy -= y[j] * q
          }
          rmax = Math.max(radius[j], rmax)
        }
      }
      this.mass[c] = m
      this.mx[c] = m ? mx / m : 0
      this.my[c] = m ? my / m : 0
      this.positive[c] = p
      this.px[c] = p ? px / p : 0
      this.py[c] = p ? py / p : 0
      this.negative[c] = s
      this.nx[c] = s ? sx / s : 0
      this.ny[c] = s ? sy / s : 0
      this.maxRad[c] = rmax
    }
  }
  private packed = new Float64Array(0)
  private order = new Int32Array(0)
  private end = 0
  private targets = 0
  /** Pack nonempty cells in Morton order. A record holds either a particle
   * or a multipole plus the address after its complete subtree. This also
   * gives nearby queries similar cache access patterns. */
  private pack(c: number, theta2: number) {
    const data = this.packed,
      b = this.bodies,
      base = this.child[c],
      index = this.end
    if (!base) {
      for (let j = this.first[c]; j !== -1; j = this.next[j]) {
        const r = this.end
        data[r] = b.x[j]
        data[r + 1] = b.y[j]
        data[r + 2] = 0
        data[r + 3] = j
        data[r + 4] = b.mass[j]
        data[r + 5] = b.charge[j]
        data[r + 6] = b.radius[j]
        this.order[this.targets++] = j
        this.end += 7
      }
      return
    }
    const x = this.mx[c],
      y = this.my[c],
      w = this.size[c]
    // The furthest corner is a strict upper bound for the distance of
    // every particle in the cell from its centre of mass.
    const farX = Math.max(x - this.left[c], w - (x - this.left[c]))
    const farY = Math.max(y - this.top[c], w - (y - this.top[c]))
    const bound = Math.sqrt(farX * farX + farY * farY)
    data[index] = x
    data[index + 1] = y
    data[index + 2] = Math.max((w * w) / theta2, bound * bound)
    data[index + 4] = this.mass[c]
    data[index + 5] = bound + this.maxRad[c]
    data[index + 6] = this.positive[c]
    data[index + 7] = this.px[c]
    data[index + 8] = this.py[c]
    data[index + 9] = this.negative[c]
    data[index + 10] = this.nx[c]
    data[index + 11] = this.ny[c]
    this.end += 12
    for (let i = base; i < base + 4; i++) if (this.mass[i]) this.pack(i, theta2)
    data[index + 3] = this.end
  }
  /**
   * Acceleration G·mⱼ·r/(r²+ε²)^(3/2) − K·qᵢqⱼ/mᵢ·r/(r²+ε²)^(3/2).
   * A cell containing i is never accepted. Cells close enough for contact
   * are opened, so near-field separation is exact. θ=0 gives direct summation.
   */
  solve(
    ax: Float64Array,
    ay: Float64Array,
    theta = 0.78,
    G = 16,
    K = 110,
    epsilon = 24,
    contact = 0.05,
  ) {
    const { x, y, mass, charge, radius } = this.bodies
    const needed = (this.cells + x.length + 2) * 7
    if (this.packed.length < needed) this.packed = new Float64Array(needed * 2)
    if (this.order.length < x.length) this.order = new Int32Array(x.length)
    this.end = this.targets = 0
    this.pack(0, theta * theta)
    const soft = epsilon * epsilon,
      data = this.packed,
      end = this.end
    let visits = 0
    for (let z = 0; z < x.length; z++) {
      const i = this.order[z],
        xi = x[i],
        yi = y[i],
        ri = radius[i],
        mi = mass[i],
        k = (K * charge[i]) / mi
      let fx = 0,
        fy = 0,
        c = 0
      while (c < end) {
        let dx = data[c] - xi,
          dy = data[c + 1] - yi
        const d2 = dx * dx + dy * dy,
          threshold = data[c + 2]
        if (!threshold) {
          const j = data[c + 3]
          if (i !== j) {
            visits++
            const m = data[c + 4],
              d = d2 + soft
            const coeff = (G * m - k * data[c + 5]) / (d * Math.sqrt(d))
            fx += coeff * dx
            fy += coeff * dy
            const min = ri + data[c + 6]
            if (contact && d2 < min * min) {
              let length = Math.sqrt(d2)
              if (length < 1e-5) {
                const angle = ((Math.min(i, j) * 97 + Math.max(i, j) * 293) % 997) * 0.00630209
                dx = Math.cos(angle) * (i < j ? 1 : -1)
                dy = Math.sin(angle) * (i < j ? 1 : -1)
                length = 1
              }
              const push = (((contact * (min - length)) / length) * m) / (mi + m)
              fx -= dx * push
              fy -= dy * push
            }
          }
          c += 7
          continue
        }
        const near = ri + data[c + 5]
        if (d2 <= threshold || (contact && d2 <= near * near)) {
          c += 12
          continue
        }
        visits++
        const r = d2 + soft,
          a = (G * data[c + 4]) / (r * Math.sqrt(r))
        fx += a * dx
        fy += a * dy
        if (k && data[c + 6]) {
          const ux = data[c + 7] - xi,
            uy = data[c + 8] - yi,
            v = ux * ux + uy * uy + soft
          const b = (k * data[c + 6]) / (v * Math.sqrt(v))
          fx -= b * ux
          fy -= b * uy
        }
        if (k && data[c + 9]) {
          const ux = data[c + 10] - xi,
            uy = data[c + 11] - yi,
            v = ux * ux + uy * uy + soft
          const b = (k * data[c + 9]) / (v * Math.sqrt(v))
          fx += b * ux
          fy += b * uy
        }
        c = data[c + 3] | 0
      }
      ax[i] = fx
      ay[i] = fy
    }
    this.visits = visits
  }
}
