import { expect, it } from 'vitest'
import { createFlatShellBending } from './flatShellBending'

it('reduces a fold of either sign across a shared triangle edge', () => {
  const project = createFlatShellBending(new Uint32Array([0, 1, 2, 1, 0, 3]))
  for (const sign of [-1, 1]) {
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, -1, sign * 0.2])
    project(positions, 1)
    const angle = Math.atan2(positions[8] - positions[2], positions[7] - positions[1])
      + Math.atan2(positions[11] - positions[2], positions[1] - positions[10])
    expect(Math.abs(angle)).toBeLessThan(0.03)
  }
})

// The faster pass must move every point exactly as Growth Studio 0.19.2's did: a crumpled grid with and without a bent
// rest shape and pinned points, collapsed hinges, and an edge shared by three triangles, passed over 8 times.
it('bends crumpled sheets exactly as 0.19.2 did', async () => {
  const { createFlatShellBending0192 } = await import('./reference/flatShellBending0192')
  let state = 7
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647
  const columns = 18, rows = 12
  const faces: number[] = []
  for (let y = 0; y < rows - 1; y++) for (let x = 0; x < columns - 1; x++) {
    const v = y * columns + x
    faces.push(v, v + 1, v + columns, v + 1, v + columns + 1, v + columns)
  }
  // A third triangle on the edge 0-1, to a point of its own.
  const extra = columns * rows
  faces.push(1, 0, extra)
  const crumple = (amount: number) => {
    const points = new Float32Array((extra + 1) * 3)
    for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
      const v = (y * columns + x) * 3
      points[v] = x * 0.05 + (random() - 0.5) * amount
      points[v + 1] = y * 0.05 + (random() - 0.5) * amount
      points[v + 2] = Math.sin(x * 0.9) * Math.cos(y * 0.7) * 0.04 + (random() - 0.5) * amount
    }
    points.set([0.02, -0.03, 0.01], extra * 3)
    return points
  }
  const indices = Uint32Array.from(faces)
  for (const [rest, pinned] of [
    [undefined, undefined],
    [crumple(0.01), undefined],
    [crumple(0.02), Uint8Array.from({ length: extra + 1 }, () => random() < 0.2 ? 1 : 0)],
  ] as const) {
    const start = crumple(0.03)
    // Two points moved onto a neighbor, so some hinges have a zero-length edge or a face with no area: they're skipped.
    start.set(start.subarray(3, 6), (columns + 1) * 3)
    start.set(start.subarray((5 * columns + 5) * 3, (5 * columns + 5) * 3 + 3), (5 * columns + 6) * 3)
    const mine = start.slice(), theirs = start.slice()
    const bend = createFlatShellBending(indices, rest, pinned), reference = createFlatShellBending0192(indices, rest, pinned)
    for (let pass = 0; pass < 8; pass++) {
      const stiffness = pass % 2 ? 1 : 0.3
      bend(mine, stiffness)
      reference(theirs, stiffness)
      expect(Array.from(new Uint32Array(mine.buffer))).toEqual(Array.from(new Uint32Array(theirs.buffer)))
    }
    expect(mine).not.toEqual(start)
  }
}, 30000)
