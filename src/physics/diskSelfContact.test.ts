import { expect, it } from 'vitest'
import { createDiskSelfContact } from './diskSelfContact'

// Triangle A lies in the z = 0 plane. Vertex 3 of triangle B hovers above A's interior at (0.3, 0.3).
// B's other vertices are far away, so only vertex 3 is within the contact clearance.
const faces = new Uint32Array([0, 1, 2, 3, 4, 5])
const build = (hover: number) => new Float32Array([
  0, 0, 0, 2, 0, 0, 0, 2, 0,
  0.3, 0.3, hover, 1.5, 0.3, 1, 0.3, 1.5, 1,
])
// Height of vertex 3 above triangle A's plane at its barycentric position.
const gap = (positions: Float32Array) =>
  positions[11] - (0.7 * positions[2] + 0.15 * positions[5] + 0.15 * positions[8])

it('leaves separated faces untouched', () => {
  const positions = build(0.5)
  const before = positions.slice()
  const contact = createDiskSelfContact(positions, faces)
  expect(contact.repel(before)).toBe(0)
  expect(positions).toEqual(before)
})

it('pushes a vertex that is within clearance of a nonadjacent face away from it', () => {
  const positions = build(0.005)
  const contact = createDiskSelfContact(positions, faces)
  const corrections = contact.repel(positions.slice())
  expect(corrections).toBeGreaterThan(0)
  expect(gap(positions)).toBeGreaterThan(0.005)
  expect(positions.every(Number.isFinite)).toBe(true)
})

it('returns a vertex to its last accepted side after a small step crosses the surface', () => {
  const previous = build(0.01)
  const positions = build(-0.002)
  const contact = createDiskSelfContact(positions, faces)
  expect(contact.repel(previous)).toBeGreaterThan(0)
  expect(gap(positions)).toBeGreaterThan(0)
})

it('does not push apart faces that were already close in the rest shape', () => {
  const positions = build(0.005)
  const rest = positions.slice()
  const contact = createDiskSelfContact(positions, faces, rest)
  expect(contact.repel(positions.slice())).toBe(0)
  expect(positions).toEqual(rest)
})

// Two separate triangles whose long edges pass close to each other while every corner stays far away.
const crossingFaces = new Uint32Array([0, 1, 2, 3, 4, 5])
const crossing = (height: number) => new Float32Array([
  -1, 0, 0, 1, 0, 0, 0, -1, -1,
  0, -1, height, 0, 1, height, 1, 0, 1,
])

it('pushes apart crossing edges when no corner is near the other face', () => {
  const positions = crossing(0.004)
  const contact = createDiskSelfContact(positions, crossingFaces)
  expect(contact.repel(positions.slice())).toBeGreaterThan(0)
  // Edge 0-1 runs along x at z = 0; edge 3-4 runs along y at the given height.
  const separation = (positions[11] + positions[14]) / 2 - (positions[2] + positions[5]) / 2
  expect(separation).toBeGreaterThan(0.004)
})

it('returns crossing edges to their last accepted side', () => {
  const previous = crossing(0.006)
  const positions = crossing(-0.002)
  const contact = createDiskSelfContact(positions, crossingFaces)
  expect(contact.repel(previous)).toBeGreaterThan(0)
  expect((positions[11] + positions[14]) / 2 - (positions[2] + positions[5]) / 2).toBeGreaterThan(0)
})

it('applies the growth-field contact settings only where the field is active', () => {
  // Vertex 3 hovers just outside the default distance.
  const settings = (field: number) => ({ distance: 0.03, strength: 1, field: [0, 0, 0, field, 0, 0] })
  const outside = build(0.015)
  expect(createDiskSelfContact(outside, faces).repel(outside.slice(), settings(0))).toBe(0)
  expect(gap(outside)).toBeCloseTo(0.015, 6)

  const inside = build(0.015)
  expect(createDiskSelfContact(inside, faces).repel(inside.slice(), settings(1))).toBeGreaterThan(0)
  expect(gap(inside)).toBeGreaterThan(0.025)
})

