// The cell diagram for the Voronoi and Cell fans views, made in a worker (physics/cells.worker). Until 0.20.1 the disk's
// was made on the page's thread at every new topology, which froze the page as the disk grew.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CellDiagram, CellReply, CellRequest } from '../physics/cellDiagram'
import { buildDiskVoronoi } from '../physics/diskVoronoi'

export type CellWorker = {
  onmessage: ((event: MessageEvent<CellReply>) => void) | null
  onerror: ((event: ErrorEvent) => void) | null
  postMessage(request: CellRequest): void
  terminate(): void
}
export type CellMesh = Omit<CellRequest, 'id'>
const spawnWorker = (): CellWorker => new Worker(new URL('../physics/cells.worker.ts', import.meta.url), { type: 'module' })

// Makes one diagram at a time. A mesh asked for meanwhile waits, and only the last one asked for: growth can bring new
// ones faster than their diagrams can be made. After each diagram the worker rests for as long as it took, so on a big
// mesh it never keeps a processor to itself.
export function createCellFeed(deliver: (diagram: CellDiagram, mesh: CellMesh) => void, spawn = spawnWorker) {
  let worker: CellWorker | null = null, waiting: (() => CellMesh) | null = null
  let id = 0, busy = false, over = false, timer: ReturnType<typeof setTimeout> | undefined
  const stop = () => { over = true; clearTimeout(timer); worker?.terminate(); worker = null }
  const next = () => {
    if (over || busy || !waiting) return
    const mesh = waiting(), started = performance.now()
    waiting = null
    busy = true
    try {
      worker ??= spawn()
      worker.onmessage = ({ data }) => {
        if (over || data.id !== id) return
        if (data.diagram) deliver(data.diagram, mesh)
        timer = setTimeout(() => { busy = false; next() }, performance.now() - started)
      }
      // The worker's script didn't load: the lines stay as they are.
      worker.onerror = event => { event.preventDefault(); stop() }
      worker.postMessage({ id: ++id, ...mesh })
    } catch {
      stop()
    }
  }
  return {
    // mesh is called when its turn comes, for the mesh as it is then.
    want(mesh: () => CellMesh) { waiting = mesh; next() },
    stop,
  }
}

// A disk up to this many vertices has its first diagram made on the page, in about 10 ms, so opening one or moving along
// the timeline shows its cells at once.
const AT_ONCE = 1000

type Disk = { positions: Float32Array; indices: Uint32Array; uv: Float32Array; geometryRevision: number }
type Made = { disk: Disk; fans: boolean; indices: Uint32Array; diagram: CellDiagram }

// The best diagram there is for the disk's mesh as it is now, or null while there is none or it isn't shown.
export function useCellDiagram(disk: Disk, { imported, show, fans }: { imported: boolean; show: boolean; fans: boolean }) {
  const first = useMemo((): Made | null => show && !imported && disk.uv.length / 2 <= AT_ONCE
    ? { disk, fans, indices: disk.indices, diagram: buildDiskVoronoi(disk.uv, disk.indices, fans) } : null, [disk, imported, show, fans])
  const [made, setMade] = useState<Made | null>(null)
  const best = show ? bestDiagram(disk, fans, first, made) : null

  const feed = useRef<ReturnType<typeof createCellFeed> | null>(null)
  useEffect(() => {
    if (!show) return
    const own = feed.current = createCellFeed((diagram, mesh) => setMade({ disk, fans: mesh.fans, indices: mesh.indices, diagram }))
    return () => { own.stop(); feed.current = null }
  }, [disk, show])
  // A disk's cells come from its flat layout, which only new triangles change; a surface's come from its shape.
  const { indices } = disk, revision = imported ? disk.geometryRevision : 0
  const settled = !imported && best !== null && best.indices === indices && (best.fans || !fans)
  useEffect(() => {
    if (show && !settled) feed.current?.want(() => ({ layout: imported ? disk.positions : disk.uv, indices: disk.indices, imported, fans }))
  }, [disk, indices, revision, imported, show, fans, settled])
  return best?.diagram ?? null
}

// Of the diagrams made for this disk, one with the lines the view needs, if any has them, and then the finest.
export function bestDiagram(disk: Disk, fans: boolean, ...made: (Made | null)[]) {
  let best: Made | null = null
  for (const one of made) {
    if (one?.disk !== disk) continue
    const complete = one.fans || !fans, bestComplete = best !== null && (best.fans || !fans)
    if (!best || (complete !== bestComplete ? complete : one.diagram.vertexCount > best.diagram.vertexCount)) best = one
  }
  return best
}
