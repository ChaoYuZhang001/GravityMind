import { edge, LIMITS, pair, type Edge, type Graph, type Idea } from './model'

/**
 * Explainable, offline, bilingual matching. Character shingles complement word
 * boundaries in Chinese. No network request, model download or global n² scan.
 */
const concepts: Record<string, string> = {
  人工智能:
    '人工智能|机器学习|深度学习|神经网络|大模型|生成式|智能体|算法模型|ai|llm|machine learning|artificial intelligence',
  交通: '交通|通勤|公共出行|出行方式|公共汽车|公交|地铁|共享单车|自行车|无人驾驶|自动驾驶|轨道运输|骑行|transit|transport',
  健康: '医疗|医生|医院|康复|病人|健康|诊疗|疾病|医药|health|medical',
  能源: '发电|电能|能源|风电|风力|光伏|太阳能|清洁电力|储能|电网|锂电池|energy|solar',
  环境: '环保|可持续|环境|生态|碳排放|零碳|低碳|气候|碳中和|减排|污染|climate|carbon',
  创作: '创意|创造力|创作|设计灵感|绘画|艺术|灵感生成|审美|创作者|creative|creativity|art',
  数据: '数据|信息采集|个人信息|隐私|大数据|数据库|资料共享|data|privacy',
  认知: '认知|注意力|记忆|思维|理解能力|记住|脑机|大脑|脑科学|cognition|memory',
  学习: '知识|教育|教学|课堂|学生|学习|教师|老师|课程|学校|education|learning',
  安全: '安全|风险|防护|可靠性|防范|可控|事故|security|safety',
  人机: '人机|交互|对话|语音助手|虚拟助手|智能助手|助手|协同智能|人类|interaction',
  决策: '自主决策|自动决策|自动化|人工决策|人工审核|人工干预|审批|人工控制|人工主导|autonomy|automation',
  经济: '利润|收入|成本|定价|费用|开支|预算|资金|支出|盈利|营收|cost|budget|revenue',
  产品: '用户体验|产品设计|用户研究|用户反馈|界面|交互设计|原型|产品经理|ui|ux',
  工作: '办公|工作|通勤|远程协作|职场|团队协作|workplace|work',
  城市: '城市|城镇|社区|街区|城区|城市规划|市民|公共空间|city|urban',
  生活: '生活|睡眠|休息|疲劳|健身|运动|锻炼|饮食|睡觉|sleep',
  心理: '情绪|心理|压力|焦虑|幸福|抑郁|心情|正念|情感|mental health',
  网络: '互联网|网络|在线服务|服务器|云服务|云端|本地部署|在线协作|离线|cloud',
  科研: '理论|假设|科学|实验|验证|研究|证据|科研|research|hypothesis',
  内容: '内容|媒体|传播|写作|写作助手|写文章|视频创作|文案|编辑|创作工具|content',
  太空: '引力|天体|宇宙|星系|行星|轨道|恒星|黑洞|天文|太阳系|宇航|航天|月球|space',
  水资源: '水资源|雨水|污水|饮用水|节水|水循环|净水|用水|water',
}
const lexicon = Object.entries(concepts).map(
  ([topic, list]) =>
    [
      topic,
      new RegExp(
        list
          .split('|')
          .map((w) => (/^[a-z]/.test(w) ? '\\b' + w + '\\b' : w))
          .join('|'),
      ),
    ] as const,
)
const opposites: [string, string, string][] = [
  [
    '全自动|完全自动|完全自主|无人干预|无需人工|机器全权|自主决策|fully automated',
    '人工干预|人工审批|人工审核|人工决策|人类主导|人工主导|人工控制|人工复核|人类监督|manual review',
    '决策权归属',
  ],
  [
    '公开数据|开放数据|数据公开|数据共享|信息透明|共享所有|完全透明|数据开放',
    '隐私保护|保护隐私|数据私有|数据保密|个人隐私|信息保密|隐私优先|数据封闭',
    '数据可见范围',
  ],
  ['去中心化|分权治理|分布式治理', '集中控制|中心化管理|中央集权|集中式治理', '治理方式'],
  [
    '纯离线|完全离线|本地优先|只在本地|仅本地|本地存储',
    '云端优先|必须联网|实时上云|云端存储|强制联网',
    '数据存放位置',
  ],
  ['免费开放|完全免费|永久免费', '付费使用|强制收费|付费订阅', '定价方式'],
  ['远程办公|居家办公', '坐班|办公室办公|现场办公|集中办公', '办公地点'],
  ['效率优先|速度优先', '安全优先|质量优先|公平优先', '优先级'],
  ['开源软件|代码开源|开源模式', '闭源软件|代码闭源|闭源模式', '代码授权'],
]
const polarityPairs: [RegExp, RegExp, string][] = [
  [
    /反对|禁止|拒绝|禁用|不允许|不支持|不应该|不可|不能|严禁|否定|取消|杜绝|避免|ban\b|oppose\b|disallow\b/i,
    /支持|允许|应该|必须|鼓励|赞成|提倡|主张|启用|许可|推行|提议|推广|allow\b|support\b/i,
    '立场相反',
  ],
  [
    /降低|减少|削减|缩小|压缩|下降|减小|减弱|下调|缩短|削弱|decrease\b|reduce\b/i,
    /提高|增加|提升|增长|扩大|扩充|上升|增强|上调|延长|加大|increase\b|raise\b/i,
    '变化方向相反',
  ],
  [
    /关闭|关停|停止|禁用|废除|暂停|停用|关掉|disable\b/i,
    /开放|开启|启动|启用|激活|恢复|打开|enable\b/i,
    '开关状态相反',
  ],
  [
    /不共享|不公开|私有|封闭|保密|闭源|非公开|private\b/i,
    /共享|公开|开放|开源|public\b/i,
    '开放程度相反',
  ],
]
const normalize = (s: string) => s.toLowerCase().normalize('NFKC').replace(/\s+/g, ' ').trim()
const compact = (s: string) => s.replace(/[\p{P}\p{Z}\p{S}]+/gu, '')
const strip = (s: string) =>
  compact(
    s.replace(
      /的|是否|我们|可以|应该|必须|需要|要|进行|使用|对|让|所有|全面|发展|政策|should\b|must\b|the\b|to\b/gi,
      '',
    ),
  )
