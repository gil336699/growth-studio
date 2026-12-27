import { describe, expect, it } from 'vitest'
import { buildSurfaceVoronoi as build0200, surfaceVoronoiLines as lines0200 } from './reference/surfaceVoronoi0200'
import { buildSurfaceVoronoi } from './surfaceVoronoi'
import { farthestFrom, placeLines } from './testCells'

// The same numbers every run.
function randomNumbers(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32 }
}
// Two wavy sheets of uneven triangles, closer to each other than a triangle is wide, as folds bring them: the cells of
// one take in vertices of the other. Then a long thin strip across both, as CAD files have, which many vertices are near.
function foldedSheets() {
  const random = randomNumbers(5), side = 12, positions: number[] = [], indices: number[] = []
  for (const height of [0, 0.05]) {
    const first = positions.length / 3
    for (let y = 0; y <= side; y++) for (let x = 0; x <= side; x++) {
      const [px, py] = [(x + 0.6 * random()) / side, (y + 0.6 * random()) / side]
      positions.push(px, py, height + 0.08 * Math.sin(7 * px) * Math.cos(5 * py))
    }
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      const a = first + y * (side + 1) + x
      indices.push(a, a + 1, a + side + 1, a + 1, a + side + 2, a + side + 1)
    }
  }
  const strip = positions.length / 3
  positions.push(-0.4, 0.5, 0.2, 1.5, 0.52, 0.2, 1.5, 0.56, 0.21)
  indices.push(strip, strip + 1, strip + 2)
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }
}

describe('the cells of an uploaded surface', () => {
  it('recomputes cell seams from the current triangle metric after stretching', () => {
    const indices = Uint32Array.of(0, 1, 2)
    const rest = Float32Array.of(0, 0, 0, 1, 0, 0, 0.4, 1, 0)
    const stretched = Float32Array.of(0, 0, 0, 3, 0, 0, 0.4, 1, 0)
    const borders = (from: Float32Array) => { const diagram = buildSurfaceVoronoi(from, indices, false); return placeLines(diagram, diagram.borders, stretched) }
    const transported = borders(rest), refreshed = borders(stretched)
    expect(refreshed).not.toEqual(transported)
    expect(refreshed.length).toBeGreaterThan(0)
    for (let offset = 0; offset < refreshed.length; offset += 3) {
      const [x, y] = refreshed.subarray(offset, offset + 2)
      const distances = [x ** 2 + y ** 2, (x - 3) ** 2 + y ** 2, (x - 0.4) ** 2 + (y - 1) ** 2]
        .sort((a, b) => a - b)
      expect(distances[0]).toBeCloseTo(distances[1], 5)
    }
  })

  it('draws every border of a regular grid, where four cells meet at a point', () => {
    // As in a CAD plate: each cell is the square around its vertex, so the borders are straight lines halfway between.
    const side = 6, positions: number[] = [], indices: number[] = []
    for (let y = 0; y <= side; y++) for (let x = 0; x <= side; x++) positions.push(x, y, 0)
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      const a = y * (side + 1) + x
      indices.push(a, a + 1, a + side + 1, a + 1, a + side + 2, a + side + 1)
    }
    const diagram = buildSurfaceVoronoi(Float32Array.from(positions), Uint32Array.from(indices), false)
    const lines = placeLines(diagram, diagram.borders, positions)
    let length = 0
    for (let s = 0; s < lines.length; s += 6) {
      const [x0, y0, , x1, y1] = lines.subarray(s, s + 6)
      expect(Math.min(Math.abs(x0 % 1 - 0.5) + Math.abs(x1 % 1 - 0.5), Math.abs(y0 % 1 - 0.5) + Math.abs(y1 % 1 - 0.5))).toBeLessThan(1e-6)
      length += Math.hypot(x1 - x0, y1 - y0)
    }
    expect(length).toBeCloseTo(2 * side * side, 4)
  })

  it('draws a border that runs along an edge of the mesh', () => {
    // Two faces that mirror each other across their long side, folded there: their far corners are the nearest vertices to
    // the middle of it, one from each side, so their cells meet along the side. 0.20.0 took it for a side of the faces.
    const kite = [-1, 0, 0, 1, 0, 0, 0, 0.3, 0.1, 0, -0.3, 0.1], faces = [0, 1, 2, 1, 0, 3]
    // How much of the lines runs along the side.
    const along = (positions: number[], indices: number[], fans: boolean) => {
      const diagram = buildSurfaceVoronoi(Float32Array.from(positions), Uint32Array.from(indices), fans)
      return [diagram.borders, diagram.spokes].map(kind => {
        const lines = placeLines(diagram, kind, positions)
        let length = 0
        for (let s = 0; s < lines.length; s += 6) if ([1, 2, 4, 5].every(k => Math.abs(lines[s + k]) < 1e-7)) length += Math.abs(lines[s + 3] - lines[s])
        return length
      })
    }
    // From where the far corners come nearer than the side's ends, 0.45 from the middle, and once, not from each face. The
    // rest of the side has lines only in Cell fans, one for each face.
    const [borders, spokes] = along(kite, faces, true)
    expect(borders).toBeCloseTo(0.9, 6)
    expect(spokes).toBeCloseTo(2 * 1.1, 6)
    expect(along(kite, faces, false)).toEqual([borders, 0])
    // Under the middle of the side, two vertices in one place, each in a face of its own. Theirs is the nearest place from
    // both sides, so it has a single cell there, and no border runs through it.
    const apart = [0, 0, -0.05, 0.1, 0.1, -2, -0.1, 0.1, -2, 0, 0, -0.05, 0.1, -0.1, -2, -0.1, -0.1, -2]
    expect(along([...kite, ...apart], [...faces, 4, 5, 6, 7, 9, 8], false)[0]).toBe(0)
  })

  it('draws the lines 0.20.0 drew, where folds touch and across long thin faces too', () => {
    const { positions, indices } = foldedSheets()
    const old = build0200(positions, indices), diagram = buildSurfaceVoronoi(positions, indices, true)
    const borders = placeLines(diagram, diagram.borders, positions), spokes = placeLines(diagram, diagram.spokes, positions)
    const oldBorders = lines0200(old, positions, false).positions, both = lines0200(old, positions, true).positions
    const drawn = new Float32Array(borders.length + spokes.length); drawn.set(borders); drawn.set(spokes, borders.length)
    for (const [mine, theirs] of [[borders, oldBorders], [drawn, both]]) {
      expect(farthestFrom(mine, theirs)).toBeLessThan(1e-6)
      expect(farthestFrom(theirs, mine)).toBeLessThan(1e-6)
    }
    // Each border once, where 0.20.0 drew it for the cells on both its sides.
    expect(diagram.borders.length / 2).toBeLessThan(0.55 * oldBorders.length / 6)
    const alone = buildSurfaceVoronoi(positions, indices, false)
    expect(placeLines(alone, alone.borders, positions)).toEqual(borders)
    expect(alone.spokes).toHaveLength(0)
  }, 30_000)
})
