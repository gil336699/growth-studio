// Turn it as it grows: while it's on, dragging turns the model in the room instead of the view around it, all the way
// over, and the pull of gravity stays toward the floor. Loaded only when it's first used.
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type ComponentRef, type RefObject } from 'react'
import { ArrowHelper, Quaternion, Vector3, type PerspectiveCamera } from 'three'
import type { OrbitControls } from '@react-three/drei'
import { fitCamera } from './fitCamera'
import { floorIn, KEY_TURN, levelView, pullToward, turnedView, type Pull } from '../lib/turn'

const UP = new Vector3(0, 1, 0), EASE = 450
export type TurnerProps = {
  // With a brush, the left button and one finger paint, and the right button turns, as they do for the view.
  brushing: boolean
  onPull: (pull: Pull) => void
  // Changes when Frame is pressed: the model is stood upright again, and all of it shows.
  levelKey: number
  // It's over: the view goes back to where it was, then onEnded.
  ending: boolean
  onEnded: () => void
  modelRef: RefObject<{ positions: Float32Array }>
  controlsRef: RefObject<ComponentRef<typeof OrbitControls> | null>
  // Where to put what gives the camera back at once.
  releaseRef: RefObject<(() => void) | null>
}

export function Turner({ brushing, onPull, levelKey, ending, onEnded, modelRef, controlsRef, releaseRef }: TurnerProps) {
  const { camera, gl } = useThree() as unknown as { camera: PerspectiveCamera; gl: { domElement: HTMLCanvasElement } }
  const view = useRef(new Quaternion())
  // Going from one orientation to another: at the start, for an arrow key, and back to the view of before at the end.
  const going = useRef<{ from: Quaternion; to: Quaternion; at: number } | null>(null)
  const sent = useRef<Vector3 | null>(null)
  const latest = useRef({ onPull, brushing, ending, onEnded })
  useEffect(() => { latest.current = { onPull, brushing, ending, onEnded } })
  const still = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  // Seen through the model, which hangs around it.
  const arrow = useMemo(() => {
    const made = new ArrowHelper(UP.clone().negate(), new Vector3(), 0.55, '#ffda68', 0.13, 0.075)
    for (const part of [made.line, made.cone]) { part.renderOrder = 4; for (const material of [part.material].flat()) { material.depthTest = false; material.transparent = true } }
    return made
  }, [])
  useEffect(() => () => arrow.dispose(), [arrow])
  const go = (to: Quaternion) => {
    if (still) { going.current = null; view.current.copy(to) } else going.current = { from: view.current.clone(), to, at: performance.now() }
  }
  const home = useRef(new Quaternion()), placeNow = useRef(() => {})
  const goLatest = useRef(go)
  useEffect(() => { goLatest.current = go })

  useEffect(() => {
    const controls = controlsRef.current
    if (!controls) return
    // Which way the camera looked before, to go back to.
    const back = camera.position.clone().sub(controls.target)
    home.current.copy(camera.quaternion)
    // The view glides on after a drag, and would go on turning the model.
    controls.enableDamping = false
    controls.update()
    controls.enableRotate = false
    controls.enablePan = false
    view.current.copy(camera.quaternion)
    const place = () => {
      const distance = camera.position.distanceTo(controls.target)
      camera.up.copy(UP).applyQuaternion(view.current)
      camera.position.copy(controls.target).add(new Vector3(0, 0, distance).applyQuaternion(view.current))
      controls.update()
    }
    placeNow.current = place
    const canvas = gl.domElement
    const fingers = new Set<number>()
    let from: { id: number; x: number; y: number } | null = null
    const down = (event: PointerEvent) => {
      fingers.add(event.pointerId)
      const { brushing, ending } = latest.current
      const turns = !ending && (brushing ? event.pointerType === 'mouse' && event.button === 2 : event.button === 0)
      // A second finger pinches to zoom.
      from = turns && fingers.size === 1 ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null
      if (from) going.current = null
    }
    const move = (event: PointerEvent) => {
      if (from?.id !== event.pointerId) return
      // Half a turn across the height of the view, as when orbiting.
      const scale = Math.PI / canvas.clientHeight
      view.current.copy(turnedView(view.current, (event.clientX - from.x) * scale, (event.clientY - from.y) * scale))
      from = { ...from, x: event.clientX, y: event.clientY }
    }
    const up = (event: PointerEvent) => { fingers.delete(event.pointerId); if (from?.id === event.pointerId) from = null }
    // Sent by the page, which knows when a key is meant for something else.
    const key = (event: Event) => {
      const [right, over] = (event as CustomEvent<[number, number]>).detail, step = KEY_TURN * Math.PI / 180
      goLatest.current(turnedView(going.current?.to ?? view.current, right * step, over * step))
    }
    canvas.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    window.addEventListener('growth-turn', key)
    let over = false
    const letGo = () => {
      if (over) return
      over = true
      canvas.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      window.removeEventListener('growth-turn', key)
      // The view as it was before, as far away as it is now.
      const distance = camera.position.distanceTo(controls.target)
      camera.up.copy(UP)
      camera.position.copy(controls.target).add(back.setLength(distance))
      placeNow.current = () => {}
      controls.enableRotate = true
      controls.enablePan = true
      controls.update()
      controls.enableDamping = true
    }
    releaseRef.current = letGo
    return () => { letGo(); releaseRef.current = null }
  }, [controlsRef, camera, gl, releaseRef])

  // Upright, from the side the camera is on.
  useEffect(() => {
    const controls = controlsRef.current
    if (!controls) return
    const side = camera.position.clone().sub(controls.target), level = levelView(Math.atan2(side.x, side.z))
    goLatest.current(level)
    if (!levelKey) return
    const back = new Vector3(0, 0, side.length()).applyQuaternion(level)
    const { middle, distance } = fitCamera(gl.domElement, camera, modelRef.current.positions, back)
    controls.target.set(...middle)
    camera.position.copy(controls.target).add(side.setLength(Math.max(distance, 3)))
  }, [controlsRef, camera, gl, modelRef, levelKey])
  useEffect(() => { if (ending) goLatest.current(home.current) }, [ending])

  useFrame(() => {
    const move = going.current
    if (move) {
      const t = Math.min(1, (performance.now() - move.at) / EASE)
      view.current.slerpQuaternions(move.from, move.to, 1 - (1 - t) ** 3)
      if (t === 1) going.current = null
    }
    placeNow.current()
    const floor = floorIn(view.current)
    arrow.setDirection(floor)
    if (latest.current.ending) {
      if (!going.current) latest.current.onEnded()
      return
    }
    // About half a degree: enough to feel at once, and not a message for every trembling pixel.
    if (sent.current && sent.current.distanceTo(floor) < 0.008) return
    sent.current = floor
    latest.current.onPull(pullToward(floor))
  })
  return <primitive object={arrow} />
}
