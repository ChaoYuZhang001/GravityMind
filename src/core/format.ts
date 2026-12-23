import {
  glyphs,
  LIMITS,
  pair,
  tones,
  type Camera,
  type DocumentFile,
  type Edge,
  type Graph,
  type Idea,
} from './model'

/** The reader builds fresh data from known fields only. Do not spread imported objects into UI state. */
function fail(where: string, detail: string): never {
  throw new Error(where + '：' + detail)
}
function object(v: unknown, where: string): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) fail(where, '应为对象')
  return v as Record<string, unknown>
}
function list(v: unknown, where: string, max: number): unknown[] {
  if (!Array.isArray(v) || v.length > max) fail(where, '应为数组，最多 ' + max + ' 项')
  return v
}
function num(v: unknown, where: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max)
    fail(where, `应为 ${min} 到 ${max} 之间的数值`)
  return v
}
function str(v: unknown, where: string, limit: number, required = false) {
  if (typeof v !== 'string' || v.length > limit || (required && !v.trim()))
    fail(where, `请输入${required ? '非空' : ''}文本，最多 ${limit} 字符`)
  return v
}
function choice<T extends string>(v: unknown, where: string, options: readonly T[]): T {
  if (typeof v !== 'string' || !options.includes(v as T)) fail(where, '未知取值')
  return v as T
}
function validId(v: unknown, where: string) {
  if (typeof v !== 'string' || !/^[a-zA-Z0-9_.:-]{1,96}$/.test(v))
    fail(where, 'ID 只接受字母、数字和 . _ : -，长度 1 至 96')
  return v
}
const coord = (v: unknown, where: string) => num(v, where, -LIMITS.extent, LIMITS.extent)
export function parseDocument(data: unknown): { graph: Graph; view?: Camera } {
  const d = object(data, '文档')
  if (d.format !== 'gravitymind' || d.version !== 1) fail('格式不支持', '请选择 GravityMind v1 JSON')
  const name = str(d.name, '画布名称', 80, true)
  const ids = new Set<string>(),
    links = new Set<string>(),
    edgeIds = new Set<string>()
  const ref = (v: unknown, k: string) => {
    const id = validId(v, k)
    if (!ids.has(id)) fail(k, '找不到节点 ' + id)
    return id
  }
  const nodes = list(d.nodes, '节点', LIMITS.nodes).map((value, i): Idea => {
    const k = `节点 ${i + 1}`,
      n = object(value, k),
      id = validId(n.id, k)
    if (ids.has(id)) fail(k, '节点 ID 重复')
    ids.add(id)
    if (n.pinned !== undefined && typeof n.pinned !== 'boolean') fail(k, 'pinned 必须是布尔值')
    const out: Idea = {
      id,
      title: str(n.title, k + ' 标题', LIMITS.title, true),
      body: str(n.body ?? '', k + ' 正文', LIMITS.body),
      tags: list(n.tags ?? [], k + ' 标签', LIMITS.tags).map((t) => str(t, k, LIMITS.tag, true)),
      x: coord(n.x, k + ' x'),
      y: coord(n.y, k + ' y'),
      mass: num(n.mass, k + ' 质量', 0.5, 12),
      charge: num(n.charge, k + ' 电荷', -5, 5),
      color: choice(n.color ?? 'blue', k + ' 颜色', tones),
      glyph: choice(n.glyph ?? 'none', k + ' 图标', glyphs),
      pinned: n.pinned ?? false,
    }
    if (n.trace !== undefined) {
      const t = object(n.trace, k + ' 推演依据'),
        depth = num(t.depth, k, 1, 100000)
      if (!Number.isInteger(depth)) fail(k, '推演深度需为整数')
      out.trace = {
        rule: str(t.rule, k, 80, true),
        rationale: str(t.rationale, k, 2000),
        parents: list(t.parents, k, 12).map((x) => validId(x, k)),
        depth,
      }
    }
    return out
  })
  for (const n of nodes)
    for (const id of n.trace?.parents ?? []) {
      if (id === n.id) fail(n.title, '父节点不能是自己')
      ref(id, '推演依据')
    }
  const edges = list(d.edges, '连线', LIMITS.edges).map((value, i): Edge => {
    const k = `连线 ${i + 1}`,
      e = object(value, k)
    const id = validId(e.id, k),
      from = ref(e.from, k),
      to = ref(e.to, k)
    if (edgeIds.has(id)) fail(k, '连线 ID 重复')
    if (from === to || links.has(pair(from, to))) fail(k, '存在自连接或重复连接')
    edgeIds.add(id)
    links.add(pair(from, to))
    const out: Edge = {
      id,
      from,
      to,
      kind: choice(e.kind, k, ['attract', 'conflict', 'derive'] as const),
      source: choice(e.source ?? 'manual', k, ['manual', 'semantic', 'inference'] as const),
      strength: num(e.strength ?? 0.75, k, 0, 1),
      reason: str(e.reason ?? '', k, 2000),
    }
    if (e.bend !== undefined) out.bend = num(e.bend, k, -1, 1)
    if (e.rest !== undefined) out.rest = num(e.rest, k, 0, 3 * LIMITS.extent)
    return out
  })
  const exclusions = list(d.exclusions ?? [], '排除项', LIMITS.edges).map((v): [string, string] => {
    const [x, y] = list(v, '排除项', 2),
      a = ref(x, '排除项'),
      b = ref(y, '排除项')
    if (a === b || links.has(pair(a, b))) fail('排除项', '与已有连线重复或无效')
    links.add(pair(a, b))
    return [a, b]
  })
  const graph: Graph = { name, nodes, edges, exclusions }
  if (d.view === undefined) return { graph }
  const v = object(d.view, '视图')
  return {
    graph,
    view: { x: coord(v.x, '视图 x'), y: coord(v.y, '视图 y'), zoom: num(v.zoom, '缩放', 0.00001, 12) },
  }
}
export function readJSON(s: string) {
  if (s.length > LIMITS.file) fail('文件太大', '单次最多导入 48 MB')
  let data: unknown
  try {
    data = JSON.parse(s.replace(/^\uFEFF/, ''))
  } catch {
    fail('读取失败', '请检查文件是否为有效的 JSON 文本')
  }
  return parseDocument(data)
}
export function toJSON(graph: Graph, view?: Camera) {
  const file: DocumentFile = { format: 'gravitymind', version: 1, ...graph, view }
  return JSON.stringify(file, null, 2) + '\n'
}
