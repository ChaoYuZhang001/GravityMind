import { brand, esc, icon, type Icon } from './icons'

export const $ = <T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document) =>
  root.querySelector<T>(selector)!
export const $$ = <T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document) =>
  Array.from(root.querySelectorAll<T>(selector))
export const byAct = (name: string) => $<HTMLButtonElement>('button[data-act="' + name + '"]')
export function staticIcons() {
  for (const el of $$('i[data-icon]')) {
    const id = el.dataset.icon as Icon
    el.outerHTML = icon(id, Number(el.dataset.size ?? 18))
  }
  $('#brand').innerHTML = brand()
  $('#empty-logo').innerHTML = brand(60)
  for (const btn of $$('button[data-tip]'))
    if (!btn.getAttribute('aria-label')) btn.setAttribute('aria-label', btn.dataset.tip!.split('  ')[0])
  if (!/mac|iphone|ipad/i.test(navigator.platform)) {
    $('.search-btn kbd').textContent = 'Ctrl K'
    for (const el of $$('[data-tip]')) el.dataset.tip = el.dataset.tip!.replace('⌘', 'Ctrl')
  }
}
export const button = (act: string, ic: Icon, label: string, extra = '', key = '') =>
  `<button class="item" data-act="${act}" ${extra}>${icon(ic, 17)}<span>${esc(label)}</span>${key ? '<kbd>' + esc(key) + '</kbd>' : ''}</button>`
export const it = (act: string, ic: Icon, label: string, extra = '', size = 17) =>
  `<button type="button" class="icon" data-act="${act}" aria-label="${esc(label)}" data-tip="${esc(label)}" ${extra}>${icon(ic, size)}</button>`
export const setButton = (act: string, ic: Icon, label: string, size = 18) => {
  const b = byAct(act)
  if (!b) return
  b.innerHTML = icon(ic, size)
  b.dataset.tip = label
  b.setAttribute('aria-label', label.split('  ')[0])
}
export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name.replace(/[\\/:*?"<>|]/g, '_')
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
export function ticks(n: number, cursor: number) {
  const count = Math.min(n, 28)
  $('#ticks').innerHTML = Array.from(
    { length: count },
    (_, i) => `<i class="${i / (count - 1) <= cursor / (n - 1) ? 'past' : ''}"></i>`,
  ).join('')
  $('.rail').style.setProperty('--progress', (n > 1 ? (cursor / (n - 1)) * 100 : 0) + '%')
  const scrub = $<HTMLInputElement>('#scrub')
  scrub.max = String(n - 1)
  scrub.disabled = n < 2
  scrub.value = String(cursor)
  $('#step-counter').innerHTML = `<b>${cursor + 1}</b><span>/</span>${n}`
}
