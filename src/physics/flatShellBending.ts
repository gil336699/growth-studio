import { Vector3 } from 'three'
import { independentOrder } from './independentOrder'

// A flat rest configuration has a signed dihedral of zero at every hinge.
export function createFlatShellBending(indices: Uint32Array, rest?: Float32Array, pinned?: Uint8Array) {
  // Hinges a, b, c, d: the shared edge a–b, and the corners c and d of the two faces across it. Each is listed when the
  // second face along its edge is met, as before.
  let vertices = 0
  for (let i = 0; i < indices.length; i++) if (indices[i] >= vertices) vertices = indices[i] + 1
  const found: number[] = []
  const pending = new Map<number, number>()
  for (let i = 0; i < indices.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = indices[i + j], b = indices[i + (j + 1) % 3]
      const c = indices[i + (j + 2) % 3]
      const key = a < b ? a * vertices + b : b * vertices + a
      const other = pending.get(key)
      if (other !== undefined) {
        found.push(indices[other], indices[other - other % 3 + (other % 3 + 1) % 3], indices[other - other % 3 + (other % 3 + 2) % 3], c)
        pending.delete(key)
      } else {
        pending.set(key, i + j)
      }
    }
  }
  // Hinges sharing no corner are independent, so they're grouped where the processor can overlap them; each still
  // follows every earlier hinge it shares a corner with, which gives the same numbers as the list order.
  const order = independentOrder(found, 4, vertices)
  const count = order.length
  const hinges = new Int32Array(count * 4)
  for (let i = 0; i < count; i++) for (let k = 0; k < 4; k++) hinges[i * 4 + k] = found[order[i] * 4 + k]

  const origin = new Vector3(), edge = new Vector3()
  const ac = new Vector3(), ad = new Vector3()
  const left = new Vector3(), right = new Vector3(), cross = new Vector3()
  function measure(i: number, positions: Float32Array) {
    const a = hinges[i * 4], b = hinges[i * 4 + 1], c = hinges[i * 4 + 2], d = hinges[i * 4 + 3]
    origin.fromArray(positions, a * 3)
    edge.fromArray(positions, b * 3).sub(origin)
    ac.fromArray(positions, c * 3).sub(origin)
    ad.fromArray(positions, d * 3).sub(origin)
    left.crossVectors(edge, ac)
    right.crossVectors(ad, edge)
    const lengthSquared = edge.lengthSq()
    const leftSquared = left.lengthSq(), rightSquared = right.lengthSq()
    if (Math.min(lengthSquared, leftSquared, rightSquared) < 1e-16) return undefined
    const length = Math.sqrt(lengthSquared)
    return Math.atan2(cross.crossVectors(left, right).dot(edge) / length, left.dot(right))
  }
  const restAngles = new Float64Array(count)
  for (let i = 0; rest && i < count; i++) restAngles[i] = measure(i, rest) ?? 0

  // One pass over the hinges, each moved in turn. Vector3's arithmetic is written out in numbers, operation for
  // operation, so it rounds exactly as before without building objects: the angle's gradient at the four corners is
  // ga, gb, left and right (Bridson et al. 2003).
  return (positions: Float32Array, stiffness: number) => {
    for (let i = 0; i < count; i++) {
      const ha = hinges[i * 4], hb = hinges[i * 4 + 1], hc = hinges[i * 4 + 2], hd = hinges[i * 4 + 3]
      const a = ha * 3, b = hb * 3, c = hc * 3, d = hd * 3
      const ox = positions[a], oy = positions[a + 1], oz = positions[a + 2]
      const ex = positions[b] - ox, ey = positions[b + 1] - oy, ez = positions[b + 2] - oz
      const acx = positions[c] - ox, acy = positions[c + 1] - oy, acz = positions[c + 2] - oz
      const adx = positions[d] - ox, ady = positions[d + 1] - oy, adz = positions[d + 2] - oz
      let lx = ey * acz - ez * acy, ly = ez * acx - ex * acz, lz = ex * acy - ey * acx
      let rx = ady * ez - adz * ey, ry = adz * ex - adx * ez, rz = adx * ey - ady * ex
      const lengthSquared = ex * ex + ey * ey + ez * ez
      const leftSquared = lx * lx + ly * ly + lz * lz, rightSquared = rx * rx + ry * ry + rz * rz
      if (Math.min(lengthSquared, leftSquared, rightSquared) < 1e-16) continue
      const length = Math.sqrt(lengthSquared)
      const cx = ly * rz - lz * ry, cy = lz * rx - lx * rz, cz = lx * ry - ly * rx
      const angle = Math.atan2((cx * ex + cy * ey + cz * ez) / length, lx * rx + ly * ry + lz * rz)
      const leftScale = -length / leftSquared, rightScale = -length / rightSquared
      lx *= leftScale; ly *= leftScale; lz *= leftScale
      rx *= rightScale; ry *= rightScale; rz *= rightScale
      const tc = (acx * ex + acy * ey + acz * ez) / lengthSquared, td = (adx * ex + ady * ey + adz * ez) / lengthSquared
      const gbx = lx * -tc + rx * -td, gby = ly * -tc + ry * -td, gbz = lz * -tc + rz * -td
      const gax = lx * (tc - 1) + rx * (td - 1), gay = ly * (tc - 1) + ry * (td - 1), gaz = lz * (tc - 1) + rz * (td - 1)
      let weight = 0
      weight += pinned?.[ha] ? 0 : gax * gax + gay * gay + gaz * gaz
      weight += pinned?.[hb] ? 0 : gbx * gbx + gby * gby + gbz * gbz
      weight += pinned?.[hc] ? 0 : lx * lx + ly * ly + lz * lz
      weight += pinned?.[hd] ? 0 : rx * rx + ry * ry + rz * rz
      if (!weight) continue
      const delta = angle - restAngles[i]
      const correction = -stiffness * Math.atan2(Math.sin(delta), Math.cos(delta)) / weight
      if (!pinned?.[ha]) {
        positions[a] += correction * gax
        positions[a + 1] += correction * gay
        positions[a + 2] += correction * gaz
      }
      if (!pinned?.[hb]) {
        positions[b] += correction * gbx
        positions[b + 1] += correction * gby
        positions[b + 2] += correction * gbz
      }
      if (!pinned?.[hc]) {
        positions[c] += correction * lx
        positions[c + 1] += correction * ly
        positions[c + 2] += correction * lz
      }
      if (!pinned?.[hd]) {
        positions[d] += correction * rx
        positions[d + 1] += correction * ry
        positions[d + 2] += correction * rz
      }
    }
  }
}
