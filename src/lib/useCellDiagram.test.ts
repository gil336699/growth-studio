import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CellDiagram, CellRequest } from '../physics/cellDiagram'
import { bestDiagram, createCellFeed, keepDiagram, type CellMesh, type CellWorker, type Made, type Stage } from './useCellDiagram'

// A stand-in for the cells worker: it keeps what it's sent, and answers when told to.
class FakeWorker implements CellWorker {
  onmessage: CellWorker['onmessage'] = null
  onerror: CellWorker['onerror'] = null
  sent: CellRequest[] = []
  terminated = false
  postMessage(request: CellRequest) { this.sent.push(request) }
  terminate() { this.terminated = true }
  answer(diagram: CellDiagram | null, id = this.sent.at(-1)!.id) { this.onmessage?.({ data: { id, diagram } } as Parameters<NonNullable<CellWorker['onmessage']>>[0]) }
}
const model = Symbol()
const mesh = (vertices: number): CellMesh => ({ model, vertices, rest: [], layout: new Float32Array(vertices * 2), indices: new Uint32Array(3), imported: false, fans: false })
// One told apart by how many points it has.
const diagram = (points: number) => ({ corners: new Uint32Array(3 * points) }) as CellDiagram
const pointsOf = (made: CellDiagram) => made.corners.length / 3

let worker: FakeWorker, spawned: number, delivered: number[]
const feed = (make?: (mesh: Omit<CellRequest, 'id'>) => CellDiagram) =>
  createCellFeed(made => delivered.push(pointsOf(made)), () => { spawned++; return worker = new FakeWorker() }, make)
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }); spawned = 0; delivered = [] })
afterEach(() => { vi.useRealTimers() })

describe('making cell diagrams while the disk grows', () => {
  it('makes one at a time, and of the meshes that came meanwhile, only the last', () => {
    const cells = feed(), asked: number[] = []
    const want = (vertices: number) => cells.want(() => { asked.push(vertices); return mesh(vertices) })
    want(100)
    for (const vertices of [110, 120, 130]) want(vertices)
    expect(worker.sent.map(request => request.layout.length / 2)).toEqual([100])
    worker.answer(diagram(100))
    vi.runAllTimers()
    expect(worker.sent.map(request => request.layout.length / 2)).toEqual([100, 130])
    // The meshes skipped were never copied.
    expect(asked).toEqual([100, 130])
    worker.answer(diagram(130))
    expect(delivered).toEqual([100, 130])
    expect(spawned).toBe(1)
  })

  it('rests after each for as long as it took', () => {
    const cells = feed()
    cells.want(() => mesh(16000))
    cells.want(() => mesh(16100))
    vi.advanceTimersByTime(120)
    worker.answer(diagram(16000))
    // Shown at once: only the next one waits.
    expect(delivered).toEqual([16000])
    vi.advanceTimersByTime(119)
    expect(worker.sent).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(worker.sent).toHaveLength(2)
  })

  it('cuts the rest short for a mesh that can’t wait, as when the timeline is scrubbed', () => {
    const cells = feed()
    cells.want(() => mesh(16000))
    vi.advanceTimersByTime(120)
    // Not while one is being made, though: the worker makes one at a time.
    cells.want(() => mesh(9000), true)
    expect(worker.sent).toHaveLength(1)
    worker.answer(diagram(16000))
    cells.want(() => mesh(8000), true)
    expect(worker.sent.map(request => request.layout.length / 2)).toEqual([16000, 8000])
    worker.answer(diagram(8000))
    vi.runAllTimers()
    expect(worker.sent).toHaveLength(2)
    expect(delivered).toEqual([16000, 8000])
  })

  it('stops with the view: no more diagrams, not even one already on its way', () => {
    const cells = feed()
    cells.want(() => mesh(100))
    cells.stop()
    expect(worker.terminated).toBe(true)
    worker.answer(diagram(100))
    cells.want(() => mesh(200))
    vi.runAllTimers()
    expect(delivered).toEqual([])
    expect(worker.sent).toHaveLength(1)
  })

  it('keeps the lines it has when a diagram fails, and goes on with the next', () => {
    const cells = feed()
    cells.want(() => mesh(100))
    worker.answer(null)
    vi.runAllTimers()
    cells.want(() => mesh(200))
    expect(worker.sent).toHaveLength(2)
    worker.answer(diagram(200))
    expect(delivered).toEqual([200])
  })

  it('makes them on the page where the worker can’t run, for a fifth of its time at most', () => {
    // Each takes 50 ms here, and the one of 300 vertices fails.
    const make = ({ layout }: Omit<CellRequest, 'id'>) => {
      vi.advanceTimersByTime(50)
      if (layout.length === 600) throw new Error('No diagram.')
      return diagram(layout.length / 2)
    }
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const blocked = createCellFeed(made => delivered.push(pointsOf(made)), () => { throw new Error('No workers here.') }, make)
    for (const cells of [feed(make), blocked]) {
      delivered = []
      cells.want(() => mesh(100))
      // The script didn't load, as in a page left open while a new version went live.
      if (cells !== blocked) worker.onerror?.({ preventDefault() {} } as ErrorEvent)
      vi.advanceTimersByTime(1)
      expect(delivered).toEqual([100])
      // Not even a mesh that can't wait cuts this rest short: the page would stand still while the timeline is scrubbed.
      cells.want(() => mesh(200), true)
      vi.advanceTimersByTime(190)
      expect(delivered).toEqual([100])
      vi.advanceTimersByTime(12)
      expect(delivered).toEqual([100, 200])
      cells.want(() => mesh(300))
      vi.runAllTimers()
      cells.want(() => mesh(400))
      vi.runAllTimers()
      expect(delivered).toEqual([100, 200, 400])
      cells.want(() => mesh(500))
      cells.stop()
      vi.runAllTimers()
      expect(delivered).toEqual([100, 200, 400])
    }
    expect(worker.terminated).toBe(true)
    expect(log).toHaveBeenCalledTimes(2)
    log.mockRestore()
  })
})

