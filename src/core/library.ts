import { type Book } from './history'
import { type Forces, standard } from '../engine/physics'
import { defaults, type Display } from '../view/board'
import { clamp } from './model'

type Row = { id: string; name: string; size: number; updated: number }
export interface Preferences extends Display {
  sound: boolean
  auto: boolean
  steps: number
  forces: Forces
  pace: number
}
const keys = { last: 'gm.book.v1', pref: 'gm.preferences.v1', list: 'gm.list.v1', prefix: 'gm.data.v1.' }
function lookup(k: string) {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
function put(k: string, s: string) {
  try {
    localStorage.setItem(k, s)
    return true
  } catch {
    return false
  }
}
function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(lookup(key) ?? 'null') ?? fallback
  } catch {
    return fallback
  }
}
export function loadPrefs(): Preferences {
  const base: Preferences = {
    ...defaults,
    reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
    sound: true,
    auto: true,
    steps: 3,
    pace: 1,
    forces: { ...standard },
  }
  const existing = read<Preferences>(keys.pref, base)
  for (const key of Object.keys(base) as (keyof Preferences)[]) {
    if (typeof base[key] === 'boolean' && typeof existing[key] === 'boolean')
      Object.assign(base, { [key]: existing[key] })
  }
  for (const k of Object.keys(standard) as (keyof Forces)[]) {
    const v = existing.forces?.[k]
    if (Number.isFinite(v)) base.forces[k] = clamp(v, 0, 2.5)
  }
  if ([1, 3, 5].includes(existing.steps)) base.steps = existing.steps
  if ([0.5, 1, 2].includes(existing.pace)) base.pace = existing.pace
  return base
}
export const savePrefs = (p: Preferences) => put(keys.pref, JSON.stringify(p))
function request<T>(req: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
function done(tx: IDBTransaction) {
  return new Promise<void>((res, rej) => {
    tx.oncomplete = () => res()
    tx.onabort = () => rej(tx.error)
    tx.onerror = () => rej(tx.error)
  })
}
/** Each notebook is saved as one structured clone to preserve sharing across revisions. */
export class Library {
  private db?: IDBDatabase
  private local = false
  private cache = new Map<string, Book>()
  private rows = new Map<string, Row>()
  private active = ''
  private queued?: Book
  private timer?: number
  private generation = 0
  onState: (state: 'saving' | 'saved' | 'memory') => void = () => {}
  get items() {
    return [...this.rows.values()].sort((a, b) => b.updated - a.updated)
  }
  get storage() {
    return this.db ? 'IndexedDB' : this.local ? 'LocalStorage' : '内存'
  }
  async open() {
    try {
      const open = indexedDB.open('GravityMind.Local.v1', 1)
      open.onupgradeneeded = () => {
        for (const name of ['books', 'index']) open.result.createObjectStore(name, { keyPath: 'id' })
      }
      this.db = await request(open)
      this.db.onversionchange = () => this.db?.close()
      const rows: Row[] = await request(this.db.transaction('index').objectStore('index').getAll())
      for (const r of rows) this.rows.set(r.id, r)
    } catch {
      this.db = undefined
      this.local = put('gm.storage.probe', '1')
      for (const r of read<Row[]>(keys.list, [])) this.rows.set(r.id, r)
    }
    this.active = lookup(keys.last) ?? ''
    const id = this.rows.has(this.active) ? this.active : this.items[0]?.id
    return id ? this.load(id) : undefined
  }
  async load(id: string): Promise<Book | undefined> {
    const saved = this.cache.get(id)
    if (saved) return saved
    if (this.db)
      try {
        return await request(this.db.transaction('books').objectStore('books').get(id))
      } catch {
        return undefined
      }
    return read<Book | undefined>(keys.prefix + id, undefined)
  }
  choose(id: string) {
    this.active = id
    put(keys.last, id)
  }
  update(book: Book, delay = 180) {
    book.updated = Date.now()
    this.queued = book
    this.remember(book)
    this.onState('saving')
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => this.flush(), delay)
  }
  private remember(book: Book) {
    const doc = book.frames[book.cursor].graph
    const r = { id: book.id, name: doc.name, size: doc.nodes.length, updated: book.updated }
    this.rows.set(book.id, r)
  }
  async flush() {
    const book = this.queued
    if (!book) return
    clearTimeout(this.timer)
    this.queued = undefined
    this.cache.set(book.id, book)
    const generation = ++this.generation
    let success = false
    try {
      if (this.db) {
        const tx = this.db.transaction(['books', 'index'], 'readwrite')
        tx.objectStore('books').put(book)
        tx.objectStore('index').put(this.rows.get(book.id))
        await done(tx)
        success = true
      } else if (this.local)
        success =
          put(keys.prefix + book.id, JSON.stringify(book)) && put(keys.list, JSON.stringify(this.items))
    } catch {
      success = false
    }
    if (success && this.cache.get(book.id) === book && generation === this.generation)
      this.cache.delete(book.id)
    if (generation === this.generation && !this.queued) this.onState(success ? 'saved' : 'memory')
  }
  async remove(id: string) {
    if (id === this.active) return false
    if (this.db) {
      const tx = this.db.transaction(['books', 'index'], 'readwrite')
      tx.objectStore('books').delete(id)
      tx.objectStore('index').delete(id)
      await done(tx)
    } else if (this.local) {
      localStorage.removeItem(keys.prefix + id)
      put(keys.list, JSON.stringify(this.items.filter((r) => r.id !== id)))
    }
    this.cache.delete(id)
    this.rows.delete(id)
    return true
  }
}