it('scales how much of the shortfall is restored by the growth-field strength', () => {
  const field = [0, 0, 0, 1, 0, 0]
  const weak = build(0.005), strong = build(0.005)
  createDiskSelfContact(weak, faces).repel(weak.slice(), { distance: 0.012, strength: 0.2, field })
  createDiskSelfContact(strong, faces).repel(strong.slice(), { distance: 0.012, strength: 1, field })
  expect(gap(weak)).toBeGreaterThan(0.005)
  expect(gap(strong)).toBeGreaterThan(gap(weak))
})

it('pushes a vertex off a face one ring away when a sharp crease folds onto it', () => {
  // Face 1-3-4 lies flat; vertex 0 shares an edge with vertex 1 and has folded down onto that face.
  const crease = new Uint32Array([0, 1, 2, 1, 3, 4])
  const positions = new Float32Array([0.3, 0.3, 0.005, 0, 0, 0, -1, -1, 1, 2, 0, 0, 0, 2, 0])
  const rest = new Float32Array([-0.3, -0.3, 0, 0, 0, 0, -1, -1, 1, 2, 0, 0, 0, 2, 0])
  const contact = createDiskSelfContact(positions, crease, rest)
  expect(contact.repel(positions.slice())).toBeGreaterThan(0)
  expect(positions[2]).toBeGreaterThan(0.005)
})

it('grows a surface that starts crossed once its existing crossings are ignored', async () => {
  const { createGrowingDisk } = await import('./growingDisk')
  // Two open square sheets that cut through each other.
  const square = (offset: number[], axis: 'y' | 'z') => {
    const p: number[] = []
    for (const [u, v] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) p.push(offset[0] + u, offset[1] + (axis === 'y' ? v : 0), offset[2] + (axis === 'z' ? v : 0))
    return p
  }
  const positions = Float32Array.from([...square([0, 0, 0], 'z'), ...square([0, 0, 0], 'y')])
  const indices = Uint32Array.of(0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7)
  const disk = createGrowingDisk({ positions, indices })
  expect(disk.initialOverlap).toBe(true)
  expect(disk.startingCrossings).toBeGreaterThan(0)
  expect(disk.ignoreStartingOverlaps()).toBeGreaterThan(0)
  expect(disk.initialOverlap).toBe(false)
  for (let i = 0; i < 25; i++) disk.step(true)
  expect(disk.strain).toBeGreaterThan(0)
  const reopened = createGrowingDisk({ positions, indices }, undefined, disk.snapshot())
  expect(reopened.initialOverlap).toBe(false)
  expect(reopened.ignoringOverlaps).toBe(true)
})

it('finds crossing faces but not separated or neighboring ones', () => {
  const crossed = crossing(0)
  crossed[11] = -0.5
  expect(createDiskSelfContact(crossed, crossingFaces)()).toBe(true)
  expect(createDiskSelfContact(crossing(0.5), crossingFaces)()).toBe(false)
  // Two faces sharing an edge always touch, and never count as crossing.
  expect(createDiskSelfContact(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0.2]), new Uint32Array([0, 1, 2, 1, 3, 2]))()).toBe(false)
})

it('agrees with a check of every face pair on crumpled sheets', async () => {
  const { ExtendedTriangle } = await import('three-mesh-bvh')
  // A 9 by 9 grid wrapped around an axis by a seeded random amount. Past one full turn the second wrap's
  // tilted radius passes through the first, so some seeds cross and some do not.
  const size = 9
  const indices: number[] = []
  for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) {
    const v = y * size + x
    indices.push(v, v + 1, v + size, v + 1, v + size + 1, v + size)
  }
  const faces = Uint32Array.from(indices)
  let crossedSeeds = 0
  for (let seed = 1; seed <= 40; seed++) {
    let state = seed
    const random = () => (state = (state * 16807) % 2147483647) / 2147483647
    // The first values from a small seed are near zero, so skip a few.
    for (let k = 0; k < 4; k++) random()
    const turn = 4.5 + random() * 4
    const positions = new Float32Array(size * size * 3)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = x / (size - 1), h = y / (size - 1), angle = u * turn
      const radius = 0.6 + 0.25 * (h - 0.5) * Math.cos(u * Math.PI) + (random() - 0.5) * 0.02
      const v = (y * size + x) * 3
      positions[v] = Math.cos(angle) * radius
      positions[v + 1] = h
      positions[v + 2] = Math.sin(angle) * radius
    }
    const a = new ExtendedTriangle(), b = new ExtendedTriangle()
    let expected = false
    for (let i = 0; i < faces.length && !expected; i += 3) {
      for (let j = i + 3; j < faces.length && !expected; j += 3) {
        const shared = [0, 1, 2].some(m => [0, 1, 2].some(n => faces[i + m] === faces[j + n]))
        if (shared) continue
        a.a.fromArray(positions, faces[i] * 3); a.b.fromArray(positions, faces[i + 1] * 3); a.c.fromArray(positions, faces[i + 2] * 3)
        b.a.fromArray(positions, faces[j] * 3); b.b.fromArray(positions, faces[j + 1] * 3); b.c.fromArray(positions, faces[j + 2] * 3)
        a.needsUpdate = b.needsUpdate = true
        expected = a.intersectsTriangle(b)
      }
    }
    if (expected) crossedSeeds++
    expect(createDiskSelfContact(positions.slice(), faces)()).toBe(expected)
  }
  // The sample must include both outcomes for the comparison to mean anything.
  expect(crossedSeeds).toBeGreaterThan(0)
  expect(crossedSeeds).toBeLessThan(40)
})

