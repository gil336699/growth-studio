import { describe, expect, it } from 'vitest'
import { readGrowthStl } from '../physics/growthStl'
import { edgeProblems, edgeUse, orientClosed, signedVolume, splitTouching } from './meshCheck'
import { ballTriangles, latheTriangles, stl } from './testStl'

// A box with outward-facing triangles, Y up, shifted by dx.
function box(dx = 0) {
  const positions = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1].map((v, i) => i % 3 === 0 ? v + dx : v)
  const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]]
  return { positions, indices: quads.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]) }
}
const turnOver = (indices: number[], faces: number[]) => {
  const out = indices.slice()
  for (const f of faces) [out[f * 3 + 1], out[f * 3 + 2]] = [out[f * 3 + 2], out[f * 3 + 1]]
  return out
}

describe('orientClosed', () => {
  it('leaves a closed, outward-facing mesh as it is', () => {
    const { positions, indices } = box()
    expect(Array.from(orientClosed(positions, indices)!)).toEqual(indices)
  })

  it('turns back faces that a CAD export turned the wrong way', () => {
    const { positions, indices } = box()
    const mixed = turnOver(indices, [1, 4, 9])
    expect(edgeProblems(mixed)).toBeGreaterThan(0)
    const fixed = orientClosed(positions, mixed)!
    expect(edgeProblems(fixed)).toBe(0)
    expect(signedVolume(positions, fixed)).toBeCloseTo(1, 6)
  })

  it('turns an inside-out mesh to face out, each piece on its own', () => {
    const a = box(), b = box(3)
    const positions = [...a.positions, ...b.positions]
    // The second box is inside out.
    const indices = [...a.indices, ...turnOver(b.indices.map(i => i + 8), [...Array(12).keys()])]
    const fixed = orientClosed(positions, indices)!
    expect(edgeProblems(fixed)).toBe(0)
    expect(signedVolume(positions, fixed.subarray(0, 36))).toBeCloseTo(1, 6)
    expect(signedVolume(positions, fixed.subarray(36))).toBeCloseTo(1, 6)
  })

  it('keeps a sealed hollow hollow: a piece inside another faces into it', () => {
    // A 40 mm ball with a 20 mm hollow at its middle, written three ways.
    const outer = ballTriangles(2), inner = ballTriangles(2).map(t => t.map(p => p.map(v => v / 2)))
    const turned = (tris: number[][][]) => tris.map(([a, b, c]) => [a, c, b])
    const check = (tris: number[][][]) => {
      const { positions, indices } = readGrowthStl(stl(tris), 'hollow.stl')
      const fixed = orientClosed(positions, indices)!
      const half = fixed.length / 2
      return [signedVolume(positions, fixed.subarray(0, half)), signedVolume(positions, fixed.subarray(half))]
    }
    for (const tris of [[...outer, ...turned(inner)], [...outer, ...inner], [...turned(outer), ...inner]]) {
      const [outside, hollow] = check(tris)
      expect(outside).toBeGreaterThan(0)
      expect(hollow).toBeLessThan(0)
      expect(-hollow).toBeCloseTo(outside / 8, 2)
    }
  })

  // Several bodies in one mesh, each given its own points and turned over where `over` says so.
  type Body = { positions: number[]; indices: number[] }
  const together = (bodies: Body[], over: boolean[]) => {
    const positions: number[] = [], indices: number[] = [], ends: number[] = []
    bodies.forEach((body, i) => {
      const all = [...Array(body.indices.length / 3).keys()], first = positions.length / 3
      for (const v of over[i] ? turnOver(body.indices, all) : body.indices) indices.push(v + first)
      for (const x of body.positions) positions.push(x)
      ends.push(indices.length)
    })
    return { positions, indices, ends }
  }
  // Each body's volume once orientClosed has turned them.
  const volumes = (bodies: Body[], over: boolean[]) => {
    const { positions, indices, ends } = together(bodies, over), fixed = orientClosed(positions, indices)!
    return ends.map((end, i) => signedVolume(positions, fixed.subarray(ends[i - 1] ?? 0, end)))
  }
  const placed = ({ positions, indices }: Body, scale: number[], move: number[]) => ({ positions: positions.map((x, i) => x * scale[i % 3] + move[i % 3]), indices })
  const ball = (radius: number, subdivisions = 2): Body => {
    const { positions, indices } = readGrowthStl(stl(ballTriangles(subdivisions)), 'ball.stl')
    return { positions: Array.from(positions, x => x * radius), indices: Array.from(indices) }
  }
  const both = (check: (over: boolean[]) => void) => { for (const over of [[false, false], [true, false], [false, true], [true, true]]) check(over) }

  it('keeps two bodies that overlap facing outward, wherever the largest face of one lies', () => {
    // Half of each box is in the other, and so is the point just behind each one's largest face.
    const boxes = [box(), placed(box(), [1, 1, 1], [0.4, 0.05, 0.1])]
    both(over => { for (const volume of volumes(boxes, over)) expect(volume).toBeCloseTo(1, 6) })
    // This box is within the ball's own box, and the middles of its faces are in the ball, but its corners stick out.
    const block = placed(box(), [1.6, 1.6, 1.6], [-0.8, -0.8, -0.8])
    both(over => {
      const [round, square] = volumes([ball(1), block], over)
      expect(round).toBeGreaterThan(3)
      expect(square).toBeCloseTo(1.6 ** 3, 6)
    })
  })

  it('keeps a body that lies in another against its side facing outward: a hollow is closed on every side', () => {
    const inner = placed(box(), [0.5, 0.5, 0.5], [0, 0.25, 0.25])
    both(over => {
      const [outer, flush] = volumes([box(), inner], over)
      expect(outer).toBeCloseTo(1, 6)
      expect(flush).toBeCloseTo(0.125, 6)
    })
  })

  it('keeps a body in the hole of a ring facing outward: the ring is all around it, but it is not in the ring', () => {
    const ring = readGrowthStl(stl(latheTriangles([[10, 0], [20, 0], [20, 10], [10, 10], [10, 0]])), 'ring.stl')
    const bodies = [{ positions: Array.from(ring.positions), indices: Array.from(ring.indices) }, placed(ball(1), [0.05, 0.05, 0.05], [0, 0, 0])]
    both(over => { for (const volume of volumes(bodies, over)) expect(volume).toBeGreaterThan(0) })
  })

  it('goes by how much of its area lies in another body, not by how many of its faces', () => {
    // A block with its lowest fifth sunk in a slab, and a thousand of its thousand and twelve faces at its foot.
    const slab = placed(box(), [10, 10, 2], [-4, -4, -1.8]), post: Body = { positions: box().positions, indices: box().indices.slice() }
    for (let k = 0; k < 500; k++) {
      // A point in the middle of one of the foot's faces makes three of it, and leaves its edges as they were.
      const [i, j, l] = post.indices.splice(0, 3), n = post.positions.length / 3
      post.positions.push(...[0, 1, 2].map(axis => (post.positions[i * 3 + axis] + post.positions[j * 3 + axis] + post.positions[l * 3 + axis]) / 3))
      post.indices.unshift(i, j, n); post.indices.push(j, l, n, l, i, n)
    }
    both(over => { const [under, block] = volumes([slab, post], over); expect(under).toBeCloseTo(200, 6); expect(block).toBeCloseTo(1, 6) })
  })

  it('turns a body loose in a hollow outward again', () => {
    for (const over of [[false, false, false], [true, false, true], [false, true, false], [false, true, true]]) {
      const [outer, hollow, core] = volumes([ball(1), ball(0.6), ball(0.3)], over)
      expect(outer).toBeGreaterThan(3)
      expect(hollow).toBeCloseTo(-outer * 0.6 ** 3, 4)
      expect(core).toBeCloseTo(outer * 0.3 ** 3, 4)
    }
  })

  // Bodies (1) and hollows (-1) that touch or overlap, all tilted, so that no two faces lie exactly flat on each other.
  const [cz, sz, cx, sx] = [Math.cos(0.4), Math.sin(0.4), Math.cos(0.7), Math.sin(0.7)]
  const tilted = ({ positions, indices }: Body): Body => ({
    positions: Array.from({ length: positions.length / 3 }, (_, i) => {
      const [x, y, z] = positions.slice(i * 3, i * 3 + 3), u = cz * x - sz * y, v = sz * x + cz * y
      return [u, cx * v - sx * z, sx * v + cx * z]
    }).flat(), indices,
  })
  const block = (size: number[], at: number[]) => tilted(placed(box(), size, at))
  const outside: [Body, number] = [block([10, 10, 10], [0, 0, 0]), 1], hollow: [Body, number] = [block([8, 8, 8], [1, 1, 1]), -1]
  // A cube on one of its corners, moved up until the corner at its top touches the side of the block it is in.
  const onCorner = tilted(placed(box(), [2, 2, 2], [-1, -1, -1])), top = Math.max(...onCorner.positions.filter((_, i) => i % 3 === 2))
  // A ball whose points are moved in and out by up to 1.5% of its radius.
  const rough = (radius: number, seed: number) => { const { positions, indices } = ball(radius, 3); return { positions: positions.map((x, i) => x * (1 + 0.015 * Math.sin(Math.floor(i / 3) * 78.233 + seed))), indices } }
  // Two blocks that overlap, and a room through both that is larger than the second.
  const blocks: [Body, number][] = [outside, [block([8, 8, 8], [8, 1, 1]), 1]], through: [Body, number] = [block([13, 6.6, 6.6], [2, 1.7, 1.7]), -1]
  // A ring from the outline of its section, which is centred on a circle of radius 30. Reading a file scales it to 1.
  const ring = (points: number[][]): Body => {
    const { positions, indices } = readGrowthStl(stl(latheTriangles([...points, points[0]].map(([x, z]) => [30 + x, z]))), 'ring.stl'), radius = 30 + Math.max(...points.map(([x]) => x))
    return tilted({ positions: Array.from(positions, x => x * radius), indices: Array.from(indices) })
  }
  // An outline that goes round twice, 10 and then 6 from its middle, so that the body overlaps itself there.
  const twice = [10, 6].flatMap(r => Array.from({ length: 12 }, (_, k) => [r * Math.cos(k * Math.PI / 6), r * Math.sin(k * Math.PI / 6)]))
  const assemblies: Record<string, [Body, number][]> = {
    'a post into the floor and the ceiling of a hollow': [outside, hollow, [block([1, 1, 8.8], [4, 4, 0.6]), 1]],
    'a post from the floor to the ceiling of a hollow': [outside, hollow, [block([1, 1, 8], [4, 4, 1]), 1]],
    'a part that stands in a hollow': [outside, hollow, [block([3, 3, 3], [4, 4, 1]), 1]],
    'a rod through a hollow and out of both sides': [outside, hollow, [block([1, 1, 14], [4, 4, -2]), 1]],
    'a hollow that another body mostly fills': [outside, [block([4, 4, 4], [3, 3, 3]), -1], [block([5, 5, 9], [2.5, 2.5, 4.5]), 1]],
    'rooms that open into each other': [outside, [block([4, 4, 4], [1, 1, 1]), -1], [block([4, 4, 4], [4, 4, 4]), -1]],
    'a rod inside a block, through two small rooms': [outside, [block([2, 2, 2], [4, 4, 1.5]), -1], [block([2, 2, 2], [4, 4, 6]), -1], [block([1, 1, 9], [4.5, 4.5, 0.5]), 1]],
    'a hollow whose thin wall crosses the outside in places': [[rough(1, 0), 1], [rough(0.98, 2), -1]],
    'a room through two blocks': [...blocks, through],
    'a part loose in a room through two blocks': [...blocks, through, [block([1.5, 1.5, 1.5], [11, 4, 4]), 1]],
    'a room through two blocks that lie loose in another room': [[block([30, 30, 30], [-6, -10, -10]), 1], [block([28, 28, 28], [-5, -9, -9]), -1], ...blocks, through],
    'a rod inside a block, through a room through two blocks': [...blocks, [block([13, 3, 3], [2, 3.5, 3.5]), -1], [block([1, 1, 9], [4.5, 4.5, 0.5]), 1]],
    'a hollow block that stands on the floor of a hollow': [outside, hollow, [block([4, 4, 4], [3, 3, 1]), 1], [block([3, 3, 3], [3.5, 3.5, 1.5]), -1]],
    'a channel beside where a ring overlaps itself': [[ring(twice), 1], [ring([[-8.5, -0.5], [-7.5, -0.5], [-7.5, 0.5], [-8.5, 0.5]]), -1]],
    'a peg whose end lies in the side of a block': [outside, [block([1, 1, 6], [4, 4, 4]), 1]],
    // Straight ones, 0.00005 of 10 apart: the boxes around their faces don't overlap.
    'a peg that ends a hair from the side of a block': [[placed(box(), [10, 10, 10], [0, 0, 0]), 1], [placed(box(), [1, 1, 6], [4, 4, 3.99995]), 1]],
    'a rod inside a block that ends a hair from a small room': [[placed(box(), [10, 10, 10], [0, 0, 0]), 1], [placed(box(), [2, 2, 2], [4, 4, 1.5]), -1], [placed(box(), [1, 1, 5], [4.5, 4.5, 3.50005]), 1]],
    'a part that touches the side of a block with one corner': [outside, [tilted(placed(onCorner, [1, 1, 1], [5, 5, 10 - top])), 1]],
  }

  it.each(Object.entries(assemblies))('leaves %s as the file has it, and turns it back from inside out', (_name, pieces) => {
    const bodies = pieces.map(([body]) => body), right = pieces.map(([, side]) => side < 0), { positions, indices } = together(bodies, right)
    expect(Array.from(orientClosed(positions, indices)!)).toEqual(indices)
    expect(volumes(bodies, right.map(over => !over)).map(Math.sign)).toEqual(pieces.map(([, side]) => side))
  })

  it('finds the hollows in a file that has every piece facing outward', () => {
    // Not a rod inside a block, which looks like a hollow itself, nor the thin wall, as a part may touch the outside too, nor
    // a room through two blocks: a part may lie across both.
    const told = Object.entries(assemblies).filter(([name]) => !/rod inside|thin wall|two blocks/.test(name))
    expect(told).toHaveLength(11)
    for (const [name, pieces] of told) {
      expect(volumes(pieces.map(([body]) => body), pieces.map(() => false)).map(Math.sign), name).toEqual(pieces.map(([, side]) => side))
    }
  })

  it('finds a hollow that faces outward beside one that faces the right way, also with a part in it', () => {
    const beside = (body: Body) => placed(body, [1, 1, 1], [30, 0, 0]), part = block([3, 3, 3], [4, 4, 1])
    const pieces = [outside[0], hollow[0], beside(outside[0]), beside(hollow[0]), beside(part)]
    expect(volumes(pieces, [false, true, false, false, false]).map(Math.sign)).toEqual([1, -1, 1, -1, 1])
  })

  it('finds a hollow that faces outward near one that faces the right way, or in a part that stands in one', () => {
    const near = [outside[0], block([4, 4, 4], [1, 1, 1]), block([2, 2, 2], [5.5, 4, 4])]
    expect(volumes(near, [false, true, false]).map(Math.sign)).toEqual([1, -1, -1])
    const standing = [outside[0], hollow[0], block([4, 4, 4], [3, 3, 1]), block([3, 3, 3], [3.5, 3.5, 1.5])]
    expect(volumes(standing, [false, true, false, false]).map(Math.sign)).toEqual([1, -1, 1, -1])
  })

  it('turns back a thin-walled ball that is inside out beside a larger body that faces the right way', () => {
    expect(volumes([placed(box(), [3, 3, 3], [5, 0, 0]), rough(1, 0), rough(0.98, 2)], [false, true, false]).map(Math.sign)).toEqual([1, 1, -1])
  })

  it('takes a piece to face the way most of its area does in the file', () => {
    // Three of the twelve faces of each piece but the outside are turned the wrong way.
    const { positions, indices } = together([outside[0], hollow[0], block([1, 1, 8.8], [4, 4, 0.6])], [false, true, false])
    const fixed = orientClosed(positions, turnOver(indices, [12, 15, 20, 24, 29, 33]))!
    expect(Array.from(fixed)).toEqual(indices)
  })

  it('does not take a face with no area for one that touches a hollow', () => {
    // A block with a sloping top. A point on the diagonal of the top makes a face with no area there, and the box around
    // that face reaches down into the hollow.
    const wedge = { positions: box().positions.map((x, i, all) => i % 3 === 2 ? x * (10 + 10 * all[i - 2]) : x * 10), indices: box().indices.slice() }
    const [a, b, c, , , d] = wedge.indices.splice(6, 6)
    wedge.positions.push(5, 5, 15)
    wedge.indices.push(a, b, c, a, c, 8, 8, c, d, a, 8, d)
    const [block, room] = volumes([wedge, placed(box(), [3, 8, 12], [6, 1, 2])], [false, false])
    expect(block).toBeCloseTo(1500, 6)
    expect(room).toBeCloseTo(-288, 6)
  })

  it('refuses an open mesh and edges shared by more than two faces', () => {
    const { positions, indices } = box()
    expect(orientClosed(positions, indices.slice(0, -3))).toBeNull()
    // Two boxes side by side, as two bodies exported together: welding the second box's left face onto the first
    // box's right face gives that face's edges four faces each.
    const touching = box(1)
    const both = [...positions, ...touching.positions]
    const shared = [...indices, ...touching.indices.map(i => i + 8)]
    const welded = shared.map(i => i === 8 ? 1 : i === 12 ? 5 : i === 11 ? 2 : i === 15 ? 6 : i)
    expect(edgeUse(welded, both.length / 3).crowded).toBeGreaterThan(0)
    expect(orientClosed(both, welded)).toBeNull()
  })

  it('refuses a closed surface whose faces cannot agree on a side', () => {
    // The smallest closed one-sided surface: the projective plane on six vertices, ten triangles.
    const faces = [[1, 2, 3], [1, 3, 4], [1, 4, 5], [1, 5, 6], [1, 6, 2], [2, 3, 5], [3, 4, 6], [4, 5, 2], [5, 6, 3], [6, 2, 4]]
    const indices = faces.flat().map(v => v - 1)
    const use = edgeUse(indices, 6)
    expect(use.open).toBe(0)
    expect(use.crowded).toBe(0)
    expect(orientClosed(Array.from({ length: 18 }, (_, i) => Math.sin(i)), indices)).toBeNull()
  })
})

