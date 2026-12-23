import { autoLink } from '../core/semantics'
import type { Graph } from '../core/model'

self.onmessage = (event: MessageEvent<Graph>) => {
  const { edges } = autoLink(event.data, null, (progress) => self.postMessage({ progress }))
  self.postMessage({ edges: edges.filter((e) => e.source === 'semantic') })
}
