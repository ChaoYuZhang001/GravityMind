'use strict'
const $ = (selector) => document.querySelector(selector)
const { sha, tests } = JSON.parse($('#runs').textContent)
const number = (v) => v.toLocaleString('en-US')
const f = (a, p = 1) => a.toFixed(p)
const pick = $('#record')
const canvas = $('#curve')
const ctx = canvas.getContext('2d')
const values = ['', '帧间隔', '绘制耗时', '缩放', '累计物理步']
const units = ['', ' ms', ' ms', '%', ' 步']
const divisors = [1, 10, 10, 100, 1]
let row,
  cursor = 0,
  mode = 1,
  margin = 50,
  area = 0
const at = (point, k = mode) => point[k] / divisors[k]
const engine = (t) => t.engine.split(' ')[0]
const size = (r) => {
  const [w, h, d] = r.size.split('x')
  return w + ' × ' + h + ' · DPR ' + d
}
function choose(index) {
  row = tests[index] || tests[0]
  pick.value = String(index)
  $('#fps').textContent = f(row.fps, 2)
  $('#p95').textContent = f(row.p95)
  $('#nodes').textContent = number(row.count)
  $('#hz').textContent = f(row.stepHz, 2)
  $('#environment').textContent =
    row.engine + '  ·  ' + size(row) + '  ·  ' + row.backend + '  ·  ' + number(row.edges) + ' 条连线'
  const names = {
    wheel: '浏览器接收了 ' + number(row.trusted ?? 0) + ' 次可信滚轮事件。',
    auto: '每帧向画布派发一次滚轮事件，按周期改变缩放和指针位置。',
    panel: '内置 10 秒测试，外层测量包含短暂的进入与还原。',
    endurance: '从 JSON 导入深色画布，浏览器接收了 ' + number(row.trusted ?? 0) + ' 次可信滚轮事件。',
  }
  const slow = row.over25
    ? '有 ' + number(row.over25) + ' 个间隔超过 25 ms，最大值为 ' + f(row.max) + ' ms。'
    : '未出现超过 25 ms 的间隔。'
  const stall =
    row.firstInputMs > 1000 ? '首次输入在采样开始 ' + f(row.firstInputMs / 1000, 2) + ' 秒后到达。' : ''
  $('#summary').innerHTML =
    names[row.mode] +
    '全程 ' +
    f(row.duration, 2) +
    ' 秒，记录 ' +
    number(row.intervals) +
    ' 个帧间隔。' +
    (row.over25 ? '<em>' + slow + stall + '</em>' : slow)
  $('#raw').href = 'benchmarks/' + row.raw
  $('#detail').href = 'benchmarks/' + row.log
  document.querySelectorAll('tbody tr').forEach((tr, i) => {
    tr.classList.toggle('active', i === index)
    tr.querySelector('button').setAttribute('aria-pressed', String(i === index))
  })
  canvas.setAttribute('aria-valuemax', row.trace.length)
  cursor = Math.floor(row.trace.length * 0.62)
  draw()
}
function draw() {
  if (!row) return
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  if (!w || !h) return
  const scale = Math.min(3, window.devicePixelRatio || 1)
  if (canvas.width !== Math.round(w * scale)) canvas.width = Math.round(w * scale)
  if (canvas.height !== Math.round(h * scale)) canvas.height = Math.round(h * scale)
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.clearRect(0, 0, w, h)
  const trace = row.trace
  const last = trace.at(-1)[0]
  const point = trace[cursor]
  const peak = trace.reduce((peak, p) => Math.max(peak, at(p)), 0)
  const top = 29,
    bottom = h - 28
  margin = w < 460 ? 43 : 58
  area = w - margin - 18
  const limit =
    mode === 1
      ? Math.max(32, Math.min(160, Math.ceil(peak / 8) * 8))
      : mode === 4
        ? Math.ceil(peak / 200) * 200
        : mode === 3
          ? Math.ceil(peak / 4) * 4
          : Math.max(4, Math.ceil(peak / 2) * 2)
  const x = (p) => margin + area * (p[0] / last)
  const y = (v) => bottom - (bottom - top) * Math.min(1, v / limit)
  function line(x1, y1, x2, y2, c, width = 1, dash = []) {
    ctx.beginPath()
    ctx.setLineDash(dash)
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.lineWidth = width
    ctx.strokeStyle = c
    ctx.stroke()
    ctx.setLineDash([])
  }
  function label(s, px, py, align = 'right', color = '#737f96') {
    ctx.font = '11px Menlo, Consolas, monospace'
    ctx.fillStyle = color
    ctx.textAlign = align
    ctx.textBaseline = 'middle'
    ctx.fillText(s, px, py)
  }
  label(units[mode].trim(), margin - 9, 12)
  for (let i = 0; i <= 4; i++) {
    const tick = (i * limit) / 4
    const py = y(tick)
    line(margin, py, margin + area, py, '#e5eaf4')
    label(number(tick), margin - 9, py)
  }
  const ticks = w > 690 ? 8 : 4
  for (let i = 0; i <= ticks; i++) {
    label(
      f((row.duration * i) / ticks, 1) + 's',
      margin + (area * i) / ticks,
      bottom + 17,
      i === ticks ? 'right' : i === 0 ? 'left' : 'center',
    )
  }
  if (mode === 1) {
    line(margin, y(25), margin + area, y(25), '#ef9777', 1, [4, 5])
    label('25 ms', margin + area - 3, y(25) - 9, 'right', '#b6512f')
  }
  const ink = mode === 3 ? '#069c93' : mode === 4 ? '#8852ea' : '#3b64ff'
  const grad = ctx.createLinearGradient(0, top, 0, bottom)
  grad.addColorStop(0, ink + '3d')
  grad.addColorStop(1, ink + '07')
  ctx.beginPath()
  ctx.moveTo(margin, y(at(trace[0])))
  for (const p of trace) ctx.lineTo(x(p), y(at(p)))
  ctx.lineJoin = 'round'
  ctx.lineWidth = 1.65
  ctx.strokeStyle = ink
  ctx.stroke()
  ctx.lineTo(margin + area, bottom)
  ctx.lineTo(margin, bottom)
  ctx.closePath()
  ctx.fillStyle = grad
  ctx.fill()
  if (mode === 1)
    for (const p of trace)
      if (at(p) > 25) {
        ctx.fillStyle = '#eb6433'
        ctx.beginPath()
        ctx.arc(x(p), y(at(p)), 2.3, 0, Math.PI * 2)
        ctx.fill()
      }
  if (peak > limit) {
    label('▲ ' + f(peak) + ' ms', margin + 6, 11, 'left', '#b64524')
  }
  const cx = x(point),
    cy = y(at(point))
  const text = f(at(point), mode === 4 ? 0 : mode === 3 ? 2 : 1) + units[mode]
  line(cx, top, cx, bottom, '#7785a7', 1, [3, 3])
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.arc(cx, cy, 5, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = ink
  ctx.lineWidth = 2.2
  ctx.stroke()
  const align =
    peak > limit && cx < margin + 110
      ? 'left'
      : cx > margin + area - 50
        ? 'right'
        : cx < margin + 50
          ? 'left'
          : 'center'
  const anchor = peak > limit && cx < margin + 110 ? margin + 119 : cx
  label(text, anchor, 11, align, ink)
  canvas.setAttribute('aria-valuenow', cursor + 1)
  canvas.setAttribute('aria-valuetext', f(point[0] / 10000, 3) + ' 秒，' + values[mode] + ' ' + text)
  const fields = [
    ['时间', f(point[0] / 10000, 3) + ' s'],
    ['帧间隔', f(at(point, 1)) + ' ms'],
    ['绘制', f(at(point, 2)) + ' ms'],
    ['缩放', f(at(point, 3), 2) + '%'],
    ['累计步数', number(point[4])],
  ]
  $('#readout').innerHTML = fields
    .map((item) => '<span>' + item[0] + ' &nbsp;<b>' + item[1] + '</b></span>')
    .join('')
}
let raf
function update() {
  cancelAnimationFrame(raf)
  raf = requestAnimationFrame(draw)
}
function move(event) {
  const target =
    ((event.clientX - canvas.getBoundingClientRect().left - margin) / area) * row.trace.at(-1)[0]
  let lo = 0,
    hi = row.trace.length - 1
  while (lo < hi) {
    const i = (lo + hi) >> 1
    if (row.trace[i][0] < target) lo = i + 1
    else hi = i
  }
  cursor =
    lo && Math.abs(row.trace[lo - 1][0] - target) < Math.abs(row.trace[lo][0] - target) ? lo - 1 : lo
  update()
}
canvas.addEventListener('pointermove', move)
canvas.addEventListener('pointerdown', move)
canvas.addEventListener('keydown', (e) => {
  const k = e.shiftKey ? 60 : 1
  const v = { ArrowLeft: cursor - k, ArrowRight: cursor + k, Home: 0, End: row.trace.length - 1 }[e.key]
  if (v === undefined) return
  e.preventDefault()
  cursor = Math.min(row.trace.length - 1, Math.max(0, v))
  update()
})
$('#peak').onclick = () => {
  cursor = row.trace.reduce((a, p, i, t) => (p[mode] > t[a][mode] ? i : a), 0)
  canvas.focus({ preventScroll: true })
  update()
}
function changeMode(key) {
  mode = key
  document
    .querySelectorAll('[data-mode]')
    .forEach((el) => el.setAttribute('aria-pressed', String(+el.dataset.mode === key)))
  update()
}
document
  .querySelectorAll('[data-mode]')
  .forEach((el) => (el.onclick = () => changeMode(+el.dataset.mode)))
pick.onchange = () => choose(+pick.value)
$('#sha').textContent = sha
$('#total').textContent =
  tests.length + ' 组 · ' + number(tests.reduce((n, t) => n + t.intervals, 0)) + ' 个帧间隔'
tests.forEach((t, i) => {
  const name = engine(t) + ' · ' + number(t.count) + ' 节点 · ' + t.label
  pick.add(new Option(name, i))
  const tr = $('tbody').insertRow()
  const btn = document.createElement('button')
  btn.textContent = t.label
  btn.setAttribute('aria-label', '查看 ' + name)
  tr.insertCell().append(btn)
  for (const v of [
    engine(t),
    number(t.count),
    number(t.edges),
    f(t.duration, 2),
    f(t.fps, 2),
    f(t.p95),
    f(t.max),
    number(t.over25),
  ])
    tr.insertCell().textContent = v
  tr.onclick = () => {
    choose(i)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    $('.heading').scrollIntoView({ behavior: reduced ? 'instant' : 'smooth' })
  }
})
changeMode(1)
choose(0)
new ResizeObserver(update).observe(canvas)
