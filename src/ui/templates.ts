import {
  type Edge,
  type Graph,
  type Idea,
  type Relation,
  type Tone,
  glyphs,
  tones,
  relationNames,
  LIMITS,
} from '../core/model'
import type { Preferences } from '../core/library'
import type { Book } from '../core/history'
import { palette } from '../view/material'
import { icon, esc, brand, type Icon } from './icons'
import { button, it } from './common'

export const glyphNames = [
  '无图标',
  '引力',
  '认知',
  '智能',
  '灵感',
  '安全',
  '想法',
  '书籍',
  '人物',
  '生长',
  '地球',
  '情感',
  '实验',
  '图层',
  '方向',
  '目标',
]
export const kindIcon: Record<Relation, Icon> = { attract: 'magnet', conflict: 'zap', derive: 'branch' }
const sign = (v: number) => (v === 0 ? '0.0' : (v > 0 ? '+' : '') + v.toFixed(1))
const nodeDot = (n: Idea) => `<i class="pigment" style="--tone:${palette[n.color].solid}"></i>`
export const header = (name: string, ic: Icon, extra = '') =>
  `<div class="panel-head">${icon(ic, 18)}<h2>${esc(name)}</h2>${extra}${it('close', 'x', '关闭')}</div>`
export const dialogHeader = (name: string) =>
  `<div class="dialog-head"><h2>${esc(name)}</h2>${it('cancel', 'x', '关闭', '', 19)}</div>`
const formEnd = (label: string) =>
  `<div class="dialog-actions"><button type="button" class="secondary" data-act="cancel">取消</button><button type="submit" class="primary">${esc(label)}${icon('arrow', 16)}</button></div>`
