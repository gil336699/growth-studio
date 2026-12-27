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
// How far inside a rim with this many even sides a point lies: 0 on it, less than 0 outside.
function depth(x: number, y: number, sides: number) {
  const turn = 2 * Math.PI / sides, middle = (Math.floor(Math.atan2(y - 0.5, x - 0.5) / turn) + 0.5) * turn
  return 0.5 * Math.cos(turn / 2) - (x - 0.5) * Math.cos(middle) - (y - 0.5) * Math.sin(middle)
}
// The rim itself, as lines much shorter than the ones drawn along it.
function rimLines(sides: number, pieces: number) {
  const lines: number[] = [], corner = (side: number) => [0.5 + 0.5 * Math.cos(2 * Math.PI * side / sides), 0.5 + 0.5 * Math.sin(2 * Math.PI * side / sides)]
  for (let side = 0; side < sides; side++) for (let k = 0; k < pieces; k++) {
    const [ax, ay] = corner(side), [bx, by] = corner(side + 1)
    for (const t of [k / pieces, (k + 1) / pieces]) lines.push(ax + t * (bx - ax), ay + t * (by - ay), 0)
  }
  return Float32Array.from(lines)
}
// The steps are limited, so that growth that stops fails a test instead of never ending it.
const growTo = (disk: ReturnType<typeof createGrowingDisk>, vertices: number) => { for (let n = 0; n < 2000 && disk.uv.length / 2 < vertices; n++) disk.step(true) }
const flat = (uv: Float32Array) => { const positions = new Float32Array(uv.length / 2 * 3); for (let v = 0; v < uv.length / 2; v++) positions.set(uv.subarray(v * 2, v * 2 + 2), v * 3); return positions }

