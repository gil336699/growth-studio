import { describe, expect, it } from 'vitest'
import { cutFlat } from './cutFlat'

type Mesh = { positions: number[]; indices: number[] }
const join = (...meshes: Mesh[]): Mesh => {
  const out: Mesh = { positions: [], indices: [] }
  for (const mesh of meshes) {
    const offset = out.positions.length / 3
    out.positions.push(...mesh.positions)
    out.indices.push(...mesh.indices.map(i => i + offset))
  }
  return out
}
// A box with outward-facing triangles, Y up.
function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Mesh {
  const positions = [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1]
  const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]]
  return { positions, indices: quads.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]) }
}
// A square ring standing up: a 10 × 10 block with a 4 × 4 hole through it from top to bottom.
function ring(): Mesh {
  const outer = [[0, 0], [10, 0], [10, 10], [0, 10]], inner = [[3, 3], [7, 3], [7, 7], [3, 7]]
  const positions: number[] = []
  for (const y of [0, 10]) for (const [x, z] of [...outer, ...inner]) positions.push(x, y, z)
  const v = (top: number, i: number) => top * 8 + i
  const indices: number[] = []
  // Each quad is listed turning inward, so it's pushed the other way round to face out of the solid.
  const quad = (a: number, b: number, c: number, d: number) => indices.push(a, c, b, a, d, c)
  for (let k = 0; k < 4; k++) {
    const o0 = k, o1 = (k + 1) % 4, i0 = 4 + k, i1 = 4 + (k + 1) % 4
    quad(v(0, o0), v(0, o1), v(1, o1), v(1, o0))          // outer wall
    quad(v(0, i1), v(0, i0), v(1, i0), v(1, i1))          // wall of the hole
    quad(v(1, o0), v(1, o1), v(1, i1), v(1, i0))          // top
    quad(v(0, o1), v(0, o0), v(0, i0), v(0, i1))          // bottom
  }
  return { positions, indices }
}
// An icosphere of radius r around (0, cy, 0), refined `levels` times.
function sphere(r: number, cy: number, levels: number): Mesh {
  const t = (1 + Math.sqrt(5)) / 2
  let P = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
  let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
  for (let l = 0; l < levels; l++) {
    const mid = new Map<string, number>(), next: number[][] = []
    const m = (a: number, b: number) => {
      const key = a < b ? `${a}:${b}` : `${b}:${a}`
      if (!mid.has(key)) { mid.set(key, P.length); P.push(P[a].map((x, i) => (x + P[b][i]) / 2)) }
      return mid.get(key)!
    }
    for (const [a, b, c] of F) { const ab = m(a, b), bc = m(b, c), ca = m(c, a); next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]) }
    F = next
  }
  P = P.map(p => { const l = Math.hypot(...p); return [p[0] / l * r, p[1] / l * r + cy, p[2] / l * r] })
  return { positions: P.flat(), indices: F.flat() }
}
// Every edge used once in each direction: closed and consistently turned.
function closed(mesh: { indices: ArrayLike<number> }) {
  const edges = new Map<string, number>()
  for (let t = 0; t < mesh.indices.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = mesh.indices[t + k], b = mesh.indices[t + (k + 1) % 3]
    edges.set(`${a}>${b}`, (edges.get(`${a}>${b}`) ?? 0) + 1)
  }
  for (const [key, uses] of edges) { const [a, b] = key.split('>'); if (uses !== 1 || edges.get(`${b}>${a}`) !== 1) return false }
  return true
}
const volume = (mesh: { positions: ArrayLike<number>; indices: ArrayLike<number> }) => {
  const P = mesh.positions, I = mesh.indices
  let v = 0
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3
    v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6
  }
  return v
}
const lowest = (P: ArrayLike<number>) => { let low = Infinity; for (let i = 1; i < P.length; i += 3) low = Math.min(low, P[i]); return low }

