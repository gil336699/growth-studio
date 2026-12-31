import { Line as FatLine, OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber'
import { type ComponentRef, type ComponentType, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  BufferAttribute, BufferGeometry, Color, DirectionalLight, DoubleSide, Line, LineBasicMaterial, MOUSE, NeutralToneMapping, Quaternion, TOUCH, Vector3,
  type PerspectiveCamera, type WebGLRenderer,
} from 'three'
import type { BrushSettings, DiskView, Overlay } from '../lib/diskProject'
import { symmetricPoints, verticalAxis } from '../lib/symmetry'
import type { Tool } from '../lib/tools'
import type { DiskSession } from '../lib/diskSession'
import type { StrokePoint } from '../physics/growingDisk'
import type { GrowthLayer, Vec3 } from '../physics/growthLayers'
import type { Solid } from '../lib/thicken'
import { useCellDiagram } from '../lib/useCellDiagram'
import { CellLines } from './CellLines'
import { createCellShader } from './cellShader'
import { createPrintShader, lowPointDot, type PrintView } from './printShader'
import { fitCamera } from './fitCamera'
import type { TurnerProps } from './Turner'
import { ViewBoundary, ViewCard } from './ViewBoundary'

type Disk = DiskSession

const NEUTRAL = new Color('#ffffff')
// Neutral tone mapping keeps the white surface white. The default, ACES, turns it light grey.
const RENDERER = { toneMapping: NeutralToneMapping }
const OVERLAY_COLORS: Record<Overlay, Color> = {
  field: new Color('#e63c37'), growth: new Color('#5b4bd6'), contact: new Color('#e0a100'), print: NEUTRAL, none: NEUTRAL,
}
// Where a thickened wall crosses itself.
const CROSSING = new Color('#ff2d95')
// The Edges tool: borders of the starting shape, sharp and smooth, and loops kept sharp, rounded, or under the pointer.
const SHARP_BORDER = new Color('#3a3a3c'), SMOOTH_BORDER = new Color('#98989d')
const KEEP_EDGE = '#0a84ff', ROUND_EDGE = '#ff9500', HOVER_EDGE = '#ffd60a'

// The lamp keeps its place beside the camera, a little right of and above it, as it is at the start. A lamp fixed in
// the scene left whichever side faced away from it lit only by the ambient light, in flat grey, after orbiting there.
const LAMP = new Vector3(1, 0.707, 0.141), START_DISTANCE = Math.hypot(0, 3.4, 3.4)
function CameraLamp() {
  const lamp = useRef<DirectionalLight>(null)
  const offset = useMemo(() => new Vector3(), [])
  useFrame(({ camera }) => {
    if (!lamp.current) return
    offset.copy(LAMP).multiplyScalar(camera.position.length() / START_DISTANCE).applyQuaternion(camera.quaternion)
    lamp.current.position.copy(camera.position).add(offset)
  })
  return <directionalLight ref={lamp} position={[1, 4, 3]} intensity={2.4} />
}

// Nearest vertex of the starting shape, so markers placed in rest space follow the grown surface.
function nearestRest(rest: ArrayLike<number>, point: Vec3) {
  let best = 0, bestDistance = Infinity
  for (let v = 0; v < rest.length / 3; v++) {
    const d = (rest[v * 3] - point[0]) ** 2 + (rest[v * 3 + 1] - point[1]) ** 2 + (rest[v * 3 + 2] - point[2]) ** 2
    if (d < bestDistance) { bestDistance = d; best = v }
  }
  return best
}

type SheetProps = {
  disk: Disk; tick: number; view: DiskView; overlay: Overlay; ghost: boolean; imported: boolean
  tool: Tool; canEdit: boolean; brush: BrushSettings; rimEdges?: number[]
  layers: GrowthLayer[]; selectedLayerId: string | null
  // The printable solid to show instead of the sheet, and its vertices where the wall crosses itself.
  solid?: Solid | null; crossings?: number[] | null
  // Smooth shading for a brain-mode shape, which an imported STL otherwise doesn't get.
  smooth?: boolean
  // While growing, a closed shape's outer layer is previewed by pushing the sheet out this far along its normals.
  offset?: number
  // The print check's colors and low points, while the Print check color is on.
  print?: (PrintView & { marks: [number, number, number][] }) | null
  // The Edges tool: the starting shape's borders, the loops chosen and what the print does with each, and the loop under
  // the pointer, all as edges of the mesh as it is now.
  borders?: { sharp: Uint32Array; smooth: Uint32Array } | null
  chosen?: { edges: Uint32Array; action: 'sharp' | 'round' }[]
  hoverLoop?: Uint32Array | null
  onEdgeHover?: (point: Vec3 | null) => void
  // With a mouse, a click chooses just that loop, Shift adds and Option removes; a finger or pen, with no keys, toggles.
  onEdgePick?: (point: Vec3, mode: 'set' | 'add' | 'remove' | 'toggle') => void
  onStroke: (points: StrokePoint[], pressure: number, first: boolean) => void
  onPlace: (point: Vec3) => void
}

function Sheet(props: SheetProps) {
  const { disk, tick, view, overlay, ghost, imported, tool, canEdit, brush, rimEdges, layers, selectedLayerId, solid, crossings, print, borders, chosen, hoverLoop } = props
  const smooth = Boolean(props.smooth), offset = props.offset ?? 0
  // An STL is drawn flat-shaded, facets and all, unless it's a brain-mode shape or the layer preview needs normals.
  const normals = !imported || smooth || offset > 0
  const flat = imported && !smooth
  const geometryRevision = disk.geometryRevision
  const { indices, uv, positions } = disk
  const geometry = useMemo(() => {
    const mesh = new BufferGeometry()
    mesh.setAttribute('position', new BufferAttribute(positions.slice(), 3))
    mesh.setIndex(new BufferAttribute(indices, 1))
    mesh.setAttribute('uv', new BufferAttribute(uv, 2))
    mesh.setAttribute('color', new BufferAttribute(new Float32Array(positions.length), 3))
    if (normals) mesh.computeVertexNormals()
    return mesh
  }, [positions, indices, uv, normals])
  // Layout effects run before the next frame is drawn. A new mesh starts with black vertex colors, so
  // filling them in a later effect let a frame show the model black each time growth added triangles.
  useLayoutEffect(() => {
    const position = geometry.getAttribute('position') as BufferAttribute
    const shown = position.array as Float32Array
    shown.set(positions)
    if (normals) geometry.computeVertexNormals()
    if (offset > 0) {
      // Pushed out along the normals of the grown sheet, so the lighting stays that of the sheet.
      const normal = (geometry.getAttribute('normal') as BufferAttribute).array as Float32Array
      for (let i = 0; i < shown.length; i++) shown[i] += offset * normal[i]
    }
    position.needsUpdate = true
    geometry.computeBoundingSphere()
  }, [positions, geometry, geometryRevision, normals, offset])
  // Vertex colors show the chosen overlay: growth field, growth so far, or recent contact.
  useLayoutEffect(() => {
    const color = geometry.getAttribute('color') as BufferAttribute
    const rgb = color.array as Float32Array
    const values = overlay === 'growth' ? disk.localGrowth : overlay === 'contact' ? disk.contactHeat : disk.field
    let max = 1
    if (overlay === 'growth') { max = 0; for (const value of values) max = Math.max(max, value) }
    const target = OVERLAY_COLORS[overlay], mixed = new Color()
    for (let v = 0; v < rgb.length / 3; v++) {
      const t = overlay === 'none' || !max ? 0 : Math.min(1, values[v] / max)
      mixed.copy(NEUTRAL).lerp(target, t).toArray(rgb, v * 3)
    }
    color.needsUpdate = true
  }, [geometry, overlay, disk, tick, disk.fieldRevision])
  useEffect(() => () => geometry.dispose(), [geometry])

  // The solid carries the sheet's overlay colors from the vertex each of its vertices came from.
  const solidGeometry = useMemo(() => {
    if (!solid) return null
    const mesh = new BufferGeometry()
    mesh.setAttribute('position', new BufferAttribute(solid.positions, 3))
    mesh.setIndex(new BufferAttribute(solid.indices, 1))
    mesh.setAttribute('color', new BufferAttribute(new Float32Array(solid.positions.length), 3))
    if (!imported || solid.smooth) mesh.computeVertexNormals()
    return mesh
  }, [solid, imported])
  useLayoutEffect(() => {
    if (!solid || !solidGeometry) return
    const from = (geometry.getAttribute('color') as BufferAttribute).array as Float32Array
    const color = solidGeometry.getAttribute('color') as BufferAttribute
    const rgb = color.array as Float32Array
    for (let v = 0; v < solid.origin.length; v++) rgb.set(from.subarray(solid.origin[v] * 3, solid.origin[v] * 3 + 3), v * 3)
    // A smoothed sheet's new points sit between two sheet vertices: average their colors so edges stay soft.
    if (solid.blend) for (let v = 0; v < solid.blend.length; v++) for (let k = 0; k < 3; k++) rgb[v * 3 + k] = (rgb[v * 3 + k] + from[solid.blend[v] * 3 + k]) / 2
    for (const v of crossings ?? []) CROSSING.toArray(rgb, v * 3)
    color.needsUpdate = true
  }, [solid, solidGeometry, geometry, crossings, overlay, tick, disk.fieldRevision])
  useEffect(() => () => solidGeometry?.dispose(), [solidGeometry])
  // The print check colors the sheet and the solid alike. Its shader is compiled into both materials once and switched
  // on and off with a uniform, so turning it on doesn't rebuild them.
  const [printShader] = useState(createPrintShader)
  useLayoutEffect(() => printShader.update(print ?? null), [printShader, print])
  const marks = print?.marks
  const lowPoints = useMemo(() => {
    const points = new BufferGeometry()
    points.setAttribute('position', new BufferAttribute(Float32Array.from((marks ?? []).flat()), 3))
    return points
  }, [marks])
  useEffect(() => () => lowPoints.dispose(), [lowPoints])

  const ghostGeometry = useMemo(() => {
    if (!ghost) return null
    const mesh = new BufferGeometry()
    mesh.setAttribute('position', new BufferAttribute(disk.referencePositions.slice(), 3))
    mesh.setIndex(new BufferAttribute(indices, 1))
    return mesh
  }, [ghost, disk, indices])
  useEffect(() => () => ghostGeometry?.dispose(), [ghostGeometry])

  // The solid hides the sheet and the lines on it.
  const showCells = (view === 'cells' || view === 'fans') && !solid
  const cells = useCellDiagram(disk, { imported, show: showCells, fans: view === 'fans' })
  const [cellShader] = useState(createCellShader)
  // Runs after the layout effect above, which has put the sheet as it's drawn now, preview offset and all, in geometry.
  useLayoutEffect(() => {
    if (showCells) cellShader.update((geometry.getAttribute('position') as BufferAttribute).array as Float32Array)
  }, [cellShader, showCells, positions, geometry, geometryRevision, offset])
  useEffect(() => () => cellShader.dispose(), [cellShader])

  const rimOutline = useMemo(() => {
    if (!rimEdges) return null
    const outline = new BufferGeometry()
    const coordinates = new Float32Array(rimEdges.length * 3)
    rimEdges.forEach((vertex, i) => coordinates.set(positions.subarray(vertex * 3, vertex * 3 + 3), i * 3))
    outline.setAttribute('position', new BufferAttribute(coordinates, 3))
    return outline
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rimEdges, positions, geometryRevision])
  useEffect(() => () => rimOutline?.dispose(), [rimOutline])
  // All the borders, thin; the chosen loops and the one under the pointer, thicker, on top.
  const borderLines = useMemo(() => {
    if (!borders) return null
    const lines = new BufferGeometry(), count = borders.sharp.length + borders.smooth.length
    const xyz = new Float32Array(count * 3), rgb = new Float32Array(count * 3)
    let k = 0
    for (const [edges, color] of [[borders.smooth, SMOOTH_BORDER], [borders.sharp, SHARP_BORDER]] as const) for (const v of edges) {
      xyz.set(positions.subarray(v * 3, v * 3 + 3), k * 3); color.toArray(rgb, k * 3); k++
    }
    lines.setAttribute('position', new BufferAttribute(xyz, 3))
    lines.setAttribute('color', new BufferAttribute(rgb, 3))
    return lines
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [borders, positions, geometryRevision])
  useEffect(() => () => borderLines?.dispose(), [borderLines])
  const loopLines = useMemo(() => {
    const points = (edges: Uint32Array) => Array.from(edges, v => [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]] as [number, number, number])
    return [...(chosen ?? []).filter(loop => loop.edges.length).map(loop => ({ points: points(loop.edges), color: loop.action === 'round' ? ROUND_EDGE : KEEP_EDGE })),
      ...(hoverLoop?.length ? [{ points: points(hoverLoop), color: HOVER_EDGE }] : [])]
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen, hoverLoop, positions, geometryRevision])

  // Point and line layer markers, drawn on the grown surface at the nearest starting vertex.
  const markers = useMemo(() => {
    const rest = disk.referencePositions
    const at = (point: Vec3) => {
      const v = nearestRest(rest, point)
      return new Vector3(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2])
    }
    const points = layers.filter(layer => layer.kind === 'point' && layer.visible).map(layer => layer.kind === 'point' && ({
      id: layer.id, at: at(layer.center), radius: layer.radius, selected: layer.id === selectedLayerId,
    })).filter(Boolean) as { id: string; at: Vector3; radius: number; selected: boolean }[]
    const lines = layers.filter(layer => layer.kind === 'line' && layer.visible && layer.points.length).map(layer => {
      if (layer.kind !== 'line') return null
      const geometry = new BufferGeometry().setFromPoints(layer.points.map(at))
      return { id: layer.id, line: new Line(geometry, new LineBasicMaterial({ color: layer.id === selectedLayerId ? '#ffd66a' : '#f5c4b3', depthTest: false })) }
    }).filter(Boolean) as { id: string; line: Line }[]
    return { points, lines }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layers, selectedLayerId, disk, positions, geometryRevision])
  useEffect(() => () => markers.lines.forEach(({ line }) => { line.geometry.dispose(); (line.material as LineBasicMaterial).dispose() }), [markers])

  const [hover, setHover] = useState<{ point: Vec3; normal: Vec3 } | null>(null)
  const brushing = canEdit && (tool === 'paint' || tool === 'erase' || tool === 'smooth')
  const placing = canEdit && (tool === 'point' || tool === 'line')
  const picking = canEdit && tool === 'edges'
  const axis = useMemo(() => verticalAxis(positions),
  // eslint-disable-next-line react-hooks/exhaustive-deps
    [positions, geometryRevision])
  const rings = useMemo(() => !brushing || !hover ? [] : symmetricPoints(hover.point, hover.normal, brush, axis).map(({ point, normal }) => ({
    position: new Vector3(...point),
    quaternion: new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(...normal).normalize()),
  })), [brushing, hover, brush, axis])
  const stroke = useRef(false)
  const surfaceHit = (event: ThreeEvent<PointerEvent>) => {
    const normal = event.face?.normal ?? new Vector3(0, 1, 0)
    return { point: event.point.toArray() as Vec3, normal: normal.toArray() as Vec3 }
  }
  const handleMove = (event: ThreeEvent<PointerEvent>, down = false) => {
    if (!brushing || event.faceIndex == null) return
    const hit = surfaceHit(event)
    setHover(hit)
    if ((event.buttons & 1) === 0) { stroke.current = false; return }
    event.stopPropagation()
    const pressure = event.nativeEvent.pointerType === 'pen' ? Math.max(0.1, event.nativeEvent.pressure) : 1
    const points = symmetricPoints(hit.point, hit.normal, brush, axis).map(({ point }, i) => ({ face: i === 0 ? event.faceIndex! : -1, point }))
    props.onStroke(points, pressure, down || !stroke.current)
    stroke.current = true
  }
  return <group>
    <mesh geometry={geometry}
      onPointerDown={event => {
        if (picking && event.button === 0) {
          event.stopPropagation()
          const { shiftKey, altKey, pointerType } = event.nativeEvent
          props.onEdgePick?.(event.point.toArray() as Vec3, pointerType !== 'mouse' ? 'toggle' : shiftKey ? 'add' : altKey ? 'remove' : 'set')
          return
        }
        if (placing && event.button === 0) {
          event.stopPropagation()
          props.onPlace(event.point.toArray() as Vec3)
          return
        }
        handleMove(event, true)
      }}
      onPointerMove={event => { if (picking) props.onEdgeHover?.(event.point.toArray() as Vec3); else handleMove(event) }}
      onPointerUp={() => { stroke.current = false }}
      onPointerOut={() => { setHover(null); if (picking) props.onEdgeHover?.(null) }}>
      {/* Hidden under the solid, but still the surface that brushes and point placement hit. A new material when
          the shading changes: three.js only rebuilds a shader for flat shading when the material is new, and an
          STL that replaced the disk otherwise drew without light from the lamp, in flat grey. */}
      <meshStandardMaterial key={flat ? 'flat' : 'smooth'} vertexColors flatShading={flat} side={DoubleSide} roughness={0.85}
        polygonOffset polygonOffsetFactor={2} visible={!solidGeometry}
        onBeforeCompile={printShader.onBeforeCompile} customProgramCacheKey={printShader.cacheKey} />
    </mesh>
    {solidGeometry && <mesh geometry={solidGeometry}><meshStandardMaterial key={imported && !solid?.smooth ? 'flat' : 'smooth'} vertexColors
      flatShading={imported && !solid?.smooth} roughness={0.85}
      onBeforeCompile={printShader.onBeforeCompile} customProgramCacheKey={printShader.cacheKey} /></mesh>}
    {solidGeometry ? null : view === 'triangles'
      ? <mesh geometry={geometry}><meshBasicMaterial color="#294557" wireframe /></mesh>
      : cells && <CellLines diagram={cells} shader={cellShader} fans={view === 'fans'} />}
    {ghostGeometry && <mesh geometry={ghostGeometry} renderOrder={1}>
      <meshBasicMaterial color="#9fb4c8" wireframe transparent opacity={0.22} depthWrite={false} />
    </mesh>}
    {rings.map((ring, i) => <group key={i} position={ring.position} quaternion={ring.quaternion} renderOrder={4}>
      <mesh><ringGeometry args={[brush.radius * 0.96, brush.radius, 48]} /><meshBasicMaterial color={tool === 'erase' ? '#79d9ff' : tool === 'smooth' ? '#c9f2c7' : '#ffd66a'} side={DoubleSide} depthTest={false} transparent opacity={i ? 0.5 : 0.95} /></mesh>
      {brush.hardness > 0.05 && <mesh><ringGeometry args={[brush.radius * brush.hardness * 0.97, brush.radius * brush.hardness, 48]} /><meshBasicMaterial color="#ffffff" side={DoubleSide} depthTest={false} transparent opacity={0.35} /></mesh>}
    </group>)}
    {markers.points.map(marker => <mesh key={marker.id} position={marker.at} renderOrder={3}>
      <sphereGeometry args={[marker.radius, 24, 12]} />
      <meshBasicMaterial color={marker.selected ? '#ffd66a' : '#f5c4b3'} wireframe transparent opacity={marker.selected ? 0.45 : 0.2} depthWrite={false} />
    </mesh>)}
    {markers.lines.map(({ id, line }) => <primitive key={id} object={line} />)}
    {rimOutline && <lineSegments geometry={rimOutline} renderOrder={2}><lineBasicMaterial color="#ffd66a" depthTest={false} /></lineSegments>}
    {borderLines && <lineSegments geometry={borderLines} renderOrder={2}><lineBasicMaterial vertexColors /></lineSegments>}
    {loopLines.map((loop, i) => <FatLine key={i} points={loop.points} segments color={loop.color} lineWidth={3} renderOrder={3} />)}
    {/* Low points hanging in the air: dots of one size on screen, drawn through the model so the ones underneath show
        from above too. */}
    {marks && marks.length > 0 && <points geometry={lowPoints} renderOrder={5}>
      <pointsMaterial map={lowPointDot()} size={12} sizeAttenuation={false} transparent alphaTest={0.5} depthTest={false} />
    </points>}
  </group>
}

