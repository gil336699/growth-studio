import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three'
import { DISK_DEFAULTS, diskGravityDirection } from '../physics/growingDisk'
import { floorIn, levelView, pullToward, turnedView } from './turn'

const pulls = (floor: Vector3) => new Vector3(...diskGravityDirection({ ...DISK_DEFAULTS, ...pullToward(floor) }))

describe('gravity that stays in the room', () => {
  it('pulls straight down through a model that stands upright, from every side', () => {
    for (const heading of [0, 1, 2.5, -3]) expect(floorIn(levelView(heading)).distanceTo(new Vector3(0, -1, 0))).toBeLessThan(1e-9)
  })
  it('gives the solver the direction of the floor, whichever way the model is turned', () => {
    let view = levelView(0.4)
    for (let i = 0; i < 200; i++) {
      view = turnedView(view, Math.sin(i) * 0.7, Math.cos(1.7 * i) * 0.9)
      expect(floorIn(view).length()).toBeCloseTo(1, 9)
      expect(pulls(floorIn(view)).distanceTo(floorIn(view))).toBeLessThan(1e-6)
      const { gravityTilt, gravityHeading } = pullToward(floorIn(view))
      expect(gravityTilt).toBeGreaterThanOrEqual(0); expect(gravityTilt).toBeLessThanOrEqual(180)
      expect(gravityHeading).toBeGreaterThanOrEqual(0); expect(gravityHeading).toBeLessThan(360)
    }
  })
  it('keeps pulling through the bottom when an upright model is only turned around', () => {
    expect(floorIn(turnedView(levelView(0), 1.2, 0)).y).toBeCloseTo(-1, 9)
  })
  it('pulls toward the top of a model turned upside down', () => {
    expect(floorIn(turnedView(levelView(0), 0, Math.PI)).y).toBeCloseTo(1, 9)
  })
  it('turns the way the hand goes: down brings the top toward you, right brings the left side to the front', () => {
    // On screen, as the camera sees a point of the model. Toward you is +z.
    const seen = (point: Vector3, right: number, down: number) => point.clone().applyQuaternion(turnedView(levelView(0), right, down).invert())
    const top = new Vector3(0, 1, 0), left = new Vector3(-1, 0, 0), front = new Vector3(0, 0, 1)
    expect(seen(top, 0, 0.3).z).toBeGreaterThan(seen(top, 0, 0).z)
    expect(seen(left, 0.3, 0).z).toBeGreaterThan(seen(left, 0, 0).z)
    expect(seen(front, 0.3, 0).x).toBeGreaterThan(seen(front, 0, 0).x)
  })
})