describe('flat cut', () => {
  it('cuts a cube flat and closes it with a cap facing down', () => {
    const cube = box(0, 0, 0, 10, 10, 10)
    const cut = cutFlat(cube.positions, cube.indices, 3)
    expect(closed(cut)).toBe(true)
    expect(lowest(cut.positions)).toBeCloseTo(3, 5)
    expect(volume(cut)).toBeCloseTo(700, 3)
    expect(cut.capArea).toBeCloseTo(100, 4)
  })

  it('keeps a sphere watertight, with a round base of the right size', () => {
    const ball = sphere(5, 5, 3)
    const cut = cutFlat(ball.positions, ball.indices, 1)
    expect(closed(cut)).toBe(true)
    expect(lowest(cut.positions)).toBeCloseTo(1, 5)
    // The cut circle is 3 units across at 4 below the middle: 9π, a little less on a polygon.
    expect(cut.capArea).toBeGreaterThan(0.95 * 9 * Math.PI)
    expect(cut.capArea).toBeLessThan(9 * Math.PI)
    expect(volume(cut)).toBeLessThan(volume(ball))
  })

  it('leaves a hole open: a ring gets a ring-shaped base', () => {
    const shape = ring()
    expect(closed(shape)).toBe(true)
    expect(volume(shape)).toBeCloseTo(84 * 10, 3)
    const cut = cutFlat(shape.positions, shape.indices, 4)
    expect(closed(cut)).toBe(true)
    expect(cut.capArea).toBeCloseTo(100 - 16, 4)
    expect(volume(cut)).toBeCloseTo(84 * 6, 3)
  })

  it('gives each of two parts its own base', () => {
    const two = join(box(0, 0, 0, 10, 10, 10), box(20, 2, 0, 30, 12, 10))
    const cut = cutFlat(two.positions, two.indices, 5)
    expect(closed(cut)).toBe(true)
    expect(cut.capArea).toBeCloseTo(200, 4)
  })

  it('rebuilds a face that already lies on the floor, and leaves a solid above the floor as it is', () => {
    const cube = box(0, 0, 0, 10, 10, 10)
    const onFloor = cutFlat(cube.positions, cube.indices, 0)
    expect(onFloor.indices).toEqual(Uint32Array.from(cube.indices))
    const shifted = box(0, 2, 0, 10, 12, 10)
    const atBottom = cutFlat(shifted.positions, shifted.indices, 2 + 1e-9)
    expect(closed(atBottom)).toBe(true)
    expect(volume(atBottom)).toBeCloseTo(1000, 3)
  })

  it('points each new vertex at a source vertex above the floor, for overlay colors', () => {
    const cube = box(0, 0, 0, 10, 10, 10)
    const cut = cutFlat(cube.positions, cube.indices, 3)
    for (let v = 0; v < cut.positions.length / 3; v++) expect(cube.positions[cut.origin[v] * 3 + 1]).toBeGreaterThan(3)
  })
})

