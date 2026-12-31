import { describe, expect, it } from 'vitest'
import { growsPast, hasSnapshotAt, historyTo, keepSnapshots, putSnapshot, type Snap } from './playback'

const snap = (step: number, vertices: number) => ({ mark: { step, strain: 0, size: 1 }, snapshot: { positions: { length: vertices * 3 } } }) as unknown as Snap
// The timeline as playback fills it: a snapshot every 50 steps, on a mesh with this many vertices then.
const fill = (snapshots: number, vertices: (step: number) => number) => {
  let kept: Snap[] = [snap(0, vertices(0))]
  for (let step = 50; step <= snapshots * 50; step += 50) kept = keepSnapshots([...kept, snap(step, vertices(step))])
  return kept
}
const steps = (snaps: Snap[]) => snaps.map(s => s.mark.step)
const total = (snaps: Snap[]) => snaps.reduce((sum, s) => sum + s.snapshot.positions.length / 3, 0)

describe('how many snapshots the timeline keeps', () => {
  it('keeps up to 80, the first and the newest always, thinning out the older ones', () => {
    expect(fill(79, () => 900)).toHaveLength(80)
    const long = steps(fill(400, () => 900))
    expect(long.length).toBeLessThanOrEqual(80)
    expect(long.length).toBeGreaterThan(55)
    expect(long[0]).toBe(0)
    expect(long.slice(-20)).toEqual(Array.from({ length: 20 }, (_, i) => 19050 + 50 * i))
    // Sparser the further back, never the other way round by more than one thinning.
    expect(long[1] - long[0]).toBeGreaterThan(long.at(-1)! - long.at(-2)!)
  })

  it('keeps fewer of a mesh grown huge, so they never fill gigabytes', () => {
    // 80 snapshots of 240,000 vertices would be about 3 GB.
    const huge = fill(400, step => Math.min(240_000, 500 + 20 * step))
    expect(total(huge)).toBeLessThanOrEqual(2_000_000)
    expect(steps(huge)[0]).toBe(0)
    expect(steps(huge).slice(-4)).toEqual([19850, 19900, 19950, 20000])
    // Far too many at once, more than one thinning takes out.
    expect(total(keepSnapshots(Array.from({ length: 40 }, (_, i) => snap(50 * i, 150_000))))).toBeLessThanOrEqual(2_000_000)
  })

  it('always keeps the first and the last, however big', () => {
    expect(steps(keepSnapshots([snap(0, 1_500_000), snap(50, 1_500_000)]))).toEqual([0, 50])
    expect(steps(keepSnapshots([snap(0, 1_500_000), snap(50, 1_500_000), snap(100, 1_500_000)]))).toEqual([0, 100])
  })
})

describe('what the timeline keeps when the model changes while it stands still', () => {
  const line = [0, 50, 100].map(step => snap(step, 10))
  it('puts a changed model in place of the snapshot at its step, once', () => {
    const painted = snap(0, 11), after = putSnapshot(line, painted)
    expect(steps(after)).toEqual([0, 50, 100])
    expect(after[0]).toBe(painted)
    expect(putSnapshot(after, painted)).toEqual(after)
    expect(line[0]).not.toBe(painted)
  })
  it('puts one between or after the others in the order of the steps', () => {
    expect(steps(putSnapshot(line, snap(137, 10)))).toEqual([0, 50, 100, 137])
    expect(steps(putSnapshot(line, snap(70, 10)))).toEqual([0, 50, 70, 100])
    expect(hasSnapshotAt(line, 50)).toBe(true)
    expect(hasSnapshotAt(line, 137)).toBe(false)
  })
  it('knows what led to a variant, and what else the timeline holds', () => {
    const from = snap(70, 10), history = historyTo(line, from)
    expect(steps(history)).toEqual([0, 50, 70])
    // Looking back, or with the shape they grew from put on the timeline again, there is nothing to lose.
    expect(growsPast(line.slice(0, 2), history)).toBe(false)
    expect(growsPast([...line.slice(0, 2), snap(70, 10)], history)).toBe(false)
    // Grown on, or another way from an earlier step, there is.
    expect(growsPast(line, history)).toBe(true)
    expect(growsPast([line[0], snap(50, 10)], history)).toBe(true)
  })
})