// The faster search must give exactly what Growth Studio 0.19.2 gave. These run the kept 0.19.2 code beside it on the
// same shapes and compare every number, bit for bit, over a few rounds with a few points moved between rounds.
const seeded = (seed: number) => {
  let state = seed
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647
  for (let k = 0; k < 4; k++) random()
  return random
}
// Triangles over a columns by rows grid of vertices, numbered row by row.
const gridFaces = (columns: number, rows: number) => {
  const indices: number[] = []
  for (let y = 0; y < rows - 1; y++) for (let x = 0; x < columns - 1; x++) {
    const v = y * columns + x
    indices.push(v, v + 1, v + columns, v + 1, v + columns + 1, v + columns)
  }
  return indices
}
const bits = (values: Float32Array) => Array.from(new Uint32Array(values.buffer, values.byteOffset, values.length))
type Options = { rest?: Float32Array; settings?: { distance: number; strength: number; field: number[] }; active?: Uint8Array }
const expectSameAs0192 = async (start: Float32Array, faces: Uint32Array, options: Options, random: () => number) => {
  const { createDiskSelfContact0192 } = await import('./reference/diskSelfContact0192')
  const mine = start.slice(), theirs = start.slice()
  const contact = createDiskSelfContact(mine, faces, options.rest)
  const reference = createDiskSelfContact0192(theirs, faces, options.rest)
  let corrected = 0
  for (let round = 0; round < 4; round++) {
    // The last accepted shape, a little off, so some contacts have crossed since.
    const previous = mine.slice()
    for (let i = 0; i < previous.length; i++) previous[i] += (random() - 0.5) * 0.004
    const touched = new Uint8Array(mine.length / 3), referenceTouched = new Uint8Array(mine.length / 3)
    const corrections = contact.repel(previous, options.settings, touched, options.active)
    expect(corrections).toBe(reference.repel(previous, options.settings, referenceTouched, options.active))
    expect(bits(mine)).toEqual(bits(theirs))
    expect(touched).toEqual(referenceTouched)
    expect(contact()).toBe(reference())
    corrected += corrections
    // Move three points the same way in both, so the next round updates only the boxes around them.
    for (let k = 0; k < 3; k++) {
      const v = Math.floor(random() * (mine.length / 3)) * 3
      for (let axis = 0; axis < 3; axis++) {
        const shift = (random() - 0.5) * 0.006
        mine[v + axis] += shift
        theirs[v + axis] += shift
      }
    }
  }
  return corrected
}

