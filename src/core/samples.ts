import {
  type Graph,
  type Idea,
  type Edge,
  type Tone,
  type Glyph,
  edge,
  emptyGraph,
  idea,
  dist,
  seeded,
  tones,
  round2,
} from './model'

/** The opening notebook is a real sequence of editable revisions. */
export function sampleStory() {
  const nodes: Idea[] = []
  const edges: Edge[] = []
  const steps: { label: string; graph: Graph }[] = []
  function add(
    id: string,
    title: string,
    x: number,
    y: number,
    mass: number,
    color: Tone,
    body: string,
    tags: string[],
    parent = '',
    bend = 0.12,
    glyph: Glyph = 'none',
    charge = 1.6,
  ) {
    nodes.push(idea({ id, title, x, y, mass, color, body, tags, glyph, charge }))
    if (parent) rel(parent, id, bend)
  }
  function rel(from: string, to: string, bend: number, reason = '', conflict = false, strength = 0.8) {
    const a = nodes.find((n) => n.id === from)!,
      b = nodes.find((n) => n.id === to)!
    edges.push(
      edge(from, to, {
        id: 'e-' + from + '-' + to,
        kind: conflict ? 'conflict' : 'attract',
        strength,
        bend,
        reason: reason || '「' + b.title + '」延伸了「' + a.title + '」的研究方向',
        rest: round2(dist(a, b)),
        source: conflict ? 'semantic' : 'manual',
      }),
    )
  }
  function save(label: string) {
    steps.push({ label, graph: { ...emptyGraph('人机共生研究'), nodes: [...nodes], edges: [...edges] } })
  }
  add(
    'core',
    '人机共生',
    -8,
    -6,
    12,
    'blue',
    '如何让智能系统扩展人的能力，同时让人保留判断与选择的空间？',
    ['人工智能', '人机协作'],
    '',
    0,
    'orbit',
    2.2,
  )
  save('提出问题 · 人机共生')
  add(
    'mind',
    '认知增强',
    -285,
    -142,
    7.5,
    'purple',
    '将机器作为认知的延伸，让人可以把精力留给理解、取舍与创造。',
    ['认知', '人机协作'],
    'core',
    -0.14,
    'brain',
  )
  add(
    'memory',
    '记忆延展',
    -474,
    -192,
    2.9,
    'purple',
    '保存经历与上下文，在相关情境中唤回关键信息。',
    ['记忆', '认知'],
    'mind',
    -0.12,
  )
  add(
    'search',
    '知识检索',
    -325,
    -265,
    1.95,
    'purple',
    '通过问题定位资料，再回到原文核对依据。',
    ['知识', '认知'],
    'mind',
    0.13,
  )
  save('延展认知能力')
  add(
    'focus',
    '注意力分配',
    -144,
    -220,
    2.3,
    'purple',
    '让系统帮助筛选干扰，同时把过滤规则交还给使用者。',
    ['认知', '注意力'],
    'mind',
    -0.1,
  )
  add(
    'support',
    '辅助判断',
    -439,
    -36,
    2.15,
    'purple',
    '呈现备选方案和不确定性，由使用者做出判断。',
    ['认知', '选择'],
    'mind',
    0.16,
  )
  save('加入判断与注意力')
  add(
    'create',
    '协同创作',
    -271,
    140,
    7.1,
    'teal',
    '创作者设定方向，模型扩展候选空间，双方在反馈中迭代。',
    ['人机协作', '创意'],
    'core',
    0.13,
    'spark',
    1.4,
  )
  add(
    'inspire',
    '灵感捕捉',
    -512,
    94,
    2.75,
    'teal',
    '把随时出现的短句与图像线索收进同一张画布。',
    ['创意', '灵感'],
    'create',
    0.11,
  )
  add(
    'media',
    '多模态表达',
    -416,
    251,
    2.45,
    'teal',
    '用文字、声音和图像交叉表达同一个想法。',
    ['创意', '内容'],
    'create',
    0.15,
  )
  save('展开协同创作')
  add(
    'style',
    '风格迁移',
    -211,
    262,
    1.9,
    'teal',
    '在保留创作意图的前提下，探索多种表达风格。',
    ['创意', '表达'],
    'create',
    -0.1,
  )
  add(
    'feedback',
    '反馈循环',
    -104,
    161,
    2.25,
    'teal',
    '创作者的每次选择都为下一轮候选提供新的条件。',
    ['创意', '反馈'],
    'create',
    -0.19,
  )
  rel('support', 'inspire', -0.15, '辅助判断也能帮助创作者筛选灵感', false, 0.43)
  save('连接创作反馈')
  add(
    'agent',
    '自主决策',
    260,
    -147,
    7.8,
    'orange',
    '让智能体在目标明确、边界清楚的任务中独立规划并执行。',
    ['自动化', '人工智能'],
    'core',
    0.14,
    'cpu',
    2.8,
  )
  add(
    'sense',
    '环境感知',
    108,
    -231,
    2.3,
    'orange',
    '持续收集与目标相关的状态，标注感知的不确定性。',
    ['感知', '人工智能'],
    'agent',
    0.08,
  )
  add(
    'plan',
    '目标规划',
    292,
    -273,
    2.1,
    'orange',
    '从可衡量的目标出发，拆解出可以逐步验证的行动。',
    ['自动化', '规划'],
    'agent',
    -0.17,
  )
  save('建立自主决策路径')
  add(
    'learn',
    '自主学习',
    468,
    -203,
    2.65,
    'orange',
    '从历史结果中更新策略，同时保留对旧版本的评估。',
    ['人工智能', '学习'],
    'agent',
    -0.12,
  )
  add(
    'auto',
    '自动执行',
    487,
    -51,
    2.1,
    'orange',
    '在明确授权范围内执行操作并记录行动轨迹。',
    ['自动化', '执行'],
    'agent',
    0.1,
  )
  rel('focus', 'sense', -0.24, '注意力与感知共同影响信息筛选', false, 0.4)
  save('补充学习与执行')
  add(
    'human',
    '人类监督',
    284,
    130,
    7.25,
    'rose',
    '让人保留高风险决策的审核权，确保系统可以被理解、纠正和停止。',
    ['监督', '人工智能'],
    'core',
    -0.11,
    'shield',
    2.5,
  )
  add(
    'review',
    '人工审核',
    498,
    89,
    2.5,
    'rose',
    '在需要人工裁量的环节，暂停执行并说明待审核的依据。',
    ['监督', '审核'],
    'human',
    -0.15,
  )
  add(
    'owner',
    '责任归属',
    429,
    241,
    2.1,
    'rose',
    '明确谁提出目标、谁批准方案、谁对结果负责。',
    ['监督', '责任'],
    'human',
    0.09,
  )
  save('引入人类监督')
  add(
    'ethics',
    '伦理边界',
    230,
    265,
    2.65,
    'rose',
    '为不应自动执行的行为设定边界，提供退出和复核机制。',
    ['监督', '伦理'],
    'human',
    -0.13,
  )
  add(
    'align',
    '价值对齐',
    101,
    187,
    1.9,
    'rose',
    '把使用者的偏好和不可越过的约束写入目标。',
    ['人机协作', '伦理'],
    'human',
    0.09,
  )
  rel('feedback', 'align', 0.22, '持续反馈有助于发现目标和实际偏好的偏差', false, 0.48)
  save('界定伦理边界')
  rel(
    'agent',
    'human',
    -0.17,
    '自主决策倾向减少审批，人类监督要求保留干预权。两者在决策权限上存在张力。',
    true,
    1,
  )
  save('识别张力 · 决策权限')
  return steps
}
const subjects = [
  '认知科学',
  '生物多样性',
  '城市系统',
  '交互设计',
  '清洁能源',
  '数字艺术',
  '星际探索',
  '教育创新',
  '人机协作',
  '社会心理',
  '未来交通',
  '分布式网络',
  '信息架构',
  '气候科学',
  '智慧医疗',
  '建筑空间',
  '行为经济',
  '声音设计',
  '计算语言',
  '制造工艺',
  '知识工程',
  '光学成像',
  '公共治理',
  '材料科学',
  '海洋生态',
  '文化记忆',
  '数学建模',
  '视觉感知',
  '社区协同',
  '计算物理',
  '复杂系统',
  '农业科技',
]
const aspects = [
  '系统边界',
  '观察样本',
  '关键假设',
  '影响因素',
  '反馈机制',
  '行为模式',
  '空间分布',
  '实验方案',
  '历史资料',
  '资源约束',
  '动态演化',
  '因果关联',
  '干预手段',
  '异常信号',
  '评估标准',
  '适用条件',
  '数据处理',
  '风险评估',
  '行动路径',
  '价值取向',
]
/** A reproducible, nontrivial workload. Every visible point is a real, addressable Idea. */
export function stressGraph(count = 2400, seed = 194): Graph {
  const random = seeded(seed),
    g = emptyGraph(`星系实验 · ${count} 节点`)
  const groups = Math.min(subjects.length, Math.max(1, Math.round(Math.sqrt(count / 6))))
  const deg = 2.39996323,
    span = 56 * Math.sqrt(count)
  const roots: Idea[] = []
  // Phyllotactic islands with different populations. Relax just the few cluster
  // centres so a stress scene fills an ellipse, with no partially filled last row.
  const weights = Array.from({ length: groups }, (_, k) => (k === 0 ? 2.4 : 0.47 + random() * 1.14))
  const total = weights.reduce((x, y) => x + y, 0)
  let remaining = count
  const clusters = weights.map((wt, k) => {
    const size =
      k === groups - 1
        ? remaining
        : Math.min(remaining - groups + k + 1, Math.max(1, Math.round((count * wt) / total)))
    remaining -= size
    const r = span * Math.sqrt(k / groups),
      a = k * deg - 0.44
    return { size, x: 1.38 * r * Math.cos(a), y: 0.73 * r * Math.sin(a), radius: 45 * Math.sqrt(size) }
  })
  for (let step = 0; step < 70; step++) {
    for (let j = 0; j < groups; j++) {
      const a = clusters[j]
      a.x *= 0.997
      a.y *= 0.987
      for (let l = 0; l < j; l++) {
        const b = clusters[l],
          dx = b.x - a.x,
          dy = b.y - a.y,
          d = Math.hypot(dx, dy) || 1
        const t = (0.48 * Math.min(0, d - a.radius - b.radius - 104)) / d
        a.x += t * dx
        a.y += t * dy
        b.x -= t * dx
        b.y -= t * dy
      }
    }
  }
  const link = (a: Idea, b: Idea, conflict = false) => {
    g.edges.push(
      edge(a.id, b.id, {
        id: 'b' + g.edges.length,
        kind: conflict ? 'conflict' : 'attract',
        strength: round2(0.48 + random() * 0.48),
        rest: round2(dist(a, b) * (0.77 + random() * 0.28)),
        bend: 0,
        reason: conflict ? '压力场景中设置的对抗约束' : '同一主题的研究分支',
      }),
    )
  }
  for (let k = 0; k < groups; k++) {
    const { size, x: cx, y: cy } = clusters[k]
    const group: Idea[] = []
    const theta = random() * 6.28
    for (let j = 0; j < size; j++) {
      const phase = j * deg + theta + (random() - 0.5) * 0.37
      const r = 43 * Math.sqrt(j) * (0.84 + 0.34 * random())
      const topic = subjects[k],
        sub = aspects[(j - 1) % aspects.length]
      const n = idea({
        id: 's' + g.nodes.length,
        title: j ? `${topic} · ${sub} ${1 + Math.floor((j - 1) / aspects.length)}` : topic,
        body: j ? `${topic}研究中的${sub}记录。样本 ${k + 1}−${j}。` : `从不同研究角度探索${topic}。`,
        tags: j ? [topic, sub] : [topic],
        x: round2(cx + Math.cos(phase) * r),
        y: round2(cy + Math.sin(phase) * r),
        mass: j ? round2(1.1 + random() * 3.7) : 12,
        charge: round2((random() - 0.16) * 4.5),
        color: tones[[0, 1, 3, 4, 2, 4, 3, 0, 2, 1, 0, 4, 1, 3, 0, 2, 3, 1, 4, 2][k % 20]],
        glyph: j ? 'none' : (['brain', 'globe', 'idea', 'spark', 'sprout'][k % 5] as Glyph),
      })
      g.nodes.push(n)
      if (j) {
        // Prefer a nearer point on an inner orbit. A few long chords connect the arms.
        const parent = j < 8 ? 0 : Math.max(0, j - (j % 5 === 0 ? 21 : j > 60 && j % 3 ? 13 : 8))
        link(group[parent], n, j % 53 === 0)
        if (j % 4 === 0 && j > 25) link(group[j - (parent === j - 13 ? 8 : 13)], n)
      } else {
        const neighbors = roots.slice().sort((a, b) => dist(a, n) - dist(b, n))
        if (k > 0) link(neighbors[0], n)
        if (k > 1 && dist(neighbors[1], n) < clusters[k].radius * 4.8) link(neighbors[1], n)
        roots.push(n)
      }
      group.push(n)
    }
  }
  return g
}