// Walls over an outline, from height y0 to y1, closed by fans around a middle point at both ends.
function prism(outline: number[][], y0: number, y1: number): Mesh {
  const n = outline.length, [mx, mz] = [0, 1].map(k => outline.reduce((sum, p) => sum + p[k] / n, 0))
  const positions = [y0, y1].flatMap(y => outline.flatMap(([x, z]) => [x, y, z])), indices: number[] = []
  positions.push(mx, y0, mz, mx, y1, mz)
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; indices.push(i, i + n, j + n, i, j + n, j, 2 * n, i, j, 2 * n + 1, j + n, i + n) }
  return { positions, indices }
}
// Points in one place made one vertex, as reading an STL does.
function weld(mesh: Mesh): Mesh {
  const ids = new Map<string, number>(), positions: number[] = [], to: number[] = []
  for (let v = 0; v < mesh.positions.length; v += 3) {
    const place = mesh.positions.slice(v, v + 3), key = place.join()
    if (!ids.has(key)) { ids.set(key, positions.length / 3); positions.push(...place) }
    to.push(ids.get(key)!)
  }
  return { positions, indices: mesh.indices.map(v => to[v]) }
}
// The volume of a shape above a floor from its own faces: each part above the floor counts with its height over it, so
// a cap on the floor would add nothing.
function volumeAbove({ positions, indices }: Mesh, floor: number) {
  let total = 0
  for (let t = 0; t < indices.length; t += 3) {
    const corners = [0, 1, 2].map(k => positions.slice(indices[t + k] * 3, indices[t + k] * 3 + 3)), part: number[][] = []
    corners.forEach((p, k) => {
      const q = corners[(k + 1) % 3], a = p[1] - floor, b = q[1] - floor
      if (a >= 0) part.push(p)
      if (a * b < 0) part.push(p.map((c, axis) => c + a / (a - b) * (q[axis] - c)))
    })
    for (let k = 1; k + 1 < part.length; k++) {
      const [p, q, r] = [part[0], part[k], part[k + 1]]
      total += ((q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2])) / 2 * ((p[1] + q[1] + r[1]) / 3 - floor)
    }
  }
  return total
}
// Groups of faces that share vertices.
function bodies(mesh: { indices: ArrayLike<number> }) {
  const parent = new Map<number, number>(), find = (v: number): number => { const up = parent.get(v) ?? v; return up === v ? v : find(up) }
  for (let t = 0; t < mesh.indices.length; t += 3) for (const k of [1, 2]) { const [a, b] = [find(mesh.indices[t]), find(mesh.indices[t + k])]; parent.set(a, b); parent.set(b, b) }
  return new Set(Array.from(mesh.indices, find)).size
}