it('repels and checks crumpled sheets exactly as 0.19.2 did', async () => {
  // A 40 by 14 grid wound about 2.2 turns, its radius shrinking by less than the clearance each turn, with a little
  // noise, so the layers press on each other and now and then cross.
  const columns = 40, rows = 14
  const faces = Uint32Array.from(gridFaces(columns, rows))
  const flat = new Float32Array(columns * rows * 3)
  for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
    flat[(y * columns + x) * 3] = x * 0.08
    flat[(y * columns + x) * 3 + 1] = y * 0.08
  }
  let corrected = 0
  for (let seed = 1; seed <= 12; seed++) {
    const random = seeded(seed)
    const turn = 13 + random() * 1.5, positions = new Float32Array(columns * rows * 3)
    for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
      const angle = (x / (columns - 1)) * turn
      const radius = 0.25 - 0.011 * angle / (2 * Math.PI) + (random() - 0.5) * 0.004
      const v = (y * columns + x) * 3
      positions[v] = Math.cos(angle) * radius
      positions[v + 1] = y / (rows - 1) + (random() - 0.5) * 0.004
      positions[v + 2] = Math.sin(angle) * radius
    }
    // Every combination: with or without a rest shape (flat, or the start itself), field settings and moving points.
    const options: Options = {}
    if (seed % 3 === 1) options.rest = flat
    if (seed % 3 === 2) options.rest = positions.slice()
    if (seed % 2 === 0) {
      options.settings = { distance: 0.0192, strength: 0.6, field: Array.from({ length: columns * rows }, () => random() < 0.5 ? 0 : random()) }
    }
    if (seed % 4 >= 2) options.active = Uint8Array.from({ length: columns * rows }, () => random() < 0.75 ? 1 : 0)
    corrected += await expectSameAs0192(positions, faces, options, random)
  }
  // The sheets must press hard enough for the comparison to mean anything.
  expect(corrected).toBeGreaterThan(1000)
}, 30000)

it('breaks ties between equally close faces and edges as 0.19.2 did', async () => {
  // Two square grids a little under the clearance apart, at coordinates floats hold exactly. Stacked straight, each
  // upper vertex is equally close to all the faces around the vertex below it; shifted by half a cell, each lower edge
  // has two upper edges equally close.
  const size = 12, spacing = 1 / 32, gap = 1 / 128
  const faces = Uint32Array.from([...gridFaces(size, size), ...gridFaces(size, size).map(v => v + size * size)])
  for (const offset of [0, spacing / 2]) {
    const positions = new Float32Array(size * size * 6)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const v = (y * size + x) * 3, w = v + size * size * 3
      positions[v] = x * spacing
      positions[v + 1] = y * spacing
      positions[w] = x * spacing + offset
      positions[w + 1] = y * spacing + offset
      positions[w + 2] = gap
    }
    expect(await expectSameAs0192(positions, faces, {}, seeded(7))).toBeGreaterThan(100)
  }
}, 30000)

it('treats points with no number (NaN) as 0.19.2 did', async () => {
  // A few coordinates set to NaN: one on a single axis, and one whole point. The boxes pass a NaN corner over as before.
  const columns = 30, rows = 10
  const faces = Uint32Array.from(gridFaces(columns, rows))
  const random = seeded(11)
  const positions = new Float32Array(columns * rows * 3)
  for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
    const angle = (x / (columns - 1)) * 13.5
    const radius = 0.25 - 0.011 * angle / (2 * Math.PI) + (random() - 0.5) * 0.004
    const v = (y * columns + x) * 3
    positions[v] = Math.cos(angle) * radius
    positions[v + 1] = y / (rows - 1)
    positions[v + 2] = Math.sin(angle) * radius
  }
  positions[(3 * columns + 7) * 3 + 1] = NaN
  positions.fill(NaN, (6 * columns + 20) * 3, (6 * columns + 20) * 3 + 3)
  const { createDiskSelfContact0192 } = await import('./reference/diskSelfContact0192')
  const mine = positions.slice(), theirs = positions.slice()
  const contact = createDiskSelfContact(mine, faces), reference = createDiskSelfContact0192(theirs, faces)
  // NaN can come out with different bits, so every NaN is read as one value.
  const read = (values: Float32Array) => Array.from(values, value => Number.isNaN(value) ? 'NaN' : value)
  for (let round = 0; round < 3; round++) {
    const previous = mine.slice()
    expect(contact.repel(previous)).toBe(reference.repel(previous))
    expect(read(mine)).toEqual(read(theirs))
    expect(contact()).toBe(reference())
    // Move a point beside each NaN one, so the next round updates only the boxes around them, NaN corners included.
    for (const v of [3 * columns + 8, 6 * columns + 21]) {
      for (let axis = 0; axis < 3; axis++) { mine[v * 3 + axis] += 0.001; theirs[v * 3 + axis] += 0.001 }
    }
  }
  // And where only a few points move, so just the boxes around them are made again: two flat grids, the upper one out
  // of reach but for four points lowered beside a NaN point, whose faces' boxes must pass the NaN corner over.
  const size = 10, spacing = 0.02, upper = size * size
  const pair = Uint32Array.from([...gridFaces(size, size), ...gridFaces(size, size).map(v => v + upper)])
  const sheets = new Float32Array(upper * 6)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const v = (y * size + x) * 3
    sheets[v] = x * spacing; sheets[v + 1] = y * spacing
    sheets[v + upper * 3] = x * spacing; sheets[v + upper * 3 + 1] = y * spacing; sheets[v + upper * 3 + 2] = 0.06
  }
  sheets.fill(NaN, (upper + 4 * size + 6) * 3, (upper + 4 * size + 6) * 3 + 3)
  const ours = sheets.slice(), old = sheets.slice()
  const few = createDiskSelfContact(ours, pair), fewReference = createDiskSelfContact0192(old, pair)
  let corrected = 0
  for (let round = 0; round < 3; round++) {
    const previous = ours.slice()
    const corrections = few.repel(previous)
    expect(corrections).toBe(fewReference.repel(previous))
    expect(read(ours)).toEqual(read(old))
    expect(few()).toBe(fewReference())
    corrected += corrections
    if (round === 0) for (const v of [4 * size + 5, 5 * size + 5, 5 * size + 6, 4 * size + 7]) {
      ours[(upper + v) * 3 + 2] = 0.004; old[(upper + v) * 3 + 2] = 0.004
    }
  }
  expect(corrected).toBeGreaterThan(0)
}, 30000)

