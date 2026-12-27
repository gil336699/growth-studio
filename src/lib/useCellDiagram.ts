// The cell diagram for the Voronoi and Cell fans views, made in a worker (physics/cells.worker). Until 0.20.1 the disk's
// was made on the page's thread at every new topology, which froze the page as the disk grew.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CellDiagram, CellReply, CellRequest } from '../physics/cellDiagram'
import { makeCells } from '../physics/makeCells'

export type CellWorker = {
  onmessage: ((event: MessageEvent<CellReply>) => void) | null
  onerror: ((event: ErrorEvent) => void) | null
  postMessage(request: CellRequest): void
  terminate(): void
}
// A mesh on its way through growth: the model on the page it belongs to, whether that was uploaded, how many vertices it
// has, and where each lies on the starting shape.
export type Stage = { model: symbol; imported: boolean; vertices: number; rest: ArrayLike<number> }
export type CellMesh = Stage & Omit<CellRequest, 'id'>
// A diagram, with the mesh it was made for. Growth only ever appends vertices, and leaves a split face's corners where
// they were on the sheet, so it fits every later mesh of that growth too: it's only coarser than a new one.
export type Made = Omit<CellMesh, 'layout'> & { diagram: CellDiagram }
const spawnWorker = (): CellWorker => new Worker(new URL('../physics/cells.worker.ts', import.meta.url), { type: 'module' })

// Makes one diagram at a time. A mesh asked for meanwhile waits, and only the last one asked for: growth can bring new
// ones faster than their diagrams can be made. After each diagram the worker rests for as long as it took, so on a big
// mesh it never keeps a processor to itself. Where the worker can't run, the page makes the diagrams, and rests four
// times as long, so it always has most of its time for the view and the controls. That happens in a browser that blocks
// workers, and in a page left open while a new version went live: the worker's script it asks for is gone.
export function createCellFeed(deliver: (diagram: CellDiagram, mesh: CellMesh) => void, spawn = spawnWorker, make = makeCells) {
  let worker: CellWorker | null = null, onPage = false, waiting: (() => CellMesh) | null = null
  let id = 0, state: 'idle' | 'busy' | 'resting' | 'over' = 'idle', timer: ReturnType<typeof setTimeout> | undefined
  const stop = () => { state = 'over'; clearTimeout(timer); worker?.terminate(); worker = null }
  const rest = (time: number) => { state = 'resting'; timer = setTimeout(() => { state = 'idle'; next() }, time) }
  const makeOnPage = (mesh: CellMesh) => {
    clearTimeout(timer); worker?.terminate(); worker = null
    onPage = true
    state = 'busy'
    // The view draws the mesh first.
    timer = setTimeout(() => {
      const started = performance.now()
      let diagram: CellDiagram | null = null
      // The view keeps the lines it has, and asks again when the mesh changes.
      try { diagram = make(mesh) } catch (error) { console.error(error) }
      rest(4 * (performance.now() - started))
      if (diagram) deliver(diagram, mesh)
    })
  }
  const next = () => {
    if (state !== 'idle' || !waiting) return
    const mesh = waiting(), started = performance.now()
    waiting = null
    state = 'busy'
    if (onPage) { makeOnPage(mesh); return }
    try {
      worker ??= spawn()
      worker.onmessage = ({ data }) => {
        if (state !== 'busy' || data.id !== id) return
        rest(performance.now() - started)
        if (data.diagram) deliver(data.diagram, mesh)
      }
      worker.onerror = event => { event.preventDefault(); if (state !== 'over') makeOnPage(mesh) }
      const { layout, indices, imported, fans } = mesh
      worker.postMessage({ id: ++id, layout, indices, imported, fans })
    } catch {
      makeOnPage(mesh)
    }
  }
  return {
    // mesh is called when its turn comes, for the mesh as it is then. One that can't wait cuts the worker's rest short.
    want(mesh: () => CellMesh, soon = false) {
      waiting = mesh
      if (soon && state === 'resting' && !onPage) { clearTimeout(timer); state = 'idle' }
      next()
    },
    stop,
  }
}

// Whether two meshes are stages of one growth. Growth only adds vertices, and each keeps its place on the starting shape,
// so the places of the earlier mesh are the first of the later one's.
function sameGrowth(a: Stage, b: Stage) {
  if (a.imported !== b.imported) return false
  if (a.model === b.model) return true
  for (let i = 3 * Math.min(a.vertices, b.vertices) - 1; i >= 0; i--) if (a.rest[i] !== b.rest[i]) return false
  return true
}

