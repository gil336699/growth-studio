// The Voronoi cells of an uploaded surface's vertices, by straight-line distance: the parts of each face nearest each
// vertex. The surface has no flat layout to cut cells from, as the disk has, so the cells are cut face by face, on the
// shape as it is now. Between diagrams the lines follow the surface as it moves.
import { createDiagramWriter, type CellDiagram } from './cellDiagram'

// The vertices in cubic cells of side `size`, hashed into a table, for finding those near a point.
function makeSiteGrid(positions: Float32Array, size: number) {
  const count = positions.length / 3
  const mask = 2 ** Math.ceil(Math.log2(Math.max(2, count * 2))) - 1
  const slotOf = (x: number, y: number, z: number) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & mask
  const cells = new Int32Array(count * 3)
  for (let k = 0; k < cells.length; k++) cells[k] = Math.floor(positions[k] / size)
  const start = new Int32Array(mask + 2), slots = new Int32Array(count)
  for (let v = 0; v < count; v++) start[(slots[v] = slotOf(cells[v * 3], cells[v * 3 + 1], cells[v * 3 + 2])) + 1]++
  for (let k = 0; k <= mask; k++) start[k + 1] += start[k]
  const items = new Int32Array(count), fill = start.slice(0, mask + 1)
  for (let v = 0; v < count; v++) items[fill[slots[v]]++] = v
  // Calls visit with every vertex in the cells within `reach` of a point along each axis.
  return (px: number, py: number, pz: number, reach: number, visit: (vertex: number) => void) => {
    const x0 = Math.floor((px - reach) / size), x1 = Math.floor((px + reach) / size)
    const y0 = Math.floor((py - reach) / size), y1 = Math.floor((py + reach) / size)
    const z0 = Math.floor((pz - reach) / size), z1 = Math.floor((pz + reach) / size)
    // A face far larger than most would need more cells than there are vertices.
    if ((x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1) > count) { for (let v = 0; v < count; v++) visit(v); return }
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const slot = slotOf(x, y, z)
      for (let k = start[slot]; k < start[slot + 1]; k++) {
        const v = items[k]
        // Other cells can share the slot.
        if (cells[v * 3] === x && cells[v * 3 + 1] === y && cells[v * 3 + 2] === z) visit(v)
      }
    }
  }
}

// The corners at the ends of a face's side, by the corner across from it: 0 for the side from b to c, and so on.
const SIDE_ENDS = [1, 2, 2, 0, 0, 1]

