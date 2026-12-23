import { type Camera, type Graph, makeId } from './model'
export type Frame = { graph: Graph; label: string }
export type Book = { id: string; frames: Frame[]; cursor: number; updated: number; camera?: Camera }
export const makeBook = (frames: Frame[], camera?: Camera): Book => ({
  id: makeId('book'),
  frames,
  cursor: frames.length - 1,
  updated: Date.now(),
  camera,
})
export class History {
  constructor(public book: Book) {}
  get frames() {
    return this.book.frames
  }
  get cursor() {
    return this.book.cursor
  }
  get current() {
    return this.frames[this.cursor].graph
  }
  get last() {
    return this.frames.length - 1
  }
  go(to: number) {
    if (!Number.isInteger(to) || to < 0 || to > this.last || to === this.cursor) return false
    this.book.cursor = to
    return true
  }
  /** Revisions share unchanged records. Editing an older revision starts a new branch. */
  commit(graph: Graph, label: string) {
    if (graph === this.current) return
    const frames = this.frames
    frames.splice(this.cursor + 1, Infinity, { graph, label })
    const capacity = Math.max(
      16,
      Math.min(120, Math.floor(480000 / (graph.nodes.length + graph.edges.length || 1))),
    )
    if (frames.length > capacity) frames.splice(0, frames.length - capacity)
    this.book.cursor = frames.length - 1
  }
}
