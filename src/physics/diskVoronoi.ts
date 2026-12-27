// The disk's Voronoi cells. Each vertex's cell is cut from the disk's flat uv layout. Then its borders, and for Cell
// fans the spokes from its corners to the vertex, are traced across the mesh: they get a point wherever they cross a
// mesh edge, so they bend with the sheet.
//
// 0.20.0 cut each cell against every other vertex, and searched every edge and face for each point. Its time grew with
// the square of the vertex count, to 10 s at 4,000 vertices, on the page's thread at every new topology: with No limit
// the page froze. Here a cell is cut only by the vertices near enough to reach it, and grids of the edges and faces
// give each point only the ones around it. The lines come out the same (see the tests), except that a border between
// two cells is drawn once instead of twice.
import { createDiagramWriter, type CellDiagram } from './cellDiagram'

// Items in square cells over the unit square, for searches that need only what lies near a point or a segment: each
// item is listed, in item order, in every cell its box (least x, least y, greatest x, greatest y) touches.
function makeGrid(size: number, count: number, box: (item: number, out: Float64Array) => void) {
  const cellOf = (value: number) => Math.min(size - 1, Math.max(0, Math.floor(value * size)))
  const boxes = new Int32Array(count * 4), corners = new Float64Array(4)
  const start = new Int32Array(size * size + 1)
  for (let i = 0, o = 0; i < count; i++, o += 4) {
    box(i, corners)
    for (let k = 0; k < 4; k++) boxes[o + k] = cellOf(corners[k])
    for (let y = boxes[o + 1]; y <= boxes[o + 3]; y++) for (let x = boxes[o]; x <= boxes[o + 2]; x++) start[y * size + x + 1]++
  }
  for (let k = 0; k < size * size; k++) start[k + 1] += start[k]
  const items = new Int32Array(start[size * size]), fill = start.slice(0, size * size)
  for (let i = 0, o = 0; i < count; i++, o += 4)
    for (let y = boxes[o + 1]; y <= boxes[o + 3]; y++) for (let x = boxes[o]; x <= boxes[o + 2]; x++) items[fill[y * size + x]++] = i
  return { size, start, items, cellOf }
}

// A line that passes this close to the end of a mesh edge gets a point there. A vertex put in the middle of the rim's side
// lies up to about 6e-8 off it once uv is rounded to 32 bits, and a line along the rim that missed it would cut straight
// across the ruffle there.
const CLOSE_BY = 1e-6