describe('a flat cut through a shape that crosses itself', () => {
  it('closes bodies that overlap, lie in one another, repeat or stand side by side', () => {
    const cube = box(0, 0, 0, 10, 10, 10)
    const arrangements: [string, Mesh, number, number][] = [
      ['overlapping', join(cube, box(5, 0, 5, 15, 10, 15)), 1400, 175],
      ['one inside the other', join(cube, box(3, 0, 3, 7, 10, 7)), 812, 100],
      ['the same twice', join(cube, cube), 1400, 100],
      ['side by side', join(cube, box(10, 0, 2, 20, 10, 8)), 1120, 160],
    ]
    for (const [name, mesh, above, base] of arrangements) {
      const cut = cutFlat(mesh.positions, mesh.indices, 3)
      expect(closed(cut), name).toBe(true)
      expect(volume(cut), name).toBeCloseTo(above, 3)
      // Each place on the bed counts once, however many bodies stand on it.
      expect(cut.capArea, name).toBeCloseTo(base, 3)
      expect(lowest(cut.positions), name).toBe(3)
      // Bodies that only touch stay apart, each on its own cap.
      if (name === 'side by side') expect(bodies(cut)).toBe(2)
    }
  })

  it('closes an outline that crosses itself, with a cap facing up where the shape is inside out', () => {
    // Two triangles that meet where the outline crosses, of 4 and 16 square units, turned opposite ways.
    const shape = prism([[0, 0], [8, 6], [8, 0], [0, 3]], 0, 10)
    const cut = cutFlat(shape.positions, shape.indices, 5)
    expect(closed(cut)).toBe(true)
    expect(cut.capArea).toBeCloseTo(20, 4)
    expect(Math.abs(volume(cut))).toBeCloseTo(12 * 5, 4)
    // The triangulation stops with an error on this outline.
    const knot = prism([[1, 0], [2, 3], [3, 3], [1, 2], [4, 2]], 0, 4)
    expect(closed(cutFlat(knot.positions, knot.indices, 2))).toBe(true)
  })

  it('closes a spike cut so near its tip that the cut is almost nothing', () => {
    // The second is cut into an even triangle whose corners are just far enough apart to be three points: each is then
    // very near the side across from it. Cutting the sides there would never end.
    for (const tip of [3.0002, 3.00324]) {
      const spike: Mesh = { positions: [20, 0, 0, 20.02, 0, 0, 20.01, 0, 0.01732, 20.01, tip, 0.00577], indices: [0, 1, 2, 0, 3, 1, 1, 3, 2, 2, 3, 0] }
      const shape = join(box(0, 0, 0, 10, 10, 10), box(5, 0, 5, 15, 10, 15), spike)
      expect(closed(spike)).toBe(true)
      const cut = cutFlat(shape.positions, shape.indices, 3)
      expect(closed(cut), `tip at ${tip}`).toBe(true)
      expect(volume(cut), `tip at ${tip}`).toBeCloseTo(1400, 3)
    }
  })

  it('gives every edge two faces where a tunnel through the shape just touches the floor', () => {
    // A block with a three-sided tunnel through it, a corner down. The tunnel's lowest edge lies on the floor, right where
    // the cap has an edge of its own.
    const front = [[0, 0], [10, 0], [10, 4], [10, 10], [0, 10], [0, 4], [5, 4], [3, 7], [7, 7]], n = front.length
    const faces = [[0, 1, 6], [0, 6, 5], [1, 2, 6], [5, 6, 7], [5, 7, 4], [4, 7, 3], [7, 8, 3], [8, 2, 3], [6, 2, 8]]
    const indices = faces.flatMap(([a, b, c]) => [a, c, b, a + n, b + n, c + n])
    for (const loop of [[0, 1, 2, 3, 4, 5], [6, 7, 8]]) loop.forEach((a, k) => { const b = loop[(k + 1) % loop.length]; indices.push(a, b, b + n, a, b + n, a + n) })
    const block = { positions: [0, 10].flatMap(z => front.flatMap(([x, y]) => [x, y, z])), indices }
    expect(closed(block)).toBe(true)
    expect(volume(block)).toBeCloseTo(940, 3)
    const cut = cutFlat(block.positions, block.indices, 4)
    expect(closed(cut)).toBe(true)
    expect(volume(cut)).toBeCloseTo(540, 3)
    expect(cut.capArea).toBeCloseTo(100, 4)
  })

  it('closes bodies that miss each other by a hair, and tilted ones that cross themselves, however they meet', () => {
    const arrangement = (seed: number, tilted: boolean) => {
      const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32 }
      const whole = (most: number) => Math.floor(random() * (most + 1)), hair = random() < 0.2 ? 0 : 10 ** -(4 + 4 * random())
      const parts = Array.from({ length: tilted ? 1 : 2 + whole(3) }, () => {
        const [x, y, z] = [whole(4), whole(2), whole(4)], turn = tilted ? 6 * random() : 0
        const part = tilted ? prism(Array.from({ length: 5 }, () => [4 * random(), 4 * random()]), 0, 3) : box(x, y, z, x + 1 + whole(3), y + 1 + whole(4), z + 1 + whole(3))
        for (let v = 0; v < part.positions.length; v += 3) {
          const [px, py, pz] = part.positions.slice(v, v + 3).map(c => c + hair * (random() - 0.5))
          part.positions.splice(v, 3, px * Math.cos(turn) - py * Math.sin(turn), px * Math.sin(turn) + py * Math.cos(turn), pz)
        }
        return part
      })
      return { mesh: random() < 0.5 ? weld(join(...parts)) : join(...parts), floor: 1 + whole(2) + (random() < 0.5 ? 0 : random()) }
    }
    let cuts = 0
    for (const tilted of [false, true]) for (const seed of [1266, ...Array.from({ length: 250 }, (_, k) => k)]) {
      const { mesh, floor } = arrangement(seed, tilted), heights = mesh.positions.filter((_, i) => i % 3 === 1)
      // Bodies that share a whole edge aren't closed to begin with: reading a file parts them.
      if (!closed(mesh) || Math.min(...heights) >= floor || Math.max(...heights) <= floor) continue
      const cut = cutFlat(mesh.positions, mesh.indices, floor)
      expect(closed(cut), `arrangement ${seed}`).toBe(true)
      expect(Math.abs(volume(cut) - volumeAbove(mesh, floor)), `arrangement ${seed}`).toBeLessThan(2e-4)
      cuts++
    }
    expect(cuts).toBeGreaterThan(300)
  })
})
