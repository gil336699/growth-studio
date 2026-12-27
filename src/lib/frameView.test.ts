import { describe, expect, it } from 'vitest'
import { PerspectiveCamera, Vector3 } from 'three'
import type { Vec3 } from '../physics/growthLayers'
import { fitDistance, freeShare, middleOf } from './frameView'

// A wide, wavy disk that has grown off to one side, as growth without a limit makes them.
const grown = Array.from({ length: 400 }, (_, i) => {
  const angle = i * 2.4, r = 2.6 * Math.sqrt(i / 400)
  return [0.4 + r * Math.cos(angle), 0.2 + 0.3 * Math.sin(5 * angle), r * Math.sin(angle)]
}).flat()

describe('framing the model', () => {
  it('stands just far enough back for every point to show, in the free part of the view', () => {
    const fov = 48, aspect = 1.6, share = { x: 0.6, y: 0.65 }
    const tanY = Math.tan(fov / 2 * Math.PI / 180), target = middleOf(grown)
    for (const back of [[0, 1, 1], [0.45, -0.85, 0.6], [1, 0.1, -0.3], [0, 1, 0]] as Vec3[]) {
      const distance = fitDistance(grown, target, back, tanY * aspect * share.x, tanY * share.y)
      // three.js's own camera, there, looking at the target.
      const camera = new PerspectiveCamera(fov, aspect, 0.1, 1000)
      camera.position.set(...target).add(new Vector3(...back).normalize().multiplyScalar(distance))
      if (back[1] === 1 && !back[0] && !back[2]) camera.up.set(0, 0, -1)
      camera.lookAt(...target)
      camera.updateMatrixWorld()
      let across = 0, up = 0
      for (let p = 0; p < grown.length; p += 3) {
        const seen = new Vector3(grown[p], grown[p + 1], grown[p + 2]).project(camera)
        across = Math.max(across, Math.abs(seen.x)); up = Math.max(up, Math.abs(seen.y))
      }
      expect(across).toBeLessThan(share.x + 1e-6)
      expect(up).toBeLessThan(share.y + 1e-6)
      // No farther than that: one of them just touches.
      expect(Math.max(across / share.x, up / share.y)).toBeCloseTo(1, 5)
    }
  })

  it('turns around the middle of the model', () => {
    expect(middleOf([0, 5, 0, 4, 1, -6, 1, 2, -1])).toEqual([2, 3, -3])
    expect(middleOf([])).toEqual([0, 0, 0])
  })

  it('counts only what the panels leave free around the middle', () => {
    const view = { left: 0, right: 1440, top: 0, bottom: 900 }
    const covers = {
      beside: [{ left: 12, right: 300, top: 80, bottom: 888 }, { left: 1152, right: 1428, top: 12, bottom: 888 }],
      above: [{ left: 312, right: 1140, top: 12, bottom: 52 }], below: [{ left: 312, right: 1140, top: 740, bottom: 888 }],
    }
    expect(freeShare(view, covers)).toEqual({ x: 420 / 720, y: 290 / 450 })
    // Bars that reach lower than the dock does up, as two rows of them on a tablet do.
    expect(freeShare(view, { beside: [], above: [{ left: 12, right: 1428, top: 12, bottom: 210 }], below: covers.below.map(dock => ({ ...dock, top: 800 })) })).toEqual({ x: 1, y: 240 / 450 })
    expect(freeShare(view, { beside: [], above: [], below: [] })).toEqual({ x: 1, y: 1 })
    // On a phone the panels stand under the view, and the bars and dock can cover nearly all of it.
    const phone = { left: 10, right: 380, top: 70, bottom: 710 }
    const share = freeShare(phone, { beside: [{ left: 10, right: 380, top: 730, bottom: 1500 }], above: [{ left: 10, right: 380, top: 80, bottom: 330 }], below: [{ left: 10, right: 380, top: 400, bottom: 700 }] })
    expect(share).toEqual({ x: 1, y: 0.45 })
  })
})
