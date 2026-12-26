// For tests of the cell diagrams. The app never imports this file.
import type { CellDiagram } from './cellDiagram'

// A diagram's lines on a mesh with these positions, as pairs of points, worked out here as the shader that draws them
// does (components/cellShader).
export function placeLines({ corners, weights }: CellDiagram, lines: Uint32Array, positions: ArrayLike<number>) {
  const placed = new Float32Array(lines.length * 3)
  lines.forEach((point, i) => {
    const [a, b, c] = corners.subarray(point * 3, point * 3 + 3), [u, v] = weights.subarray(point * 2, point * 2 + 2)
    for (let axis = 0; axis < 3; axis++)
      placed[i * 3 + axis] = positions[a * 3 + axis] * (1 - u - v) + positions[b * 3 + axis] * u + positions[c * 3 + axis] * v
  })
  return placed
}

// How far the ends and middles of one set of lines get from the other set, at most: 0 when they draw the same picture,
// however each cuts it into lines. Infinite when one is nowhere near a line of the other set.
export function farthestFrom(lines: Float32Array, others: Float32Array) {
  // The other set's lines by the cubes of space they pass near, so each point is compared with those around it.
  const cube = 0.05, cubes = new Map<string, number[]>()
  const cubeOf = (value: number) => Math.floor(value / cube)
  for (let o = 0; o < others.length; o += 6) {
    const [low, high] = [Math.min, Math.max].map((pick, side) => [0, 1, 2].map(k => cubeOf(pick(others[o + k], others[o + 3 + k]) + (side ? 1e-4 : -1e-4))))
    for (let x = low[0]; x <= high[0]; x++) for (let y = low[1]; y <= high[1]; y++) for (let z = low[2]; z <= high[2]; z++) {
      const key = `${x},${y},${z}`, list = cubes.get(key)
      if (list) list.push(o); else cubes.set(key, [o])
    }
  }
  let farthest = 0
  for (let s = 0; s < lines.length; s += 6) for (const t of [0, 0.5, 1]) {
    const [x, y, z] = [0, 1, 2].map(k => lines[s + k] + t * (lines[s + 3 + k] - lines[s + k]))
    let nearest = Infinity
    for (const o of cubes.get(`${cubeOf(x)},${cubeOf(y)},${cubeOf(z)}`) ?? []) {
      const dx = others[o + 3] - others[o], dy = others[o + 4] - others[o + 1], dz = others[o + 5] - others[o + 2]
      const ox = x - others[o], oy = y - others[o + 1], oz = z - others[o + 2], length2 = dx * dx + dy * dy + dz * dz
      const along = length2 > 0 ? Math.min(1, Math.max(0, (ox * dx + oy * dy + oz * dz) / length2)) : 0
      nearest = Math.min(nearest, Math.hypot(ox - along * dx, oy - along * dy, oz - along * dz))
    }
    farthest = Math.max(farthest, nearest)
  }
  return farthest
}