// Eight small separate triangles far from the faces a test is about, so the tree has several leaves and the quick
// check runs (a tree of one leaf is checked by 0.19.2's own code).
const farFaces: number[] = []
for (let k = 0; k < 8; k++) farFaces.push(5 + k, 5, 5, 5.5 + k, 5, 5, 5 + k, 5.5, 5)
const withFarFaces = (near: number[] | Float32Array) => {
  const positions = Float32Array.from([...near, ...farFaces])
  return { positions, faces: Uint32Array.from(Array.from({ length: positions.length / 3 }, (_, i) => i)) }
}

it('checks single pairs of faces for a crossing exactly as 0.19.2 did', async () => {
  // Two separate triangles about the same spot, so about half of them cross: any one pair answered wrongly shows. Every
  // third pair lies nearly in one plane, where the exact test works another way.
  const { createDiskSelfContact0192 } = await import('./reference/diskSelfContact0192')
  const random = seeded(5)
  let crossed = 0
  for (let trial = 0; trial < 600; trial++) {
    const near = new Float32Array(18)
    for (let i = 0; i < 18; i++) near[i] = (random() - 0.5) * 0.1
    if (trial % 3 === 0) for (let v = 0; v < 6; v++) near[v * 3 + 2] = (random() - 0.5) * 1e-6
    const { positions, faces } = withFarFaces(near)
    const answer = createDiskSelfContact0192(positions.slice(), faces)()
    expect(createDiskSelfContact(positions.slice(), faces)()).toBe(answer)
    if (answer) crossed++
  }
  expect(crossed).toBeGreaterThan(100)
  expect(crossed).toBeLessThan(500)
  // A corner a hair above the inside of the other face, closer than any margin: the exact test counts it as touching,
  // so the quick plane test must leave it to that test.
  const touching = withFarFaces([0.03, 0.03, 1e-30, 0.08, 0.02, 0.02, 0.02, 0.08, 0.03, 0, 0, 0, 0.1, 0, 0, 0, 0.1, 0])
  expect(createDiskSelfContact0192(touching.positions.slice(), touching.faces)()).toBe(true)
  expect(createDiskSelfContact(touching.positions.slice(), touching.faces)()).toBe(true)
}, 30000)

