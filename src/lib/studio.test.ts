import { describe, expect, it } from 'vitest'
import { DISK_DEFAULTS, diskGravityDirection } from '../physics/growingDisk'
import { createLayer, validLayers } from '../physics/growthLayers'
import { brainLayers, foldMechanics } from './brain'
import { BRUSH_DEFAULTS, STOP_DEFAULTS, type Phase, type StopAt } from './diskProject'
import { formSize, rimWaves } from './formReadouts'
import { applyPresetTo, FOLD_MESH, presetIn, PRESETS, takeOff, takeOffPhases, takeOffStop, type Applied } from './presets'
import { symmetricPoints } from './symmetry'

// A ring of rim vertices whose height follows a wave with the given count.
function wavyRim(waves: number, count = 120) {
  const rest: number[] = [], positions: number[] = []
  for (let i = 0; i < count; i++) {
    const angle = 2 * Math.PI * i / count
    rest.push(Math.cos(angle), 0, Math.sin(angle))
    positions.push(Math.cos(angle), 0.2 * Math.sin(waves * angle), Math.sin(angle))
  }
  return { rim: { vertices: Array.from({ length: count }, (_, i) => i) }, rest, positions }
}

it('counts waves around a rim and ignores a flat rim', () => {
  for (const waves of [3, 5, 8]) {
    const { rim, rest, positions } = wavyRim(waves)
    expect(rimWaves(rim, rest, positions)).toBe(waves)
  }
  const flat = wavyRim(0)
  expect(rimWaves(flat.rim, flat.rest, flat.positions)).toBe(0)
})

it('reports size against the starting shape and in millimeters', () => {
  const rest = [0, 0, 0, 1, 1, 1]
  const grown = [0, 0, 0, 2, 2, 2]
  const size = formSize(grown, rest, 10)
  expect(size.multiple).toBeCloseTo(2, 6)
  expect(size.millimeters).toEqual([20, 20, 20])
})

it('builds valid layers for every preset on disks and vases', () => {
  for (const preset of PRESETS) {
    for (const rims of [0, 1, 2]) {
      const { layers } = preset.build(rims)
      expect(validLayers(JSON.parse(JSON.stringify(layers)))).toBe(true)
      expect(layers.filter(layer => layer.kind === 'paint')).toHaveLength(1)
    }
  }
})

it('repeats brush points around the vertical axis and mirrors them', () => {
  const radial = symmetricPoints([1, 0.5, 0], [1, 0, 0], { ...BRUSH_DEFAULTS, symmetry: 'radial', copies: 4 }, [0, 0])
  expect(radial).toHaveLength(4)
  expect(radial[1].point.map(v => +v.toFixed(6))).toEqual([0, 0.5, 1])
  expect(radial[2].point.map(v => +v.toFixed(6))).toEqual([-1, 0.5, 0])
  const mirror = symmetricPoints([1, 0.5, 0.3], [1, 0, 0], { ...BRUSH_DEFAULTS, symmetry: 'mirror' }, [0.5, 0])
  expect(mirror[1].point).toEqual([0, 0.5, 0.3])
})

it('grows the upright Collar like the Collar, with gravity pulling straight up instead of down', () => {
  const collar = PRESETS.find(preset => preset.id === 'collar')!.build(2)
  const upright = PRESETS.find(preset => preset.id === 'collar-upright')!.build(2)
  expect(diskGravityDirection({ ...DISK_DEFAULTS, ...collar.mechanics })[1]).toBeCloseTo(-1, 9)
  expect(diskGravityDirection({ ...DISK_DEFAULTS, ...upright.mechanics })[1]).toBeCloseTo(1, 9)
  expect({ ...collar.mechanics, gravityTilt: 180 }).toEqual(upright.mechanics)
  expect(upright.stopAt).toEqual(collar.stopAt)
})