export const tip = (s: string) => `<p class="explanation">${esc(s)}</p>`
const section = (s: string, extra = '') => `<div class="section-title">${esc(s)}${extra}</div>`
export const line = '<div class="section-line"></div>'
export function fileMenu() {
  return `<div class="menu-list">
  ${button('new', 'new', '新建画布', '', '⌘ ⇧ N')}
  ${button('library', 'folder', '我的画布')}
  ${button('rename', 'edit', '重命名')}
  ${button('clone', 'copy', '创建副本')}
  ${line}
  ${button('import', 'import', '导入 JSON', '', '⌘ O')}
  ${button('export', 'json', '导出 JSON', '', '⌘ S')}
  ${button('png', 'image', '导出当前视图 PNG')}
  ${line}
  ${button('samples', 'orbit', '示例与压力测试')}
  ${button('stats', 'activity', '系统数据')}
  ${button('help', 'help', '帮助与快捷键', '', '?')}
  </div>`
}
export function canvasMenu(onNode: boolean, link: boolean) {
  if (link)
    return `<div class="menu-list">${button('editEdge', 'edit', '编辑连线')}${button('deleteEdge', 'unlink', '断开连接', 'data-tone="danger"')}</div>`
  if (onNode)
    return `<div class="menu-list">${button('edit', 'edit', '编辑节点', '', '↵')}${button('link', 'wire', '连接节点', '', 'L')}${button('infer', 'spark', '从这里推演')}${line}${button('pin', 'pin', '切换固定', '', 'P')}${button('duplicate', 'copy', '复制节点', '', '⌘ D')}${button('delete', 'delete', '删除节点', '', '⌫')}</div>`
  return `<div class="menu-list">${button('newHere', 'add', '添加灵感', '', 'N')}${button('search', 'search', '搜索节点', '', '⌘ K')}${line}${button('fit', 'fit', '适应画布', '', '0')}${button('selectAll', 'box', '全部选中', '', '⌘ A')}${button('settings', 'settings', '画布设置')}</div>`
}
function toggle(key: keyof Preferences, label: string, ic: Icon, p: Preferences) {
  return `<button role="switch" aria-checked="${!!p[key]}" class="switch" data-act="toggle" data-key="${key}">${icon(ic, 16)}<span>${label}</span><i></i></button>`
}
export function layers(p: Preferences) {
  return `<div class="menu-list layers"><strong>图层与显示</strong>${toggle('labels', '节点标签', 'text', p)}${toggle('lines', '关系连线', 'points', p)}${toggle('ornaments', '轨道与粒子', 'ellipse', p)}${toggle('grid', '背景网格', 'grid', p)}${toggle('map', '缩略地图', 'map', p)}${line}${toggle('dark', '深色外观', 'moon', p)}</div>`
}
function swatches(tone: Tone, form = false) {
  return `<div class="swatches" role="group" aria-label="节点颜色">${tones.map((t) => `<button type="button" style="--tone:${palette[t].solid}" class="swatch" data-act="${form ? 'formColor' : 'color'}" data-value="${t}" aria-pressed="${tone === t}" aria-label="${palette[t].name}" data-tip="${palette[t].name}">${icon('check', 13, 3)}</button>`).join('')}</div>`
}
export function glyphMenu(n: Idea) {
  return `<div class="glyph-menu">${glyphs.map((g, i) => it('glyph', g, glyphNames[i], `data-value="${g}" aria-pressed="${n.glyph === g}"`, 20)).join('')}</div>`
}
export function range(
  key: string,
  label: string,
  ic: Icon,
  value: number,
  min: number,
  max: number,
  step: number,
  unit = '',
  tone = 'var(--brand)',
) {
  const show =
    key === 'charge'
      ? sign(value)
      : unit === '%'
        ? Math.round(value * 100) + '%'
        : value.toFixed(1) + unit
  return `<label class="range" style="--hue:${tone}"><span class="row">${icon(ic, 15)}<span>${label}</span><output data-out="${key}">${show}</output></span>
    <input aria-label="${label}" type="range" data-range="${key}" min="${min}" max="${max}" value="${value}" step="${step}" style="--level:${(100 * (value - min)) / (max - min)}%"></label>`
}
export function createForm(tone: Tone, automatic: boolean, title = '') {
  return `${dialogHeader('添加灵感')}<form id="create-form" class="stack">
    <input class="field large-input" name="title" aria-label="节点标题" placeholder="写下一个想法…" maxlength="100" value="${esc(title)}" autocomplete="off" required autofocus>
    <textarea class="field" name="body" aria-label="节点内容" rows="3" maxlength="${LIMITS.body}" placeholder="补充说明或想验证的问题（可选）"></textarea>
    <input class="field" name="tags" aria-label="节点标签" maxlength="520" placeholder="标签，用空格或逗号分隔" autocomplete="off">
    <input type="hidden" name="color" value="${tone}">
    <div class="row between"><span class="field-label">节点颜色</span>${swatches(tone, true)}</div>
    <div class="range-box">${range('mass', '质量', 'orbit', 3, 0.5, 12, 0.1)}${range('charge', '电荷', 'zap', 1, -5, 5, 0.1)}</div>
    ${automatic ? `<div class="callout">${icon('points', 16)}自动查找语义相近或立场相反的节点</div>` : ''}
    ${formEnd('添加节点')}</form>`
}
export function nameForm(name: string, fresh: boolean) {
  return `${dialogHeader(fresh ? '新建画布' : '重命名画布')}<form id="name-form" class="stack"><input class="field large-input" aria-label="画布名称" name="name" placeholder="画布名称" value="${esc(name)}" maxlength="80" required autocomplete="off" autofocus>${fresh ? tip('当前画布会保留在「我的画布」中。') : ''}${formEnd(fresh ? '创建画布' : '保存名称')}</form>`
}
export function samplesForm() {
  return `${dialogHeader('示例与压力测试')}
    <div class="sample-options">
      <button data-act="example" class="sample"><span class="large-icon">${icon('orbit', 24)}</span><span><b>人机共生研究</b><small>21 个节点 · 10 段历史 · 1 组张力</small></span>${icon('right', 16)}</button>
      <button data-act="new" class="sample"><span class="large-icon">${icon('new', 22)}</span><span><b>空白画布</b><small>从自己的问题开始</small></span>${icon('right', 16)}</button>
      ${line}
      <div class="row between"><h3>大规模星系实验</h3>${icon('activity', 18)}</div>
      ${tip('用固定种子生成可编辑的节点与连接，打开后可在系统数据中运行连续缩放测试。')}
      <div class="choices counts">${[2400, 5000, 10000].map((n) => `<button class="secondary" data-act="stress" data-value="${n}">${n.toLocaleString('en-US')} 节点</button>`).join('')}</div>
    </div>`
}
function kindButtons(kind: Relation, form = false) {
  return `<div class="choices kinds">${(['attract', 'conflict', 'derive'] as const).map((k) => `<button type="button" data-act="${form ? 'formKind' : 'changeKind'}" class="kind ${k}" aria-pressed="${kind === k}" data-value="${k}">${icon(kindIcon[k], 17)}${relationNames[k]}</button>`).join('')}</div>`
}
function pairCard(a: Idea, b: Idea) {
  return `<div class="endpoint"><button type="button" data-act="locate" data-id="${a.id}">${nodeDot(a)}<b>${esc(a.title)}</b></button>${icon('arrow', 15)}<button type="button" data-act="locate" data-id="${b.id}">${nodeDot(b)}<b>${esc(b.title)}</b></button></div>`
}
export const kindDescriptions: Record<Relation, string> = {
  attract: '建立引力弹簧。拉近相关想法，同时保留阅读间距。',
  conflict: '施加额外斥力，在两点间显示红色张力线。',
  derive: '从前提指向结论，保留推导方向。',
}
export function linkForm(a: Idea, b: Idea, draft: Edge, editing: boolean) {
  return `${dialogHeader(editing ? '编辑连接' : '连接节点')}<form id="link-form" class="stack">
    ${pairCard(a, b)}${kindButtons(draft.kind, true)}
    <input type="hidden" name="kind" value="${draft.kind}">
    <p id="kind-info" class="explanation">${kindDescriptions[draft.kind]}</p>
    ${range('strength', '关系强度', 'activity', draft.strength, 0, 1, 0.05, '%')}
    <textarea class="field" rows="3" name="reason" aria-label="关系说明" maxlength="2000" placeholder="写下它们的联系或冲突依据">${esc(draft.reason)}</textarea>
    ${formEnd(editing ? '保存连接' : '建立连接')}</form>`
}
export function edgePanel(a: Idea, b: Idea, e: Edge) {
  return `${header('连接属性', kindIcon[e.kind])}<div class="panel-body">
    ${pairCard(a, b)}${kindButtons(e.kind)}
    ${tip(kindDescriptions[e.kind])}${range('strength', '关系强度', 'activity', e.strength, 0, 1, 0.05, '%')}
    ${line}${section('关系依据', '<span class="badge">' + { manual: '手动连接', semantic: '语义识别', inference: '推演生成' }[e.source] + '</span>')}
    <textarea class="field" aria-label="关系说明" rows="5" maxlength="2000" data-edit="reason" placeholder="补充关系说明">${esc(e.reason)}</textarea>
    <button class="secondary wide accent" data-act="infer">${icon('spark', 16)}沿此关系推演</button>
    <button class="secondary wide danger" data-act="deleteEdge">${icon('unlink', 16)}断开连接</button>
    </div>`
}
export function nodePanel(n: Idea, g: Graph) {
  const color = palette[n.color].solid,
    links = g.edges.filter((e) => e.from === n.id || e.to === n.id)
  const nodes = new Map(g.nodes.map((item) => [item.id, item]))
  const trace = n.trace
  return `${header(trace ? '衍生节点' : '节点属性', trace ? 'spark' : 'node', it('pin', n.pinned ? 'unpin' : 'pin', n.pinned ? '取消固定  P' : '固定位置  P', `aria-pressed="${n.pinned}"`) + it('duplicate', 'copy', '复制节点  ⌘ D') + it('delete', 'delete', '删除节点  ⌫'))}
  <div class="panel-body" style="--tone:${color}">
    <div class="node-heading"><button class="glyph" style="--tone:${color}" data-act="glyphs" data-tip="更换图标" aria-label="更换图标">${icon(n.glyph === 'none' ? 'node' : n.glyph, 20)}</button>
    <input aria-label="节点标题" class="node-title" data-edit="title" value="${esc(n.title)}" maxlength="100" required></div>
    <textarea aria-label="节点内容" class="field body-edit" data-edit="body" rows="3" maxlength="${LIMITS.body}" placeholder="添加说明或想法…">${esc(n.body)}</textarea>
    <div class="tag-line"><span>#</span><input aria-label="节点标签" class="inline-edit" data-edit="tags" maxlength="530" placeholder="用空格添加标签" value="${esc(n.tags.join('  '))}"></div>
    ${trace ? `<div class="trace"><strong>${icon('branch', 15)}${esc(trace.rule)} · 第 ${trace.depth} 层</strong><p>${esc(trace.rationale)}</p><div class="trail">${trace.parents.map((id) => (nodes.get(id) ? `<button data-act="locate" data-id="${id}">${esc(nodes.get(id)!.title)}</button>` : '')).join('')}</div></div>` : ''}
    ${line}
    <div class="row between"><span class="field-label">节点颜色</span>${swatches(n.color)}</div>
    ${range('mass', '质量', 'orbit', n.mass, 0.5, 12, 0.1, '', color)}
    ${range('charge', '电荷', 'zap', n.charge, -5, 5, 0.1, '', color)}
    ${line}
    ${section('关系 · ' + links.length, it('link', 'plus', '建立新连接'))}
    <div class="relations">${
      links
        .slice(0, 120)
        .map((e) => {
          const other = nodes.get(e.from === n.id ? e.to : e.from)!
          return `<div class="relation"><button data-act="locate" data-id="${other.id}">${nodeDot(other)}<span>${esc(other.title)}</span></button><button data-act="edge" data-id="${e.id}" class="label-${e.kind}" aria-label="编辑与${esc(other.title)}的关系">${icon(kindIcon[e.kind], 13)}${relationNames[e.kind]}${icon('right', 13)}</button></div>`
        })
        .join('') || tip('尚无连接。点击加号选择另一个节点。')
    }${links.length > 120 ? tip('此处展示前 120 条连接。') : ''}</div>
    </div>
    <div class="panel-footer"><button data-act="infer" class="secondary wide accent">${icon('spark', 16)}从此节点推演</button></div>`
}
export function multiPanel(nodes: Idea[]) {
  return `${header('已选 ' + nodes.length + ' 个节点', 'box')}<div class="panel-body">
    <div class="row between"><span class="field-label">批量着色</span>${swatches(nodes[0].color)}</div>
    ${nodes.length === 2 ? `<button class="primary wide" data-act="link">${icon('wire')}连接选中节点</button>` : ''}
    <div class="menu-list">${button('fitSelection', 'focus', '聚焦所选节点')}${button('pin', 'pin', nodes.every((n) => n.pinned) ? '全部取消固定' : '固定所选位置')}${button('duplicate', 'copy', '复制所选')}${button('delete', 'delete', '删除所选')}</div>
    ${line}<div class="relations">${nodes
      .slice(0, 80)
      .map(
        (n) =>
          `<button class="mini-item" data-act="locate" data-id="${n.id}">${nodeDot(n)}<span>${esc(n.title)}</span>${icon('right', 14)}</button>`,
      )
      .join('')}</div></div>`
}
export function settingsPanel(p: Preferences) {
  const forces = p.forces
  return `${header('画布设置', 'settings')}<div class="panel-body">
    ${section('物理引擎', it('resetForces', 'reset', '恢复默认参数'))}
    ${range('gravity', '万有引力', 'orbit', forces.gravity, 0, 2.5, 0.1, '×')}
    ${range('electricity', '电荷作用', 'zap', forces.electricity, 0, 2.5, 0.1, '×')}
    ${range('bonds', '关系作用', 'magnet', forces.bonds, 0, 2.5, 0.1, '×')}
    ${line}${section('语义与推演')}
    ${toggle('auto', '自动识别关系', 'points', p)}
    <div class="row between"><span class="field-label">每轮衍生</span>
    <div class="segments">${[1, 3, 5].map((step) => `<button data-act="steps" data-value="${step}" aria-pressed="${p.steps === step}">${step} 步</button>`).join('')}</div></div>
    <button class="secondary wide" data-act="relink">${icon('refresh', 15)}重新识别全图关系</button>
    ${line}${section('交互偏好')}
    <div class="switch-list">${toggle('sound', '交互音效', 'sound', p)}${toggle('dark', '深色外观', 'moon', p)}${toggle('reduced', '减少动态效果', 'wind', p)}${toggle('rotate', '竖屏自动旋转布局', 'monitor', p)}</div>
    ${line}<div class="menu-list">${button('layers', 'layers', '图层与显示')}${button('stats', 'activity', '系统数据')}${button('samples', 'orbit', '示例与压力测试')}${button('help', 'help', '帮助与快捷键')}</div>
    </div>`
}
export function statsPanel(g: Graph, storage: string) {
  return `${header('系统数据', 'activity')}<div class="panel-body">
    <div class="metric-card"><div class="row between"><span>画布帧率</span><b class="badge" id="renderer"></b></div>
      <div class="metric-value"><span id="fps">—</span> <small>FPS</small></div><canvas width="540" height="112" id="plot"></canvas>
    </div>
    <div class="metric-graph"><span><b>${g.nodes.length.toLocaleString('en-US')}</b>全部节点</span><span><b id="visible-count">—</b>视野内</span><span><b>${g.edges.length.toLocaleString('en-US')}</b>连线</span></div>
    ${line}${section('Barnes–Hut 四叉树', '<span class="badge" id="workerState"></span>')}
    <dl class="metrics"><dt>树格数 / 深度</dt><dd id="cells">—</dd><dt>计算次数 / 步</dt><dd id="reduced-pairs">—</dd><dt>物理步耗时</dt><dd id="solve-ms">—</dd><dt>主线程绘制耗时</dt><dd id="paint-ms">—</dd><dt>物理模拟</dt><dd id="hz">—</dd><dt>本地存储</dt><dd>${storage}</dd></dl>
    <div id="bench-result" hidden></div><button class="secondary wide" data-act="benchmark">${icon('activity', 16)}运行 10 秒缩放测试</button>
    <button class="secondary wide" data-act="samples">${icon('network', 16)}加载大规模星系</button>
    </div>`
}
export function searchModal() {
  return `<div class="search-head">${icon('search', 20)}<input autofocus autocomplete="off" aria-label="查找灵感" placeholder="搜索标题、内容或标签…" id="query">${it('cancel', 'x', '关闭')}</div>
  <div id="search-results"></div><div class="search-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> 选择</span><span><kbd>↵</kbd> 定位</span><span><kbd>Esc</kbd> 关闭</span></div>`
}
export function matches(g: Graph, query: string) {
  const q = query.trim().toLowerCase()
  const results = g.nodes
    .map((n) => ({
      n,
      score: !q
        ? n.mass
        : n.title.toLowerCase() === q
          ? 100
          : n.title.toLowerCase().includes(q)
            ? 70
            : n.tags.join(' ').toLowerCase().includes(q)
              ? 50
              : n.body.toLowerCase().includes(q)
                ? 20
                : 0,
    }))
    .filter((r) => r.score)
    .sort((a, b) => b.score - a.score)
  return `<div class="section-title">${q ? '找到 ' + results.length + ' 个节点' : '主要节点'}</div>
    ${results
      .slice(0, 80)
      .map(
        ({ n }) =>
          `<button class="search-hit" data-act="locate" data-id="${n.id}">${nodeDot(n)}<strong>${esc(n.title)}</strong><small>${esc(n.tags.slice(0, 2).join(' · '))}</small>${icon('enter', 15)}</button>`,
      )
      .join('')}
    ${!results.length || q ? `<button class="search-hit" data-act="createFromSearch">${icon('plus', 16)}<strong>添加${q ? '「' + esc(q.slice(0, 50)) + '」' : '节点'}</strong></button>` : ''}`
}
export function libraryModal(
  items: { name: string; id: string; size: number; updated: number }[],
  id: string,
) {
  return `${dialogHeader('我的画布')}<div class="library">
    ${items.map((r) => `<div class="book-row"><button data-act="open" data-id="${r.id}" class="book-entry"><span class="large-icon">${icon(r.id === id ? 'check' : 'network', 19)}</span><span><b>${esc(r.name)}</b><small>${r.size} 个节点 · ${new Date(r.updated).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}</small></span></button>${r.id !== id ? it('discard', 'delete', '删除画布', `data-id="${r.id}"`) : '<span class="badge">当前</span>'}</div>`).join('')}
    </div><div class="dialog-actions"><button data-act="import" class="secondary">${icon('import', 16)}导入 JSON</button><button class="primary" data-act="new">${icon('plus', 16)}新建画布</button></div>`
}
export function helpModal() {
  const mac = /mac|ipad|iphone/i.test(navigator.platform)
  return `${dialogHeader('画布指南')}<div class="guide">
    <div class="guide-grid">
      <div><b>${icon('orbit', 18)}质量与电荷</b><p>质量越大，吸引周围节点的能力越强。同号电荷相斥，异号相吸。固定节点可以锁定位置。</p></div>
      <div><b>${icon('wire', 18)}自动关联</b><p>编辑标题、标签或正文时，系统用本地词典和关键词查找相近想法。选择连线即可更改判断。</p></div>
      <div><b>${icon('zap', 18)}张力线</b><p>相反立场会出现红色张力。试试“支持远程办公”和“反对远程办公”，再点击闪电查看依据。</p></div>
      <div><b>${icon('spark', 18)}连锁推演</b><p>选择节点或直接启动推演。每一步把上一步的结果作为前提。规则生成的是待验证的假设。</p></div>
    </div>
    ${section('常用操作')}<dl class="shortcuts">
    ${[
      ['新建节点', '双击空白处 / N'],
      ['平移画布', '拖动空白处 / 空格'],
      ['缩放', '滚轮 / 双指捏合'],
      ['多选', 'Shift + 点击 / B'],
      ['连接节点', 'L'],
      ['固定节点', 'P'],
      ['撤销 / 重做', '⌘ Z / ⌘ ⇧ Z'],
      ['搜索节点', '⌘ K 或 /'],
      ['适应画布', '0'],
      ['专注模式', 'F'],
      ['时间轴', 'T'],
      ['导出数据', '⌘ S'],
    ]
      .map(([a, b]) => `<div><dt>${a}</dt><dd>${mac ? b : b.replaceAll('⌘', 'Ctrl')}</dd></div>`)
      .join('')}</dl>
    ${tip('点击画布名称可切换、导入或导出画布。更早的版本可在时间轴中回放。修改历史版本会替换后续步骤。')}
    </div>`
}
export function aboutModal() {
  return `<div class="about">${it('cancel', 'x', '关闭')}${brand(58)}<h2>GravityMind</h2><p>引力思域 · 1.0</p>
    <div class="callout">所有文本和计算保留在本机。使用引力场探索联系，也可以通过开放 JSON 格式带走整张画布。</div>
    <div class="row"><button class="secondary" data-act="help">${icon('book', 16)}画布指南</button><button class="primary" data-act="samples">${icon('network', 16)}探索示例</button></div></div>`
}
export function timelineList(book: Book, pace: number) {
  return `<div class="speed"><span>回放速度</span>${[0.5, 1, 2].map((k) => `<button data-act="pace" data-value="${k}" aria-pressed="${pace === k}">${k}×</button>`).join('')}</div>
    <div id="frames">${book.frames.map((f, i) => `<button data-act="seek" data-value="${i}" class="frame${i === book.cursor ? ' current' : ''}"><i></i><small>${String(i + 1).padStart(2, '0')}</small><span>${esc(f.label)}</span><small>${f.graph.nodes.length} 节点</small></button>`).join('')}</div>`
}
