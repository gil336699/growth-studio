// Frame: where the camera stands so the whole model shows in the part of the 3D view the panels leave free.
import type { Vec3 } from '../physics/growthLayers'

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: Vec3): Vec3 => { const length = Math.hypot(...a) || 1; return [a[0] / length, a[1] / length, a[2] / length] }

// The middle of the points' box.
export function middleOf(points: ArrayLike<number>): Vec3 {
  const low: Vec3 = [Infinity, Infinity, Infinity], high: Vec3 = [-Infinity, -Infinity, -Infinity]
  for (let p = 0; p < points.length; p += 3) for (let axis = 0; axis < 3; axis++) {
    if (points[p + axis] < low[axis]) low[axis] = points[p + axis]
    if (points[p + axis] > high[axis]) high[axis] = points[p + axis]
  }
  return points.length ? [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2] : [0, 0, 0]
}

// The least distance from the target, going back along `back`, at which every point shows. tanX and tanY are how wide and
// how high the camera may see, as the tangents of the angles from the middle of the view. A point x across the view, y
// up it and z toward the camera shows from distance d while |x| <= tanX (d - z) and |y| <= tanY (d - z).
export function fitDistance(points: ArrayLike<number>, target: Vec3, back: Vec3, tanX: number, tanY: number) {
  const z = unit(back), right = unit(Math.abs(z[1]) > 0.999 ? [1, 0, 0] : cross([0, 1, 0], z)), up = cross(z, right)
  let distance = 0
  for (let p = 0; p < points.length; p += 3) {
    const at: Vec3 = [points[p] - target[0], points[p + 1] - target[1], points[p + 2] - target[2]]
    distance = Math.max(distance, dot(at, z) + Math.max(Math.abs(dot(at, right)) / tanX, Math.abs(dot(at, up)) / tanY))
  }
  return distance
}

type Sides = { left: number; right: number; top: number; bottom: number }

// How much of the view is free around its middle, across and up, as shares of the whole: 1 where nothing covers it.
// Covers are the panels that stand at its sides, and the bars above and the dock below. At least `least` counts as
// free: on a phone they can leave next to nothing, and the model would shrink to a dot.
export function freeShare(view: Sides, covers: { beside: Sides[]; above: Sides[]; below: Sides[] }, least = 0.45) {
  const middleX = (view.left + view.right) / 2, middleY = (view.top + view.bottom) / 2
  const halfX = (view.right - view.left) / 2, halfY = (view.bottom - view.top) / 2
  let x = halfX, y = halfY
  const meets = (cover: Sides) => cover.left < view.right && cover.right > view.left && cover.top < view.bottom && cover.bottom > view.top
  for (const side of covers.beside) if (meets(side)) x = Math.min(x, side.right < middleX ? middleX - side.right : side.left - middleX)
  for (const bar of covers.above) if (meets(bar)) y = Math.min(y, middleY - bar.bottom)
  for (const dock of covers.below) if (meets(dock)) y = Math.min(y, dock.top - middleY)
  return { x: Math.max(least, x / halfX), y: Math.max(least, y / halfY) }
}
