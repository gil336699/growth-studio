// Checks and fixes for closed meshes, used when a closed STL is uploaded (lib/upload) and by the tests.
import { pieceTests } from './thicken'

// Edges that aren't used exactly once in each direction: 0 for a closed, consistently turned mesh.
export function edgeProblems(indices: ArrayLike<number>) {
  const directed = new Map<number, number>()
  let n = 0
  for (let i = 0; i < indices.length; i++) n = Math.max(n, indices[i] + 1)
  for (let f = 0; f < indices.length; f += 3) for (let j = 0; j < 3; j++) {
    const a = indices[f + j], b = indices[f + (j + 1) % 3]
    directed.set(a * n + b, (directed.get(a * n + b) ?? 0) + 1)
  }
  let problems = 0
  for (const [key, count] of directed) {
    const a = Math.floor(key / n), b = key % n
    if (count !== 1 || directed.get(b * n + a) !== 1) problems++
  }
  return problems
}

// Volume enclosed by a closed mesh: positive when its triangles face outward.
export function signedVolume(P: ArrayLike<number>, I: ArrayLike<number>) {
  let volume = 0
  for (let f = 0; f < I.length; f += 3) {
    const a = I[f] * 3, b = I[f + 1] * 3, c = I[f + 2] * 3
    volume += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c])
      + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6
  }
  return volume
}

// How a mesh's edges are shared: open edges have one face, and edges with more than two are where pieces meet along a line.
export function edgeUse(indices: ArrayLike<number>, vertices: number) {
  const faces = new Map<number, number[]>()
  for (let f = 0; f < indices.length / 3; f++) for (let k = 0; k < 3; k++) {
    const a = indices[f * 3 + k], b = indices[f * 3 + (k + 1) % 3], key = a < b ? a * vertices + b : b * vertices + a
    const list = faces.get(key)
    if (list) list.push(f); else faces.set(key, [f])
  }
  let open = 0, crowded = 0
  for (const list of faces.values()) { if (list.length === 1) open++; else if (list.length > 2) crowded++ }
  return { faces, open, crowded }
}

// Splits a closed mesh where bodies exported together touch along an edge, so that more than two faces share it: the
// pieces its other edges join each become a body with its own copies of the points they share. Returns null when a
// piece isn't closed: where the shared edges close into a loop, as around a face whose outline both bodies' meshes have
// in common, the loop cuts that face off from its body.
export function splitTouching(positions: ArrayLike<number>, indices: ArrayLike<number>): { positions: Float32Array<ArrayBuffer>; indices: Uint32Array<ArrayBuffer>; pieces: number } | null {
  const F = indices.length / 3, n = positions.length / 3
  const { faces } = edgeUse(indices, n)
  const parent = Int32Array.from({ length: F }, (_, i) => i)
  const find = (a: number) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a] } return a }
  for (const list of faces.values()) if (list.length === 2) { const a = find(list[0]), b = find(list[1]); if (a !== b) parent[a] = b }
  const piece = Int32Array.from({ length: F }, (_, f) => find(f))
  // Every piece must use each of its edges exactly twice, a shared edge included.
  for (const list of faces.values()) {
    if (list.length === 2) continue
    if (list.length === 1) return null
    const uses = new Map<number, number>()
    for (const f of list) uses.set(piece[f], (uses.get(piece[f]) ?? 0) + 1)
    for (const count of uses.values()) if (count !== 2) return null
  }
  const ids = new Map<number, number>(), out: number[] = [], P: number[] = []
  for (let f = 0; f < F; f++) for (let k = 0; k < 3; k++) {
    const v = indices[f * 3 + k], key = piece[f] * n + v
    let id = ids.get(key)
    if (id === undefined) { id = P.length / 3; ids.set(key, id); P.push(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]) }
    out.push(id)
  }
  return { positions: Float32Array.from(P), indices: Uint32Array.from(out), pieces: new Set(piece).size }
}