it('leaves a corner beside a sliver face to the exact test, as 0.19.2 did', async () => {
  // A corner of an upright face lies in a sliver face's plane, just outside it, where Triangle.containsPoint calls it
  // inside, so the exact test answers "crossing", though every corner of the sliver lies on one side of the upright
  // face's plane. The upright face comes first, as the lower face.
  const { createDiskSelfContact0192 } = await import('./reference/diskSelfContact0192')
  const slivers = [
    [-0.1083637997508049, 0.027488475665450096, 0, -0.34580811858177185, 0.0877206027507782, 0.05000000074505806, 0.12908050417900085, -0.032743655145168304, 0.05000000074505806, 0, 0, 0, -0.23744431138038635, 0.06023212894797325, 0, -0.16996286809444427, 0.04311421886086464, 0],
    [-0.0004915641038678586, 0.014339493587613106, 0, -0.0050238254480063915, 0.14655078947544098, 0.05000000074505806, 0.004040697123855352, -0.11787180602550507, 0.05000000074505806, 0, 0, 0, -0.004532261285930872, 0.13221129775047302, 0, -0.001320659532211721, 0.038525164127349854, 0],
    [0.00488132331520319, 0.05495859682559967, 0, 0.023291420191526413, 0.2622370421886444, 0.05000000074505806, -0.013528774492442608, -0.15231984853744507, 0.05000000074505806, 0, 0, 0, 0.018410097807645798, 0.20727844536304474, 0, 0.008803288452327251, 0.09911581873893738, 0],
    [-0.1469077467918396, 0.03292789310216904, 0, -0.3308160901069641, 0.07414909452199936, 0.05000000074505806, 0.03700059652328491, -0.008293308317661285, 0.05000000074505806, 0, 0, 0, -0.1839083433151245, 0.04122120141983032, 0, -0.08568008244037628, 0.01920432783663273, 0],
  ]
  for (const sliver of slivers) {
    const { positions, faces } = withFarFaces(sliver)
    expect(createDiskSelfContact0192(positions.slice(), faces)()).toBe(true)
    expect(createDiskSelfContact(positions.slice(), faces)()).toBe(true)
  }
}, 30000)

it('finds the gap where the exact test calls a corner beyond a sliver face inside, once a wider Repel distance lets the pair through', async () => {
  // A corner 0.00057 beyond the end of a sliver face, in its plane, where Triangle.containsPoint still calls it inside:
  // the exact test answers "crossing", but the faces' boxes are apart by more than the default margin, so 0.19.2 passed
  // the pair over. A wider Repel distance widens the margin, and 0.19.2 then tested the pair and answered "crossing". They
  // are apart, so they don't cross at any Repel distance.
  const { createDiskSelfContact0192 } = await import('./reference/diskSelfContact0192')
  const { positions, faces } = withFarFaces([0.05296936631202698, 0.010840194299817085, 0, 0.10296936333179474, 0.020840194076299667, 0.05, 0.10296936333179474, 0.0008401942905038595, 0.05, 0, 0, 0, 0.05239808186888695, 0.010723280720412731, 0, 0.03516668826341629, 0.007196872029453516, 0])
  const wide = { distance: 1, strength: 0.85, field: new Float32Array(positions.length / 3) }
  const mine = positions.slice(), theirs = positions.slice()
  const contact = createDiskSelfContact(mine, faces, positions.slice()), reference = createDiskSelfContact0192(theirs, faces, positions.slice())
  expect(reference()).toBe(false)
  expect(contact()).toBe(false)
  // Close in the rest shape, so nothing is pushed: only the margin changes.
  reference.repel(theirs.slice(), wide)
  contact.repel(mine.slice(), wide)
  expect(Array.from(mine)).toEqual(Array.from(positions))
  expect(reference()).toBe(true)
  expect(contact()).toBe(false)
  expect(contact.crossings().pairs).toBe(0)
}, 30000)

