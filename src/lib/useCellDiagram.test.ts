import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CellDiagram, CellRequest } from '../physics/cellDiagram'
import { bestDiagram, createCellFeed, type CellMesh, type CellWorker } from './useCellDiagram'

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
const mesh = (vertices: number): CellMesh => ({ layout: new Float32Array(vertices * 2), indices: new Uint32Array(3), imported: false, fans: false })
const diagram = (vertexCount: number) => ({ vertexCount }) as unknown as CellDiagram

let worker: FakeWorker, spawned: number, delivered: number[]
const feed = () => createCellFeed(made => delivered.push(made.vertexCount), () => { spawned++; return worker = new FakeWorker() })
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

  it('keeps the lines it has when a diagram fails or the worker can’t start, and never throws', () => {
    const cells = feed()
    cells.want(() => mesh(100))
    worker.answer(null)
    vi.runAllTimers()
    cells.want(() => mesh(200))
    worker.answer(diagram(200))
    expect(delivered).toEqual([200])
    worker.onerror?.({ preventDefault() {} } as ErrorEvent)
    expect(worker.terminated).toBe(true)
    const none = createCellFeed(made => delivered.push(made.vertexCount), () => { throw new Error('No workers here.') })
    expect(() => none.want(() => mesh(300))).not.toThrow()
    expect(delivered).toEqual([200])
  })
})

describe('which diagram to show', () => {
  const disk = { positions: new Float32Array(), indices: new Uint32Array(), uv: new Float32Array(), geometryRevision: 0 }
  const made = (on: typeof disk, vertexCount: number, fans: boolean) => ({ disk: on, fans, indices: on.indices, diagram: diagram(vertexCount) })
  it('never shows another model’s, whose points would land anywhere', () => {
    expect(bestDiagram(disk, false, null, made({ ...disk }, 500, true))).toBeNull()
  })
  it('shows the finest, unless only a coarser one has the lines inside the cells', () => {
    const early = made(disk, 200, true), late = made(disk, 900, false)
    expect(bestDiagram(disk, false, early, late)).toBe(late)
    expect(bestDiagram(disk, true, early, late)).toBe(early)
    expect(bestDiagram(disk, true, null, late)).toBe(late)
  })
})