// Turns an open mesh's faces so the two faces on each edge run it opposite ways, as orientClosed does for a closed one:
// CAD exports sometimes turn a few faces the wrong way, which breaks the loops the Edges tool finds and the wall a
// sheet prints with. Each piece keeps the way most of its area faces, so a sheet whose faces agree is left as it is, and
// so is a one-sided surface, whose faces can't agree. Faces meet across an edge only where it has exactly two.
export function orientOpen(positions: ArrayLike<number>, indices: ArrayLike<number>): Uint32Array<ArrayBuffer> {
  const I = Uint32Array.from(indices), faceCount = I.length / 3, n = positions.length / 3
  const { faces } = edgeUse(I, n)
  // turn[f]: 0 not reached yet, 1 kept as it is, -1 to be turned over.
  const turn = new Int8Array(faceCount)
  // Whether face f, as it will be turned, runs from a to b (1) or from b to a (-1).
  const runs = (f: number, a: number, b: number) => {
    for (let k = 0; k < 3; k++) if (I[f * 3 + k] === a && I[f * 3 + (k + 1) % 3] === b) return turn[f]
    return -turn[f]
  }
  for (let start = 0; start < faceCount; start++) {
    if (turn[start]) continue
    turn[start] = 1
    const piece = [start], queue = [start]
    while (queue.length) {
      const f = queue.pop()!
      for (let k = 0; k < 3; k++) {
        const a = I[f * 3 + k], b = I[f * 3 + (k + 1) % 3], list = faces.get(a < b ? a * n + b : b * n + a)!
        if (list.length !== 2) continue
        const g = list[0] === f ? list[1] : list[0], wanted = -runs(f, a, b)
        if (g === f) continue
        if (!turn[g]) {
          turn[g] = 1
          if (runs(g, a, b) !== wanted) turn[g] = -1
          piece.push(g); queue.push(g)
        } else if (runs(g, a, b) !== wanted) return Uint32Array.from(indices)
      }
    }
    // Turn whichever faces of the piece have less area.
    let kept = 0, turned = 0
    for (const f of piece) { const area = Math.hypot(...faceNormal(positions, I, f)); if (turn[f] > 0) kept += area; else turned += area }
    if (turned > kept) for (const f of piece) turn[f] = -turn[f]
  }
  for (let f = 0; f < faceCount; f++) if (turn[f] < 0) { const b = I[f * 3 + 1]; I[f * 3 + 1] = I[f * 3 + 2]; I[f * 3 + 2] = b }
  return I
}