describe('splitTouching', () => {
  it('gives bodies that touch along an edge their own points, and refuses a piece left open', () => {
    // Two unit boxes that meet along one edge, the second one along and one up, welded by position: that edge has four
    // faces.
    const a = box(), b = box(1)
    const positions = [...a.positions, ...b.positions.map((x, i) => i % 3 === 2 ? x + 1 : x)]
    const ids = new Map<string, number>(), welded: number[] = [], map: number[] = []
    for (let v = 0; v < positions.length / 3; v++) {
      const key = positions.slice(v * 3, v * 3 + 3).join(',')
      if (!ids.has(key)) { ids.set(key, welded.length / 3); welded.push(...positions.slice(v * 3, v * 3 + 3)) }
      map.push(ids.get(key)!)
    }
    const indices = [...a.indices, ...b.indices.map(i => i + 8)].map(i => map[i])
    expect(edgeUse(indices, welded.length / 3).crowded).toBe(1)
    const split = splitTouching(welded, indices)!
    expect(split.pieces).toBe(2)
    expect(split.positions.length / 3).toBe(16)
    expect(edgeProblems(split.indices)).toBe(0)
    // An extra face on three of the box's edges leaves a piece that isn't closed, so the mesh can't be split.
    expect(splitTouching(a.positions, [...a.indices, 0, 1, 2])).toBeNull()
  })
})