export function Viewport(props: SheetProps & {
  gravityArrow: [Vector3, Vector3, number, string, number, number] | null
  cameraKey: number
  // Changes each time the view should turn to look at the model from below.
  belowKey?: number
  // Turn it as it grows, while it's on, and while the view goes back after it.
  turn?: { id: number; View: ComponentType<TurnerProps>; props: Omit<TurnerProps, 'brushing' | 'modelRef' | 'controlsRef' | 'releaseRef'> } | null
  // Called if drawing the view fails.
  onFail: () => void
}) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null)
  // The browser can take the graphics chip away from the view: after sleep, when a driver restarts, or when memory runs
  // short. It usually gives it back at once, and three.js draws everything again, so this speaks up only after a second.
  // Showing the view again starts a new canvas; the old one, off the page, reports its own loss as it is cleaned up.
  const [lost, setLost] = useState(false), [canvasKey, setCanvasKey] = useState(0)
  const watchContext = ({ gl }: { gl: WebGLRenderer }) => {
    const canvas = gl.domElement
    canvas.addEventListener('webglcontextlost', () => setTimeout(() => { if (canvas.isConnected && gl.getContext().isContextLost()) setLost(true) }, 1000))
    canvas.addEventListener('webglcontextrestored', () => setLost(false))
  }
  // Frame goes back to the first view, and farther out along it when the model has outgrown it.
  const framed = useRef(props.disk)
  useEffect(() => { framed.current = props.disk })
  // Gives the camera back as it was before Turn it as it grows, at once.
  const releaseTurn = useRef<(() => void) | null>(null)
  useEffect(() => {
    const orbit = controls.current
    if (!props.cameraKey || !orbit) return
    releaseTurn.current?.()
    // The view glides on for a moment after a drag, and would drift away from here: an update without damping ends that.
    orbit.enableDamping = false
    orbit.update()
    orbit.enableDamping = true
    orbit.reset()
    const points = framed.current.positions, camera = orbit.object as PerspectiveCamera
    const back = camera.position.clone().sub(orbit.target), { middle, fits, distance } = fitCamera(orbit.domElement as HTMLElement, camera, points, back)
    if (fits) return
    orbit.target.set(...middle)
    camera.position.copy(orbit.target).add(back.setLength(distance))
    orbit.update()
  }, [props.cameraKey])
  // From below and a little to the side, at the same distance, so the undersides that need support face the camera.
  useEffect(() => {
    const orbit = controls.current
    if (!props.belowKey || !orbit) return
    const distance = orbit.object.position.distanceTo(orbit.target)
    orbit.object.position.copy(orbit.target).add(new Vector3(0.45, -0.85, 0.6).normalize().multiplyScalar(distance))
    orbit.update()
  }, [props.belowKey])
  const editing = props.canEdit && props.tool !== 'orbit'
  return <div className="stage-canvas" style={{ cursor: editing ? 'crosshair' : 'grab' }}>
    <ViewBoundary onFail={props.onFail}>
      <Canvas key={canvasKey} onCreated={watchContext} camera={{ position: [0, 3.4, 3.4], fov: 48 }} gl={RENDERER} role="img"
        aria-label="3D view of the growing surface. Drag to orbit, scroll to zoom. Use the controls to step, play, and inspect growth.">
        <ambientLight intensity={1} /><CameraLamp />
        <Sheet {...props} />
        {props.gravityArrow && !props.turn && <arrowHelper args={props.gravityArrow} />}
        {props.turn && <props.turn.View key={props.turn.id} {...props.turn.props} brushing={editing} modelRef={framed} controlsRef={controls} releaseRef={releaseTurn} />}
        {/* While editing, one finger paints and two fingers zoom and turn. */}
        <OrbitControls ref={controls} makeDefault
          touches={editing ? { ONE: undefined, TWO: TOUCH.DOLLY_ROTATE } : { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN }}
          mouseButtons={editing
          ? { LEFT: undefined, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE }
          : { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN }} />
      </Canvas>
      {lost && <ViewCard onRetry={() => { setLost(false); setCanvasKey(key => key + 1) }}>The graphics chip stopped drawing the 3D view. This can happen after sleep, or when memory runs low. Your model is safe, and the view usually comes back by itself. If it doesn't, show it again.</ViewCard>}
    </ViewBoundary>
  </div>
}
