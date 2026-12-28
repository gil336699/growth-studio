// The flat bottom a shape stands on: its lowest height, the shape's height, and level, the height up to which points
// belong to it. Null when it doesn't stand on one: faces at its lowest level must cover at least 1% of its footprint. Y is
// up, as in the app. Growth only splits edges of the starting shape, so this stays the same however far it has grown.
export function flatBottom(rest: ArrayLike<number>, indices: ArrayLike<number>): { low: number; height: number; level: number } | null {
  let low = Infinity, high = -Infinity, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (let p = 0; p < rest.length; p += 3) {
    const x = rest[p], y = rest[p + 1], z = rest[p + 2]
    low = Math.min(low, y); high = Math.max(high, y); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z)
  }
  const height = high - low, level = low + height * 0.002
  if (!(height > 0)) return null
  let area = 0
  for (let f = 0; f < indices.length; f += 3) {
    const a = indices[f] * 3, b = indices[f + 1] * 3, c = indices[f + 2] * 3
    if (rest[a + 1] > level || rest[b + 1] > level || rest[c + 1] > level) continue
    const ux = rest[b] - rest[a], uz = rest[b + 2] - rest[a + 2], wx = rest[c] - rest[a], wz = rest[c + 2] - rest[a + 2]
    area += Math.abs(ux * wz - uz * wx) / 2 // seen from below; flat at the lowest level, so all of it faces down
  }
  return area < 0.01 * (x1 - x0) * (z1 - z0) ? null : { low, height, level }
}