const stop = new Set(
  '一个 一种 可以 应该 如何 进行 我们 使用 是否 需要 什么 对于 以及 发展 通过 这个 自己 那么 还是 方案 系统 the and for this with'.split(
    ' ',
  ),
)
const opposedTests = opposites.map(([a, b]) => [new RegExp(a), new RegExp(b)])
function words(s: string) {
  const values = new Set<string>()
  for (const run of s.match(/[\p{Script=Han}]+|[a-z\d_\-]{2,}/gu) ?? []) {
    if (/^[a-z\d]/.test(run)) {
      if (!stop.has(run)) values.add(run)
      continue
    }
    if (run.length === 1) continue
    for (let i = 1; i < run.length; i++) {
      const bigram = run.slice(i - 1, i + 1)
      if (!stop.has(bigram) && !/[的了是与和在]/.test(bigram)) values.add(bigram)
    }
  }
  return values
}
type Pattern = { sign: number; rest: string }
type Signature = {
  title: string
  tags: Set<string>
  topics: Set<string>
  titleWords: Set<string>
  bodyWords: Set<string>
  oppositions: number[]
  polarity: Pattern[]
  negative: boolean
  core: string
  keys: string[]
}
// Nodes are immutable between graph revisions. Cached signatures disappear when
// the last referencing history frame is released.
const cache = new WeakMap<Idea, Signature>()
function signature(n: Idea): Signature {
  const cached = cache.get(n)
  if (cached) return cached
  const title = normalize(n.title),
    tags = new Set(n.tags.map(normalize)),
    topics = new Set<string>()
  const context = title + ' ' + [...tags].join(' ')
  const bodyWords = words(normalize(n.body.slice(0, 280)))
  for (const [topic, pattern] of lexicon) if (pattern.test(context)) topics.add(topic)
  const titleWords = words(title)
  const oppositions = opposedTests.map(([one, two]) => Number(one.test(title)) - Number(two.test(title)))
  const polarity = polarityPairs.map(([minus, plus]) => {
    const sign = minus.test(title) ? -1 : plus.test(title) ? 1 : 0
    return { sign, rest: strip(title.replace(minus, '').replace(plus, '')) }
  })
  const neg = /并非|并不|不再|不可|不能|不应|不是|不会|无需|没有|不|未|禁止|反对|\bnot\b|\bnever\b/i
  const negative = neg.test(title)
  const core = strip(
    title.replace(neg, '').replace(/允许|支持|应该|可以|必须|应当|可|是|会|应|能|要|always\b/gi, ''),
  )
  const keys = [
    ...[...tags].map((t) => '#' + t),
    ...[...topics].map((t) => '@' + t),
    ...[...titleWords].map((t) => 'w' + t),
    ...[...bodyWords].slice(0, 25).map((t) => 'w' + t),
    ...oppositions.map((s, i) => (s ? 'o' + i : '')).filter(Boolean),
    ...(core ? ['c' + core] : []),
    ...polarity.filter((p) => p.rest && p.sign).map((p) => 'p' + p.rest),
  ]
  const result = {
    title,
    tags,
    topics,
    titleWords,
    bodyWords,
    oppositions,
    polarity,
    negative,
    core,
    keys: [...new Set(keys)],
  }
  cache.set(n, result)
  return result
}
function common(a: Set<string>, b: Set<string>) {
  const out: string[] = []
  for (const k of a) if (b.has(k)) out.push(k)
  return out
}
export interface Verdict {
  kind: 'attract' | 'conflict'
  strength: number
  reason: string
}
function compare(a: Signature, b: Signature): Verdict | null {
  for (let i = 0; i < opposites.length; i++)
    if (a.oppositions[i] * b.oppositions[i] < 0 && !a.negative && !b.negative) {
      return { kind: 'conflict', strength: 0.94, reason: '对「' + opposites[i][2] + '」提出不同约束' }
    }
  if (a.negative !== b.negative && a.core.length >= 2 && a.core === b.core)
    return { kind: 'conflict', strength: 1, reason: '对「' + a.core.slice(0, 36) + '」给出了相反判断' }
  for (let i = 0; i < polarityPairs.length; i++) {
    const pa = a.polarity[i],
      pb = b.polarity[i]
    if (pa.sign * pb.sign >= 0) continue
    const str = pa.rest.length < pb.rest.length ? pa.rest : pb.rest
    if (
      str.length >= 2 &&
      (pa.rest === pb.rest ||
        (pa.rest.includes(str) &&
          pb.rest.includes(str) &&
          Math.abs(pa.rest.length - pb.rest.length) <= 3))
    )
      return {
        kind: 'conflict',
        strength: 0.98,
        reason: '「' + str.slice(0, 36) + '」的' + polarityPairs[i][2],
      }
  }
  const tags = common(a.tags, b.tags),
    topics = common(a.topics, b.topics)
  const hits = common(a.titleWords, b.titleWords)
  const overlap = (2 * hits.length) / Math.max(a.titleWords.size + b.titleWords.size, 1)
  const contains =
    a.title.length >= 2 &&
    b.title.length >= 2 &&
    (a.title.includes(b.title) || b.title.includes(a.title))
  const bodyHits = [...common(a.bodyWords, b.titleWords), ...common(b.bodyWords, a.titleWords)]
  const score =
    0.7 * Number(tags.length > 0) +
    0.36 * topics.length +
    overlap * 0.74 +
    Math.min(0.19, 0.08 * hits.length) +
    Number(contains) * 0.33 +
    Math.min(0.38, 0.16 * bodyHits.length)
  if (score < 0.32) return null
  const detail = tags.length
    ? '共同标签 · ' + tags.slice(0, 2).join('、')
    : topics.length
      ? '相同主题 · ' + topics.slice(0, 2).join('、')
      : contains
        ? '包含共同概念「' + (a.title.length < b.title.length ? a.title : b.title).slice(0, 30) + '」'
        : '关键词重合 · ' + [...new Set(hits.concat(bodyHits))].slice(0, 3).join('、')
  return {
    kind: 'attract',
    strength: Math.min(0.96, Math.round((score * 0.64 + 0.24) * 100) / 100),
    reason: detail,
  }
}
export function classify(a: Idea, b: Idea) {
  return compare(signature(a), signature(b))
}

