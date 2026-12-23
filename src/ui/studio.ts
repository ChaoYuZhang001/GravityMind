import {
  type Edge,
  type Graph,
  type Idea,
  type Tone,
  type Point,
  type Relation,
  type Glyph,
  LIMITS,
  clamp,
  makeId,
  emptyGraph,
  idea,
  edge,
  radiusOf,
  pair,
  setLink,
  without,
  tagsFrom,
  dist,
  findFreePoint,
  round2,
  tones,
} from '../core/model'
import { History, makeBook, type Book } from '../core/history'
import { Library, loadPrefs, savePrefs, type Preferences } from '../core/library'
import { readJSON, toJSON } from '../core/format'
import { autoLink, classify } from '../core/semantics'
import { sampleStory, stressGraph } from '../core/samples'
import { analyze } from '../engine/analysis-job'
import { standard, type Forces } from '../engine/physics'
import { type FrameRecord, Board } from '../view/board'
import { palette } from '../view/material'
import { $, $$, byAct, staticIcons, ticks, it, setButton, download } from './common'
import { icon, esc, type Icon } from './icons'
import * as ui from './templates'
import { Gestures, type Tool } from './gestures'
import { Monitor } from './monitor'
import { Reactor } from './reaction'
import { Sound, type Cue } from './audio'

type Panel = 'node' | 'multi' | 'edge' | 'settings' | 'stats' | 'reaction' | ''
type DialogKind =
  | 'create'
  | 'name'
  | 'new'
  | 'link'
  | 'search'
  | 'library'
  | 'samples'
  | 'help'
  | 'about'
  | 'confirm'
const pathLimit = (p: Point) => ({
  x: clamp(round2(p.x), -LIMITS.extent, LIMITS.extent),
  y: clamp(round2(p.y), -LIMITS.extent, LIMITS.extent),
})
const counter = (n: number) => n.toLocaleString('en-US')
const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.matches('input:not([type="range"]),textarea,select') || el.isContentEditable)
const toolTypes: Tool[] = ['pointer', 'hand', 'box', 'link', 'add']

