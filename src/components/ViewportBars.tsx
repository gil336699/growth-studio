import type { BrushSettings, DiskView, Overlay } from '../lib/diskProject'
import { PRINT_ANGLE_RANGE } from '../lib/printCheck'
import { rangeFill } from '../lib/rangeFill'
import type { Tool } from '../lib/tools'
import { useMediaQuery } from '../lib/useMediaQuery'
import { Term } from './Term'

type Props = {
  tool: Tool
  brush: BrushSettings
  canUndo: boolean
  // Undo takes back what Turn it as it grows did, before any stroke.
  undoesTurn: boolean
  // Turn it as it grows is on, with its ways out.
  turning: { onDone: () => void; onPutBack: () => void } | null
  touchScreen: boolean
  overlay: Overlay
  view: DiskView
  ghost: boolean
  // The print check's support angle and what it counted, shown while the Print check color is on.
  printAngle: number
  printReadout: string
  // Whether the shape is still changing, when a screen reader would read every new count out.
  changing: boolean
  onPrintAngle: (angle: number) => void
  onBelow: () => void
  // What a point or line tool is placing, shown with a Done button.
  placing: string | null
  // Whether the shape has edges to choose, and what the Edges tool says while it's on.
  canEdges: boolean
  edgesHint: string | null
  onTool: (tool: Tool) => void
  onBrush: (brush: BrushSettings) => void
  onUndo: () => void
  onOverlay: (overlay: Overlay) => void
  onView: (view: DiskView) => void
  onGhost: (ghost: boolean) => void
  onFrame: () => void
}

const TOOLS = [
  ['orbit', 'Orbit', 'O', 'Drag to turn the view, right-drag to pan, and scroll to zoom.'],
  ['paint', 'Paint', 'B', 'Brush growth onto the model. Works while it grows, and pen pressure sets strength.'],
  ['erase', 'Erase', 'E', 'Remove paint and block the other layers wherever you brush. To take back paint only, use Undo.'],
  ['smooth', 'Smooth', 'S', 'Soften the edges of painted growth.'],
  ['edges', 'Edges', 'D', 'Click an edge of the starting shape to choose just its loop, to keep sharp or round on the print. Shift-click adds a loop, Option-click removes one.'],
] as const
const percent = (value: number) => `${Math.round(value * 100)}%`

function BarSlider({ label, value, display, min, max, step, title, shortcut, onChange }: {
  label: string; value: number; display: string; min: number; max: number; step: number; title: string; shortcut?: string
  onChange: (value: number) => void
}) {
  return <label className="bar-slider" data-tip={title} data-key={shortcut}><span>{label} <b>{display}</b></span>
    <input type="range" min={min} max={max} step={step} value={value} style={rangeFill(value, min, max)} onChange={event => onChange(event.currentTarget.valueAsNumber)} />
  </label>
}