export function buildDiskVoronoi(uv: Float32Array, indices: Uint32Array, fans: boolean): CellDiagram {
  const siteCount = uv.length / 2, faceCount = indices.length / 3
  const writer = createDiagramWriter()
  const sx = new Float64Array(siteCount), sy = new Float64Array(siteCount)
  for (let i = 0; i < siteCount; i++) { sx[i] = uv[2 * i]; sy[i] = uv[2 * i + 1] }

  // The disk's rim: the polygon of its vertices, in order around the centre. No cell reaches outside it.
  const rim: number[] = []
  for (let i = 0; i < siteCount; i++) if (Math.hypot(sx[i] - 0.5, sy[i] - 0.5) > 0.49999) rim.push(i)
  rim.sort((a, b) => Math.atan2(sy[a] - 0.5, sx[a] - 0.5) - Math.atan2(sy[b] - 0.5, sx[b] - 0.5))
  if (!rim.length) return writer.finish()
  // How far the rim polygon reaches in every direction from the centre: the rim can't cut a cell that stays within it.
  let within = rim.length < 3 ? -Infinity : Infinity
  for (let k = 0; rim.length >= 3 && k < rim.length; k++) {
    const a = rim[k], b = rim[(k + 1) % rim.length]
    const ex = sx[b] - sx[a], ey = sy[b] - sy[a], length2 = ex * ex + ey * ey
    const t = length2 > 0 ? Math.min(1, Math.max(0, ((0.5 - sx[a]) * ex + (0.5 - sy[a]) * ey) / length2)) : 0
    within = Math.min(within, Math.hypot(sx[a] + t * ex - 0.5, sy[a] + t * ey - 0.5))
  }

  // Mesh edges, each once, the way round the last face listing it has it, as the old search kept them.
  const edgeIds = new Map<number, number>()
  const edgeFrom: number[] = [], edgeTo: number[] = []
  for (let offset = 0; offset < indices.length; offset += 3) {
    for (let corner = 0; corner < 3; corner++) {
      const a = indices[offset + corner], b = indices[offset + (corner + 1) % 3]
      const key = Math.min(a, b) * siteCount + Math.max(a, b)
      const id = edgeIds.get(key)
      if (id === undefined) { edgeIds.set(key, edgeFrom.length); edgeFrom.push(a); edgeTo.push(b) }
      else { edgeFrom[id] = a; edgeTo[id] = b }
    }
  }
  const edgeCount = edgeFrom.length
  // The vertices each vertex shares an edge with: neighbors[neighborStart[i]] up to neighborStart[i + 1].
  const neighborStart = new Int32Array(siteCount + 1), neighbors = new Int32Array(edgeCount * 2)
  for (let e = 0; e < edgeCount; e++) { neighborStart[edgeFrom[e] + 1]++; neighborStart[edgeTo[e] + 1]++ }
  for (let i = 0; i < siteCount; i++) neighborStart[i + 1] += neighborStart[i]
  const fill = neighborStart.slice(0, siteCount)
  for (let e = 0; e < edgeCount; e++) { neighbors[fill[edgeFrom[e]]++] = edgeTo[e]; neighbors[fill[edgeTo[e]]++] = edgeFrom[e] }

  // The grids. Edge and face boxes are widened far beyond any rounding of the tests below, so a search of the cells
  // around a segment or a point meets every edge or face the tests could pass.
  const gridSize = Math.max(1, Math.ceil(Math.sqrt(siteCount * 2)))
  const siteGrid = makeGrid(gridSize, siteCount, (i, out) => { out[0] = out[2] = sx[i]; out[1] = out[3] = sy[i] })
  const edgeGrid = makeGrid(gridSize, edgeCount, (e, out) => {
    const a = edgeFrom[e], b = edgeTo[e], margin = 1e-4 * Math.hypot(sx[b] - sx[a], sy[b] - sy[a]) + 2 * CLOSE_BY
    out[0] = Math.min(sx[a], sx[b]) - margin; out[1] = Math.min(sy[a], sy[b]) - margin
    out[2] = Math.max(sx[a], sx[b]) + margin; out[3] = Math.max(sy[a], sy[b]) + margin
  })
  const faceGrid = makeGrid(gridSize, faceCount, (f, out) => {
    const a = indices[f * 3], b = indices[f * 3 + 1], c = indices[f * 3 + 2]
    const lowX = Math.min(sx[a], sx[b], sx[c]), lowY = Math.min(sy[a], sy[b], sy[c])
    const highX = Math.max(sx[a], sx[b], sx[c]), highY = Math.max(sy[a], sy[b], sy[c])
    const margin = 1e-3 * Math.max(highX - lowX, highY - lowY) + 1e-6
    out[0] = lowX - margin; out[1] = lowY - margin; out[2] = highX + margin; out[3] = highY + margin
  })

  // The face a point of the disk lies in, by its weights: the first face, in face order, it lies in to within 1e-7, or
  // else the one it lies least outside. A point on the rim can lie a hair outside the mesh, because uv is rounded to 32
  // bits. A face that nearly holds it does so in its widened box, so the grid's list for its cell settles it; every face
  // is searched only if none there comes close. 0.20.0 refused a point more than 1e-5 of a face outside. The smaller the
  // faces, the larger a share of them the same rounding is, so near 5,000 vertices it threw, and the page went blank.
  const CLOSE = 0.01
  let best = -1, bestError = Infinity, bestU = 0, bestV = 0
  const tryFace = (f: number, x: number, y: number) => {
    const a = indices[f * 3], b = indices[f * 3 + 1], c = indices[f * 3 + 2]
    const ax = sx[a], ay = sy[a], bx = sx[b], by = sy[b], cx = sx[c], cy = sy[c]
    const determinant = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
    const u = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / determinant
    const v = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / determinant
    const error = Math.max(0, -u, -v, u + v - 1)
    if (error < bestError) { best = f; bestError = error; bestU = u; bestV = v }
    return error < 1e-7
  }
  // The diagram's point at (x, y), or -1 if the mesh has no face to hold it.
  const bind = (x: number, y: number) => {
    best = -1; bestError = Infinity
    const cell = faceGrid.cellOf(y) * faceGrid.size + faceGrid.cellOf(x)
    let held = false
    for (let k = faceGrid.start[cell]; k < faceGrid.start[cell + 1] && !held; k++) held = tryFace(faceGrid.items[k], x, y)
    if (bestError > CLOSE) for (let f = 0; f < faceCount && !held; f++) held = tryFace(f, x, y)
    return best < 0 ? -1 : writer.point(indices[best * 3], indices[best * 3 + 1], indices[best * 3 + 2], bestU, bestV)
  }

  // Draws the line from (ax, ay) to (bx, by), with a point at each end and wherever it crosses a mesh edge.
  let cuts = new Float64Array(64)
  const seen = new Int32Array(edgeCount)
  let stamp = 0
  const trace = (kind: 'borders' | 'spokes', ax: number, ay: number, bx: number, by: number) => {
    const dx = bx - ax, dy = by - ay, margin = 1e-4 * Math.hypot(dx, dy) + 1e-9
    let count = 0
    cuts[count++] = 0; cuts[count++] = 1
    stamp++
    const x0 = edgeGrid.cellOf(Math.min(ax, bx) - margin), x1 = edgeGrid.cellOf(Math.max(ax, bx) + margin)
    const y0 = edgeGrid.cellOf(Math.min(ay, by) - margin), y1 = edgeGrid.cellOf(Math.max(ay, by) + margin)
    for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
      const cell = gy * edgeGrid.size + gx
      for (let k = edgeGrid.start[cell]; k < edgeGrid.start[cell + 1]; k++) {
        const e = edgeGrid.items[k]
        if (seen[e] === stamp) continue
        seen[e] = stamp
        const u = edgeFrom[e], v = edgeTo[e]
        const ex = sx[v] - sx[u], ey = sy[v] - sy[u]
        const determinant = dx * ey - dy * ex
        if (Math.abs(determinant) < 1e-12) continue
        const ox = sx[u] - ax, oy = sy[u] - ay
        const t = (ox * ey - oy * ex) / determinant
        if (!(t > 1e-7 && t < 1 - 1e-7)) continue
        const alongEdge = (ox * dy - oy * dx) / determinant, past = alongEdge < 0 ? -alongEdge : alongEdge - 1
        if (past > 0 && past * past * (ex * ex + ey * ey) > CLOSE_BY * CLOSE_BY) continue
        if (count === cuts.length) { const wide = new Float64Array(count * 2); wide.set(cuts); cuts = wide }
        cuts[count++] = t
      }
    }
    const sorted = cuts.subarray(0, count).sort()
    let last = -1
    for (let i = 0; i < count; i++) {
      if (i && !(sorted[i] - sorted[i - 1] > 1e-7)) continue
      const point = bind(ax + dx * sorted[i], ay + dy * sorted[i])
      if (last >= 0 && point >= 0) writer.line(kind, last, point)
      last = point
    }
  }

  // The cell being cut: its corners in order, and for the side from each corner to the next, the vertex across it, or
  // -1 for the rim or the square it starts from.
  let px: number[] = [], py: number[] = [], across: number[] = [], nextX: number[] = [], nextY: number[] = [], nextAcross: number[] = []
  // Cuts it down to what lies nearer vertex i than vertex j, and says whether that took anything away.
  const cut = (i: number, j: number) => {
    const nx = sx[j] - sx[i], ny = sy[j] - sy[i], limit = (sx[j] ** 2 + sy[j] ** 2 - sx[i] ** 2 - sy[i] ** 2) / 2
    const count = px.length
    let cuts = false
    for (let k = 0; k < count && !cuts; k++) cuts = !(px[k] * nx + py[k] * ny - limit <= 0)
    if (!cuts) return false
    nextX.length = nextY.length = nextAcross.length = 0
    for (let k = 0; k < count; k++) {
      const m = k + 1 === count ? 0 : k + 1
      const ax = px[k], ay = py[k], bx = px[m], by = py[m]
      const da = ax * nx + ay * ny - limit, db = bx * nx + by * ny - limit
      if (da <= 0) { nextX.push(ax); nextY.push(ay); nextAcross.push(across[k]) }
      if ((da <= 0) !== (db <= 0)) {
        const t = da / (da - db)
        nextX.push(ax + t * (bx - ax)); nextY.push(ay + t * (by - ay)); nextAcross.push(da <= 0 ? j : across[k])
      }
    }
    let swap = px; px = nextX; nextX = swap
    swap = py; py = nextY; nextY = swap
    swap = across; across = nextAcross; nextAcross = swap
    return true
  }
  // The square of the distance from vertex i to its cell's farthest corner.
  const reach2 = (i: number) => {
    let most = 0
    for (let k = 0; k < px.length; k++) most = Math.max(most, (px[k] - sx[i]) ** 2 + (py[k] - sy[i]) ** 2)
    return most
  }

  const cutter = new Int32Array(siteCount).fill(-1)
  for (let i = 0; i < siteCount; i++) {
    const x = sx[i], y = sy[i]
    // The vertices it shares an edge with come first: they leave little for others to cut. The cell starts as a square
    // around the disk, or where it could reach the rim, as the rim's polygon.
    const cutByNeighbors = () => {
      for (let k = neighborStart[i]; k < neighborStart[i + 1]; k++) { cutter[neighbors[k]] = i; cut(i, neighbors[k]) }
    }
    px = [-1, 2, 2, -1]; py = [-1, -1, 2, 2]; across = [-1, -1, -1, -1]
    cutByNeighbors()
    if (Math.hypot(x - 0.5, y - 0.5) + Math.sqrt(reach2(i)) * (1 + 1e-9) + 1e-9 >= within) {
      px = rim.map(r => sx[r]); py = rim.map(r => sy[r]); across = rim.map(() => -1)
      cutByNeighbors()
    }
    // Then the others around it. A vertex at least twice as far away as the cell's farthest corner can't cut it.
    let far2 = 4 * reach2(i) * (1 + 1e-9)
    const far = Math.sqrt(far2) + 1e-9
    const x0 = siteGrid.cellOf(x - far), x1 = siteGrid.cellOf(x + far), y0 = siteGrid.cellOf(y - far), y1 = siteGrid.cellOf(y + far)
    for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
      const cell = gy * gridSize + gx
      for (let k = siteGrid.start[cell]; k < siteGrid.start[cell + 1]; k++) {
        const j = siteGrid.items[k]
        if (j === i || cutter[j] === i || (sx[j] - x) ** 2 + (sy[j] - y) ** 2 > far2) continue
        if (cut(i, j)) far2 = 4 * reach2(i) * (1 + 1e-9)
      }
    }
    // The vertex across a side has the same side in its own cell, so only the first of the two draws it.
    for (let k = 0; k < px.length; k++) {
      const m = k + 1 === px.length ? 0 : k + 1
      if (across[k] < 0 || across[k] > i) trace('borders', px[k], py[k], px[m], py[m])
    }
    if (fans) for (let k = 0; k < px.length; k++) trace('spokes', px[k], py[k], x, y)
  }
  return writer.finish()
}