it('knows faces on one flat side are apart when their edges lie along one line, where the exact test says they cross', async () => {
  // Two faces of a 24-sided cup's wall, 0.13 apart: a corner of the first and an edge of the second lie on one level line.
  const { createDiskSelfContact0192 } = await import('./reference/diskSelfContact0192')
  const lower = [-0.9659258127212524, 1.5, -0.258819043636322, -0.9659258127212524, 1.600000023841858, -0.258819043636322, -0.9829629063606262, 1.5, -0.129409521818161]
  const wall = [...lower, -1, 1.600000023841858, 1.2246468525851679e-16, -0.9829629063606262, 1.600000023841858, -0.129409521818161, -0.9830119013786316, 1.699553370475769, -0.12941275537014008]
  const { positions, faces } = withFarFaces(wall)
  const contact = createDiskSelfContact(positions.slice(), faces)
  expect(createDiskSelfContact0192(positions.slice(), faces)()).toBe(true)
  expect(contact()).toBe(false)
  expect(contact.crossings().pairs).toBe(0)
  // A face pushed through the first one does cross it, and so does one moved over it within the wall.
  for (const other of [[-0.87, 1.55, -0.2, -1.07, 1.55, -0.2, -0.97, 1.65, -0.2], lower.map((x, i) => i % 3 === 1 ? x + 0.03 : x)]) {
    const through = withFarFaces([...lower, ...other]), crossed = createDiskSelfContact(through.positions.slice(), through.faces)
    expect(crossed()).toBe(true)
    expect(crossed.crossings().pairs).toBe(1)
  }
}, 30000)

it('meets two leaves only when their boxes overlap, as 0.19.2 did, also once other faces make them overlap', async () => {
  // A flat grid, and a fan whose tip is just above the inside of one grid face. The exact test counts a corner within
  // 1e-15 of a face's plane as touching, but 0.19.2's bvhcast met two leaves only when their boxes overlapped, so it
  // found the tip touching only once it was at or below the grid.
  const { createDiskSelfContact0192 } = await import('./reference/diskSelfContact0192')
  const fan = (tipZ: number) => {
    const points: number[] = [], corners: number[] = []
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) points.push(x * 0.07, y * 0.07, 0)
    corners.push(...gridFaces(4, 4))
    points.push(0.1, 0.1, tipZ)
    for (let k = 0; k < 6; k++) points.push(0.1 + 0.1 * Math.cos(Math.PI * k / 3), 0.1 + 0.1 * Math.sin(Math.PI * k / 3), 1)
    for (let k = 0; k < 6; k++) corners.push(16, 17 + k, 17 + (k + 1) % 6)
    return { positions: Float32Array.from(points), faces: Uint32Array.from(corners) }
  }
  const answers = [1e-20, 1e-16, 0, -1e-20, 1e-12].map(tipZ => {
    const { positions, faces } = fan(tipZ)
    const answer = createDiskSelfContact0192(positions.slice(), faces)()
    expect(createDiskSelfContact(positions.slice(), faces)()).toBe(answer)
    return answer
  })
  expect(answers).toEqual([false, false, true, true, false])
  // No crossing with the tip 1e-20 above. Then a corner of the grid face beside the one under the tip rises a hair, so
  // that leaf's box now overlaps the fan's: 0.19.2 now tests the tip's faces against the face under the tip, though
  // neither has moved, and finds them touching.
  const { positions, faces } = fan(1e-20)
  const mine = positions.slice(), theirs = positions.slice()
  const contact = createDiskSelfContact(mine, faces), reference = createDiskSelfContact0192(theirs, faces)
  expect(reference()).toBe(false)
  expect(contact()).toBe(false)
  mine[10 * 3 + 2] = 1e-19
  theirs[10 * 3 + 2] = 1e-19
  expect(reference()).toBe(true)
  expect(contact()).toBe(true)
}, 30000)

it('checks a face with a NaN corner as 0.19.2 did, though its box passes over the NaN', async () => {
  // 0.19.2's filter never called a face's box apart along an axis where a corner is NaN, and its exact test can then
  // answer "crossing" for a face that is far away along that axis: here, while the finite face comes first.
  const { createDiskSelfContact0192 } = await import('./reference/diskSelfContact0192')
  const flat = [0, 0, 0, 0, 1, 0, 1, 0, 0], tilted = [2, 0.5, -1, 2.5, 0.5, 1, 0.5, 0.5, 0.5]
  const answers = [0, 1].map(order => {
    const { positions, faces } = withFarFaces(order ? [...tilted, ...flat] : [...flat, ...tilted])
    const mine = positions.slice(), theirs = positions.slice()
    const contact = createDiskSelfContact(mine, faces), reference = createDiskSelfContact0192(theirs, faces)
    expect(contact()).toBe(reference())
    const corner = (order ? 2 : 5) * 3
    for (let axis = 0; axis < 3; axis++) { mine[corner + axis] = NaN; theirs[corner + axis] = NaN }
    const answer = reference()
    expect(contact()).toBe(answer)
    // And with the corner NaN from the first check on, before any shape was found clean.
    const fresh = positions.slice()
    for (let axis = 0; axis < 3; axis++) fresh[corner + axis] = NaN
    expect(createDiskSelfContact(fresh.slice(), faces)()).toBe(answer)
    expect(createDiskSelfContact0192(fresh.slice(), faces)()).toBe(answer)
    return answer
  })
  expect(answers).toEqual([true, false])
}, 30000)

