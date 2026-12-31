// How far the camera must stand for a whole model to show between the panels, seen along `back`, and what it looks at.
import { MathUtils, type PerspectiveCamera, type Vector3 } from 'three'
import { fitDistance, freeShare, middleOf } from '../lib/frameView'

export function fitCamera(canvas: HTMLElement, camera: PerspectiveCamera, points: ArrayLike<number>, back: Vector3) {
  const boxes = (name: string) => [...document.querySelectorAll(name)].map(element => element.getBoundingClientRect())
  const free = freeShare(canvas.getBoundingClientRect(), { beside: boxes('.side-panel'), above: boxes('.floating-bar'), below: boxes('.timeline') })
  // A little air around it.
  const tanY = 0.94 * Math.tan(MathUtils.degToRad(camera.fov / 2)), tans = [tanY * camera.aspect * free.x, tanY * free.y] as const
  const middle = middleOf(points)
  return { middle, fits: fitDistance(points, [0, 0, 0], back.toArray(), ...tans) <= back.length(), distance: fitDistance(points, middle, back.toArray(), ...tans) }
}