describe('applying one preset after another', () => {
  const built = (id: string) => PRESETS.find(preset => preset.id === id)!.build(1), folds = built('brain')
  // The settings as the app keeps them, and a preset applied to them as it does: Brain folds also fits the mesh to its
  // folds, and holds a flat bottom still.
  type State = { mechanics: typeof DISK_DEFAULTS; stopAt: StopAt; phases: Phase[]; grown: boolean; edge: number; last: Applied | null }
  const fresh: State = { mechanics: DISK_DEFAULTS, stopAt: STOP_DEFAULTS, phases: [], grown: false, edge: DISK_DEFAULTS.remeshLength, last: null }
  const use = (now: State, id: string): State => {
    const last = applyPresetTo(now, id, built(id), now.last)
    if (id === 'brain') last.made = { ...foldMechanics(last.made, 'medium', now.edge), holdStill: 1 }
    return { ...now, mechanics: last.made, stopAt: last.stop.made, phases: last.phases.made, last }
  }
  const settings = ({ mechanics, stopAt, phases }: State) => ({ mechanics, stopAt, phases })

  it('gives what the second gives on its own, after any other, however many times', () => {
    expect(settings(use(fresh, 'brain')).mechanics).toMatchObject({ detailScale: 3.5, holdStill: 1 })
    for (const { id: first } of PRESETS) for (const { id: second } of PRESETS) {
      const alone = settings(use(fresh, second)), after = use(use(fresh, first), second)
      expect(settings(after), `${second} after ${first}`).toEqual(alone)
      expect(settings(use(use(after, first), second)), `${first} and ${second}, twice`).toEqual(alone)
      // Taken off again, as for the next surface, nothing is left of either.
      expect(takeOff(after.mechanics, after.last)).toEqual(DISK_DEFAULTS)
      expect(takeOffStop(after.stopAt, after.last)).toEqual(STOP_DEFAULTS)
      expect(takeOffPhases(after.phases, after.last)).toEqual([])
    }
  })

  it('keeps what you changed yourself, before a preset or after it', () => {
    const own = { ...fresh, mechanics: { ...DISK_DEFAULTS, damping: 0.3, remeshLength: 0.12 }, stopAt: { kind: 'size', value: 3 } as const }
    const on = use(own, 'brain')
    expect(on.mechanics.remeshLength).not.toBe(0.12)
    expect(use(on, 'lettuce').mechanics).toEqual({ ...own.mechanics, ...built('lettuce').mechanics })
    expect(takeOffStop(on.stopAt, on.last)).toEqual(own.stopAt)
    // The split length and the stop set after Brain folds stay; what it set itself goes.
    const changed = { ...on, mechanics: { ...on.mechanics, remeshLength: 0.1 }, stopAt: { kind: 'step', value: 500 } as const }
    expect(use(changed, 'lettuce').mechanics).toEqual({ ...own.mechanics, remeshLength: 0.1, ...built('lettuce').mechanics })
    expect(takeOff(changed.mechanics, changed.last)).toEqual({ ...own.mechanics, remeshLength: 0.1 })
    expect(takeOffStop(changed.stopAt, changed.last)).toEqual(changed.stopAt)
    expect(takeOffStop({ kind: 'strain', value: on.stopAt.value }, on.last)).toEqual({ kind: 'strain', value: on.stopAt.value })
  })

  it('leaves the mesh of a grown surface as fine as its folds are, until Reset', () => {
    const on = { ...use(fresh, 'brain'), grown: true }, next = use(on, 'lettuce'), mesh = Object.fromEntries(FOLD_MESH.map(name => [name, on.mechanics[name]]))
    expect(next.mechanics).toEqual({ ...DISK_DEFAULTS, ...mesh, ...built('lettuce').mechanics })
    expect(takeOff(next.mechanics, next.last, FOLD_MESH)).toEqual({ ...DISK_DEFAULTS, ...built('lettuce').mechanics })
    // Reset meshes the surface for the folds. It still knows the length it had before them, however often they are chosen.
    expect(use({ ...on, grown: false, edge: on.mechanics.remeshLength }, 'brain').last!.edge).toBe(fresh.edge)
  })

  it('knows the preset in an older project, which does not say what was there before', () => {
    for (const { id } of PRESETS) {
      const { mechanics, stopAt, phases } = use(fresh, id), last = presetIn(mechanics, built(id).layers, fresh.edge)
      expect(last?.id).toBe(id)
      for (const { id: next } of PRESETS) {
        expect(settings(use({ ...fresh, mechanics, stopAt, phases, last }, next)), `${next} after ${id}`).toEqual(settings(use(fresh, next)))
      }
      expect(takeOff(mechanics, last)).toEqual(DISK_DEFAULTS)
      expect(takeOffStop(stopAt, last)).toEqual(STOP_DEFAULTS)
      expect(takeOffPhases(phases, last)).toEqual([])
    }
    // Not when a layer of it is gone, or a setting has changed since.
    const { mechanics } = use(fresh, 'brain')
    expect(presetIn(mechanics, built('coral').layers, fresh.edge)).toBeNull()
    expect(presetIn({ ...mechanics, coreStiffness: 0 }, folds.layers, fresh.edge)).toBeNull()
    expect(presetIn(DISK_DEFAULTS, [createLayer('rim'), ...brainLayers()], fresh.edge)).toBeNull()
    // Brain folds had split the edges shorter; any other preset leaves the length the surface was prepared at.
    expect(presetIn(mechanics, folds.layers, 0.07)?.edge).toBe(DISK_DEFAULTS.remeshLength)
    expect(presetIn(use(fresh, 'petal').mechanics, built('petal').layers, 0.2)?.edge).toBe(0.2)
  })

  it('leaves nothing of the first behind', () => {
    // Bloom's phases end it, so it has no stop. After Collar it used to keep Collar's, 120% strain, which it reached
    // before its ruffle had grown.
    expect(built('bloom').stopAt.kind).toBe('none')
    expect(use(use(fresh, 'bloom'), 'lettuce').phases).toEqual([])
    // Whatever one preset sets, the next sets too.
    const all = PRESETS.map(preset => preset.build(1)), sets = new Set(all.flatMap(({ mechanics }) => Object.keys(mechanics)))
    // All but the detail limit, which is taken off: lowering it under the points a grown mesh has would stop its folds.
    sets.delete('detailScale')
    for (const { mechanics } of all) expect(Object.keys(mechanics)).toEqual(expect.arrayContaining([...sets]))
    expect(built('lettuce').mechanics).toMatchObject({ coreStiffness: 0, gravity: 0, gravityTilt: 0, compoundGrowth: 0 })
  })

  it('keeps phases you made yourself', () => {
    const own: Phase[] = [{ mode: 'grow', steps: 80 }, { mode: 'relax', steps: 20 }]
    const before = { ...fresh, phases: own }
    expect(use(before, 'lettuce').phases).toEqual(own)
    // Bloom brings its own, and gives yours back when it goes, to the next preset or the next surface.
    const bloom = use(before, 'bloom')
    expect(bloom.phases).toEqual(built('bloom').phases)
    expect(use(bloom, 'petal').phases).toEqual(own)
    expect(use(use(bloom, 'bloom'), 'petal').phases).toEqual(own)
    expect(takeOffPhases(bloom.phases, bloom.last)).toEqual(own)
    // Changed after Bloom, they are yours.
    const changed: Phase[] = [{ mode: 'grow', steps: 600 }, { mode: 'relax', steps: 40 }]
    expect(use({ ...bloom, phases: changed }, 'petal').phases).toEqual(changed)
  })
})