// Stages of one growth: every vertex has its own place on the starting shape, given here by its number and, from vertex
// 1,000 on, by the course the growth took.
const places = (vertices: number, course = 0) => Float64Array.from({ length: vertices * 3 }, (_, i) => i < 3000 ? i : i + course / 8)
const stage = (vertices: number, { on = Symbol(), course = 0, imported = false } = {}): Stage => ({ model: on, imported, vertices, rest: places(vertices, course) })
const made = (vertices: number, { fans = false, ...from }: { on?: symbol; course?: number; imported?: boolean; fans?: boolean } = {}): Made =>
  ({ ...stage(vertices, from), fans, indices: new Uint32Array(), diagram: diagram(vertices) })

describe('which diagram to show', () => {
  it('never shows another model’s, whose points would land anywhere', () => {
    expect(bestDiagram(stage(900), false, [null, { ...made(500), rest: places(500).map(place => place + 1) }])).toBeNull()
    expect(bestDiagram(stage(900), false, [made(500, { imported: true })])).toBeNull()
  })

  it('shows the finest, unless only a coarser one has the lines inside the cells', () => {
    const early = made(200, { on: model, fans: true }), late = made(900, { on: model })
    const now = stage(950, { on: model })
    expect(bestDiagram(now, false, [early, late])).toBe(late)
    expect(bestDiagram(now, true, [early, late])).toBe(early)
    expect(bestDiagram(now, true, [null, late])).toBe(late)
  })

  it('keeps showing lines while the timeline is scrubbed, where each snapshot is a model of its own', () => {
    // The lines used to go out at every snapshot of more than 1,000 vertices until its own were made.
    const grown = [made(1200), made(2500), made(4000)]
    expect(bestDiagram(stage(4300), false, grown)?.vertices).toBe(4000)
    expect(bestDiagram(stage(2499), false, grown)?.vertices).toBe(1200)
    expect(bestDiagram(stage(2500), false, grown)?.vertices).toBe(2500)
    // One with more vertices than the mesh has can't be drawn on it.
    expect(bestDiagram(stage(1199), false, grown)).toBeNull()
    // After growth took another course from vertex 1,000 on, only what came before fits.
    expect(bestDiagram(stage(4300, { course: 1 }), false, [made(800), ...grown])?.vertices).toBe(800)
  })
})

describe('which diagrams to keep', () => {
  const vertices = (kept: Made[]) => kept.map(one => one.vertices)
  it('keeps those of this growth only, one for each mesh', () => {
    let kept: Made[] = []
    for (const one of [made(800), made(2000), made(3000)]) kept = keepDiagram(kept, one)
    expect(vertices(kept)).toEqual([800, 2000, 3000])
    // Scrubbed back and made again, now with the lines inside the cells.
    kept = keepDiagram(kept, made(2000, { fans: true }))
    expect(vertices(kept)).toEqual([800, 2000, 3000])
    expect(kept[1].fans).toBe(true)
    // Growth takes another course from there.
    expect(vertices(keepDiagram(kept, made(2100, { course: 1 })))).toEqual([800, 2100])
    expect(vertices(keepDiagram(kept, { ...made(2100), rest: places(2100).map(place => -place) }))).toEqual([2100])
  })

  it('stays within bounds however long growth runs, and never leaves a snapshot far from its lines', () => {
    const on = Symbol(), sizes: number[] = []
    let kept: Made[] = []
    for (let n = 500; n < 36_000; n = Math.ceil(n * 1.01)) {
      sizes.push(n)
      kept = keepDiagram(kept, { ...made(0, { on }), vertices: n, diagram: diagram(n) })
      expect(vertices(kept).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(300_000)
      expect(kept.at(-1)!.vertices).toBe(n)
    }
    // Wherever the timeline goes, at most a fifth of the cells is missing while that snapshot's own are made.
    for (const n of sizes) expect(bestDiagram({ ...stage(0, { on }), vertices: n }, false, kept)!.vertices).toBeGreaterThan(0.8 * n)
  })

  it('keeps the newest, even one bigger than the bounds or made after scrubbing back', () => {
    const on = Symbol(), at = (n: number) => ({ ...made(0, { on }), vertices: n, diagram: diagram(n) })
    expect(vertices(keepDiagram([at(200_000)], at(400_000)))).toEqual([400_000])
    expect(vertices(keepDiagram([at(100_000), at(290_000)], at(105_000)))).toContain(105_000)
  })
})
