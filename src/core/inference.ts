import {
  clamp,
  dist,
  edge,
  radiusOf,
  idea,
  LIMITS,
  round2,
  type Graph,
  type Idea,
  type Tone,
  type Point,
} from './model'
import { classify } from './semantics'

export interface Reaction {
  graph: Graph
  child: Idea
  parents: Idea[]
}
type Output = { title: string; body: string; rule: string; rationale: string }
const short = (s: string, n = 10) => (s.length > n ? s.slice(0, n - 1) + '…' : s)
const quote = (n: Idea) => '「' + short(n.title, 28) + '」'
const conjunction = (a: Idea, b: Idea) => short(a.title, 8) + ' × ' + short(b.title, 8)
const has = (a: Idea, b: Idea, keys: RegExp) =>
  keys.test(a.title + ' ' + b.title + ' ' + a.tags.join(' ') + ' ' + b.tags.join(' '))
/** Rules return a falsifiable proposal and the grounds for it, never a fact invented by a model. */
function reconcile(a: Idea, b: Idea): Output {
  const rule = '冲突调和',
    base = quote(a) + '与' + quote(b)
  if (has(a, b, /自主|自动|监督|审核|审批|执行权|决策权/)) {
    return {
      rule,
      title: '分级授权',
      body: '可逆、低影响的操作由系统自主执行。目标不清或影响难以撤回时，先由人审核。如何确定两类操作的分界？',
      rationale: base + '争夺同一决策权。按可逆性和影响范围分配权限，可以同时保留效率与干预权。',
    }
  }
  if (has(a, b, /隐私|数据共享|数据公开|个人信息|保密/)) {
    return {
      rule,
      title: '最小披露协议',
      body: '默认只共享汇总结果。确实需要明细时，单独约定用途、接收者与到期时间，并允许撤回。',
      rationale: base + '对数据的可见范围提出不同要求。将结果与原始记录分离，检验能否同时满足两项约束。',
    }
  }
  if (has(a, b, /成本|开支|预算|价格|费用/)) {
    return {
      rule,
      title: '分阶段预算试验',
      body: '先限定一轮试验的最高成本和预期收益。只有验证收益超过约定阈值时，才扩大下一轮投入。',
      rationale: base + '对资源配置的方向不同。把一次性选择拆成可中止的阶段决策。',
    }
  }
  const shared =
    a.tags.find((t) => b.tags.includes(t)) ||
    a.title
      .match(/[\u4e00-\u9fa5a-zA-Z0-9]{2,}/)?.[0]
      ?.replace(/^(支持|反对|禁止|允许|减少|增加|提高|降低|开放|关闭)/, '')
  return {
    rule,
    title: short(shared || a.title, 9) + '的适用边界',
    body: `在低风险且可以撤回的情境里先试行${quote(a)}，用${quote(b)}作为对照。两种方案分别在哪些条件下更合适？`,
    rationale: base + '指向相反的选择。固定目标，改变适用条件，寻找各自占优的范围。',
  }
}
function bridge(a: Idea, b: Idea): Output {
  const common = a.tags.find((t) => b.tags.includes(t)),
    base = quote(a) + '与' + quote(b)
  const rule = '跨域联想'
  if (has(a, b, /认知|记忆|知识检索/) && has(a, b, /创意|创作|灵感/))
    return {
      rule,
      title: '联想式创作助手',
      body: '在起草内容时唤回相关笔记，同时给出一条来自不同领域的线索。检验两类提示对新颖性的影响。',
      rationale: base + '可以通过回忆与重组相连。把知识检索作为创作过程的输入。',
    }
  if (has(a, b, /能源|光伏|电力|发电/) && has(a, b, /交通|出行|电动车/))
    return {
      rule,
      title: '弹性充电网络',
      body: '把出行的用电时段与可再生能源的出力曲线对齐，观察等待时间和峰值负荷。',
      rationale: base + '都受时间分布影响，充电时段可以成为共同变量。',
    }
  if (has(a, b, /教育|课堂|老师|教学|学生/) && has(a, b, /人工智能|智能体|大模型|AI/i))
    return {
      rule,
      title: '教师可审阅的个性化练习',
      body: '根据学生近期的错误类型生成不同难度的题目，由教师选择和修订，比较一周后的迁移表现。',
      rationale: base + '可通过反馈频率建立联系。教师保留内容选择权，系统承担候选生成。',
    }
  return {
    rule,
    title: common ? short(common, 9) + '的交叉试验' : conjunction(a, b),
    body: `把${quote(a)}作为输入，观察${quote(b)}的结果有没有变化。固定其他条件，记录一次有干预和一次无干预的表现。`,
    rationale:
      base +
      (common ? '都涉及「' + common + '」。' : '之间存在一条潜在联系。') +
      '将相关性转化为可比较的问题，因果方向仍待验证。',
  }
}
function extend(a: Idea, b: Idea, step: number): Output {
  const premise = quote(a) + ' + ' + quote(b)
  if (a.title === '分级授权')
    return {
      rule: '条件展开',
      title: '动态接管阈值',
      body: '将任务影响、可逆程度与系统置信度组合成接管条件。阈值触发时，向审核人展示证据、备选操作和暂停按钮。',
      rationale: premise + '要求把“何时交给人”变成可观察的条件，才可以在执行前做出判断。',
    }
  if (a.title === '动态接管阈值')
    return {
      rule: '反事实验证',
      title: '人机接管对照实验',
      body: '回放同一批任务，比较固定审批与动态接管两组的误放行率、人工负担和处理时长。若严重错误增加，退回更保守的规则。',
      rationale: premise + '给出了一条可以回放验证的策略。需要同时衡量决策质量与人的负担。',
    }
  if (a.title === '最小披露协议')
    return {
      rule: '条件展开',
      title: '按用途分配访问权',
      body: '列出每个用途所需的最少字段，用临时授权替代长期共享。到期后验证权限确实收回。',
      rationale: premise + '需要把披露边界落实到具体的用途和时间。',
    }
  if (step % 3 === 0)
    return {
      rule: '反事实验证',
      title: short(a.title, 9) + '的对照组',
      body: `固定${quote(b)}的条件，分别实施和移除${quote(a)}。对比结果、时间与额外成本。哪些观察会推翻原先的设想？`,
      rationale: premise + '提供了比较基线。只有控制其余变量，才能评估新增条件的影响。',
    }
  if (step % 3 === 1)
    return {
      rule: '反例检验',
      title: short(a.title, 9) + '的失效条件',
      body: `假设${quote(b)}暂时不可用，${quote(a)}是否仍成立？记录最先失效的环节，并为它设计一个可逆的替代方案。`,
      rationale: premise + '之间可能存在隐含的依赖。删除一个前提可以暴露薄弱环节。',
    }
  return {
    rule: '条件展开',
    title: short(b.title, 8) + '的验证指标',
    body: `用${quote(b)}衡量${quote(a)}。事先写下预期变化、可接受偏差和停止条件，再收集独立样本。`,
    rationale: premise + '把抽象设想与观察对象联系起来，需要给出能够重复测量的判据。',
  }
}
function segmentGap(p: Point, a: Point, b: Point) {
  const x = b.x - a.x,
    y = b.y - a.y
  const v = clamp(((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1), 0, 1)
  return Math.hypot(p.x - a.x - v * x, p.y - a.y - v * y)
}
/** Keep a derivation off the original assertion, its caption and the tension badge.
 * Prefer an open wedge beside both parents, then expand outwards in a golden spiral. */
function placeChild(g: Graph, parents: Idea[], byId: Map<string, Idea>, width: number, focus?: Point) {
  const [a, b] = parents
  const midpoint = b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : { x: a.x + 152, y: a.y - 70 }
  const local = g.nodes
    .filter((n) => Math.abs(n.x - midpoint.x) < 790 && Math.abs(n.y - midpoint.y) < 790)
    .slice(0, 1500)
  const links = g.edges
    .filter((e) => e.kind === 'conflict' || parents.some((n) => e.from === n.id || e.to === n.id))
    .map((e) => {
      const x = byId.get(e.from)!,
        y = byId.get(e.to)!
      const k = (e.bend ?? 0.14) / 2
      return {
        x,
        y,
        badge: { x: (x.x + y.x) / 2 - (y.y - x.y) * k, y: (x.y + y.y) / 2 + (y.x - x.x) * k },
        conflict: e.kind === 'conflict',
      }
    })
    .filter(({ badge }) => Math.abs(badge.x - midpoint.x) < 800 && Math.abs(badge.y - midpoint.y) < 800)
    .slice(0, 300)
  let pos = { ...midpoint },
    best = Infinity
  for (let i = 0; i < 245; i++) {
    const angle = i * 2.399963 + 1.82,
      r = Math.sqrt(i) * 32
    const p = { x: midpoint.x + Math.cos(angle) * r, y: midpoint.y + Math.sin(angle) * r }
    const caption = { x: p.x, y: p.y + 41 }
    let cost = r * 0.39 + (focus ? dist(focus, p) * 0.026 : 0)
    if (cost > best) continue
    if (b) cost += Math.max(0, 101 - segmentGap(p, a, b)) * 2.4
    for (const n of local) {
      const d = dist(p, n),
        gap = radiusOf(n)
      if (d < gap + 110) cost += Math.max(0, 110 + gap - d) * 2
      const dx = Math.abs(n.x - p.x),
        dy = Math.abs(n.y - caption.y)
      if (dx < width + gap + 10 && dy < gap + 20) cost += 5 * (gap + 20 - dy)
      const ny = n.y + gap + 20
      if (dx < width + Math.min(14, n.title.length) * 7 + 15 && Math.abs(ny - caption.y) < 29)
        cost += 120
      if (!parents.includes(n) && n.glyph !== 'none')
        for (const parent of parents) cost += Math.max(0, gap + 15 - segmentGap(n, p, parent)) * 1.2
      if (cost >= best) break
    }
    if (cost >= best) continue
    for (const l of links) {
      const d = Math.min(segmentGap(p, l.x, l.badge), segmentGap(p, l.badge, l.y))
      cost += Math.max(0, (l.conflict ? 81 : 36) - d) * (l.conflict ? 8 : 1.8)
      if (l.conflict) {
        cost += Math.max(0, 105 - dist(l.badge, p)) * 3.6
        if (Math.abs(l.badge.x - caption.x) < width + 24 && Math.abs(l.badge.y - caption.y) < 34)
          cost += 160
      }
      if (cost >= best) break
    }
    if (cost < best) {
      best = cost
      pos = p
    }
  }
  return {
    x: clamp(round2(pos.x), -LIMITS.extent, LIMITS.extent),
    y: clamp(round2(pos.y), -LIMITS.extent, LIMITS.extent),
  }
}
export function derive(
  g: Graph,
  step = 1,
  last?: string,
  focus?: string,
  preferred?: Point,
  relationId?: string,
): Reaction | null {
  if (!g.nodes.length || g.nodes.length >= LIMITS.nodes || g.edges.length + 2 > LIMITS.edges) return null
  const byId = new Map(g.nodes.map((n) => [n.id, n]))
  let a: Idea | undefined, b: Idea | undefined, out: Output | undefined
  const used = new Set(
    g.nodes.flatMap((n) => (n.trace ? [n.trace.parents.slice().sort().join('|')] : [])),
  )
  const unpaired = (x: string, y: string) => !used.has([x, y].sort().join('|'))
  if (last && byId.has(last)) {
    a = byId.get(last)!
    const prior = a.trace?.parents ?? []
    const neighborhood = g.edges
      .filter((e) => prior.includes(e.from) || prior.includes(e.to))
      .flatMap((e) => [e.from, e.to])
      .map((id) => byId.get(id)!)
      .filter((n) => n !== a && !n.trace && !prior.includes(n.id) && unpaired(a!.id, n.id))
    const priority = (n: Idea) =>
      Number(/执行|审核|归属|反馈|成本|价值|阈值|干预|责任|访问/.test(n.title)) * 20 + n.mass
    b =
      neighborhood.sort((x, y) => priority(y) - priority(x))[0] ??
      byId.get(prior[step % prior.length]) ??
      g.nodes.find((n) => n !== a && unpaired(a!.id, n.id))
    if (b) out = extend(a, b, step)
  } else {
    const candidates = g.edges.filter(
      (e) => (!focus || e.from === focus || e.to === focus) && unpaired(e.from, e.to),
    )
    const rank = (e: (typeof candidates)[number]) =>
      Number(e.kind === 'conflict') * 100 +
      Number(e.kind === 'attract') * 40 +
      e.strength * 10 +
      byId.get(e.from)!.mass +
      byId.get(e.to)!.mass
    const explicit = relationId ? g.edges.find((e) => e.id === relationId) : undefined
    const best =
      explicit ??
      (candidates.length ? candidates.reduce((u, v) => (rank(v) > rank(u) ? v : u)) : undefined)
    if (best) {
      a = byId.get(best.from)!
      b = byId.get(best.to)!
      out = best.kind === 'conflict' ? reconcile(a, b) : bridge(a, b)
    } else {
      a = byId.get(focus ?? '') ?? g.nodes.at(-1)!
      b = g.nodes.find((n) => n !== a && unpaired(a!.id, n.id))
      if (b) out = classify(a, b)?.kind === 'conflict' ? reconcile(a, b) : bridge(a, b)
    }
  }
  if (!a) return null
  const parents = b ? [a, b] : [a]
  out ??= {
    rule: '问题拆解',
    title: short(a.title, 11) + '的关键假设',
    body: '要让' + quote(a) + '成立，需要满足什么前提？从最容易验证的一项开始，并记录可能推翻它的证据。',
    rationale: '把单一命题' + quote(a) + '拆成可验证的假设。',
  }
  const seen = new Set(g.nodes.map((n) => n.title))
  let title = out.title,
    i = 2
  while (seen.has(title)) title = out.title + ' · ' + i++
  const pos = placeChild(g, parents, byId, Math.min(14, title.length) * 7, preferred)
  const palette: Tone[] = ['blue', 'purple', 'teal']
  const depth = Math.max(...parents.map((p) => p.trace?.depth ?? 0)) + 1
  const child = idea({
    ...pos,
    title,
    body: out.body,
    mass: round2(clamp(parents.reduce((s, p) => s + p.mass, 0) * 0.32, 3.6, 5.3)),
    charge: -0.8,
    color: palette[(step - 1) % 3],
    glyph: 'idea',
    tags: [...new Set(['推演', ...parents.flatMap((p) => p.tags.slice(0, 1))])],
    trace: {
      rule: out.rule,
      parents: parents.map((p) => p.id),
      rationale: out.rationale,
      depth: Math.min(100000, depth),
    },
  })
  const links = parents.map((p, k) =>
    edge(p.id, child.id, {
      kind: 'derive',
      source: 'inference',
      strength: 0.84,
      rest: round2(dist(p, child)),
      reason: out!.rationale,
      bend: k ? 0.11 : -0.11,
    }),
  )
  return { child, parents, graph: { ...g, nodes: [...g.nodes, child], edges: [...g.edges, ...links] } }
}