export class SemanticIndex {
  private signatures = new Map<string, Signature>()
  private inverted = new Map<string, number[]>()
  private nodes: Idea[] = []
  private ordinals = new Map<string, number>()
  constructor(nodes: Idea[] = []) {
    for (const n of nodes) this.add(n)
  }
  add(n: Idea) {
    const s = signature(n)
    const index = this.nodes.push(n) - 1
    this.ordinals.set(n.id, index)
    this.signatures.set(n.id, s)
    for (const key of s.keys) {
      if (!this.inverted.has(key)) this.inverted.set(key, [])
      this.inverted.get(key)!.push(index)
    }
  }
  nearest(node: Idea, excluded: Set<string>, limit = 4) {
    const s = this.signatures.get(node.id) ?? signature(node)
    const candidates = new Set<string>()
    // Give rare subjects and explicit conflicts precedence over high-frequency words.
    const postings = s.keys
      .map((k) => this.inverted.get(k))
      .filter((v): v is number[] => !!v)
      .sort((a, b) => a.length - b.length)
    const ordinal = this.ordinals.get(node.id) ?? this.nodes.length
    for (const ids of postings) {
      let low = 0,
        high = ids.length
      if (high > 96)
        while (low < high) {
          const mid = (low + high) >> 1
          if (ids[mid] < ordinal) low = mid + 1
          else high = mid
        }
      const start = Math.max(0, Math.min(low - 48, ids.length - 96))
      for (let j = start; j < Math.min(start + 96, ids.length); j++) {
        const id = this.nodes[ids[j]].id
        if (id !== node.id && !excluded.has(pair(id, node.id))) candidates.add(id)
        if (candidates.size >= 240) break
      }
      if (candidates.size >= 240) break
    }
    const scored: Array<Verdict & { to: string; distance: number }> = []
    for (const id of candidates) {
      const result = compare(s, this.signatures.get(id)!)
      if (!result) continue
      const other = this.nodes[this.ordinals.get(id)!]
      const distance = (other.x - node.x) ** 2 + (other.y - node.y) ** 2
      scored.push({ ...result, to: id, distance })
    }
    return scored
      .sort(
        (a, b) =>
          Number(b.kind === 'conflict') - Number(a.kind === 'conflict') ||
          b.strength - a.strength ||
          a.distance - b.distance,
      )
      .slice(0, limit)
  }
}
export function autoLink(
  graph: Graph,
  changed: Set<string> | null = null,
  progress?: (ratio: number) => void,
): Graph {
  const edges: Edge[] = graph.edges.filter(
    (e) => e.source !== 'semantic' || (changed && !changed.has(e.from) && !changed.has(e.to)),
  )
  const excluded = new Set(graph.exclusions.map(([a, b]) => pair(a, b)))
  for (const e of edges) excluded.add(pair(e.from, e.to))
  const index = new SemanticIndex(graph.nodes)
  let i = 0
  const interval = Math.max(1, Math.floor(graph.nodes.length / 40))
  for (const n of graph.nodes) {
    if (progress && ++i % interval === 0) progress(i / graph.nodes.length)
    if (changed && !changed.has(n.id)) continue
    for (const result of index.nearest(n, excluded, changed ? 4 : 3)) {
      if (edges.length >= LIMITS.edges) break
      excluded.add(pair(n.id, result.to))
      edges.push(
        edge(n.id, result.to, {
          source: 'semantic',
          kind: result.kind,
          strength: result.strength,
          reason: result.reason,
        }),
      )
    }
  }
  return { ...graph, edges }
}