// Turns a closed mesh's faces so every edge is run once each way, and each piece faces out of what it encloses. CAD
// exports sometimes turn a few faces the wrong way, which would make a solid that slicers read as inside out in places.
// Returns null when an edge isn't shared by exactly two faces, or when the faces can't agree (a one-sided surface).
//
// A sealed hollow's wall is a piece too, and faces into the hollow: turned outward, the hollow would print filled. The file's
// word counts first: a piece that faces the other way from the solid is a hollow if what lies around it is solid, in one
// body or in several that overlap. Any other piece is a body, unless a single body closes it in on every side. Then it is
// a hollow that the file has facing outward, if it doesn't touch or overlap a piece that shows it to be a body:
//   - In a file that has hollows, that's any piece that doesn't mostly lie in it. A post into a hollow's walls and a second
//     hollow that opens into it can look alike, so there the file's word counts.
//   - In a file that has none, it's the body around it, or a hollow that it mostly lies in. Some programs turn every piece
//     outward, a hollow's wall too, so there the file's word says nothing.
// So a file whose pieces face the right way comes out as it was, unless a solid lies wholly in another, or over a tenth of
// a hollow's wall comes out through the outside.
export function orientClosed(positions: ArrayLike<number>, indices: ArrayLike<number>): Uint32Array<ArrayBuffer> | null {
  const I = Uint32Array.from(indices), faceCount = I.length / 3, n = positions.length / 3
  const { faces, open, crowded } = edgeUse(I, n)
  if (open || crowded) return null
  // turn[f]: 0 not reached yet, 1 kept as it is, -1 to be turned over.
  const turn = new Int8Array(faceCount)
  // Whether face f, as it will be turned, runs from a to b (1) or from b to a (-1).
  const runs = (f: number, a: number, b: number) => {
    for (let k = 0; k < 3; k++) if (I[f * 3 + k] === a && I[f * 3 + (k + 1) % 3] === b) return turn[f]
    return -turn[f]
  }
  const pieces: number[][] = []
  for (let start = 0; start < faceCount; start++) {
    if (turn[start]) continue
    turn[start] = 1
    const piece = [start], queue = [start]
    while (queue.length) {
      const f = queue.pop()!
      for (let k = 0; k < 3; k++) {
        const a = I[f * 3 + k], b = I[f * 3 + (k + 1) % 3], key = a < b ? a * n + b : b * n + a
        for (const g of faces.get(key)!) {
          if (g === f) continue
          const wanted = -runs(f, a, b)
          if (!turn[g]) {
            turn[g] = 1
            if (runs(g, a, b) !== wanted) turn[g] = -1
            piece.push(g); queue.push(g)
          } else if (runs(g, a, b) !== wanted) return null
        }
      }
    }
    pieces.push(piece)
  }
  for (let f = 0; f < faceCount; f++) if (turn[f] < 0) { const b = I[f * 3 + 1]; I[f * 3 + 1] = I[f * 3 + 2]; I[f * 3 + 2] = b }
  const parts = pieces.map(piece => {
    const part = new Uint32Array(piece.length * 3)
    piece.forEach((f, i) => part.set(I.subarray(f * 3, f * 3 + 3), i * 3))
    return part
  })
  const volumes = parts.map(part => signedVolume(positions, part)), boxes = parts.map(part => boxOf(positions, part))
  const whole = boxOf(positions, I), gap = TOUCHING * Math.max(...[0, 1, 2].map(a => whole.high[a] - whole.low[a]))
  const near = boxesNear(boxes, gap), { meet, around: times } = pieceTests(positions, parts, gap)
  const inside = (piece: number, [x, y, z]: Point) => {
    const { low, high } = boxes[piece]
    return low[0] < x && x < high[0] && low[1] < y && y < high[1] && low[2] < z && z < high[2] && times(piece, x, y, z) * volumes[piece] > 0
  }
  // Points spread over a piece, just outside it. Touching isn't lying in: where a piece lies flat against another's side
  // from within, those points are outside both.
  const made = parts.map((): Point[] | null => null)
  const pointsOf = (piece: number) => made[piece] ??= pointsBefore(positions, parts[piece], volumes[piece] < 0 ? -gap : gap)
  // Whether at least this share of a piece's area passes a test, given up as soon as the answer is certain.
  const share = (piece: number, least: number, test: (point: Point) => boolean) => {
    const points = pointsOf(piece), needed = Math.ceil(least * points.length - 1e-9)
    let left = points.length, passed = 0
    for (const point of points) {
      if (test(point)) passed++
      if (passed >= needed) return true
      if (passed + --left < needed) return false
    }
    return false
  }
  const mostlyIn = (piece: number, other: number) => share(piece, 0.51, point => inside(other, point))
  // Whether one piece closes another in on every side. A tenth may stick out: a hollow whose thin wall crosses the outside
  // in places, as in a coarse mesh, is still a hollow.
  const closes = (other: number, piece: number) => share(piece, 0.9, point => inside(other, point))
  // Which way each piece faces in the file, 1 outward: the side most of its area is on there. The volumes with these signs
  // add up to what is solid, or to less than nothing in a file turned inside out as a whole.
  const inFile = pieces.map((piece, i) => {
    let kept = 0
    for (const f of piece) kept += turn[f] * Math.hypot(...faceNormal(positions, I, f))
    return kept >= 0 === volumes[i] >= 0 ? 1 : -1
  })
  const room = volumes.map(Math.abs), out = inFile.reduce((sum, way, i) => sum + way * room[i], 0) >= 0 ? 1 : -1
  // The innermost piece that closes each one in by itself, or -1. Where a hollow runs through several bodies, what is in
  // it can lie in one of those too: the hollow counts then, being cut out of them.
  const around = pieces.map((_, i) => {
    const larger = near[i].filter(j => room[j] > room[i]).sort((a, b) => room[a] - room[b]), hollows = larger.filter(j => inFile[j] !== out)
    return larger.find(j => closes(j, i) && (inFile[j] !== out || hollows.every(hollow => mostlyIn(j, hollow) || !closes(hollow, i)))) ?? -1
  })
  const facesOther = (i: number) => around[i] >= 0 && inFile[i] !== inFile[around[i]]
  // Hollows that run through several bodies, none of which closes them in alone.
  const throughBodies = pieces.map((_, i) => inFile[i] !== out && !(around[i] >= 0 && inFile[around[i]] === out)
    && share(i, 0.9, point => near[i].some(j => inFile[j] === out && inside(j, point) && (around[i] < 0 || mostlyIn(j, around[i])))))
  const hollowsTold = pieces.some((_, i) => throughBodies[i] || facesOther(i))
  // From the largest in, so that whatever closes a piece in has been told before it. side: 1 a body, -1 a hollow, 0 not told
  // yet.
  const side = new Int8Array(pieces.length)
  for (const i of pieces.map((_, k) => k).sort((a, b) => room[b] - room[a])) {
    const showsBody = (j: number) => hollowsTold ? !mostlyIn(j, i) : j === around[i] || side[j] < 0 && mostlyIn(i, j)
    const hollow = throughBodies[i] || around[i] >= 0 && side[around[i]] > 0 && (facesOther(i) || !near[i].some(j => showsBody(j) && meet(i, j)))
    side[i] = hollow ? -1 : 1
    if ((volumes[i] < 0) !== hollow) for (const f of pieces[i]) { const b = I[f * 3 + 1]; I[f * 3 + 1] = I[f * 3 + 2]; I[f * 3 + 2] = b }
  }
  return I
}

