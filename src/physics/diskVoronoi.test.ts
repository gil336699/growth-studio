import { describe, expect, it } from 'vitest'
import { buildDiskVoronoi } from './diskVoronoi'
import { createGrowingDisk, DISK_DEFAULTS } from './growingDisk'
import { buildDiskVoronoi as build0200, diskVoronoiLines as lines0200 } from './reference/diskVoronoi0200'
import { farthestFrom, placeLines } from './testCells'

// A disk like the ones growth makes, of about 16,000 vertices: most of them near the rim, which comes first, and whose 72
// sides have been split again and again. A vertex put in the middle of a side can be a hair inside or outside it once
// it's rounded to 32 bits, and the faces there are thin.
function denseDisk() {
  const sides = 72, perSide = 8, around = sides * perSide, rings = 28
  const uv: number[] = [], indices: number[] = []
  for (let ring = 0; ring < rings; ring++) {
    const scale = 1 - 0.9 * (ring / rings) ** 3
    for (let k = 0; k < around; k++) {
      const side = Math.floor(k / perSide), t = (k % perSide) / perSide
      const [a, b] = [side, side + 1].map(s => 2 * Math.PI * s / sides)
      uv.push(0.5 + 0.5 * scale * (Math.cos(a) * (1 - t) + Math.cos(b) * t), 0.5 + 0.5 * scale * (Math.sin(a) * (1 - t) + Math.sin(b) * t))
    }
  }
  uv.push(0.5, 0.5)
  const at = (ring: number, k: number) => ring * around + k % around, center = rings * around
  for (let k = 0; k < around; k++) {
    for (let ring = 0; ring + 1 < rings; ring++) indices.push(at(ring, k), at(ring, k + 1), at(ring + 1, k), at(ring, k + 1), at(ring + 1, k + 1), at(ring + 1, k))
    indices.push(at(rings - 1, k), at(rings - 1, k + 1), center)
  }
  return { uv: Float32Array.from(uv), indices: Uint32Array.from(indices) }
}
const flat = (uv: Float32Array) => { const positions = new Float32Array(uv.length / 2 * 3); for (let v = 0; v < uv.length / 2; v++) positions.set(uv.subarray(v * 2, v * 2 + 2), v * 3); return positions }

describe("the disk's cells", () => {
  it('draws the lines 0.20.0 drew, as the disk grows', () => {
    const disk = createGrowingDisk()
    disk.setMechanics({ ...DISK_DEFAULTS, unlimitedDetail: 1 })
    for (const vertices of [disk.uv.length / 2, 300]) {
      while (disk.uv.length / 2 < vertices) disk.step(true)
      const old = build0200(disk.uv, disk.indices), diagram = buildDiskVoronoi(disk.uv, disk.indices, true)
      const borders = placeLines(diagram, diagram.borders, disk.positions), spokes = placeLines(diagram, diagram.spokes, disk.positions)
      const oldBorders = lines0200(old, disk.positions, false).positions, both = lines0200(old, disk.positions, true).positions
      const drawn = new Float32Array(borders.length + spokes.length); drawn.set(borders); drawn.set(spokes, borders.length)
      for (const [mine, theirs] of [[borders, oldBorders], [drawn, both]]) {
        expect(farthestFrom(mine, theirs)).toBeLessThan(1e-6)
        expect(farthestFrom(theirs, mine)).toBeLessThan(1e-6)
      }
      // Each border between two cells once, where 0.20.0 drew it for each of them.
      expect(diagram.borders.length / 2).toBeLessThan(0.55 * oldBorders.length / 6)
      // Voronoi without the lines inside the cells is the same borders, with nothing made for the lines it doesn't show.
      const alone = buildDiskVoronoi(disk.uv, disk.indices, false)
      expect(placeLines(alone, alone.borders, disk.positions)).toEqual(borders)
      expect(alone.spokes).toHaveLength(0)
    }
  }, 30_000)

  it('makes the cells of a disk with 16,000 vertices, where 0.20.0 threw an error', () => {
    const { uv, indices } = denseDisk()
    expect(() => build0200(uv, indices)).toThrow('Voronoi corner lies outside the disk mesh')
    const started = performance.now()
    const diagram = buildDiskVoronoi(uv, indices, true)
    // About 0.3 s here. 0.20.0 needed minutes for a disk this size, when it didn't throw.
    expect(performance.now() - started).toBeLessThan(6000)
    // Between two cells, the nearest two vertices are equally near. Around the disk, the rim is the border.
    const lines = placeLines(diagram, diagram.borders, flat(uv))
    let between = 0
    for (let s = 0; s < lines.length; s += 6 * 25) {
      const x = (lines[s] + lines[s + 3]) / 2, y = (lines[s + 1] + lines[s + 4]) / 2
      let first = Infinity, second = Infinity
      for (let v = 0; v < uv.length; v += 2) {
        const d = Math.hypot(uv[v] - x, uv[v + 1] - y)
        if (d < first) { second = first; first = d } else if (d < second) second = d
      }
      const onRim = Math.hypot(x - 0.5, y - 0.5) > 0.5 * Math.cos(Math.PI / 72) - 1e-6
      if (onRim) continue
      between++
      expect(second - first).toBeLessThan(1e-6)
    }
    expect(between).toBeGreaterThan(1000)
  }, 30_000)

  it('leaves out what a mesh has no place for, instead of failing', () => {
    // Nothing on the rim, so there's no disk to cut cells from.
    const inside = buildDiskVoronoi(Float32Array.of(0.4, 0.4, 0.6, 0.4, 0.5, 0.6), Uint32Array.of(0, 1, 2), true)
    expect([...inside.borders, ...inside.spokes]).toEqual([])
    // No faces to hold the lines.
    const bare = buildDiskVoronoi(Float32Array.of(0, 0.5, 1, 0.5, 0.5, 0, 0.5, 1), new Uint32Array(0), true)
    expect([...bare.borders, ...bare.spokes]).toEqual([])
  })
})
