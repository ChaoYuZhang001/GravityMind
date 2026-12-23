import { clamp, type Edge, type Idea, type Point } from '../core/model'
import { dot, Materials, palette, TAU } from './material'
export interface Body extends Point {
  n: Idea
  i: number
  r: number
  size: number
  born: number
  title: string
  labelX: number
  labelY: number
  labelW: number
  labelH: number
  inside: boolean
}
export type Bond = { a: Body; b: Body; e: Edge; cx: number; cy: number; mx: number; my: number }
type Ctx = CanvasRenderingContext2D

export const fontFamily = '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",system-ui,sans-serif'
export function updateCurve(l: Bond) {
  const { a, b, e } = l,
    dx = b.x - a.x,
    dy = b.y - a.y
  const k = e.bend ?? (e.kind === 'conflict' ? 0.14 : 0.105)
  l.cx = (a.x + b.x) * 0.5 - dy * k
  l.cy = (a.y + b.y) * 0.5 + dx * k
  l.mx = (a.x + b.x) * 0.25 + l.cx * 0.5
  l.my = (a.y + b.y) * 0.25 + l.cy * 0.5
}
export function onCurve(l: Bond, t: number) {
  const u = 1 - t
  return {
    x: u * u * l.a.x + 2 * u * t * l.cx + t * t * l.b.x,
    y: u * u * l.a.y + 2 * u * t * l.cy + t * t * l.b.y,
  }
}
export function nearCurve(l: Bond, point: Point, tolerance: number) {
  if (
    point.x < Math.min(l.a.x, l.b.x, l.cx) - tolerance ||
    point.x > Math.max(l.a.x, l.b.x, l.cx) + tolerance ||
    point.y < Math.min(l.a.y, l.b.y, l.cy) - tolerance ||
    point.y > Math.max(l.a.y, l.b.y, l.cy) + tolerance
  )
    return false
  const count = 16
  let prev: Point = l.a
  for (let i = 1; i <= count; i++) {
    const p = onCurve(l, i / count)
    const dx = p.x - prev.x,
      dy = p.y - prev.y
    const u = clamp(((point.x - prev.x) * dx + (point.y - prev.y) * dy) / (dx * dx + dy * dy || 1), 0, 1)
    if ((prev.x + u * dx - point.x) ** 2 + (prev.y + u * dy - point.y) ** 2 < tolerance * tolerance)
      return true
    prev = p
  }
  return false
}
function stroke(ctx: Ctx, x: number, y: number, r: number, color: string, w = 1) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, TAU)
  ctx.lineWidth = w
  ctx.strokeStyle = color
  ctx.stroke()
}
function wire(ctx: Ctx, l: Bond) {
  ctx.beginPath()
  ctx.moveTo(l.a.x, l.a.y)
  ctx.quadraticCurveTo(l.cx, l.cy, l.b.x, l.b.y)
  ctx.stroke()
}
function tension(ctx: Ctx, l: Bond, time: number, strong: boolean, z: number) {
  const { a, b, mx, my } = l
  const dx = b.x - a.x,
    dy = b.y - a.y,
    len = Math.hypot(dx, dy) || 1
  const sign = Math.min(z, 1.4)
  ctx.strokeStyle = '#ff3a492f'
  ctx.lineWidth = 6 * sign
  wire(ctx, l)
  ctx.strokeStyle = '#ff4557'
  ctx.lineWidth = (strong ? 2.6 : 1.75) * clamp(z, 0.75, 1.2)
  ctx.beginPath()
  ctx.moveTo(a.x, a.y)
  const count = Math.min(340, Math.ceil(len * 0.85))
  for (let i = 1; i <= count; i++) {
    const t = i / count,
      p = onCurve(l, t)
    const pulse = Math.sin(Math.PI * t) ** 1.5
    const o =
      Math.sin(t * Math.min(len * 0.36, 150) - time * 0.005) * sign * (strong ? 4.8 : 3.3) * pulse
    ctx.lineTo(p.x - (o * dy) / len, p.y + (o * dx) / len)
  }
  ctx.stroke()
  if (z < 0.38 || len < 60) return
  const r = clamp(12 * z, 9, 15) * (strong ? 1.09 : 1)
  dot(ctx, mx, my, r + 4, '#ff465316')
  dot(ctx, mx, my, r, '#fff')
  stroke(ctx, mx, my, r, '#ff5866', 1.28)
  ctx.save()
  ctx.translate(mx, my)
  ctx.scale(r / 12, r / 12)
  ctx.fillStyle = '#ff4056'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 1.2
  ctx.strokeStyle = ctx.fillStyle
  ctx.beginPath()
  ctx.moveTo(1.6, -6.7)
  ctx.lineTo(-4.6, 0.9)
  ctx.lineTo(-0.45, 0.9)
  ctx.lineTo(-1.45, 6.8)
  ctx.lineTo(4.7, -0.9)
  ctx.lineTo(0.42, -0.9)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.restore()
}
export function drawBond(
  ctx: Ctx,
  l: Bond,
  time: number,
  index: number,
  z: number,
  strong: boolean,
  moving: boolean,
  fade = 1,
  mono = false,
) {
  const { a, b, e } = l
  ctx.globalAlpha = fade
  if (e.kind === 'conflict') {
    tension(ctx, l, time, strong, z)
    ctx.globalAlpha = 1
    return
  }
  const derived = e.kind === 'derive',
    bridge = e.strength <= 0.5
  const source = palette[a.n.color],
    target = palette[b.n.color]
  const main = a.n.mass > 9 || b.n.mass > 9
  const thick = (strong ? 2.1 : main ? 1.68 : bridge ? 0.95 : 1.21) * clamp(z, 0.66, 1.3)
  ctx.lineWidth = thick
  if (mono) ctx.strokeStyle = target.edge + '8a'
  else {
    const g = ctx.createLinearGradient(a.x, a.y, b.x, b.y)
    const alpha = strong ? 'ed' : main ? 'be' : bridge ? '6f' : '98'
    g.addColorStop(0, source.edge + alpha)
    g.addColorStop(1, target.edge + alpha)
    ctx.strokeStyle = g
  }
  if (derived || bridge) ctx.setLineDash(derived ? [5, 4] : [3, 5])
  wire(ctx, l)
  if (derived || bridge) ctx.setLineDash([])
  if (z > 0.38 && moving && !bridge) {
    const t = (time * (main ? 0.000118 : 0.000082) + index * 0.3215) % 1
    const p = onCurve(l, t)
    const r = clamp(thick * (main ? 1.85 : 1.8), 1.42, 4)
    dot(ctx, p.x, p.y, r + 2, target.solid + '18')
    dot(ctx, p.x, p.y, r, target.edge)
    stroke(ctx, p.x, p.y, r, '#ffffffb0', 0.75)
  }
  if (derived) {
    const t = clamp(1 - (b.r + 10) / (Math.hypot(b.x - a.x, b.y - a.y) || 1), 0.54, 0.95)
    const u = onCurve(l, t - 0.02),
      v = onCurve(l, t),
      rot = Math.atan2(v.y - u.y, v.x - u.x)
    ctx.save()
    ctx.translate(v.x, v.y)
    ctx.rotate(rot)
    ctx.lineWidth = 1.55
    ctx.strokeStyle = target.solid
    ctx.beginPath()
    ctx.moveTo(-6, -4)
    ctx.lineTo(0, 0)
    ctx.lineTo(-6, 4)
    ctx.stroke()
    ctx.restore()
  }
  ctx.globalAlpha = 1
}
export function drawField(
  ctx: Ctx,
  body: Body,
  time: number,
  mat: Materials,
  scale: number,
  opacity: number,
  detailed: boolean,
) {
  const { x, y, r, n } = body,
    hero = n.mass > 9
  const radius = r * scale
  if (radius < 3) return
  ctx.globalAlpha = opacity * (detailed ? 1 : 0.63)
  const glow = radius * (hero ? 2.95 : detailed ? 2.6 : 2.15)
  const offset = radius * 0.135
  ctx.drawImage(mat.glows[n.color], x - glow, y - glow + offset, 2 * glow, 2 * glow)
  if (detailed && radius >= 14) {
    const a = palette[n.color],
      R = radius * (hero ? 2.25 : 2.15)
    ctx.globalAlpha = opacity * (hero ? 0.93 : 0.67)
    ctx.drawImage(mat.dust[n.color], x - R, y - R, 2 * R, 2 * R)
    ctx.save()
    ctx.translate(x, y)
    ctx.strokeStyle = a.edge + (hero ? '70' : '5f')
    ctx.lineWidth = 0.86
    const wide = radius * (hero ? 1.49 : 1.34)
    ctx.setLineDash(hero ? [2, 4.5] : [1.6, 4.2])
    ctx.lineDashOffset = -time * 0.002
    ctx.beginPath()
    ctx.arc(0, 0, wide, 0, TAU)
    ctx.stroke()
    ctx.setLineDash([])
    stroke(ctx, 0, 0, radius * (hero ? 1.18 : 1.16), a.edge + '64', 0.82)
    const phase = time * 0.00024 + body.i * 0.56
    const sx = Math.cos(phase) * wide,
      sy = Math.sin(phase) * wide
    dot(ctx, sx, sy, hero ? 3.3 : 2.35, a.solid)
    if (hero) {
      ctx.save()
      ctx.rotate(-0.44 + 0.055 * Math.sin(time * 0.00032))
      ctx.strokeStyle = a.edge + '94'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.ellipse(0, 0, 1.88 * radius, 0.73 * radius, 0, 0, TAU)
      ctx.stroke()
      const t = -time * 0.00049 - 1
      dot(ctx, Math.cos(t) * 1.88 * radius, Math.sin(t) * 0.73 * radius, 3.7, a.solid)
      stroke(ctx, Math.cos(t) * 1.88 * radius, Math.sin(t) * 0.73 * radius, 3.7, 'white', 0.9)
      ctx.restore()
    }
    ctx.restore()
  }
  ctx.globalAlpha = 1
}
export function drawSphere(
  ctx: Ctx,
  b: Body,
  mat: Materials,
  scale: number,
  opacity: number,
  active: boolean,
  hover: boolean,
  source: boolean,
) {
  const { x, y, n } = b,
    r = Math.max(0.35, b.r * scale)
  const p = palette[n.color]
  ctx.globalAlpha = opacity
  if (active || hover || source) {
    dot(ctx, x, y, r + 9, p.solid + '1e')
    stroke(ctx, x, y, r + 5, p.solid, active || source ? 2 : 1.1)
  }
  if (r > 2.4)
    ctx.drawImage(
      mat.sphere(n.color, 2 * r * (window.devicePixelRatio || 1)),
      x - r,
      y - r,
      r * 2,
      r * 2,
    )
  else dot(ctx, x, y, r, p.solid)
  const img = mat.symbols.get(n.glyph)
  if (img && r > 9) {
    const s = r * (n.glyph === 'orbit' ? 1.22 : n.glyph === 'idea' ? 1.15 : 1.04)
    ctx.drawImage(img, x - s / 2, y - s / 2, s, s)
  }
  if (n.pinned && r > 6) {
    const px = x + r * 0.8,
      py = y - r * 0.8
    dot(ctx, px, py, 8, '#ffffff')
    stroke(ctx, px, py, 8, p.edge + 'a6', 1)
    ctx.strokeStyle = p.solid
    ctx.lineWidth = 1.22
    ctx.beginPath()
    ctx.moveTo(px - 2, py - 4)
    ctx.lineTo(px + 4, py + 2)
    ctx.moveTo(px - 3, py - 3)
    ctx.lineTo(px + 3, py + 3)
    ctx.moveTo(px + 1, py - 1)
    ctx.lineTo(px - 3, py + 3)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}
export function drawLabel(
  ctx: Ctx,
  b: Body,
  opacity: number,
  z: number,
  highlight: boolean,
  compact: boolean,
  dark: boolean,
) {
  const { x, y, r, n } = b
  const hub = n.glyph !== 'none' && n.mass > 5.5,
    hero = hub && n.mass > 9
  const scale = clamp(z ** 0.42, compact ? 0.7 : 0.83, 1.38)
  const size = Math.round((hero ? 21 : hub ? 17 : 14) * scale)
  const offset = (hero ? 19 : hub ? 14 : 9) * clamp(z, 0.62, 1.36)
  const cy = y + r + offset + size * 0.54
  ctx.font = `${hub ? 610 : highlight ? 590 : 490} ${size}px ${fontFamily}`
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.lineJoin = 'round'
  ctx.globalAlpha = opacity
  ctx.strokeStyle = dark ? '#141c2ef5' : '#f8fafdF5'
  ctx.lineWidth = hero ? 8 : 5
  ctx.strokeText(b.title, x, cy)
  ctx.fillStyle = highlight
    ? dark
      ? palette[n.color].light
      : palette[n.color].deep
    : dark
      ? '#eff4ff'
      : hub
        ? '#151f35'
        : '#334157'
  ctx.fillText(b.title, x, cy)
  b.labelW = ctx.measureText(b.title).width + 6
  b.labelH = size + 7
  b.labelX = x
  b.labelY = cy
  ctx.globalAlpha = 1
}
