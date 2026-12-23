import { derive, type Reaction } from '../core/inference'
import { type Idea } from '../core/model'
import { palette } from '../view/material'
import type { Board } from '../view/board'
import type { Sound } from './audio'
import { $, it, byAct } from './common'
import { icon, esc } from './icons'
import { header, tip } from './templates'

type Hooks = { commit: (r: Reaction) => void; show: (html: string) => void; toast: (s: string) => void }
export class Reactor {
  active = false
  paused = false
  private timer?: number
  private timerDue = 0
  private remaining = 0
  private next?: () => void
  private ideas: Idea[] = []
  private max = 3
  private seed?: string
  private relation?: string
  private waiting?: Reaction
  private started = false
  constructor(
    private scene: Board,
    private audio: Sound,
    private hooks: Hooks,
  ) {}
  run(max: number, seed?: string, relation?: string) {
    this.stop()
    this.ideas = []
    this.max = max
    this.seed = seed
    this.relation = relation
    this.paused = false
    this.started = true
    this.active = true
    this.audio.play('start')
    this.panel()
    this.prepare()
  }
  private after(fn: () => void, ms: number) {
    clearTimeout(this.timer)
    this.next = fn
    this.timerDue = performance.now() + ms
    this.timer = window.setTimeout(() => {
      this.next = undefined
      fn()
    }, ms)
  }
  private prepare() {
    const b = this.scene
    const r = derive(
      b.graph,
      this.ideas.length + 1,
      this.ideas.at(-1)?.id,
      this.seed,
      b.lens.world({ x: (b.lens.width - b.side) / 2, y: (b.lens.height - b.bottom) / 2 }),
      this.relation,
    )
    if (!r) {
      this.stop()
      this.panel()
      this.hooks.toast('已达到节点或关系数量上限')
      return
    }
    this.waiting = r
    const ids = r.parents.map((n) => n.id)
    b.prime(ids)
    const positions = r.parents.map((n) => b.position(n.id))
    const focus = positions.concat([r.child])
    const xs = focus.map((n) => n.x),
      ys = focus.map((n) => n.y)
    const left = Math.min(...xs) - 116,
      right = Math.max(...xs) + 116,
      top = Math.min(...ys) - 104,
      bottom = Math.max(...ys) + 120
    b.lens.fit({ left, right, top, bottom }, b.side, b.prefs.reduced ? 0 : 740, 1.24, b.bottom)
    this.after(() => this.fire(), b.prefs.reduced ? 350 : 1040)
  }
  private fire() {
    const r = this.waiting
    if (!r) return
    this.audio.play('pulse')
    this.ideas.push(r.child)
    this.hooks.commit(r)
    this.scene.ignite(
      r.child.id,
      r.parents.map((n) => n.id),
    )
    this.after(
      () => {
        this.audio.play('bloom', this.ideas.length - 1)
        this.panel()
        this.after(
          () => {
            if (this.ideas.length >= this.max) {
              this.stop()
              this.audio.play('done')
              this.panel()
              this.focusResults()
            } else this.prepare()
          },
          this.scene.prefs.reduced ? 940 : 1620,
        )
      },
      this.scene.prefs.reduced ? 60 : 401,
    )
  }
  focusResults() {
    if (!this.ideas.length) return
    const ids = new Set(this.ideas.flatMap((n) => [n.id, ...n.trace!.parents]))
    const a = this.scene.bounds(ids)
    this.scene.lens.fit(
      { left: a.left - 110, top: a.top - 75, right: a.right + 110, bottom: a.bottom + 95 },
      this.scene.side,
      this.scene.prefs.reduced ? 0 : 680,
      1.3,
      this.scene.bottom,
    )
  }
  pause() {
    if (!this.active) return
    if (this.paused) {
      this.paused = false
      if (this.next) this.after(this.next, this.remaining)
    } else {
      this.paused = true
      this.remaining = Math.max(0, this.timerDue - performance.now())
      clearTimeout(this.timer)
      this.scene.clearEffects()
    }
    this.panel()
  }
  stop(show = false) {
    clearTimeout(this.timer)
    this.next = undefined
    this.waiting = undefined
    this.active = false
    this.paused = false
    this.scene.clearEffects()
    this.setButton()
    if (show && this.started) this.panel()
  }
  private setButton() {
    const button = $('#run')
    button.classList.toggle('running', this.active)
    button.innerHTML = this.active
      ? icon('stop', 16, 1.5, 'currentColor') + '<span>结束推演</span>'
      : icon('spark', 18) + '<span>推演模式</span>'
    button.setAttribute('aria-label', this.active ? '结束推演' : '推演模式')
  }
  private panel() {
    this.setButton()
    const count = this.ideas.length,
      done = !this.active
    const text = done
      ? count === this.max
        ? '推演完成'
        : '推演已停止'
      : this.paused
        ? '推演暂停'
        : '连锁推演中'
    const status = done
      ? '已生成 ' + count + ' 个衍生节点'
      : `第 ${Math.min(count + 1, this.max)} / ${this.max} 步 · ${this.paused ? '等待继续' : count ? '沿用上一步结果' : '匹配推演前提'}`
    this.hooks
      .show(`${header('推演模式', 'spark', this.active ? it('pauseInference', this.paused ? 'play' : 'pause', this.paused ? '继续推演' : '暂停推演') : '')}
    <div class="panel-body">
      <h3 class="reaction-title">${text}</h3>
      <div class="reaction-status">${status}</div>
      <div class="reaction-meter">${Array.from({ length: this.max }, (_, i) => `<i class="${i < count ? 'active' : ''}"></i>`).join('')}</div>
      <div class="outcomes">${this.ideas
        .map(
          (n, i) => `<button class="outcome" data-act="locate" data-id="${n.id}">
        <span class="meta">0${i + 1}　${esc(n.trace!.rule)}</span>
        <span class="row"><i class="pigment" style="--tone:${palette[n.color].solid}"></i><b>${esc(n.title)}</b>${icon('enter', 15)}</span>
        <p>${esc(n.body)}</p></button>`,
        )
        .join('')}
      ${!count && !done ? `<div class="working">${icon('orbit', 46, 1.15)}${this.paused ? '已暂停' : '正在寻找关联与张力'}</div>` : ''}
      </div>${tip('本机规则生成的假设，点击节点查看前提和依据。')}</div>
      <div class="panel-footer">${done ? `<button class="secondary wide accent" data-act="finishInference">${icon('fit', 16)}返回全图</button>` : `<button class="secondary wide" data-act="stopInference">${icon('stop', 14)}结束推演</button>`}</div>`)
    const last = $('.outcome:last-of-type')
    if (last)
      last.scrollIntoView({
        block: 'nearest',
        behavior: this.scene.prefs.reduced ? 'instant' : 'smooth',
      })
    if (!done) byAct('stopInference').disabled = false
  }
}
