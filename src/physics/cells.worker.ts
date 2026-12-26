// Makes the cell diagrams for the Voronoi and Cell fans views, off the page's thread: growth changes the mesh many times
// a second, and the diagram of a big one takes longer than a frame.
import type { CellReply, CellRequest } from './cellDiagram'
import { buildDiskVoronoi } from './diskVoronoi'
import { buildSurfaceVoronoi } from './surfaceVoronoi'

self.onmessage = ({ data: { id, layout, indices, imported, fans } }: MessageEvent<CellRequest>) => {
  const reply: CellReply = { id, diagram: null }
  try {
    reply.diagram = (imported ? buildSurfaceVoronoi : buildDiskVoronoi)(layout, indices, fans)
  } catch (error) {
    // The view keeps the lines it has, and asks again when the mesh changes.
    console.error(error)
  }
  const d = reply.diagram
  self.postMessage(reply, { transfer: d ? [d.corners.buffer, d.weights.buffer, d.borders.buffer, d.spokes.buffer] : [] })
}
