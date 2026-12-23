import { autoLink } from '../core/semantics'
import { type Edge, type Graph } from '../core/model'

declare const __ANALYZER__: string
/** A whole-document relink is explicit and cancellable. Return only new edges so
 * unaltered user records continue to be shared by consecutive history frames. */
export function analyze(
  graph: Graph,
  change: (progress: number) => void,
  signal: AbortSignal,
): Promise<Graph | null> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      resolve(null)
      return
    }
    if (graph.nodes.length <= 256) {
      resolve(autoLink(graph))
      return
    }
    let url = '',
      job: Worker | undefined
    const stop = () => {
      job?.terminate()
      signal.removeEventListener('abort', cancel)
    }
    const cancel = () => {
      stop()
      resolve(null)
    }
    try {
      url = URL.createObjectURL(new Blob([__ANALYZER__], { type: 'text/javascript' }))
      job = new Worker(url, { name: 'GravityMind · Semantic graph' })
      signal.addEventListener('abort', cancel, { once: true })
      job.onmessage = (event: MessageEvent<{ progress?: number; edges?: Edge[] }>) => {
        if (signal.aborted) return
        const { edges, progress } = event.data
        if (edges) {
          stop()
          resolve({ ...graph, edges: graph.edges.filter((e) => e.source !== 'semantic').concat(edges) })
        } else if (progress !== undefined) change(progress)
      }
      job.onerror = () => {
        stop()
        reject(new Error('分析线程无法运行，原画布未修改。'))
      }
      job.postMessage(graph)
    } catch {
      stop()
      if (graph.nodes.length < 2000) resolve(autoLink(graph))
      else reject(new Error('当前浏览器未启用后台线程，原画布未修改。'))
    } finally {
      if (url) URL.revokeObjectURL(url)
    }
  })
}
