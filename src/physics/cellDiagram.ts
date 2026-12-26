// A Voronoi diagram drawn on a mesh, for the Voronoi and Cell fans views: points, each lying in a face of the mesh, and
// the lines between them. A point keeps its place by its weights in the face, so the lines follow the sheet as it
// moves, without a new diagram for every frame. The graphics chip places them (components/cellShader).
export type CellDiagram = {
  // The three vertices of the face each point lies in, and the weights of the second and third: the first has the rest.
  corners: Uint32Array
  weights: Float32Array
  // Pairs of points: the borders between cells, and for Cell fans, the lines inside each cell.
  borders: Uint32Array
  spokes: Uint32Array
  // How many vertices its mesh had. Growth only ever appends vertices, and leaves a split face's corners where they
  // were on the sheet, so a diagram fits every later mesh of the same model: it's only coarser than a new one.
  vertexCount: number
}

// What the worker needs to make one: a disk's flat layout (uv), or an uploaded surface's positions.
export type CellRequest = { id: number; layout: Float32Array; indices: Uint32Array; imported: boolean; fans: boolean }
export type CellReply = { id: number; diagram: CellDiagram | null }

// Collects a diagram's points and lines in arrays that double as they fill.
export function createDiagramWriter() {
  let corners = new Uint32Array(3 * 1024), weights = new Float32Array(2 * 1024), points = 0
  const lines = { borders: new Uint32Array(2 * 1024), spokes: new Uint32Array(2 * 1024) }
  const used = { borders: 0, spokes: 0 }
  return {
    // Adds a point in face (a, b, c) with weight u on b and v on c, and returns its number.
    point(a: number, b: number, c: number, u: number, v: number) {
      if (points * 3 === corners.length) {
        const wideCorners = new Uint32Array(corners.length * 2), wideWeights = new Float32Array(weights.length * 2)
        wideCorners.set(corners); wideWeights.set(weights)
        corners = wideCorners; weights = wideWeights
      }
      corners[points * 3] = a; corners[points * 3 + 1] = b; corners[points * 3 + 2] = c
      weights[points * 2] = u; weights[points * 2 + 1] = v
      return points++
    },
    line(kind: 'borders' | 'spokes', from: number, to: number) {
      if (used[kind] === lines[kind].length) { const wide = new Uint32Array(used[kind] * 2); wide.set(lines[kind]); lines[kind] = wide }
      lines[kind][used[kind]++] = from
      lines[kind][used[kind]++] = to
    },
    finish: (vertexCount: number): CellDiagram => ({
      corners: corners.slice(0, points * 3), weights: weights.slice(0, points * 2),
      borders: lines.borders.slice(0, used.borders), spokes: lines.spokes.slice(0, used.spokes), vertexCount,
    }),
  }
}