export class Studio {
  private prefs = loadPrefs()
  private audio = new Sound()
  private library = new Library()
  private scene!: Board
  private monitor!: Monitor
  private reactor!: Reactor
  private gestures!: Gestures
  private history!: History
  private playback?: number
  private playing = false
  private restoreOnClose = false
  private panel: Panel = ''
  private popName = ''
  private dialog = $<HTMLDialogElement>('#modal')
  private pendingPos: Point = { x: 0, y: 0 }
  private pendingLink?: Edge
  private confirmation?: () => void
  private hoverTimer?: number
  private tipTimer?: number
  private toastTimer?: number
  private savingTimer?: number
  private analysis?: AbortController
  private percentRAF = 0
  private fileState = 'saved'
  private searchIndex = 0
  private uiReady = false
  private previousLink = ''
  private previousTap = 0
  private get graph() {
    return this.history.current
  }
  private get selected() {
    return this.scene.selected
  }
  private get current() {
    return this.scene.body([...this.selected][0])?.n
  }
  private get connection() {
    return this.graph.edges.find((e) => e.id === this.scene.selectedLink)
  }
  async start() {
    staticIcons()
    const db = this.library.open()
    const b = (this.scene = new Board($('#field'), $('#gpu'), $('#map'), $('#grid')))
    this.monitor = new Monitor(b, () => b.engine.drive(this.prefs.simulate, { ...this.prefs.forces }))
    this.reactor = new Reactor(b, this.audio, {
      show: (html) => this.showPanel('reaction', html),
      commit: (r) => this.commit(r.graph, '推演 · ' + r.child.title, undefined, 'reaction'),
      toast: (s) => this.report(s),
    })
    this.library.onState = (state) => {
      this.fileState = state
      const save = byAct('save'),
        issue = state === 'memory'
      save.innerHTML = icon(issue ? 'warn' : state === 'saving' ? 'drive' : 'cloud', 18)
      save.classList.toggle('warn', issue)
      save.classList.toggle('dirty', state === 'saving')
      save.dataset.tip = issue
        ? '仅保存在内存，建议导出 JSON'
        : state === 'saving'
          ? '正在保存'
          : '已保存到本机'
      if (issue) this.report('本地存储不可用，请导出 JSON 保留更改。', true)
    }
    this.audio.enabled = this.prefs.sound
    b.prefs = this.prefs
    b.engine.forces = { ...this.prefs.forces }
    b.onStats = () => this.monitor.update()
    b.lens.onChange = () => this.viewChanged()
    this.applyPrefs(false)
    this.gestures = new Gestures(
      b,
      {
        before: () => this.beforePointer(),
        select: (id, extend) => this.select(id, extend),
        selectMany: (ids, extend) => this.selectMany(ids, extend),
        edge: (id) => this.selectEdge(id),
        create: (p) => this.openCreate(p),
        move: (m) => this.move(m),
        link: (from, to) => this.connect(from, to),
        pickSource: (id) => this.pickSource(id),
        menu: (p, s, id, e) => this.context(p, s, id, e),
        hover: (id, e) => this.hover(id, e),
        edit: (id) => this.edit(id),
        tool: (t) => this.tool(t),
        clear: () => this.clear(),
      },
      $('#map'),
    )
    const stored = await db
    const start = stored?.frames?.[stored.cursor] ? stored : makeBook(sampleStory())
    this.activate(start, true)
    this.uiReady = true
    this.bind()
    this.scene.startFrames()
    this.api()
    if (!stored) this.save()
    document.documentElement.dataset.ready = 'true'
  }
  /** Public, read-only metrics for profiling, integration and reproducible Playwright sessions. */
  private api() {
    const scene = this.scene
    Object.defineProperty(window, 'GravityMind', {
      value: Object.freeze({
        version: '1.0.0',
        snapshot: () => JSON.parse(toJSON(this.graph, scene.lens.camera)),
        metrics: () => ({
          ...this.monitor.summary,
          revision: this.history.cursor + 1,
          history: this.history.frames.length,
          selection: [...this.selected],
          storage: this.library.storage,
        }),
        locate: (id: string) => {
          const item = scene.body(id)
          if (!item) return null
          const rect = scene.canvas.getBoundingClientRect()
          return { x: item.x + rect.left, y: item.y + rect.top, r: item.r }
        },
        observeFrames: (cb: (record: FrameRecord) => void) => this.monitor.observe(cb),
      }),
      writable: false,
    })
  }
  private activate(book: Book, initial = false) {
    if (!initial) {
      this.stopPlayback()
      this.clear(false)
      this.expandTime(false)
      this.closeDialog()
      this.closePop()
      clearTimeout(this.savingTimer)
      this.save()
      void this.library.flush()
    }
    this.history = new History(book)
    this.library.choose(book.id)
    this.layout()
    this.scene.setGraph(this.graph, 'open')
    if (book.camera) this.scene.lens.set(book.camera)
    else this.scene.fit(0)
    this.sync()
    if (!initial) this.save()
  }
  private applyPrefs(save = true) {
    const p = this.prefs,
      b = this.scene
    document.documentElement.classList.toggle('dark', p.dark)
    document.documentElement.classList.toggle('reduced', p.reduced)
    $('#overview').hidden = !p.map
    setButton('sound', p.sound ? 'sound' : 'mute', p.sound ? '关闭音效  M' : '开启音效  M', 19)
    $('button[data-act=simulate]').innerHTML =
      `<span id="live-dot"></span><span id="sim-label">${p.simulate ? '引力场运行中' : '引力场已暂停'}</span>${icon(p.simulate ? 'pause' : 'play', 12)}`
    byAct('simulate').dataset.tip = p.simulate ? '暂停物理模拟' : '继续物理模拟'
    byAct('simulate').setAttribute('aria-label', byAct('simulate').dataset.tip!)
    byAct('simulate').classList.toggle('paused', !p.simulate)
    b.engine.forces = { ...p.forces }
    b.apply()
    if (save) savePrefs(p)
  }
  private layout() {
    const b = this.scene,
      phone = innerWidth <= 600,
      hasSide = !!this.panel
    b.side = hasSide && !phone ? $('#side').offsetWidth + 26 : 0
    b.bottom =
      hasSide && phone
        ? Math.min(innerHeight * 0.54, $('#side').offsetHeight || innerHeight * 0.54) + 10
        : phone && !document.body.classList.contains('focus-mode')
          ? 80
          : 0
  }
  private viewChanged() {
    if (!this.percentRAF) {
      const tick = () => {
        const { camera: c, busy } = this.scene.lens
        $('#percent').textContent =
          (c.zoom < 0.1 ? +(100 * c.zoom).toPrecision(2) : Math.round(c.zoom * 100)) + '%'
        this.percentRAF = busy ? requestAnimationFrame(tick) : 0
      }
      this.percentRAF = requestAnimationFrame(tick)
    }
    this.hideHover()
    if (this.monitor.active || !this.uiReady || this.playing || this.reactor.active) return
    clearTimeout(this.savingTimer)
    this.savingTimer = window.setTimeout(() => this.save(), 600)
  }
  private save() {
    if (!this.uiReady || this.monitor.active) return
    this.history.book.camera = { ...this.scene.lens.destination }
    this.library.update(this.history.book)
  }
  private sync() {
    const h = this.history,
      g = this.graph
    $('#title').textContent = g.name
    document.title = g.name + ' · 引力思域 GravityMind'
    $('#nodes-count').textContent = counter(g.nodes.length)
    $('#links-count').textContent = counter(g.edges.length)
    const conflicts = g.edges.filter((e) => e.kind === 'conflict').length
    $('#conflicts').innerHTML = conflicts ? icon('zap', 14) + counter(conflicts) + ' 张力' : ''
    $('#conflicts').hidden = !conflicts
    $('#empty').hidden = !!g.nodes.length
    byAct('undo').disabled = h.cursor === 0
    byAct('redo').disabled = h.cursor === h.last
    byAct('play').disabled = h.last === 0
    ticks(h.frames.length, h.cursor)
    if (!$('#details').hidden) this.timeList()
    this.hideHover()
  }
  private commit(g: Graph, label: string, cue?: Cue, mode: 'edit' | 'reaction' = 'edit') {
    if (
      g.nodes.length > LIMITS.nodes ||
      g.edges.length > LIMITS.edges ||
      g.exclusions.length > LIMITS.edges
    ) {
      this.report('当前画布已达容量上限，请先拆分画布。', true)
      return false
    }
    if (!this.history || this.graph === g) return false
    this.analysis?.abort()
    this.stopPlayback()
    this.monitor.stop()
    if (mode !== 'reaction' && this.reactor.active) {
      this.reactor.stop()
      this.hidePanel()
    }
    const branching = this.history.cursor < this.history.last
    this.history.commit(g, label)
    this.scene.setGraph(g, mode)
    this.sync()
    this.save()
    if (cue) this.audio.play(cue)
    if (branching) this.report('已从当前版本继续编辑，后续历史已替换。')
    return true
  }
  private go(index: number, auto = false) {
    if (!auto) this.stopPlayback()
    if (index < 0 || index > this.history.last || index === this.history.cursor) return
    const forward = index > this.history.cursor
    this.clear(false)
    this.history.go(index)
    this.scene.setGraph(this.graph, 'seek')
    this.sync()
    if (!auto) this.audio.play(forward ? 'forward' : 'rewind')
    else this.audio.play('focus', index)
    if (!auto) this.save()
    if (this.playing) this.playHint()
  }
  private playHint() {
    this.hint('history', this.history.frames[this.history.cursor].label, 'pausePlayback', '暂停')
  }
  private togglePlayback() {
    if (this.playing) {
      this.stopPlayback()
      return
    }
    if (!this.history.last) return
    this.clear()
    this.closePop()
    this.playing = true
    setButton('play', 'pause', '暂停回放', 16)
    if (this.history.cursor === this.history.last) {
      this.scene.fit(300)
      this.go(0, true)
    }
    this.playHint()
    const next = () => {
      if (!this.playing) return
      if (this.history.cursor === this.history.last) {
        this.stopPlayback()
        this.audio.play('done')
        return
      }
      this.go(this.history.cursor + 1, true)
      this.playback = window.setTimeout(next, 1270 / this.prefs.pace)
    }
    this.playback = window.setTimeout(next, 1000 / this.prefs.pace)
  }
  private stopPlayback() {
    if (!this.playing) return
    this.playing = false
    clearTimeout(this.playback)
    setButton('play', 'play', '回放历史', 16)
    this.hint()
    this.save()
  }
  private expandTime(visible: boolean) {
    $('#details').hidden = !visible
    $('#expand').innerHTML = icon(visible ? 'down' : 'up', 15)
    $('#expand').dataset.tip = visible ? '收起历史记录' : '展开历史记录'
    $('#time').classList.toggle('expanded', visible)
    if (visible) this.timeList()
  }
  private timeList() {
    $('#step-label').textContent = this.history.frames[this.history.cursor].label
    $('#timeline-list').innerHTML = ui.timelineList(this.history.book, this.prefs.pace)
    const active = $('.frame.current')
    if (active) active.scrollIntoView({ block: 'nearest' })
  }
  private beforePointer() {
    if (!this.uiReady || this.dialog.open) return false
    this.scene.endTransition()
    this.closePop()
    this.monitor.stop()
    if (this.playing) this.stopPlayback()
    this.expandTime(false)
    this.hideHover()
    return true
  }
  private tool(t: Tool) {
    if (t !== 'pointer' && this.reactor.active) this.reactor.stop()
    if (t !== 'pointer') this.stopPlayback()
    const was = [...this.selected]
    if (t === 'link' && was.length === 2) {
      this.connect(was[0], was[1])
      return
    }
    this.gestures.tool = t
    this.gestures.cursor()
    this.scene.source = ''
    this.scene.linkPointer = undefined
    for (const act of toolTypes) {
      const btn = byAct(act)
      btn.classList.toggle('selected', t === act)
      btn.setAttribute('aria-pressed', String(t === act))
    }
    if (!this.playing) this.hint()
    if (t === 'link') {
      this.hidePanel()
      if (was.length === 1) this.pickSource(was[0])
      else this.hint('wire', '选择起点，再点击或拖向另一个节点')
    }
    if (t === 'add') {
      this.hidePanel()
      this.selected.clear()
      this.hint('add', '点击画布放置节点', 'newIdea', '在中心创建')
    }
    if (t === 'box') {
      this.hidePanel()
      this.hint('box', '拖出选框以选择多个节点')
    }
  }
  private pickSource(id: string) {
    this.scene.source = id
    this.selected.clear()
    this.selected.add(id)
    this.hint('wire', '从「' + this.scene.body(id)!.title.slice(0, 16) + '」连接到…')
  }
  private clear(returnView = true) {
    this.gestures?.cancel()
    this.reactor.stop()
    this.selected.clear()
    this.scene.selectedLink = ''
    this.tool('pointer')
    this.hidePanel(returnView)
    this.hideHover()
  }
  private selectMany(ids: string[], extend = false) {
    this.stopPlayback()
    this.reactor.stop()
    this.scene.selectedLink = ''
    if (!extend) this.selected.clear()
    for (const id of ids)
      if (this.scene.indices.has(id)) {
        if (extend && this.selected.has(id)) this.selected.delete(id)
        else this.selected.add(id)
      }
    if (this.gestures.tool !== 'pointer') this.tool('pointer')
    if (this.selected.size === 0) {
      this.hidePanel()
      return
    }
    if (this.selected.size === 1) {
      const n = this.current!
      this.audio.play('focus', tones.indexOf(n.color))
      this.showPanel('node', ui.nodePanel(n, this.graph))
      this.ensureVisible(n.id)
    } else {
      this.audio.play('touch')
      this.showPanel('multi', ui.multiPanel(this.graph.nodes.filter((n) => this.selected.has(n.id))))
    }
  }
  private select(id: string, extend = false) {
    this.selectMany([id], extend)
  }
  private selectEdge(id: string) {
    this.reactor.stop()
    const e = this.graph.edges.find((e) => e.id === id)
    if (!e) return
    this.tool('pointer')
    this.scene.selectedLink = id
    this.selected.clear()
    this.audio.play(e.kind === 'conflict' ? 'conflict' : 'touch')
    this.showPanel('edge', ui.edgePanel(this.scene.body(e.from)!.n, this.scene.body(e.to)!.n, e))
    const l = this.scene.bonds.find((l) => l.e === e)!
    if (
      l.mx > this.scene.lens.width - this.scene.side - 30 ||
      l.my > this.scene.lens.height - this.scene.bottom - 30
    ) {
      const a = this.scene.position(e.from),
        b = this.scene.position(e.to)
      this.scene.lens.focus(
        { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        this.scene.lens.camera.zoom,
        this.scene.side,
        this.motion(320),
        this.scene.bottom,
      )
    }
  }
  private ensureVisible(id: string, center = false) {
    const b = this.scene,
      l = b.lens
    const pos = b.position(id),
      p = l.screen(pos)
    const w = l.width - b.side,
      h = l.height - b.bottom
    if (center) {
      l.focus(pos, clamp(l.camera.zoom, 1.2, 2.4), b.side, this.motion(420), b.bottom)
      return
    }
    // Translate just enough to keep the selected node and its caption clear.
    const x = clamp(p.x, 96, Math.max(100, w - 86)),
      y = clamp(p.y, 94, Math.max(96, h - 115))
    if (p.x !== x || p.y !== y) {
      const anchor = l.world({ x, y })
      l.set(
        { x: l.camera.x + pos.x - anchor.x, y: l.camera.y + pos.y - anchor.y, zoom: l.camera.zoom },
        this.motion(330),
      )
    }
  }
  private locate(id: string) {
    this.closeDialog()
    this.expandTime(false)
    if (!this.scene.body(id)) return
    this.select(id)
    this.ensureVisible(id, true)
  }
  private edit(id: string) {
    if (!this.selected.has(id) || this.panel !== 'node') this.select(id)
    const input = $<HTMLInputElement>('.node-title')
    if (input) {
      input.focus()
      input.select()
    }
  }
  private move(next: Map<string, Point>) {
    const nodes = this.graph.nodes.map((n) =>
      next.has(n.id) ? { ...n, ...pathLimit(next.get(n.id)!) } : n,
    )
    const ix = new Map(nodes.map((n) => [n.id, n]))
    const edges = this.graph.edges.map((e) =>
      e.rest !== undefined && (next.has(e.from) || next.has(e.to))
        ? { ...e, rest: round2(dist(ix.get(e.from)!, ix.get(e.to)!)) }
        : e,
    )
    this.commit(
      { ...this.graph, nodes, edges },
      next.size === 1 ? '移动 · ' + ix.get([...next.keys()][0])!.title : '移动 ' + next.size + ' 个节点',
      'drop',
    )
  }
  private motion(ms: number) {
    return this.prefs.reduced ? 0 : ms
  }
  private openCreate(p: Point, prefill = '') {
    if (this.graph.nodes.length >= LIMITS.nodes) {
      this.report('节点数量已达上限。', true)
      return
    }
    const tone = this.current?.color ?? tones[(this.graph.nodes.length * 3) % 5]
    this.clear(false)
    this.pendingPos = pathLimit(p)
    this.modal('create', ui.createForm(tone, this.prefs.auto, prefill))
  }
  private create(form: HTMLFormElement) {
    const data = new FormData(form),
      title = String(data.get('title')).trim()
    if (!title) {
      this.invalidTitle(form)
      return
    }
    const n = idea({
      ...this.pendingPos,
      title,
      body: String(data.get('body')).trim(),
      tags: tagsFrom(String(data.get('tags'))),
      mass: +$<HTMLInputElement>('[data-range=mass]', form).value,
      charge: +$<HTMLInputElement>('[data-range=charge]', form).value,
      color: data.get('color') as Tone,
    })
    const graph = { ...this.graph, nodes: [...this.graph.nodes, n] }
    const next = this.prefs.auto ? autoLink(graph, new Set([n.id])) : graph
    const count = next.edges.length - graph.edges.length
    this.closeDialog()
    this.tool('pointer')
    if (!this.commit(next, '新增 · ' + n.title, 'new')) return
    this.select(n.id)
    if (count) {
      const c = next.edges.slice(-count).filter((e) => e.kind === 'conflict').length
      this.report('发现 ' + count + ' 条关联' + (c ? '，其中 ' + c + ' 条存在张力' : ''))
    }
  }
  private invalidTitle(form: HTMLFormElement) {
    const input = $<HTMLInputElement>('input[required]', form)
    input.setCustomValidity('请输入有效名称')
    input.reportValidity()
    input.oninput = () => input.setCustomValidity('')
  }
  private updateNode(patch: Partial<Idea>, label: string, redraw = false) {
    const n = this.current
    if (!n) return
    const changed = { ...n, ...patch }
    const g = { ...this.graph, nodes: this.graph.nodes.map((x) => (x.id === n.id ? changed : x)) }
    const relink = this.prefs.auto && ('title' in patch || 'body' in patch || 'tags' in patch)
    const next = relink ? autoLink(g, new Set([n.id])) : g
    this.commit(next, label + ' · ' + changed.title, 'touch')
    if (redraw) this.refreshPanel()
    else if (relink) this.refreshRelations()
  }
  private refreshRelations() {
    if (!this.current || this.panel !== 'node') return
    const node = document.createElement('div')
    node.innerHTML = ui.nodePanel(this.current, this.graph)
    for (const key of ['.relations', '.section-title']) {
      const t = $('#side ' + key)
      if (t) t.replaceWith($(key, node))
    }
  }
  private changeSelected(patch: Partial<Idea>, label: string) {
    if (!this.selected.size) return
    const nodes = this.graph.nodes.map((n) =>
      this.selected.has(n.id)
        ? { ...n, ...patch, ...(patch.pinned ? pathLimit(this.scene.position(n.id)) : {}) }
        : n,
    )
    this.commit({ ...this.graph, nodes }, label + ' · ' + this.selected.size + ' 个节点', 'touch')
    this.refreshPanel()
  }
  private pin() {
    const pinned = [...this.selected].some((id) => !this.scene.body(id)!.n.pinned)
    this.changeSelected({ pinned }, pinned ? '固定位置' : '取消固定')
  }
  private remove() {
    if (this.connection) {
      this.removeEdge()
      return
    }
    if (!this.selected.size) return
    const ids = new Set(this.selected)
    const proceed = () => {
      const next = without(this.graph, ids)
      this.clear()
      this.commit(next, '删除 ' + ids.size + ' 个节点', 'delete')
      this.report('已删除 ' + ids.size + ' 个节点，可撤销')
    }
    if (ids.size > 5)
      this.confirm(
        '删除 ' + ids.size + ' 个节点？',
        '与这些节点相关的连线也会被移除。可在时间轴中撤销。',
        '确认删除',
        proceed,
      )
    else proceed()
  }
  private duplicate() {
    if (!this.selected.size) return
    const ids = new Map([...this.selected].map((id) => [id, makeId()]))
    const nodes = this.graph.nodes
      .filter((n) => ids.has(n.id))
      .map((n) => {
        const p = this.scene.position(n.id)
        const offset = 74 / this.scene.lens.camera.zoom
        return {
          ...n,
          id: ids.get(n.id)!,
          ...pathLimit({ x: p.x + offset, y: p.y + offset }),
          title: n.title.slice(0, 95) + ' 副本',
          pinned: false,
          ...(n.trace
            ? { trace: { ...n.trace, parents: n.trace.parents.map((id) => ids.get(id) ?? id) } }
            : {}),
        }
      })
    const edges = this.graph.edges
      .filter((e) => ids.has(e.from) && ids.has(e.to))
      .map((e) => ({ ...e, id: makeId('e'), from: ids.get(e.from)!, to: ids.get(e.to)! }))
    if (
      this.commit(
        { ...this.graph, nodes: this.graph.nodes.concat(nodes), edges: this.graph.edges.concat(edges) },
        '复制 ' + ids.size + ' 个节点',
        'new',
      )
    )
      this.selectMany([...ids.values()])
  }
  private connect(a: string, b: string) {
    if (a === b || !this.scene.body(a) || !this.scene.body(b)) return
    const from = this.scene.body(a)!.n,
      to = this.scene.body(b)!.n
    const existing = this.graph.edges.find((e) => pair(e.from, e.to) === pair(a, b))
    const verdict = classify(from, to)
    const draft = existing ?? edge(a, b, verdict ?? {})
    this.pendingLink = draft
    this.previousLink = existing?.id ?? ''
    this.clear(false)
    this.modal(
      'link',
      ui.linkForm(this.scene.body(draft.from)!.n, this.scene.body(draft.to)!.n, draft, !!existing),
    )
  }
  private saveLink(form: HTMLFormElement) {
    const draft = this.pendingLink
    if (!draft) return
    const data = new FormData(form),
      kind = data.get('kind') as Relation
    const link: Edge = {
      ...draft,
      kind,
      source: 'manual',
      strength: +$<HTMLInputElement>('[data-range=strength]', form).value,
      reason: String(data.get('reason')).trim(),
    }
    if (kind !== draft.kind) delete link.rest
    this.closeDialog()
    const label = (this.previousLink ? '修改' : '建立') + uiLabel(kind)
    this.commit(
      setLink(this.graph, link.from, link.to, link),
      label,
      kind === 'conflict' ? 'conflict' : 'connect',
    )
    this.report(label)
  }
  private patchLink(patch: Partial<Edge>) {
    const e = this.connection
    if (!e) return
    const next: Edge = { ...e, ...patch, source: 'manual' }
    if (patch.kind && patch.kind !== e.kind) {
      delete next.rest
      next.reason = ''
    }
    this.commit(
      setLink(this.graph, e.from, e.to, next),
      '修改' + uiLabel(next.kind),
      next.kind === 'conflict' ? 'conflict' : 'touch',
    )
    this.refreshPanel()
  }
  private removeEdge() {
    const e = this.connection
    if (!e) return
    this.clear()
    this.commit(setLink(this.graph, e.from, e.to), '断开' + uiLabel(e.kind), 'delete')
    this.report('已断开连接，不再自动重连此节点对')
  }
  private showPanel(name: Panel, html: string, keepScroll = false) {
    this.closePop()
    this.hideHover()
    this.hideTip()
    if (name !== 'stats') this.monitor.stop()
    if (name !== 'settings') this.analysis?.abort()
    const el = $('#side'),
      top = keepScroll ? ($('.panel-body', el)?.scrollTop ?? 0) : 0
    this.panel = name
    el.dataset.panel = name
    el.hidden = false
    el.innerHTML = html
    if (top) $('.panel-body', el).scrollTop = top
    this.layout()
    if (name === 'stats') this.monitor.update()
  }
  private refreshPanel() {
    const n = this.current,
      e = this.connection
    if (this.panel === 'node' && n) this.showPanel('node', ui.nodePanel(n, this.graph), true)
    if (this.panel === 'multi')
      this.showPanel(
        'multi',
        ui.multiPanel(this.graph.nodes.filter((x) => this.selected.has(x.id))),
        true,
      )
    if (this.panel === 'edge' && e)
      this.showPanel('edge', ui.edgePanel(this.scene.body(e.from)!.n, this.scene.body(e.to)!.n, e), true)
    if (this.panel === 'settings') this.showPanel('settings', ui.settingsPanel(this.prefs), true)
    if (this.panel === 'stats')
      this.showPanel('stats', ui.statsPanel(this.graph, this.library.storage), true)
  }
  private hidePanel(returnView = true) {
    this.hideTip()
    this.monitor.stop()
    this.analysis?.abort()
    const refit = this.restoreOnClose
    this.panel = ''
    this.restoreOnClose = false
    const el = $('#side')
    el.hidden = true
    el.innerHTML = ''
    delete el.dataset.panel
    this.layout()
    if (returnView && refit) this.scene.fit(this.motion(460))
  }
  private togglePanel(name: 'settings' | 'stats') {
    this.stopPlayback()
    if (this.panel === name) {
      this.clear()
      return
    }
    this.clear(false)
    if (name === 'settings') this.showPanel(name, ui.settingsPanel(this.prefs))
    else this.showPanel(name, ui.statsPanel(this.graph, this.library.storage))
    if (name === 'stats') {
      this.restoreOnClose = true
      this.scene.fit(this.motion(440))
    }
  }
  private startReaction() {
    if (this.reactor.active) {
      this.reactor.stop(true)
      return
    }
    if (!this.graph.nodes.length) {
      this.openCreate({ x: 0, y: 0 })
      return
    }
    const seed = this.selected.size === 1 ? this.current?.id : undefined,
      link = this.connection?.id
    this.stopPlayback()
    this.clear(false)
    this.expandTime(false)
    this.restoreOnClose = true
    this.reactor.run(this.prefs.steps, seed, link)
  }
  private hint(ic?: Icon, text = '', act = '', label = '') {
    const el = $('#hint')
    el.hidden = !ic
    if (!ic) return
    el.innerHTML =
      icon(ic, 16) +
      `<span>${esc(text)}</span>` +
      (act ? `<button class="hint-button" data-act="${act}">${esc(label)}</button>` : '') +
      it('dismissHint', 'x', '关闭', '', 14)
  }
  report(text: string, error = false) {
    clearTimeout(this.toastTimer)
    const toast = $('#toast')
    toast.classList.toggle('error', error)
    toast.innerHTML = icon(error ? 'warn' : 'check', 16) + '<span>' + esc(text) + '</span>'
    toast.hidden = false
    this.toastTimer = window.setTimeout(() => (toast.hidden = true), error ? 5300 : 2450)
    if (error) this.audio.play('fail')
  }
  private hideHover() {
    clearTimeout(this.hoverTimer)
    $('#floating').hidden = true
  }
  private hover(id: string, linkId: string) {
    this.hideHover()
    if (
      this.gestures.tool !== 'pointer' ||
      (!id && !linkId) ||
      this.dialog.open ||
      this.reactor.active ||
      this.monitor.active
    )
      return
    this.hoverTimer = window.setTimeout(() => {
      if (
        this.scene.lens.busy ||
        this.scene.dragged ||
        this.scene.hovered !== id ||
        this.scene.hoveredLink !== linkId
      )
        return
      const el = $('#floating'),
        n = this.scene.body(id),
        l = this.scene.bonds.find((v) => v.e.id === linkId)
      if (!n && !l) return
      if (n) {
        const { mass, charge, title, color } = n.n
        el.innerHTML = `<strong style="color:${this.prefs.dark ? palette[color].light : palette[color].deep}">${esc(title)}</strong>
          <small><span>${icon('orbit', 13)}质量 ${mass}</span><span>${icon('zap', 12)}电荷 ${charge > 0 ? '+' : ''}${charge}</span></small>`
      } else if (l)
        el.innerHTML = `<strong>${uiLabel(l.e.kind)} · ${Math.round(l.e.strength * 100)}%</strong><p>${esc(l.e.reason || ui.kindDescriptions[l.e.kind])}</p>`
      el.hidden = false
      const x = n?.x ?? l!.mx,
        y = n?.y ?? l!.my,
        r = n?.r ?? 10
      el.style.left = clamp(x - el.offsetWidth / 2, 8, this.scene.lens.width - el.offsetWidth - 8) + 'px'
      const top = y - r - 14 - el.offsetHeight
      el.style.top = (top < 10 ? y + r + 36 : top) + 'px'
    }, 530)
  }
  private tooltip(target: HTMLElement) {
    this.hideTip()
    if (!target.dataset.tip || this.dialog.open || target.matches(':disabled')) return
    this.tipTimer = window.setTimeout(() => {
      if (!target.isConnected || !target.matches(':hover')) return
      const el = $('#tip'),
        r = target.getBoundingClientRect()
      el.textContent = target.dataset.tip!
      el.hidden = false
      const dock = target.closest('#tools') && innerWidth > 600
      const x = dock ? r.right + 15 : r.x + (r.width - el.offsetWidth) / 2
      const y = dock
        ? r.y + (r.height - el.offsetHeight) / 2
        : r.bottom > innerHeight - 90
          ? r.top - el.offsetHeight - 10
          : r.bottom + 10
      el.style.left = clamp(x, 8, innerWidth - el.offsetWidth - 8) + 'px'
      el.style.top = clamp(y, 6, innerHeight - el.offsetHeight - 6) + 'px'
    }, 480)
  }
  private hideTip() {
    clearTimeout(this.tipTimer)
    $('#tip').hidden = true
  }
  private modal(kind: DialogKind, html: string) {
    this.stopPlayback()
    this.closePop()
    this.hideTip()
    this.hideHover()
    this.monitor.stop()
    if (this.reactor.active) {
      this.reactor.stop()
      this.hidePanel()
    }
    this.dialog.dataset.mode = kind
    this.dialog.innerHTML = html
    if (!this.dialog.open) this.dialog.showModal()
    this.dialog.scrollTop = 0
    const input = $<HTMLInputElement>('[autofocus]', this.dialog)
    if (input) {
      input.focus({ preventScroll: true })
      input.select()
    }
  }
  private closeDialog() {
    if (this.dialog.open) this.dialog.close()
    this.dialog.innerHTML = ''
    this.confirmation = undefined
  }
  private confirm(title: string, description: string, cta: string, fn: () => void) {
    this.confirmation = fn
    this.modal(
      'confirm',
      `${ui.dialogHeader(title)}${ui.tip(description)}
      <div class="dialog-actions" style="margin-top:20px"><button class="secondary" data-act="cancel">取消</button><button class="primary" data-act="confirm">${esc(cta)}</button></div>`,
    )
  }
  private pop(name: string, html: string, at: HTMLElement | Point) {
    this.hideHover()
    this.hideTip()
    if (this.popName === name && name !== 'context') {
      this.closePop()
      return
    }
    this.popName = name
    const el = $('#popover')
    el.hidden = false
    el.innerHTML = html
    const r = at instanceof HTMLElement ? at.getBoundingClientRect() : undefined
    let x = r ? (name === 'layers' ? r.right - el.offsetWidth : r.left) : (<Point>at).x
    let y = r ? r.bottom + 10 : (<Point>at).y
    if (r && y + el.offsetHeight > innerHeight - 8 && r.top > el.offsetHeight + 8)
      y = r.top - 8 - el.offsetHeight
    el.style.left = clamp(x, 8, innerWidth - el.offsetWidth - 8) + 'px'
    el.style.top = clamp(y, 8, innerHeight - el.offsetHeight - 8) + 'px'
  }
  private closePop() {
    $('#popover').hidden = true
    this.popName = ''
  }
  private context(p: Point, s: Point, id: string, edgeId: string) {
    this.stopPlayback()
    this.pendingPos = p
    if (id) {
      if (!this.selected.has(id)) this.select(id)
    } else if (edgeId) this.selectEdge(edgeId)
    else this.clear(false)
    this.pop('context', ui.canvasMenu(!!id, !!edgeId), s)
  }
  private search() {
    this.modal('search', ui.searchModal())
    this.updateSearch()
  }
  private updateSearch() {
    const value = $<HTMLInputElement>('#query').value
    $('#search-results').innerHTML = ui.matches(this.graph, value)
    this.highlight(0)
  }
  private highlight(index: number) {
    const items = $$('.search-hit')
    if (!items.length) return
    this.searchIndex = (index + items.length) % items.length
    for (let i = 0; i < items.length; i++) items[i].classList.toggle('active', i === this.searchIndex)
    items[this.searchIndex].scrollIntoView({ block: 'nearest' })
  }
  private async importFile(file: File) {
    try {
      if (file.size > LIMITS.file) throw new Error('单次最多导入 48 MB。')
      const { graph, view } = readJSON(await file.text())
      this.activate(makeBook([{ label: '导入 · ' + graph.name, graph }], view))
      this.audio.play('done')
      this.report(
        '已导入 ' + counter(graph.nodes.length) + ' 个节点与 ' + counter(graph.edges.length) + ' 条连线',
      )
    } catch (e) {
      this.report('导入失败 · ' + (e instanceof Error ? e.message : '无效的画布文件'), true)
    }
  }
  private exportJSON() {
    const data = toJSON(this.graph, this.scene.lens.camera)
    const blob = new Blob([data], { type: 'application/json;charset=utf-8' })
    download(blob, this.graph.name + '.gravitymind.json')
    this.report('已导出 JSON · ' + counter(this.graph.nodes.length) + ' 个节点')
  }
  private async exportPNG() {
    this.hideHover()
    const blob = await this.scene.snapshot()
    download(blob, this.graph.name + '.png')
    this.report('已导出当前画面')
  }
  private showLibrary() {
    this.modal('library', ui.libraryModal(this.library.items, this.history.book.id))
  }
  private async openBook(id: string) {
    if (this.history.book.id === id) {
      this.closeDialog()
      return
    }
    const book = await this.library.load(id)
    if (!book) {
      this.closeDialog()
      this.report('该画布未能打开。', true)
      return
    }
    this.activate(book)
  }
  private stress(count: number) {
    this.closeDialog()
    const g = stressGraph(count)
    this.activate(makeBook([{ graph: g, label: '载入 ' + count + ' 个节点' }]))
    this.report('已载入 ' + counter(count) + ' 个节点 · 点击左上角统计查看性能')
  }
  private async relink() {
    if (this.analysis) {
      this.analysis.abort()
      return
    }
    const before = this.graph
    const job = (this.analysis = new AbortController())
    const progress = (p: number) => {
      const btn = byAct('relink')
      if (btn) btn.innerHTML = icon('stop', 14) + '取消识别 · ' + Math.round(p * 100) + '%'
    }
    progress(0)
    try {
      const g = await analyze(before, progress, job.signal)
      if (!g || job.signal.aborted || this.graph !== before) return
      this.analysis = undefined
      this.commit(g, '重新识别全图关系', 'connect')
      this.report(
        '识别出 ' + counter(g.edges.filter((e) => e.source === 'semantic').length) + ' 条语义关系',
      )
    } catch (err) {
      this.report(err instanceof Error ? err.message : '未能完成识别', true)
    } finally {
      if (this.analysis === job) this.analysis = undefined
      const btn = byAct('relink')
      if (btn) btn.innerHTML = icon('refresh', 15) + '重新识别全图关系'
    }
  }
  private toggle(key: keyof Preferences) {
    const p = this.prefs
    if (typeof p[key] !== 'boolean') return
    Object.assign(p, { [key]: !p[key] })
    if (key === 'sound') this.audio.set(p.sound)
    if (key === 'simulate' && !p.simulate) this.audio.play('off')
    this.applyPrefs()
    for (const element of $$('.switch[data-key="' + key + '"]'))
      element.setAttribute('aria-checked', String(p[key]))
    if (key === 'auto') this.report(p.auto ? '编辑节点时将自动识别关联' : '已关闭自动关联，已有连线保留')
  }
  private editField(input: HTMLInputElement | HTMLTextAreaElement) {
    const key = input.dataset.edit!,
      n = this.current
    if (key === 'reason' && this.connection && this.connection.reason !== input.value) {
      this.patchLink({ reason: input.value.trim() })
      return
    }
    if (!n || this.panel !== 'node') return
    if (key === 'title') {
      const title = input.value.trim() || n.title
      input.value = title
      if (title !== n.title) this.updateNode({ title }, '修改标题')
    } else if (key === 'tags') {
      const tags = tagsFrom(input.value)
      input.value = tags.join('  ')
      if (tags.join() !== n.tags.join()) this.updateNode({ tags }, '更新标签')
    } else if (key === 'body' && input.value !== n.body)
      this.updateNode({ body: input.value }, '更新内容')
    input.defaultValue = input.value
  }
  private range(input: HTMLInputElement, commit: boolean) {
    const key = input.dataset.range!,
      value = +input.value
    const out = $('output', input.closest('label')!)
    out.textContent =
      key === 'strength'
        ? Math.round(value * 100) + '%'
        : (key === 'charge' && value > 0 ? '+' : '') + value.toFixed(1) + (key in standard ? '×' : '')
    input.style.setProperty(
      '--level',
      ((value - Number(input.min)) / (Number(input.max) - Number(input.min))) * 100 + '%',
    )
    if (this.dialog.contains(input)) return
    if (key in standard) {
      this.prefs.forces[key as keyof Forces] = value
      this.scene.engine.drive(this.prefs.simulate, { ...this.prefs.forces })
      if (commit) {
        savePrefs(this.prefs)
        this.audio.play('touch')
      }
      return
    }
    if (key === 'strength' && commit) {
      this.patchLink({ strength: value })
      return
    }
    const n = this.current
    if (!n || !(key === 'mass' || key === 'charge')) return
    if (!commit) {
      if (key === 'mass') {
        const b = this.scene.body(n.id)!
        b.size = radiusOf({ mass: value, glyph: n.glyph })
      }
      return
    }
    if (n[key] !== value) this.updateNode({ [key]: value }, key === 'mass' ? '调整质量' : '调整电荷')
    else this.scene.body(n.id)!.size = radiusOf({ mass: value, glyph: n.glyph })
  }
  private submit(form: HTMLFormElement) {
    if (form.id === 'create-form') this.create(form)
    if (form.id === 'link-form') this.saveLink(form)
    if (form.id === 'name-form') {
      const name = String(new FormData(form).get('name')).trim()
      if (!name) {
        this.invalidTitle(form)
        return
      }
      const fresh = this.dialog.dataset.mode === 'new'
      this.closeDialog()
      if (fresh) this.activate(makeBook([{ graph: emptyGraph(name), label: '创建画布' }]))
      else if (name !== this.graph.name) this.commit({ ...this.graph, name }, '命名 · ' + name, 'touch')
    }
  }
  private async action(act: string, button?: HTMLElement) {
    this.hideTip()
    if (
      act !== 'file' &&
      act !== 'layers' &&
      act !== 'glyphs' &&
      !(act === 'toggle' && button?.closest('#popover'))
    )
      this.closePop()
    if (act !== 'benchmark' && act !== 'toggle' && this.monitor.active) this.monitor.stop()
    if (
      ![
        'sound',
        'infer',
        'play',
        'undo',
        'redo',
        'seek',
        'pausePlayback',
        'stopInference',
        'pauseInference',
        'finishInference',
        'delete',
        'deleteEdge',
        'locate',
        'confirm',
        'close',
        'simulate',
      ].includes(act)
    )
      this.audio.play('touch')
    const b = this.scene,
      l = b.lens,
      v = button?.dataset.value ?? '',
      id = button?.dataset.id ?? ''
    if (toolTypes.includes(act as Tool)) {
      this.tool(this.gestures.tool === act ? 'pointer' : (act as Tool))
      return
    }
    switch (act) {
      case 'file':
        this.pop('file', ui.fileMenu(), byAct('file'))
        break
      case 'about':
        this.modal('about', ui.aboutModal())
        break
      case 'help':
        this.modal('help', ui.helpModal())
        break
      case 'new':
        this.modal('new', ui.nameForm('未命名画布', true))
        break
      case 'rename':
        this.modal('name', ui.nameForm(this.graph.name, false))
        break
      case 'save':
        if (this.fileState === 'memory') this.exportJSON()
        else {
          this.save()
          await this.library.flush()
          if (this.fileState === 'saved') this.report('已保存在本机 · ' + this.library.storage)
        }
        break
      case 'library':
        this.showLibrary()
        break
      case 'open':
        await this.openBook(id)
        break
      case 'discard': {
        const row = this.library.items.find((x) => x.id === id)
        if (row)
          this.confirm(
            '删除「' + row.name + '」？',
            '此操作将删除这张画布和它的本地历史，无法撤销。',
            '永久删除',
            () => {
              void this.library
                .remove(id)
                .then(() => this.showLibrary())
                .catch(() => this.report('未能删除本地画布。', true))
            },
          )
        break
      }
      case 'clone': {
        const graph = { ...this.graph, name: this.graph.name.slice(0, 75) + ' 副本' }
        this.activate(makeBook([{ graph, label: '复制画布' }], { ...l.camera }))
        this.report('已创建独立副本')
        break
      }
      case 'import':
        this.closeDialog()
        $<HTMLInputElement>('#input-file').click()
        break
      case 'export':
        this.exportJSON()
        break
      case 'png':
        await this.exportPNG()
        break
      case 'samples':
        this.modal('samples', ui.samplesForm())
        break
      case 'example':
        this.activate(makeBook(sampleStory()))
        break
      case 'stress':
        this.stress(+v)
        break
      case 'search':
        this.search()
        break
      case 'newIdea': {
        const near = l.world({ x: (l.width - b.side) / 2, y: (l.height - b.bottom) / 2 })
        this.openCreate(findFreePoint(this.graph.nodes, near))
        break
      }
      case 'newHere':
        this.openCreate(this.pendingPos)
        break
      case 'createFromSearch': {
        const value = $<HTMLInputElement>('#query').value
        this.openCreate(findFreePoint(this.graph.nodes, l.camera), value.slice(0, LIMITS.title))
        break
      }
      case 'cancel':
        this.closeDialog()
        break
      case 'confirm': {
        const fn = this.confirmation
        this.closeDialog()
        fn?.()
        break
      }
      case 'close':
        this.clear()
        break
      case 'edit':
        if (this.current) this.edit(this.current.id)
        break
      case 'pin':
        this.pin()
        break
      case 'duplicate':
        this.duplicate()
        break
      case 'delete':
        this.remove()
        break
      case 'selectAll':
        this.selectMany(this.graph.nodes.map((n) => n.id))
        break
      case 'locate':
        this.locate(id)
        break
      case 'edge':
        this.selectEdge(id)
        break
      case 'editEdge':
        if (this.connection) this.selectEdge(this.connection.id)
        break
      case 'deleteEdge':
        this.removeEdge()
        break
      case 'changeKind':
        if (v !== this.connection?.kind) this.patchLink({ kind: v as Relation })
        break
      case 'color':
        this.changeSelected({ color: v as Tone }, '修改颜色')
        break
      case 'glyphs':
        if (this.current) this.pop('glyphs', ui.glyphMenu(this.current), button!)
        break
      case 'glyph':
        this.updateNode({ glyph: v as Glyph }, '修改图标', true)
        break
      case 'formKind':
      case 'formColor': {
        const kind = act === 'formKind'
        for (const el of $$('[data-act=' + act + ']', this.dialog))
          el.setAttribute('aria-pressed', String(el === button))
        $<HTMLInputElement>(kind ? '[name=kind]' : '[name=color]', this.dialog).value = v
        if (kind) {
          $('#kind-info').textContent = ui.kindDescriptions[v as Relation]
          const field = $<HTMLTextAreaElement>('[name=reason]', this.dialog)
          if (field.value === this.pendingLink?.reason) field.value = ''
        }
        break
      }
      case 'toggle':
        this.toggle(button!.dataset.key as keyof Preferences)
        break
      case 'sound':
        this.toggle('sound')
        break
      case 'layers':
        this.pop('layers', ui.layers(this.prefs), button ?? byAct('layers'))
        break
      case 'map':
        this.toggle('map')
        break
      case 'simulate':
        this.toggle('simulate')
        if (this.prefs.simulate) this.audio.play('on')
        break
      case 'settings':
        this.togglePanel('settings')
        break
      case 'stats':
        this.togglePanel('stats')
        break
      case 'benchmark':
        this.monitor.run()
        break
      case 'steps':
        this.prefs.steps = +v
        savePrefs(this.prefs)
        this.refreshPanel()
        break
      case 'resetForces':
        this.prefs.forces = { ...standard }
        this.applyPrefs()
        this.refreshPanel()
        break
      case 'relink':
        await this.relink()
        break
      case 'focus': {
        this.clear(false)
        const state = document.body.classList.toggle('focus-mode')
        $('.leave-focus').hidden = !state
        this.layout()
        b.resize()
        b.fit(this.motion(430))
        break
      }
      case 'fit':
        b.fit(this.motion(440))
        break
      case 'fitSelection':
        b.fit(this.motion(380), this.selected)
        break
      case 'zoomIn':
      case 'zoomOut':
      case 'resetZoom': {
        const factor = act === 'resetZoom' ? 1 / l.destination.zoom : act === 'zoomIn' ? 1.25 : 0.8
        l.zoomAt(factor, undefined, this.motion(240))
        break
      }
      case 'timeline':
        this.expandTime($('#details').hidden)
        break
      case 'play':
        this.togglePlayback()
        break
      case 'pausePlayback':
        this.stopPlayback()
        break
      case 'pace':
        this.prefs.pace = +v
        savePrefs(this.prefs)
        this.timeList()
        break
      case 'seek':
        this.go(+v)
        break
      case 'undo':
        this.go(this.history.cursor - 1)
        break
      case 'redo':
        this.go(this.history.cursor + 1)
        break
      case 'latest':
        this.go(this.history.last)
        break
      case 'infer':
        this.startReaction()
        break
      case 'pauseInference':
        this.reactor.pause()
        break
      case 'stopInference':
        this.reactor.stop(true)
        break
      case 'finishInference':
        this.clear(false)
        b.fit(this.motion(570))
        break
      case 'dismissHint':
        this.stopPlayback()
        this.clear()
        break
    }
  }
  private handleKey(e: KeyboardEvent) {
    if (e.isComposing || e.keyCode === 229) return
    const mod = e.metaKey || e.ctrlKey,
      key = e.key.toLowerCase()
    if (this.dialog.open) {
      if (this.dialog.dataset.mode === 'search') {
        if (key === 'arrowdown' || key === 'arrowup') {
          e.preventDefault()
          this.highlight(this.searchIndex + (key === 'arrowdown' ? 1 : -1))
        }
        if (key === 'enter') {
          e.preventDefault()
          $('.search-hit.active')?.click()
        }
      }
      if (mod && key === 'enter' && $('form', this.dialog)) {
        e.preventDefault()
        $<HTMLFormElement>('form', this.dialog).requestSubmit()
      }
      return
    }
    if (isTyping(e.target)) {
      const el = e.target as HTMLInputElement | HTMLTextAreaElement
      if (key === 'escape') {
        e.preventDefault()
        el.value = el.defaultValue
        el.blur()
        this.scene.canvas.focus()
      }
      if (key === 'enter' && (el instanceof HTMLInputElement || mod)) {
        e.preventDefault()
        el.blur()
        this.scene.canvas.focus()
      }
      return
    }
    if (key === 'escape') {
      e.preventDefault()
      if (this.popName) this.closePop()
      else if (!$('#details').hidden) this.expandTime(false)
      else if (this.playing) this.stopPlayback()
      else if (this.reactor.active) this.reactor.stop(true)
      else if (this.panel || this.gestures.tool !== 'pointer' || this.selected.size) this.clear()
      else if (document.body.classList.contains('focus-mode')) void this.action('focus')
      else this.gestures.cancel()
      return
    }
    if (
      e.target instanceof HTMLInputElement &&
      e.target.type === 'range' &&
      ['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'home', 'end', 'pageup', 'pagedown'].includes(
        key,
      )
    )
      return
    if (key === ' ' && !mod) {
      if (e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible')) return
      e.preventDefault()
      this.gestures.space = true
      this.gestures.cursor()
      return
    }
    const modified: Record<string, string> = {
      z: e.shiftKey ? 'redo' : 'undo',
      y: 'redo',
      k: 'search',
      s: 'export',
      o: 'import',
      d: 'duplicate',
      a: 'selectAll',
      n: e.shiftKey ? 'new' : '',
    }
    const single: Record<string, string> = {
      v: 'pointer',
      h: 'hand',
      n: 'newIdea',
      l: 'link',
      b: 'box',
      p: 'pin',
      m: 'sound',
      f: 'focus',
      t: 'timeline',
      '?': 'help',
      '/': 'search',
      '0': 'fit',
      '1': 'resetZoom',
      '+': 'zoomIn',
      '=': 'zoomIn',
      '-': 'zoomOut',
      delete: 'delete',
      backspace: 'delete',
      enter: 'edit',
    }
    const act = mod ? modified[key] : e.altKey ? '' : single[key]
    if (!act || (e.repeat && act !== 'zoomIn' && act !== 'zoomOut')) return
    if (key === 'enter' && e.target instanceof HTMLButtonElement) return
    e.preventDefault()
    void this.action(act)
  }
  private bind() {
    const b = this.scene,
      d = this.dialog
    document.addEventListener('click', (e) => {
      const target = e.target as HTMLElement
      const button = target.closest<HTMLElement>('[data-act]')
      if (!button || button.matches(':disabled')) return
      if (button.closest('#popover') && !this.popName) return
      void this.action(button.dataset.act!, button).catch((err) => {
        console.error(err)
        this.report('操作失败，请重试。', true)
      })
    })
    document.addEventListener(
      'pointerdown',
      (e) => {
        const t = e.target as HTMLElement
        this.hideTip()
        if (!t.closest('#popover,[data-act=file],[data-act=layers],[data-act=glyphs]')) this.closePop()
        if (!t.closest('#time,#hint') && !this.playing && !$('#details').hidden) this.expandTime(false)
        if (this.playing && !t.closest('#time,#hint')) this.stopPlayback()
      },
      true,
    )
    document.addEventListener('pointerover', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-tip]')
      if (el && e.pointerType !== 'touch') this.tooltip(el)
      const entry = (e.target as HTMLElement).closest<HTMLElement>('.search-hit')
      if (entry && e.pointerType !== 'touch') {
        const items = $$('.search-hit')
        for (const el of items) el.classList.toggle('active', el === entry)
        this.searchIndex = items.indexOf(entry)
      }
    })
    document.addEventListener('pointerout', (e) => {
      if ((e.target as HTMLElement).closest('[data-tip]')) this.hideTip()
    })
    d.addEventListener('click', (e) => {
      if (e.target !== d) return
      const r = d.getBoundingClientRect()
      if (e.clientX < r.x || e.clientX > r.right || e.clientY < r.y || e.clientY > r.bottom)
        this.closeDialog()
    })
    d.addEventListener('cancel', (e) => {
      e.preventDefault()
      this.closeDialog()
    })
    d.addEventListener('submit', (e) => {
      e.preventDefault()
      this.submit(e.target as HTMLFormElement)
    })
    document.addEventListener('input', (e) => {
      const el = e.target as HTMLInputElement
      if (el.id === 'scrub') this.go(+el.value)
      else if (el.id === 'query') this.updateSearch()
      else if (el.dataset.range) this.range(el, false)
    })
    document.addEventListener('change', (e) => {
      const el = e.target as HTMLInputElement
      if (el.dataset.edit) this.editField(el)
      else if (el.dataset.range) this.range(el, true)
      else if (el.id === 'input-file' && el.files?.[0]) {
        const file = el.files[0]
        el.value = ''
        void this.importFile(file)
      }
    })
    const scrub = $('#scrub')
    scrub.addEventListener('pointermove', (e) => {
      const r = scrub.getBoundingClientRect(),
        h = this.history
      const u = clamp((e.clientX - r.left - 8) / (r.width - 16), 0, 1)
      const i = Math.round(u * h.last),
        tip = $('#rail-tip')
      tip.hidden = false
      tip.textContent = i + 1 + ' · ' + h.frames[i].label
      tip.style.top = r.top - 36 + 'px'
      tip.style.left = clamp(e.clientX - tip.offsetWidth / 2, 8, innerWidth - tip.offsetWidth - 8) + 'px'
    })
    scrub.addEventListener('pointerleave', () => ($('#rail-tip').hidden = true))
    scrub.addEventListener('pointerup', () => ($('#rail-tip').hidden = true))
    window.addEventListener('keydown', (e) => this.handleKey(e))
    window.addEventListener('keyup', (e) => {
      if (e.key === ' ') {
        this.gestures.space = false
        this.gestures.cursor()
      }
    })
    window.addEventListener('resize', () => {
      this.closePop()
      this.hideTip()
      this.hideHover()
      this.layout()
      if (b.resize()) b.fit(0)
    })
    const persist = () => {
      if (!this.uiReady) return
      if (isTyping(document.activeElement) && !d.open) (document.activeElement as HTMLElement).blur()
      this.monitor.stop()
      if (this.playing) this.stopPlayback()
      this.save()
      void this.library.flush()
    }
    addEventListener('pagehide', persist)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) persist()
    })
    window.addEventListener('dragover', (e) => {
      if (!e.dataTransfer?.types.includes('Files')) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
      if (!d.open) $('#drop').hidden = false
    })
    window.addEventListener('dragleave', (e) => {
      if (!e.relatedTarget) $('#drop').hidden = true
    })
    window.addEventListener('drop', (e) => {
      e.preventDefault()
      $('#drop').hidden = true
      const file = e.dataTransfer?.files[0]
      if (file && !d.open) void this.importFile(file)
    })
    // Touch devices dispatch a synthetic dblclick after two taps. Retain the
    // timestamp so a dialog that was just opened keeps focus.
    b.canvas.addEventListener(
      'touchend',
      () => {
        this.previousTap = performance.now()
      },
      { passive: true },
    )
    b.canvas.addEventListener(
      'dblclick',
      (e) => {
        if (performance.now() - this.previousTap < 380 && d.open) e.stopImmediatePropagation()
      },
      { capture: true },
    )
  }
}
const uiLabel = (kind: Relation) =>
  ({ attract: '引力关系', conflict: '张力关系', derive: '推导关系' })[kind]