// Pieces this near each other touch, as a share of the model's size: a face that lies flat on another at an angle ends up
// a rounding error away from it. On a 100 mm model it's a thousandth of a millimeter.
const TOUCHING = 1e-5

type Point = [number, number, number]
// Fifty points spread evenly over some faces' area, each this far in front of its face.
function pointsBefore(P: ArrayLike<number>, I: ArrayLike<number>, far: number) {
  const areas = Array.from({ length: I.length / 3 }, (_, f) => Math.hypot(...faceNormal(P, I, f)))
  const every = areas.reduce((sum, area) => sum + area, 0) / 50, points: Point[] = []
  let passed = 0
  areas.forEach((area, f) => {
    passed += area
    while (points.length < 50 && (points.length + 0.5) * every < passed) {
      // Where on the face: a sequence that keeps filling the largest gap, folded over the diagonal into the triangle.
      let u = points.length * 0.7548776662 % 1, v = points.length * 0.5698402910 % 1
      if (u + v > 1) { u = 1 - u; v = 1 - v }
      const [a, b, c] = [I[f * 3] * 3, I[f * 3 + 1] * 3, I[f * 3 + 2] * 3], normal = faceNormal(P, I, f)
      const at = (k: number) => P[a + k] + u * (P[b + k] - P[a + k]) + v * (P[c + k] - P[a + k]) + normal[k] / area * far
      points.push([at(0), at(1), at(2)])
    }
  })
  return points
}

type Box = { low: number[]; high: number[] }
// For each box, the others that come within the gap of it. The boxes are gone through from left to right, keeping those
// that still reach the one at hand.
function boxesNear(boxes: Box[], gap: number) {
  const near = boxes.map((): number[] => [])
  let open: number[] = []
  for (const i of boxes.map((_, k) => k).sort((a, b) => boxes[a].low[0] - boxes[b].low[0])) {
    const { low, high } = boxes[i]
    open = open.filter(j => boxes[j].high[0] + gap >= low[0])
    for (const j of open) {
      const other = boxes[j]
      if (other.low[1] - gap <= high[1] && low[1] - gap <= other.high[1] && other.low[2] - gap <= high[2] && low[2] - gap <= other.high[2]) { near[i].push(j); near[j].push(i) }
    }
    open.push(i)
  }
  return near
}

// The box around some faces.
function boxOf(P: ArrayLike<number>, I: ArrayLike<number>): Box {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < I.length; i++) for (let a = 0; a < 3; a++) { const x = P[I[i] * 3 + a]; if (x < low[a]) low[a] = x; if (x > high[a]) high[a] = x }
  return { low, high }
}

// A face's normal, as long as twice its area.
function faceNormal(P: ArrayLike<number>, I: ArrayLike<number>, f: number): [number, number, number] {
  const a = I[f * 3] * 3, b = I[f * 3 + 1] * 3, c = I[f * 3 + 2] * 3
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2]
  return [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx]
}