it('finds no crossing once a point is at infinity, as 0.19.2 did', async () => {
  // 0.19.2's bvhcast moved one tree's boxes by a matrix, which turns a box with an infinite side into NaN, and a NaN
  // box meets nothing: so it found no crossing at all, even where two faces clearly cross.
  const { createDiskSelfContact0192 } = await import('./reference/diskSelfContact0192')
  const answers = [5.5, Infinity, -Infinity].map(y => {
    const { positions, faces } = withFarFaces([-1, 0, 0, 1, 0, 0, 0, -1, -1, 0, -1, -0.2, 0, 1, -0.2, 1, 0, 1])
    positions[positions.length - 2] = y
    const answer = createDiskSelfContact0192(positions.slice(), faces)()
    expect(createDiskSelfContact(positions.slice(), faces)()).toBe(answer)
    return answer
  })
  expect(answers).toEqual([true, false, false])
}, 30000)

it('finds contacts that a few moved points bring into reach, as 0.19.2 did', async () => {
  // Two flat grids, the upper one well out of reach. Four of its middle points are then lowered close to the lower grid,
  // so the near lists are patched rather than made again, and must gain the leaves that have just come near.
  const { createDiskSelfContact0192 } = await import('./reference/diskSelfContact0192')
  const size = 10, spacing = 0.02
  const faces = Uint32Array.from([...gridFaces(size, size), ...gridFaces(size, size).map(v => v + size * size)])
  const start = new Float32Array(size * size * 6)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const v = (y * size + x) * 3, w = v + size * size * 3
    start[v] = x * spacing; start[v + 1] = y * spacing
    start[w] = x * spacing; start[w + 1] = y * spacing; start[w + 2] = 0.06
  }
  const lowered = [[4, 4], [5, 4], [4, 5], [5, 5]].map(([x, y]) => (size * size + y * size + x) * 3 + 2)
  const mine = start.slice(), theirs = start.slice()
  const contact = createDiskSelfContact(mine, faces), reference = createDiskSelfContact0192(theirs, faces)
  const none = new Uint8Array(size * size * 2)
  expect(contact.repel(mine.slice(), undefined, undefined, none)).toBe(0)
  reference.repel(theirs.slice(), undefined, undefined, none)
  // Lowered within reach, with nothing searched yet: the lists are patched for the first time.
  for (const z of lowered) { mine[z] = 0.004; theirs[z] = 0.004 }
  expect(contact.repel(mine.slice(), undefined, undefined, none)).toBe(0)
  reference.repel(theirs.slice(), undefined, undefined, none)
  // A little further, through the lower grid: the check reuses the patched lists, and must find the crossing.
  for (const z of lowered) { mine[z] = -0.001; theirs[z] = -0.001 }
  expect(reference()).toBe(true)
  expect(contact()).toBe(true)
  // And the contacts the patched lists bring in are pushed apart exactly as before.
  for (const z of lowered) { mine[z] = 0.004; theirs[z] = 0.004 }
  const touched = new Uint8Array(size * size * 2), referenceTouched = new Uint8Array(size * size * 2)
  const previous = mine.slice()
  const corrections = contact.repel(previous, undefined, touched)
  expect(corrections).toBeGreaterThan(0)
  expect(corrections).toBe(reference.repel(previous, undefined, referenceTouched))
  expect(Array.from(new Uint32Array(mine.buffer))).toEqual(Array.from(new Uint32Array(theirs.buffer)))
  expect(touched).toEqual(referenceTouched)
}, 30000)