// Of the diagrams that fit the mesh, one with the lines the view needs, if any has them, and then the finest. A diagram
// fits the mesh it was made for and every later stage of that growth, only without the newest vertices' cells. So the
// lines keep up with growth while the next diagram is made, and stay while the timeline is scrubbed, where each snapshot
// opens as a model of its own.
export function bestDiagram(mesh: Stage, fans: boolean, made: (Made | null)[]) {
  let best: Made | null = null
  for (const one of made) {
    if (!one || one.vertices > mesh.vertices) continue
    const complete = one.fans || !fans, bestComplete = best !== null && (best.fans || !fans)
    if ((!best || (complete !== bestComplete ? complete : one.vertices > best.vertices)) && sameGrowth(one, mesh)) best = one
  }
  return best
}

// The diagrams kept hold up to this many vertices in all, about 45 MB.
const KEPT_VERTICES = 300_000

// Adds a new diagram to those kept, which are in order of vertices, and drops those of another growth: another model, or
// what grew before the timeline was scrubbed back and growth took another course. While there are too many, the one
// missed least goes: the one whose neighbors are closest in vertices, since the lower one takes its place.
export function keepDiagram(kept: Made[], added: Made) {
  const list = kept.filter(one => sameGrowth(one, added) && !(one.vertices === added.vertices && (added.fans || !one.fans)))
  list.push(added)
  list.sort((a, b) => a.vertices - b.vertices)
  let total = list.reduce((sum, one) => sum + one.vertices, 0)
  while (total > KEPT_VERTICES && list.length > 1) {
    let least = -1, gap = Infinity
    for (let i = 0; i < list.length; i++) {
      const between = (list[i + 1] ?? list[i]).vertices / (list[i - 1]?.vertices ?? 1)
      if (list[i] !== added && between < gap) { least = i; gap = between }
    }
    total -= list.splice(least, 1)[0].vertices
  }
  return list
}

// A disk up to this many vertices has its first diagram made on the page, in about 20 ms, so opening one or scrubbing the
// timeline shows its own cells at once.
const AT_ONCE = 3000

type Disk = { positions: Float32Array; indices: Uint32Array; uv: Float32Array; rest: ArrayLike<number>; geometryRevision: number }

// The best diagram there is for the disk's mesh as it is now, or null while there is none or it isn't shown.
export function useCellDiagram(disk: Disk, { imported, show, fans }: { imported: boolean; show: boolean; fans: boolean }) {
  const model = useMemo(() => ({ disk, id: Symbol() }), [disk]).id
  const { indices } = disk, vertices = disk.uv.length / 2
  const first = useMemo((): Made | null => show && !imported && disk.uv.length / 2 <= AT_ONCE
    ? { model, imported, vertices: disk.uv.length / 2, rest: disk.rest, indices: disk.indices, fans, diagram: makeCells({ layout: disk.uv, indices: disk.indices, imported, fans }) }
    : null, [disk, model, imported, show, fans])
  const [kept, setKept] = useState<Made[]>([])
  const best = useMemo(() => show ? bestDiagram({ model, imported, vertices, rest: disk.rest }, fans, [first, ...kept]) : null,
    [disk, model, imported, vertices, show, fans, first, kept])

  const feed = useRef<ReturnType<typeof createCellFeed> | null>(null), asked = useRef(model)
  useEffect(() => {
    if (!show) return
    const own = feed.current = createCellFeed((diagram, { model, imported, vertices, rest, indices, fans }) =>
      setKept(kept => keepDiagram(kept, { model, imported, vertices, rest, indices, fans, diagram })))
    return () => { own.stop(); feed.current = null }
  }, [show])
  // A disk's cells come from its flat layout, which only new triangles change; a surface's come from its shape.
  const revision = imported ? disk.geometryRevision : 0
  const settled = !imported && best !== null && best.indices === indices && (best.fans || !fans)
  useEffect(() => {
    if (!show || settled) return
    feed.current?.want(() => ({
      model, imported, vertices: disk.uv.length / 2, rest: disk.rest, layout: imported ? disk.positions : disk.uv, indices: disk.indices, fans,
    }), asked.current !== model)
    asked.current = model
  }, [disk, model, indices, revision, imported, show, fans, settled])
  return best?.diagram ?? null
}