describe("the disk's cells", () => {
  it('draws the lines 0.20.0 drew, as the disk grows', () => {
    const disk = createGrowingDisk()
    disk.setMechanics({ ...DISK_DEFAULTS, unlimitedDetail: 1 })
    for (const vertices of [469, 700]) {
      growTo(disk, vertices)
      expect(disk.uv.length / 2).toBeGreaterThanOrEqual(vertices)
      expect(disk.uv.length / 2).toBeLessThan(vertices + 20)
      const old = build0200(disk.uv, disk.indices), diagram = buildDiskVoronoi(disk.uv, disk.indices, true)
      const borders = placeLines(diagram, diagram.borders, disk.positions), layout = flat(disk.uv)
      // The same places on the disk's flat layout, and on the grown sheet too except along the rim, where 0.20.0's lines
      // passed some vertices by.
      const inside = (lines: Float32Array, where: Float32Array) => lines.filter((_, i) => { const s = i - i % 6; return depth((where[s] + where[s + 3]) / 2, (where[s + 1] + where[s + 4]) / 2, 72) > 1e-6 })
      const everything = Uint32Array.of(...diagram.borders, ...diagram.spokes)
      for (const [mine, fans] of [[diagram.borders, false], [everything, true]] as const) {
        const [mineFlat, theirsFlat] = [placeLines(diagram, mine, layout), lines0200(old, layout, fans).positions]
        const [mineGrown, theirsGrown] = [placeLines(diagram, mine, disk.positions), lines0200(old, disk.positions, fans).positions]
        for (const [a, b] of [[mineFlat, theirsFlat], [inside(mineGrown, mineFlat), inside(theirsGrown, theirsFlat)]]) {
          expect(farthestFrom(a, b)).toBeLessThan(1e-6)
          expect(farthestFrom(b, a)).toBeLessThan(1e-6)
        }
      }
      // Each border between two cells once, where 0.20.0 drew it for each of them.
      expect(diagram.borders.length / 2).toBeLessThan(0.55 * lines0200(old, layout, false).positions.length / 6)
      // Voronoi without the lines inside the cells is the same borders, with nothing made for the lines it doesn't show.
      const alone = buildDiskVoronoi(disk.uv, disk.indices, false)
      expect(placeLines(alone, alone.borders, disk.positions)).toEqual(borders)
      expect(alone.spokes).toHaveLength(0)
    }
  }, 30_000)

  it('follows the rim through every vertex, so the border bends with the ruffles', () => {
    // Growth splits the rim's straight sides. Rounded to 32 bits, a vertex in the middle of one lies a hair off it, and
    // 0.20.0's lines went straight past.
    const disk = createGrowingDisk()
    disk.setMechanics({ ...DISK_DEFAULTS, unlimitedDetail: 1 })
    growTo(disk, 700)
    expect(disk.uv.length / 2).toBeGreaterThanOrEqual(700)
    const diagram = buildDiskVoronoi(disk.uv, disk.indices, false), where = placeLines(diagram, diagram.borders, flat(disk.uv)), lines = placeLines(diagram, diagram.borders, disk.positions)
    const between = (P: ArrayLike<number>, a: number, b: number) => Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2])
    let drawn = 0, rim = 0, outer = 0
    for (let s = 0; s < lines.length; s += 6) if (depth((where[s] + where[s + 3]) / 2, (where[s + 1] + where[s + 4]) / 2, 72) < 1e-6) drawn += between(lines, s, s + 3)
    const sides = new Set<string>()
    for (let f = 0; f < disk.indices.length; f += 3) for (let k = 0; k < 3; k++) sides.add(`${disk.indices[f + k]},${disk.indices[f + (k + 1) % 3]}`)
    for (const side of sides) { const [a, b] = side.split(',').map(Number); if (!sides.has(`${b},${a}`)) { rim += between(disk.positions, a * 3, b * 3); outer++ } }
    expect(outer).toBeGreaterThan(72)
    expect(drawn).toBeCloseTo(rim, 4)
  })

  it('makes the cells of a disk with 16,000 vertices, where 0.20.0 threw an error', () => {
    const { uv, indices } = denseDisk()
    expect(() => build0200(uv, indices)).toThrow('Voronoi corner lies outside the disk mesh')
    // About 0.3 s here. 0.20.0 needed minutes for a disk this size when it didn't throw, far past this test's time limit.
    const diagram = buildDiskVoronoi(uv, indices, true)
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
      if (depth(x, y, 72) < 1e-6) continue
      between++
      expect(second - first).toBeLessThan(1e-6)
    }
    expect(between).toBeGreaterThan(1000)
    // None is missing along the rim, where rounded points can lie a hair outside every face: what 0.20.0 refused.
    expect(farthestFrom(rimLines(72, 32), lines)).toBeLessThan(1e-6)
  }, 30_000)

  it('cuts a cell at the rim even where it reaches past it by a hair', () => {
    // Behind the middle of each of the rim's 72 sides, a vertex whose cell would cross the rim by 0.4% of the disk's radius.
    const sides = 72, uv: number[] = [], indices: number[] = []
    for (let k = 0; k < sides; k++) uv.push(0.5 + 0.5 * Math.cos(2 * Math.PI * k / sides), 0.5 + 0.5 * Math.sin(2 * Math.PI * k / sides))
    const behind = 0.5 * Math.cos(Math.PI / sides) - 0.02
    for (let k = 0; k < sides; k++) uv.push(0.5 + behind * Math.cos(2 * Math.PI * (k + 0.5) / sides), 0.5 + behind * Math.sin(2 * Math.PI * (k + 0.5) / sides))
    uv.push(0.5, 0.5)
    for (let k = 0; k < sides; k++) {
      const next = (k + 1) % sides
      indices.push(k, next, sides + k, next, sides + next, sides + k, sides + k, sides + next, 2 * sides)
    }
    const diagram = buildDiskVoronoi(Float32Array.from(uv), Uint32Array.from(indices), false)
    const lines = placeLines(diagram, diagram.borders, flat(Float32Array.from(uv)))
    for (let p = 0; p < lines.length; p += 3) expect(depth(lines[p], lines[p + 1], sides)).toBeGreaterThan(-1e-6)
    expect(farthestFrom(rimLines(sides, 16), lines)).toBeLessThan(1e-6)
  })

  it('leaves out what a mesh has no place for, instead of failing', () => {
    // Nothing on the rim, so there's no disk to cut cells from.
    const inside = buildDiskVoronoi(Float32Array.of(0.4, 0.4, 0.6, 0.4, 0.5, 0.6), Uint32Array.of(0, 1, 2), true)
    expect([...inside.borders, ...inside.spokes]).toEqual([])
    // No faces to hold the lines.
    const bare = buildDiskVoronoi(Float32Array.of(0, 0.5, 1, 0.5, 0.5, 0, 0.5, 1), new Uint32Array(0), true)
    expect([...bare.borders, ...bare.spokes]).toEqual([])
  })
})