export function buildSurfaceVoronoi(positions: Float32Array, indices: Uint32Array, fans: boolean): CellDiagram {
  const writer = createDiagramWriter()
  const squaredDistance = (a: number, b: number) =>
    (positions[a * 3] - positions[b * 3]) ** 2 +
    (positions[a * 3 + 1] - positions[b * 3 + 1]) ** 2 +
    (positions[a * 3 + 2] - positions[b * 3 + 2]) ** 2
  // No vertex farther from a face's first corner than twice its longest edge can be the nearest to any of it.
  const reachOf = (a: number, b: number, c: number) => 2 * Math.sqrt(Math.max(squaredDistance(a, b), squaredDistance(b, c), squaredDistance(c, a)))
  let total = 0
  for (let i = 0; i < indices.length; i += 3) total += reachOf(indices[i], indices[i + 1], indices[i + 2])
  const visitNear = makeSiteGrid(positions, total / (indices.length / 3) || 1)

  // The vertices that may own part of the face at hand, as their squared distances to its three corners and which vertex
  // each is. The difference of two vertices' squared distances changes evenly across the face, so the border between them
  // is a straight line.
  const near: number[] = [], order: number[] = []
  let a = 0, b = 0, c = 0, reach = 0
  // The squared distances between the corners: a corner nearer to all three corners than a vertex leaves it nothing.
  let ab = 0, bc = 0, ca = 0
  const consider = (v: number) => {
    const da = squaredDistance(v, a)
    if (da > reach * reach + 1e-12) return
    const db = squaredDistance(v, b), dc = squaredDistance(v, c)
    if ((0 < da && ab < db && ca < dc) || (ab < da && 0 < db && bc < dc) || (ca < da && bc < db && 0 < dc)) return
    near.push(da, db, dc, v)
  }

  // The part of the face nearest one vertex: its corners as weights of a, b and c, and for the side from each corner to
  // the next, the rank in `order` of the vertex across it, or -1 for a side of the face.
  let wa: number[] = [], wb: number[] = [], wc: number[] = [], across: number[] = []
  let nextA: number[] = [], nextB: number[] = [], nextC: number[] = [], nextAcross: number[] = []
  const cut = (da: number, db: number, dc: number, other: number) => {
    let cuts = false
    for (let k = 0; k < wa.length && !cuts; k++) cuts = da * wa[k] + db * wb[k] + dc * wc[k] > 0
    if (!cuts) return
    nextA.length = nextB.length = nextC.length = nextAcross.length = 0
    for (let k = 0; k < wa.length; k++) {
      const m = k + 1 === wa.length ? 0 : k + 1
      const here = da * wa[k] + db * wb[k] + dc * wc[k], there = da * wa[m] + db * wb[m] + dc * wc[m]
      if (here <= 0) { nextA.push(wa[k]); nextB.push(wb[k]); nextC.push(wc[k]); nextAcross.push(here === 0 && there > 0 ? other : across[k]) }
      if ((here < 0 && there > 0) || (here > 0 && there < 0)) {
        const t = here / (here - there)
        nextA.push(wa[k] + (wa[m] - wa[k]) * t); nextB.push(wb[k] + (wb[m] - wb[k]) * t); nextC.push(wc[k] + (wc[m] - wc[k]) * t)
        nextAcross.push(here < 0 ? other : across[k])
      }
    }
    let swap = wa; wa = nextA; nextA = swap
    swap = wb; wb = nextB; nextB = swap
    swap = wc; wc = nextC; nextC = swap
    swap = across; across = nextAcross; nextAcross = swap
  }
  const flat = (weights: number[]) => { for (const w of weights) if (Math.abs(w) >= 1e-8) return false; return true }
  const onSide = (weights: number[], k: number, m: number) => Math.abs(weights[k]) < 1e-8 && Math.abs(weights[m]) < 1e-8
  // Where a vertex that isn't at either end of a face's side is the nearest to part of it, from the end with the lower
  // number. If the face across the side has another vertex there, the two cells meet along the side itself, as across the
  // long diagonal of a flat face from a CAD file, and no line inside either face shows it.
  type Stretch = { face: number; from: number; to: number; site: number; shared: boolean }
  const stretches = new Map<number, Stretch[]>(), vertices = positions.length / 3
  // side: the corner of the face at hand across from the side; k and m: the corners of the vertex's part it runs between.
  const keep = (face: number, side: number, k: number, m: number, site: number) => {
    const [start, end, along] = [[b, c, wc], [c, a, wa], [a, b, wb]][side] as [number, number, number[]]
    const [low, high] = [Math.min(along[k], along[m]), Math.max(along[k], along[m])]
    const key = Math.min(start, end) * vertices + Math.max(start, end), list = stretches.get(key)
    const stretch = { face, from: start < end ? low : 1 - high, to: start < end ? high : 1 - low, site, shared: false }
    if (list) list.push(stretch); else stretches.set(key, [stretch])
  }
  const made: number[] = []
  const pointAt = (k: number) => made[k] < 0 ? made[k] = writer.point(a, b, c, wb[k], wc[k]) : made[k]

  for (let i = 0; i < indices.length; i += 3) {
    a = indices[i]; b = indices[i + 1]; c = indices[i + 2]
    ab = squaredDistance(a, b); bc = squaredDistance(b, c); ca = squaredDistance(c, a)
    reach = reachOf(a, b, c)
    near.length = order.length = 0
    visitNear(positions[a * 3], positions[a * 3 + 1], positions[a * 3 + 2], reach + 1e-6, consider)
    // Nearest the middle of the face first: they take a vertex with no part of the face out of the running at once.
    // A long thin face can have hundreds of others within reach.
    for (let k = 0; k < near.length; k += 4) order.push(k)
    order.sort((p, q) => near[p] + near[p + 1] + near[p + 2] - near[q] - near[q + 1] - near[q + 2])
    for (let rank = 0; rank < order.length; rank++) {
      const site = order[rank]
      wa = [1, 0, 0]; wb = [0, 1, 0]; wc = [0, 0, 1]; across = [-1, -1, -1]
      for (let k = 0; k < order.length && wa.length; k++) {
        if (k === rank) continue
        const other = order[k]
        const da = near[site] - near[other], db = near[site + 1] - near[other + 1], dc = near[site + 2] - near[other + 2]
        if (da <= 0 && db <= 0 && dc <= 0) continue
        if (da > 0 && db > 0 && dc > 0) { wa.length = 0; break }
        cut(da, db, dc, k)
      }
      const count = wa.length
      // Rounding can leave a part with no width along a side of the face: it has nothing to draw, and the side isn't its.
      if (count < 3 || flat(wa) || flat(wb) || flat(wc)) continue
      made.length = 0
      for (let k = 0; k < count; k++) made.push(-1)
      let centerB = 0, centerC = 0
      for (let k = 0; k < count; k++) { centerB += wb[k] / count; centerC += wc[k] / count }
      const center = fans ? writer.point(a, b, c, centerB, centerC) : -1
      for (let k = 0; k < count; k++) {
        const m = k + 1 === count ? 0 : k + 1
        const side = onSide(wa, k, m) ? 0 : onSide(wb, k, m) ? 1 : onSide(wc, k, m) ? 2 : -1
        // The vertex across a border has it too, so only the first of the two draws it.
        if (side < 0) { if (across[k] > rank) writer.line('borders', pointAt(k), pointAt(m)) }
        // Along a side of the face, the nearest vertex is almost always one of the side's own ends, at no distance from it.
        else if (near[site + SIDE_ENDS[side * 2]] && near[site + SIDE_ENDS[side * 2 + 1]]) keep(i, side, k, m, near[site + 3])
        else if (fans) writer.line('spokes', pointAt(k), pointAt(m))
        if (fans) writer.line('spokes', pointAt(k), center)
      }
    }
  }
  for (const [key, list] of stretches) {
    const end = key % vertices
    // A place along the side, as a point of one of its faces.
    const place = (face: number, t: number) => {
      const [first, second, third] = indices.subarray(face, face + 3), share = (v: number) => v === end ? t : v * vertices + end === key ? 1 - t : 0
      return writer.point(first, second, third, share(second), share(third))
    }
    const draw = (kind: 'borders' | 'spokes', face: number, from: number, to: number) => writer.line(kind, place(face, from), place(face, to))
    list.sort((p, q) => p.from - q.from)
    list.forEach((p, k) => {
      for (let m = k + 1; m < list.length && list[m].from < p.to - 1e-7; m++) {
        const q = list[m]
        // One cell on both sides is no border, nor are two vertices in one place, which have a cell between them.
        if (!squaredDistance(p.site, q.site)) continue
        p.shared = q.shared = true
        draw('borders', p.face, q.from, Math.min(p.to, q.to))
      }
      if (fans && !p.shared) draw('spokes', p.face, p.from, p.to)
    })
  }
  return writer.finish()
}
