// Turn it as it grows (Explore › Experiment): gravity stays in the room while you turn the model, so the way the growing
// parts hang follows from how you hold it. The math, apart from the view (components/Turner).
import { Quaternion, Vector3 } from 'three'

// You look a little down at a model, as at a cup on a table in front of you: this far, in radians.
export const LOOK_DOWN = 20 * Math.PI / 180
// How hard the pull is while you turn: stronger than the Collar's 35%, so a turn shows within a few seconds.
export const TURN_PULL = 0.5
// Degrees the model turns for a press of an arrow key.
export const KEY_TURN = 15
// The room's up, as the camera sees it: the top of the screen, leaning toward you by as much as you look down.
const ROOM_UP = new Vector3(0, Math.cos(LOOK_DOWN), Math.sin(LOOK_DOWN)), ACROSS = new Vector3(1, 0, 0)

// The camera's orientation for a model standing upright, seen from the side the camera is on (heading in radians).
export const levelView = (heading: number) => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), heading)
  .multiply(new Quaternion().setFromAxisAngle(ACROSS, -LOOK_DOWN))

// The camera's orientation once the model has been turned under it: sideways around the room's upright, and over toward
// or away from you. In radians, right and down positive, as a drag goes. The model never moves; the camera goes the other way.
export function turnedView(view: Quaternion, right: number, down: number) {
  const turn = new Quaternion().setFromAxisAngle(ACROSS, down).multiply(new Quaternion().setFromAxisAngle(ROOM_UP, right))
  return view.clone().multiply(turn.invert()).normalize()
}

// Where the floor is, in the model's own directions.
export const floorIn = (view: Quaternion) => ROOM_UP.clone().negate().applyQuaternion(view)

// The gravity settings that pull that way, as diskGravityDirection reads them.
export function pullToward(floor: Vector3) {
  const gravityTilt = Math.acos(Math.min(1, Math.max(-1, -floor.y))) * 180 / Math.PI
  const heading = Math.atan2(floor.z, floor.x) * 180 / Math.PI
  return { gravityTilt, gravityHeading: gravityTilt < 0.01 || gravityTilt > 179.99 ? 0 : (heading + 360) % 360 }
}
export type Pull = ReturnType<typeof pullToward>
