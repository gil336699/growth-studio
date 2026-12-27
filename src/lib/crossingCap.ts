// The flat base of a shape that crosses itself, such as bodies exported together without being combined. Where the
// bottom is cut (lib/cutFlat), its outlines then cross each other, or themselves, and a triangulation can't follow lines
// that cross. Here the outlines are split where they meet, and each part of the floor gets as many caps as bodies cover
// it: one in most places, two where two bodies overlap. Every cap joins the walls it closes, so each body stays closed,
// and slicers merge them as they do elsewhere on such a shape.
import triangulate from 'cdt2d'

export type Parts = { P: number[]; O: number[]; O2: number[]; out: number[] }
// An edge a wall has on the floor, run from a to b by the face at `face` in out, between two places on the floor.
type Run = { a: number; b: number; face: number; from: number; to: number }

// Give up past this many, before memory runs out: a bed crossed by this many outlines is no shape to print.
const MOST_RUNS = 3_000_000

// parts: the faces above the floor, with each vertex's place and source vertices, as cutFlat makes them. near: places
// closer than this are one. Returns new parts with the caps added, or null when the outlines don't close, as on a mesh
// with open edges. capArea counts each place on the floor once.
export function capCrossing(parts: Parts, floor: number, near: number): (Parts & { capArea: number }) | null {
  const P = parts.P.slice(), O = parts.O.slice(), O2 = parts.O2.slice(), out = parts.out.slice()

  // The places where outlines meet, x and z.
  const X: number[] = [], Z: number[] = [], source: number[] = [], cells = new Map<string, number[]>()
  const place = (x: number, z: number, vertex: number) => {
    const i = Math.floor(x / near), j = Math.floor(z / near)
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const p of cells.get(`${i + di},${j + dj}`) ?? []) {
      if (Math.hypot(X[p] - x, Z[p] - z) <= near) return p
    }
    const p = X.length, cell = cells.get(`${i},${j}`)
    X.push(x); Z.push(z); source.push(vertex)
    if (cell) cell.push(p); else cells.set(`${i},${j}`, [p])
    return p
  }
  // A vertex keeps the place it was given first: a later one could be near it too, and tear the outline there.
  const given = new Map<number, number>()
  const placeOf = (v: number) => { let p = given.get(v); if (p === undefined) given.set(v, p = place(P[v * 3], P[v * 3 + 2], v)); return p }

  // The outlines: the edges on the floor that no other wall runs back. A fold that only touches the floor leaves none.
  const open = new Map<string, Run[]>()
  for (let face = 0; face < out.length; face += 3) for (let k = 0; k < 3; k++) {
    const a = out[face + k], b = out[face + (k + 1) % 3]
    if (P[a * 3 + 1] !== floor || P[b * 3 + 1] !== floor) continue
    const back = open.get(`${b},${a}`)
    if (back?.length) { back.pop(); continue }
    const run = { a, b, face, from: placeOf(a), to: placeOf(b) }, same = open.get(`${a},${b}`)
    if (same) same.push(run); else open.set(`${a},${b}`, [run])
  }
  let runs = [...open.values()].flat()
  // Runs too short to have two ends close by joining them.
  const joined = runs.filter(run => run.from === run.to)
  runs = runs.filter(run => run.from !== run.to)

  // Cuts a run at places along it, and its wall with it, so the wall has a corner at each.
  const along = (run: Run, p: number) => ((X[p] - X[run.from]) * (X[run.to] - X[run.from]) + (Z[p] - Z[run.from]) * (Z[run.to] - Z[run.from]))
    / ((X[run.to] - X[run.from]) ** 2 + (Z[run.to] - Z[run.from]) ** 2)
  const cut = (run: Run, places: number[]) => {
    const pieces: Run[] = []
    let rest = run
    for (const p of [...new Set(places)].sort((a, b) => along(run, a) - along(run, b))) {
      const v = P.length / 3, top = [0, 1, 2].map(k => out[rest.face + k]).find(corner => corner !== rest.a && corner !== rest.b)!
      P.push(X[p], floor, Z[p]); O.push(O[rest.a]); O2.push(O2[rest.a])
      const face = out.length
      out.push(v, rest.b, top)
      out[rest.face] = rest.a; out[rest.face + 1] = v; out[rest.face + 2] = top
      pieces.push({ a: rest.a, b: v, face: rest.face, from: rest.from, to: p })
      rest = { a: v, b: rest.b, face, from: p, to: rest.to }
    }
    return [...pieces, rest]
  }
  // Until no run passes through a place or another run. A cut moves a run by up to `near`, which can make it meet others.
  // Only a place within half of that is on a run. Places are at least `near` apart, so both parts of a run cut there are
  // shorter than it was, and the cutting ends. At the full distance it doesn't: three places as far apart as that are
  // each on the run between the other two, and every round would cut them all again.
  let clean = false
  for (let round = 0; round < 40 && !clean; round++) {
    const byX = X.map((_, p) => p).sort((a, b) => X[a] - X[b])
    const cuts = runs.map(run => {
      const [x0, x1] = [Math.min(X[run.from], X[run.to]) - near, Math.max(X[run.from], X[run.to]) + near], length = Math.hypot(X[run.to] - X[run.from], Z[run.to] - Z[run.from])
      let i = 0
      for (let step = byX.length; step > 0;) { const half = step >> 1; if (X[byX[i + half]] < x0) { i += half + 1; step -= half + 1 } else step = half }
      const places: number[] = []
      for (; i < byX.length && X[byX[i]] <= x1; i++) {
        const p = byX[i]
        if (p === run.from || p === run.to) continue
        const off = ((X[run.to] - X[run.from]) * (Z[p] - Z[run.from]) - (Z[run.to] - Z[run.from]) * (X[p] - X[run.from])) / length, t = along(run, p)
        if (Math.abs(off) <= near / 2 && t > 0 && t < 1) places.push(p)
      }
      return places
    })
    if (!cuts.some(places => places.length)) {
      const low = (run: Run) => Math.min(X[run.from], X[run.to]), order = runs.map((_, i) => i).sort((a, b) => low(runs[a]) - low(runs[b]))
      const turn = (a: number, b: number, c: number) => (X[b] - X[a]) * (Z[c] - Z[a]) - (Z[b] - Z[a]) * (X[c] - X[a])
      for (let i = 0; i < order.length; i++) {
        const r = runs[order[i]], end = Math.max(X[r.from], X[r.to]), z0 = Math.min(Z[r.from], Z[r.to]), z1 = Math.max(Z[r.from], Z[r.to])
        for (let j = i + 1; j < order.length && low(runs[order[j]]) <= end; j++) {
          const s = runs[order[j]]
          if (Math.min(Z[s.from], Z[s.to]) > z1 || Math.max(Z[s.from], Z[s.to]) < z0) continue
          if (r.from === s.from || r.from === s.to || r.to === s.from || r.to === s.to) continue
          const a = turn(r.from, r.to, s.from), b = turn(r.from, r.to, s.to), c = turn(s.from, s.to, r.from), d = turn(s.from, s.to, r.to)
          if (!(a * b < 0 && c * d < 0)) continue
          const t = c / (c - d), p = place(X[r.from] + t * (X[r.to] - X[r.from]), Z[r.from] + t * (Z[r.to] - Z[r.from]), r.a)
          if (p !== r.from && p !== r.to) cuts[order[i]].push(p)
          if (p !== s.from && p !== s.to) cuts[order[j]].push(p)
        }
      }
    }
    clean = !cuts.some(places => places.length)
    if (!clean) runs = runs.flatMap((run, i) => cuts[i].length ? cut(run, cuts[i]) : [run])
    if (runs.length > MOST_RUNS) return null
  }
  if (!clean || !runs.length) return null

  // The floor in triangles that follow every run, all turned to face down, and which of them runs each edge each way. Left
  // as they come: on a flat base their shape doesn't show, and evening them out took most of the time where many cross.
  const used = [...new Set(runs.flatMap(run => [run.from, run.to]))], order = new Map(used.map((p, i) => [p, i]))
  const lines = [...new Set(runs.map(run => { const a = order.get(run.from)!, b = order.get(run.to)!; return a < b ? `${a},${b}` : `${b},${a}` }))].map(key => key.split(',').map(Number))
  const faces = triangulate(used.map(p => [X[p], Z[p]]), lines, { exterior: true, delaunay: false }).map(face => face.map(i => used[i]))
  const facing = ([a, b, c]: number[]) => (Z[b] - Z[a]) * (X[c] - X[a]) - (X[b] - X[a]) * (Z[c] - Z[a])
  let widest = 0
  for (const face of faces) if (Math.abs(facing(face)) > Math.abs(widest)) widest = facing(face)
  if (widest > 0) for (const face of faces) face.reverse()
  const N = X.length, side = new Map<number, number>(), walls = new Map<number, Run[]>()
  faces.forEach((face, f) => { for (let k = 0; k < 3; k++) side.set(face[k] * N + face[(k + 1) % 3], f) })
  for (const run of runs) { const key = run.from * N + run.to, list = walls.get(key); if (list) list.push(run); else walls.set(key, [run]) }

  // How many caps each triangle needs. Across an edge the number changes by the walls that stand on it: a wall from a to
  // b is closed by a cap on the side that runs from b to a. Below zero, the shape is inside out there: the caps face up.
  const extra = (a: number, b: number) => (walls.get(a * N + b)?.length ?? 0) - (walls.get(b * N + a)?.length ?? 0)
  const count = new Array<number | undefined>(faces.length).fill(undefined), queue: number[] = []
  faces.forEach((face, f) => {
    for (let k = 0; k < 3 && count[f] === undefined; k++) if (!side.has(face[(k + 1) % 3] * N + face[k])) { count[f] = extra(face[(k + 1) % 3], face[k]); queue.push(f) }
  })
  while (queue.length) {
    const f = queue.pop()!
    for (let k = 0; k < 3; k++) {
      const a = faces[f][k], b = faces[f][(k + 1) % 3], g = side.get(b * N + a)
      if (g !== undefined && count[g] === undefined) { count[g] = count[f]! + extra(a, b); queue.push(g) }
    }
  }
  const edges: [number, number, number, number][] = []
  for (const key of new Set([...side.keys(), ...walls.keys()])) {
    const a = Math.floor(key / N), b = key % N, f = side.get(key), g = side.get(b * N + a)
    if (a > b && (side.has(b * N + a) || walls.has(b * N + a))) continue
    if ((g === undefined ? 0 : count[g]!) - (f === undefined ? 0 : count[f]!) !== extra(a, b)) return null
    edges.push([a, b, f ?? -1, g ?? -1])
  }

  // Corners that are one vertex: those of a cap's neighboring triangles, and a cap's with the wall it closes.
  const layers: { up: boolean; level: number; at: Map<number, number> }[] = []
  let corners = P.length / 3
  for (const up of [false, true]) for (let level = 1; count.some(n => (up ? -n! : n!) >= level); level++) {
    const at = new Map<number, number>()
    count.forEach((n, f) => { if ((up ? -n! : n!) >= level) { at.set(f, corners); corners += 3 } })
    layers.push({ up, level, at })
  }
  const parent = Int32Array.from({ length: corners }, (_, i) => i)
  const find = (i: number) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i] } return i }
  // The lower number leads, so a wall's vertex stands for the cap's corners there.
  const join = (i: number, j: number) => { const a = find(i), b = find(j); if (a < b) parent[b] = a; else parent[a] = b }
  for (const run of joined) join(run.a, run.b)
  for (const [a, b, f, g] of edges) {
    // What runs from a to b here, and what runs back, by its vertices or corners at a and at b.
    const there = (walls.get(a * N + b) ?? []).map(run => [run.a, run.b]), back = (walls.get(b * N + a) ?? []).map(run => [run.b, run.a])
    const capThere: number[][] = [], capBack: number[][] = []
    for (const { up, at } of layers) for (const face of [f, g]) {
      if (at.has(face)) ((face === f) !== up ? capThere : capBack).push([a, b].map(p => at.get(face)! + faces[face].indexOf(p)))
    }
    // Each wall closes with a cap where there is one, so bodies that stand side by side stay apart. What is left closes
    // with its own kind: a cap goes on into the next triangle, and two walls with no body between them close each other.
    const close = (one: number[][], other: number[][]) => { while (one.length && other.length) { const s = one.pop()!, t = other.pop()!; join(s[0], t[0]); join(s[1], t[1]) } }
    close(there, capBack); close(back, capThere); close(capThere, capBack); close(there, back)
  }

  // The faces, by the vertices their corners became. A wall whose edge was too short to have two ends is gone.
  const vertices = P.length / 3, made = new Map<number, number>()
  const vertex = (corner: number, p: number) => {
    const lead = find(corner)
    if (lead < vertices) return lead
    let v = made.get(lead)
    if (v === undefined) { v = P.length / 3; made.set(lead, v); P.push(X[p], floor, Z[p]); O.push(O[source[p]]); O2.push(O2[source[p]]) }
    return v
  }
  const whole = layers.flatMap(({ up, at }) => [...at].flatMap(([f, first]) => { const face = faces[f].map((p, k) => vertex(first + k, p)); return up ? face.reverse() : face }))
  for (let face = 0; face < out.length; face += 3) {
    const [a, b, c] = [find(out[face]), find(out[face + 1]), find(out[face + 2])]
    if (a !== b && b !== c && c !== a) whole.push(a, b, c)
  }
  // Two edges can still end at the same two vertices: the straight line between two crossings, say, inside one cap and at
  // another's rim. All but one get a point of their own in the middle, caps' before walls', so each edge has two faces.
  const edge = (a: number, b: number) => a * 2 ** 26 + b, flat = new Set<number>()
  const sides = (face: number) => [0, 1, 2].map(k => [whole[face + k], whole[face + (k + 1) % 3]])
  const eachSide = (visit: (key: number, face: number) => void) => {
    for (let face = 0; face < whole.length; face += 3) for (let k = 0; k < 3; k++) {
      const a = whole[face + k], b = whole[face + (k + 1) % 3]
      if (P[a * 3 + 1] === floor || P[b * 3 + 1] === floor) visit(edge(a, b), face)
    }
  }
  const once = new Set<number>(), runsOf = new Map<number, number[]>()
  eachSide(key => { if (once.has(key)) runsOf.set(key, []); else once.add(key) })
  if (runsOf.size) eachSide((key, face) => runsOf.get(key)?.push(face))
  for (const [key, list] of runsOf) {
    const a = Math.floor(key / 2 ** 26), b = key % 2 ** 26, back = runsOf.get(edge(b, a))
    while (list.length > 1 && back && back.length > 1) {
      const [one, other] = [list[0], back[0]], [top, bottom] = [one, other].map(face => whole.slice(face, face + 3).find(v => v !== a && v !== b)!)
      if (top === bottom) {
        // One triangle, there and back: a flap with nothing in it. Without it no edge opens.
        for (const face of [one, other]) {
          flat.add(face)
          for (const [from, to] of sides(face)) { const runs = runsOf.get(edge(from, to)); if (runs) runs.splice(runs.indexOf(face), 1) }
        }
        continue
      }
      const middle = P.length / 3
      for (let axis = 0; axis < 3; axis++) P.push((P[a * 3 + axis] + P[b * 3 + axis]) / 2)
      O.push(O[a]); O2.push(O2[a])
      list.shift(); back.shift()
      for (const [face, from, to, tip] of [[one, a, b, top], [other, b, a, bottom]]) {
        const runs = runsOf.get(edge(to, tip))
        if (runs) runs[runs.indexOf(face)] = whole.length
        whole[face] = from; whole[face + 1] = middle; whole[face + 2] = tip
        whole.push(middle, to, tip)
      }
    }
  }
  const capArea = faces.reduce((area, face, f) => area + (count[f] ? Math.abs(facing(face)) / 2 : 0), 0)
  return { P, O, O2, out: whole.filter((_, i) => !flat.has(i - i % 3)), capArea }
}
