import { glyphs, seeded, tones, type Glyph, type Tone } from '../core/model'
import { icon } from '../ui/icons'

export const palette = {
  blue: {
    solid: '#3266ff',
    edge: '#638dff',
    pale: '#c2dcff',
    deep: '#1641e7',
    light: '#72ceff',
    name: '钴蓝',
  },
  purple: {
    solid: '#9256f7',
    edge: '#a784fa',
    pale: '#e6d3ff',
    deep: '#7234e9',
    light: '#deaeff',
    name: '鸢尾紫',
  },
  teal: {
    solid: '#08b7a4',
    edge: '#35beaf',
    pale: '#b0f5e8',
    deep: '#009d93',
    light: '#6ff6de',
    name: '松石绿',
  },
  orange: {
    solid: '#ff9017',
    edge: '#efa549',
    pale: '#ffe2a7',
    deep: '#f26709',
    light: '#ffe287',
    name: '琥珀橙',
  },
  rose: {
    solid: '#f65a81',
    edge: '#fa86a2',
    pale: '#ffd0da',
    deep: '#e92d67',
    light: '#ffb6c3',
    name: '珊瑚粉',
  },
  slate: {
    solid: '#64748b',
    edge: '#97a1b5',
    pale: '#d3dbe7',
    deep: '#435470',
    light: '#c9d9ef',
    name: '岩石灰',
  },
} as const
export function tile(w: number, h = w) {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  return el
}
export const TAU = Math.PI * 2
export function dot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  fill?: string | CanvasGradient,
) {
  ctx.beginPath()
  ctx.arc(x, y, Math.max(0, r), 0, TAU)
  if (fill) ctx.fillStyle = fill
  ctx.fill()
}
function gradient(g: CanvasGradient, stops: [number, string][]) {
  for (const [p, c] of stops) g.addColorStop(p, c)
  return g
}
/** Rasterize one reusable glass/ceramic material per pigment. All shading is procedural. */
function sphere(tone: Tone) {
  const t = tile(384),
    c = t.getContext('2d')!,
    p = palette[tone]
  c.scale(1.9, 1.9)
  c.translate(101.05, 101.05)
  c.save()
  c.beginPath()
  c.arc(0, 0, 100, 0, TAU)
  c.clip()
  const base = gradient(c.createRadialGradient(-43, -68, 2, -16, -25, 134), [
    [0, p.pale],
    [0.19, p.light],
    [0.5, p.solid],
    [0.79, p.deep],
    [0.93, p.solid],
    [1, p.light],
  ])
  c.fillStyle = base
  c.fillRect(-101, -101, 202, 202)
  const flare = gradient(c.createRadialGradient(50, 84, 0, 42, 100, 97), [
    [0, p.pale + 'd4'],
    [0.32, p.light + '87'],
    [1, p.solid + '00'],
  ])
  c.fillStyle = flare
  c.fillRect(-100, -100, 200, 200)
  const edge = gradient(c.createRadialGradient(1, 1, 63, 1, 1, 100), [
    [0, p.pale + '00'],
    [0.55, p.light + '13'],
    [0.8, p.pale + '43'],
    [0.94, '#ffffff88'],
    [1, p.solid + 'cc'],
  ])
  c.fillStyle = edge
  c.fillRect(-100, -100, 200, 200)
  c.rotate(-0.55)
  const film = gradient(c.createLinearGradient(0, -100, 0, 26), [
    [0, '#ffffffba'],
    [0.32, '#ffffff28'],
    [0.68, '#ffffff09'],
    [1, '#ffffff00'],
  ])
  c.fillStyle = film
  c.beginPath()
  c.ellipse(2, -32, 89, 65, 0, 0, TAU)
  c.fill()
  c.strokeStyle = '#ffffff85'
  c.lineWidth = 1.7
  c.beginPath()
  c.ellipse(0, -4, 89, 88, 0, 3.44, 5.61)
  c.stroke()
  c.strokeStyle = '#ffffff7a'
  c.lineWidth = 1
  c.beginPath()
  c.arc(-2, 1, 90, 0.06, 1.9)
  c.stroke()
  c.restore()
  // The grain is stable in object space, including at high DPI.
  const noise = seeded(37)
  const img = c.getImageData(0, 0, t.width, t.height)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const v = (noise() + noise() - 1) * 11
    d[i] += v
    d[i + 1] += v
    d[i + 2] += v
  }
  c.putImageData(img, 0, 0)
  return t
}
function glow(tone: Tone) {
  const t = tile(192),
    c = t.getContext('2d')!,
    p = palette[tone]
  dot(
    c,
    96,
    96,
    96,
    gradient(c.createRadialGradient(96, 96, 0, 96, 96, 96), [
      [0, p.solid + '60'],
      [0.34, p.solid + '43'],
      [0.5, p.edge + '28'],
      [0.73, p.light + '0f'],
      [1, p.edge + '00'],
    ]),
  )
  return t
}
function aura(tone: Tone) {
  const c = tile(540),
    ctx = c.getContext('2d')!,
    p = palette[tone],
    random = seeded(3810 + tones.indexOf(tone) * 9)
  ctx.translate(270, 270)
  for (let i = 0; i < 420; i++) {
    const a = random() * TAU,
      r = 85 + Math.pow(random(), 1.5) * 171
    const x = Math.cos(a) * r,
      y = Math.sin(a) * r * 0.93
    ctx.globalAlpha = (0.16 + random() * 0.64) * Math.pow((271 - r) / 196, 1.36)
    dot(ctx, x, y, 0.45 + random() * 1.34, p.edge)
  }
  return c
}
export class Materials {
  private spheres = {} as Record<Tone, HTMLCanvasElement[]>
  sphere(tone: Tone, diameter: number) {
    const lod = diameter > 192 ? 0 : diameter > 96 ? 1 : diameter > 48 ? 2 : diameter > 24 ? 3 : 4
    return this.spheres[tone][lod]
  }
  glows = {} as Record<Tone, HTMLCanvasElement>
  dust = {} as Record<Tone, HTMLCanvasElement>
  symbols = new Map<Glyph, HTMLImageElement>()
  constructor() {
    for (const t of tones) {
      const chain = (this.spheres[t] = [sphere(t)])
      for (const w of [192, 96, 48, 24]) {
        const mip = tile(w),
          ctx = mip.getContext('2d')!
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(chain.at(-1)!, 0, 0, w, w)
        chain.push(mip)
      }
      this.glows[t] = glow(t)
      this.dust[t] = aura(t)
    }
    for (const g of glyphs) {
      if (g === 'none') continue
      const img = new Image()
      const svg = icon(g, 224, g === 'orbit' ? 1.22 : 1.6, 'none', '#ffffff').replace(
        '<svg ',
        '<svg xmlns="http://www.w3.org/2000/svg" ',
      )
      img.src = 'data:image/svg+xml;charset=utf8,' + encodeURIComponent(svg)
      img.onload = () => this.symbols.set(g, img)
    }
  }
}
