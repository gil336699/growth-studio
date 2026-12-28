// The flat bottom a shape stands on: its lowest height, the shape's height, and level, the height up to which points
// belong to it. Null when it doesn't stand on one: faces at its lowest level must cover at least 1% of its footprint. The
// level is a share of its smallest side: of the height alone, a tall pot with a round bottom counted as flat. With more
// than 80% of the surface in it, that isn't a bottom but a flat sheet with a small bump or lip, which grows as a flat sheet
// does: held, its middle stiffens and its ruffles tighten. A plate with a low rim has 64% in it. Y is up, as in the app. Growth only splits edges of the starting shape, so this stays the same however far it has grown.
export function flatBottom(rest: ArrayLike<number>, indices: ArrayLike<number>): { low: number; height: number; level: number } | null {
  let low = Infinity, high = -Infinity, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (let p = 0; p < rest.length; p += 3) {
    const x = rest[p], y = rest[p + 1], z = rest[p + 2]
    low = Math.min(low, y); high = Math.max(high, y); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z)
  }
  const height = high - low, level = low + Math.min(height, x1 - x0, z1 - z0) * 0.002
  if (!(height > 0)) return null
  let area = 0, all = 0
  for (let f = 0; f < indices.length; f += 3) {
    const a = indices[f] * 3, b = indices[f + 1] * 3, c = indices[f + 2] * 3
    const ux = rest[b] - rest[a], uy = rest[b + 1] - rest[a + 1], uz = rest[b + 2] - rest[a + 2]
    const wx = rest[c] - rest[a], wy = rest[c + 1] - rest[a + 1], wz = rest[c + 2] - rest[a + 2]
    const below = ux * wz - uz * wx
    all += Math.hypot(uy * wz - uz * wy, below, ux * wy - uy * wx) / 2
    if (rest[a + 1] > level || rest[b + 1] > level || rest[c + 1] > level) continue
    area += Math.abs(below) / 2 // seen from below; flat at the lowest level, so all of it faces down
  }
  return area > 0.01 * (x1 - x0) * (z1 - z0) && area <= 0.8 * all ? { low, height, level } : null
}

// What holding that bottom does now. 'bent': growth has already moved it out of its plane by more than tolerance, and it is
// held that way. 'grows': part of it grows, which isn't held; also when the field isn't known (null). Otherwise 'still'.
export function heldBottom({ rest, positions, indices, field }: {
  rest: ArrayLike<number>; positions: ArrayLike<number>; indices: ArrayLike<number>; field: ArrayLike<number> | null
}, tolerance: number): 'still' | 'grows' | 'bent' | null {
  const bottom = flatBottom(rest, indices)
  if (!bottom) return null
  let low = Infinity, high = -Infinity, grows = !field
  for (let v = 0; v < rest.length / 3; v++) if (rest[v * 3 + 1] <= bottom.level) {
    const moved = positions[v * 3 + 1] - rest[v * 3 + 1]
    low = Math.min(low, moved); high = Math.max(high, moved)
    if (field && field[v] > 0) grows = true
  }
  return high - low > tolerance ? 'bent' : grows ? 'grows' : 'still'
}