// Floating controls over the 3D view: tools on the left and display options on the right, with brush settings below.
export function ViewportBars(props: Props) {
  const { tool, brush } = props
  const brushing = tool === 'paint' || tool === 'erase' || tool === 'smooth'
  const set = (patch: Partial<BrushSettings>) => props.onBrush({ ...brush, ...patch })
  // On a phone the tools fill their bar, so Undo stands with the brush's settings, where the finger is.
  const phone = useMediaQuery('(max-width: 599px)')
  const undo = <button type="button" disabled={!props.canUndo} aria-label={props.undoesTurn ? 'Undo Turn it as it grows' : 'Undo brush stroke'} data-key="⌘Z"
    data-tip={props.undoesTurn ? 'Put the model back as it was before Turn it as it grows.' : props.canUndo ? 'Undo the last brush stroke.' : 'No brush strokes to undo yet.'} onClick={props.onUndo}>Undo</button>
  return <div className="viewport-bars">
    <div className="viewport-bar-row">
      <div className="floating-bar glass" role="group" aria-label="Viewport tools">
        {TOOLS.map(([value, label, key, title]) => {
          const off = value === 'edges' && !props.canEdges
          return <button key={value} type="button" aria-pressed={tool === value} data-key={key} disabled={off}
            data-tip={off ? 'Edges are for an uploaded STL: the built-in brain and the default disk have no designed edges.' : title}
            onClick={() => props.onTool(value)}>{label}</button>
        })}
        {!phone && <><span className="bar-divider" aria-hidden="true" />{undo}</>}
      </div>
      <div className="floating-bar glass view-bar" role="group" aria-label="Display">
        <label className="bar-select" data-key="G"
          data-tip="Color the model by where it grows now (Field), where it has grown (Grown), where folds touched (Contact), or what needs support to print (Print check)."><span aria-hidden="true">Color</span>
          <select aria-label="Color overlay" value={props.overlay} onChange={event => props.onOverlay(event.currentTarget.value as Overlay)}>
            <option value="field">Field</option><option value="growth">Grown</option><option value="contact">Contact</option><option value="print">Print check</option><option value="none">Plain</option>
          </select>
        </label>
        <label className="bar-select" data-key="1–4"
          data-tip="What is drawn on the surface. Surface: no lines. Triangles: the mesh that grows. Voronoi: the cells around its points. Cell fans: those cells, with lines to their centers."><span aria-hidden="true">Mesh</span>
          <select aria-label="Mesh view" value={props.view} onChange={event => props.onView(event.currentTarget.value as DiskView)}>
            <option value="smooth">Surface</option><option value="triangles">Triangles</option><option value="cells">Voronoi</option><option value="fans">Cell fans</option>
          </select>
        </label>
        <button type="button" aria-pressed={props.ghost} data-tip="Show the starting shape as a faint wireframe, to compare with the grown form." onClick={() => props.onGhost(!props.ghost)}>Ghost</button>
        <button type="button" data-tip="Fit the whole model in the view." data-key="F" onClick={props.onFrame}>Frame</button>
      </div>
    </div>
    {brushing && <div className="floating-bar glass brush-bar" role="group" aria-label="Brush settings">
      <BarSlider label="Size" value={brush.radius} display={percent(brush.radius)} min={0.02} max={0.6} step={0.01}
        title="Brush radius, as a share of the model radius." shortcut="[ ]" onChange={radius => set({ radius })} />
      <BarSlider label="Strength" value={brush.strength} display={percent(brush.strength)} min={0.05} max={1} step={0.05}
        title="How much growth one pass adds or removes. Pen pressure scales it." onChange={strength => set({ strength })} />
      <BarSlider label="Hardness" value={brush.hardness} display={percent(brush.hardness)} min={0} max={0.95} step={0.05}
        title="Soft brushes fade toward the edge. Hard brushes paint evenly to the inner ring." onChange={hardness => set({ hardness })} />
      <div className="bar-segment" role="group" aria-labelledby="symmetry-label">
        <span id="symmetry-label"><Term tip="Repeat each stroke: mirrored across an upright plane through the middle, or around the vertical axis.">Symmetry</Term></span>
        <div>
          {(['off', 'mirror', 'radial'] as const).map(value => <button key={value} type="button" aria-pressed={brush.symmetry === value}
            data-tip={value === 'off' ? 'Paint one place.' : value === 'mirror' ? 'Mirror strokes across an upright plane through the middle.' : 'Repeat strokes around the vertical axis.'}
            onClick={() => set({ symmetry: value })}>{value === 'off' ? 'Off' : value === 'mirror' ? 'Mirror' : 'Radial'}</button>)}
        </div>
      </div>
      {brush.symmetry === 'radial' && <BarSlider label="Copies" value={brush.copies} display={String(brush.copies)} min={2} max={12} step={1}
        title="How many times a stroke repeats around the model." onChange={copies => set({ copies })} />}
      {phone && undo}
    </div>}
    {props.overlay === 'print' && <div className="floating-bar glass print-bar" role="group" aria-label="Print check">
      <BarSlider label="Support angle" value={props.printAngle} display={`${props.printAngle}°`} min={PRINT_ANGLE_RANGE[0]} max={PRINT_ANGLE_RANGE[1]} step={1}
        title="Surfaces that face down and lean out flatter than this, counted up from the bed, need support. 30° is Bambu Studio's default, 45° the classic rule." onChange={props.onPrintAngle} />
      <button type="button" disabled={Boolean(props.turning)} data-tip={props.turning ? 'Turn the model over yourself.' : 'Turn the view to look at the model from below, where supports go. Frame turns it back.'} onClick={props.onBelow}>From below</button>
      <span className="print-readout" role={props.changing ? undefined : 'status'} data-tip="Counted on the surface in the 3D view: the wall or print solid when it's shown, otherwise the sheet, as a wall with two sides. A slicer may differ a little: it skips small overhangs, and adds supports only when they're switched on.">{props.printReadout}</span>
    </div>}
    {props.turning && <div className="floating-bar glass placing-bar turn-bar" role="group" aria-label="Turn it as it grows">
      <span role="status">{brushing ? (props.touchScreen ? 'One finger brushes. Choose Orbit to turn the model.' : 'Right-drag to turn the model. Its growth hangs toward the floor.')
        : `${props.touchScreen ? 'Drag' : 'Drag, or press the arrow keys,'} to turn the model. Its growth hangs toward the floor.`}</span>
      <button type="button" className="quiet" data-tip="Go back to the model as it was before you started." onClick={props.turning.onPutBack}>Put it back</button>
      <button type="button" data-tip="Stop growing and keep this shape. Gravity goes back to your own setting." data-key="Esc" onClick={props.turning.onDone}>Done</button>
    </div>}
    {props.edgesHint && <div className="floating-bar glass placing-bar edges-bar" role="group" aria-label="Edges">
      <span role="status">{props.edgesHint}</span>
      <button type="button" data-tip="Go back to orbiting. The print card's Edges list keeps the loops chosen." data-key="Esc" onClick={() => props.onTool('orbit')}>Done</button>
    </div>}
    {props.placing && <div className="floating-bar glass placing-bar" role="group" aria-label="Placing">
      <span>{props.placing}</span>
      <button type="button" data-tip="Finish placing and go back to orbiting." data-key="Esc" onClick={() => props.onTool('orbit')}>Done</button>
    </div>}
  </div>
}
