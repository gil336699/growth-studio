import { useEffect, useRef, useState } from 'react'
import { drawThumbnail } from '../lib/thumbnail'
import { VARIED, variantValues, type Varied } from '../lib/variants'
import type { VariantMessage, VariantRequest } from '../lib/variants.worker'
import type { DISK_DEFAULTS, DiskSnapshot } from '../physics/growingDisk'
import type { GrowthLayer } from '../physics/growthLayers'
import type { DiskSession } from '../lib/diskSession'
import { historyTo, type Snap } from '../lib/playback'

type Mechanics = typeof DISK_DEFAULTS
type Result = { value: number; label: string; done: number; snapshot?: DiskSnapshot; strain?: number; error?: string }

export function Variants({ disk, model, timeline, changes, source, mechanics, mmPerUnit, layers, onUse }: {
  disk: DiskSession
  // Changes with the model: variants belong to the one they grew from.
  model: number
  timeline: Snap[]
  // Counts what was painted or set since the model was opened.
  changes: number
  source: { positions: Float32Array; indices: Uint32Array } | null
  mechanics: Mechanics
  // Real millimeters in one of the solver's units, for the settings whose sliders are in mm.
  mmPerUnit: number
  layers: GrowthLayer[]
  // history: the timeline up to the shape they grew from; changes: the count then.
  onUse: (snapshot: DiskSnapshot, mechanics: Mechanics, layers: GrowthLayer[], history: Snap[], changes: number) => void
}) {
  const [parameter, setParameter] = useState<Varied>('width')
  const [steps, setSteps] = useState(200)
  const [results, setResults] = useState<Result[]>([])
  const [settings, setSettings] = useState<{ mechanics: Mechanics; layers: GrowthLayer[]; history: Snap[]; changes: number }[]>([])
  const [shownModel, setShownModel] = useState(model)
  if (shownModel !== model) { setShownModel(model); setResults([]); setSettings([]) }
  const workers = useRef<Worker[]>([])
  const canvases = useRef<(HTMLCanvasElement | null)[]>([])
  const rimLayers = layers.filter(layer => layer.kind === 'rim')
  // Width needs a rim layer and Core firmness a core; without them, vary Bend stiffness instead of four identical copies.
  const unavailable = (key: Varied) => (key === 'width' && !rimLayers.length) || (key === 'coreStiffness' && !mechanics.coreStiffness)
  const effective: Varied = unavailable(parameter) ? 'bending' : parameter
  const base = effective === 'width' ? rimLayers[0]?.kind === 'rim' ? rimLayers[0].width : 0.16 : mechanics[effective]
  const running = results.some(result => !result.snapshot && !result.error)
  const modelNow = useRef(model)
  useEffect(() => { modelNow.current = model; return () => workers.current.forEach(worker => worker.terminate()) }, [model])
  useEffect(() => {
    results.forEach((result, i) => {
      const canvas = canvases.current[i]
      if (canvas && result.snapshot) drawThumbnail(canvas, result.snapshot.positions, result.snapshot.indices, result.snapshot.field)
    })
  }, [results])

  const run = async () => {
    workers.current.forEach(worker => worker.terminate())
    const start = await disk.requestSnap(), { snapshot } = start
    if (modelNow.current !== model) return
    const variants = variantValues(effective, base).map(value => {
      // Every rim layer changes in the same proportion as the first, whose width is the one shown.
      const nextLayers = effective === 'width'
        ? layers.map(layer => layer.kind === 'rim' ? { ...layer, width: Math.min(0.8, Math.max(0.03, layer.width * value / base)) } : layer)
        : layers
      const nextMechanics = effective === 'width' ? mechanics : { ...mechanics, [effective]: value }
      return { value, layers: nextLayers, mechanics: nextMechanics }
    })
    const history = historyTo(timeline, start)
    setSettings(variants.map(({ mechanics, layers }) => ({ mechanics, layers, history, changes })))
    setResults(variants.map(({ value }) => ({ value, label: VARIED[effective].format(value, mmPerUnit), done: 0 })))
    workers.current = variants.map((variant, id) => {
      const worker = new Worker(new URL('../lib/variants.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }: MessageEvent<VariantMessage>) => setResults(current => current.map((result, i) => {
        if (i !== data.id) return result
        if (data.kind === 'progress') return { ...result, done: data.done }
        if (data.kind === 'done') { worker.terminate(); return { ...result, done: steps, snapshot: data.snapshot, strain: data.strain } }
        worker.terminate()
        return { ...result, error: data.message }
      }))
      // Its script didn't load, as in a page left open while a new version went live.
      worker.onerror = event => {
        event.preventDefault()
        setResults(current => current.map((result, i) => i === id ? { ...result, error: 'Couldn’t start. Save the project, then reload the page.' } : result))
      }
      worker.postMessage({ id, source, snapshot, mechanics: variant.mechanics, layers: variant.layers, steps } satisfies VariantRequest)
      return worker
    })
  }

  return <section><h2>Explore variants</h2>
    <p className="hint">Grow four versions from the current shape that differ in one setting, then continue the one you like.</p>
    <label data-tip="Which setting changes between the four variants.">Vary
      <select value={effective} disabled={running} onChange={event => setParameter(event.currentTarget.value as Varied)}>
        {(Object.keys(VARIED) as Varied[]).map(key => <option key={key} value={key} disabled={unavailable(key)}>{VARIED[key].label}</option>)}
      </select>
    </label>
    <label data-tip="How long each variant grows. Longer shows more difference but takes more time.">Steps per variant
      <select value={steps} disabled={running} onChange={event => setSteps(Number(event.currentTarget.value))}>
        {[100, 200, 400].map(value => <option key={value} value={value}>{value}</option>)}
      </select>
    </label>
    <button type="button" className="wide" disabled={running} onClick={() => void run()}
      data-tip="Grow four versions from the current shape in the background, each with its own value of the chosen setting.">{running ? 'Growing variants…' : 'Grow 4 variants'}</button>
    {results.length > 0 && <div className="variant-grid">
      {results.map((result, i) => <figure key={i} className="variant">
        <canvas ref={element => { canvases.current[i] = element }} width={150} height={120} aria-label={`Variant with ${VARIED[effective].label} ${result.label}`} />
        <figcaption>
          <span>{result.label}</span>
          {result.error ? <small role="alert">{result.error}</small>
            : result.snapshot ? <button type="button" data-tip="Continue from this variant, with its settings." onClick={() => onUse(result.snapshot!, settings[i].mechanics, settings[i].layers, settings[i].history, settings[i].changes)}>Use</button>
              : <small>{Math.round(result.done / steps * 100)}%</small>}
        </figcaption>
      </figure>)}
    </div>}
  </section>
}
