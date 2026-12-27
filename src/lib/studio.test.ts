import { describe, expect, it } from 'vitest'
import { DISK_DEFAULTS, diskGravityDirection } from '../physics/growingDisk'
import { validLayers } from '../physics/growthLayers'
import { BRUSH_DEFAULTS, type Phase } from './diskProject'
import { formSize, rimWaves } from './formReadouts'
import { presetPhases, PRESETS } from './presets'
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
  const built = (id: string) => PRESETS.find(preset => preset.id === id)!.build(1)

  it('leaves nothing of the first behind', () => {
    // Bloom's phases end it, so it has no stop. After Collar it used to keep Collar's, 120% strain, which it reached
    // before its ruffle had grown.
    expect(built('bloom').stopAt.kind).toBe('none')
    expect(presetPhases(built('lettuce').phases, built('bloom').phases!)).toEqual([])
    // Whatever one preset sets, the next sets too.
    const all = PRESETS.map(preset => preset.build(1)), sets = new Set(all.flatMap(({ mechanics }) => Object.keys(mechanics)))
    // All but the detail limit: lowering it under the points a mesh already has would stop its folds from refining.
    sets.delete('detailScale')
    for (const { mechanics } of all) expect(Object.keys(mechanics)).toEqual(expect.arrayContaining([...sets]))
    expect(built('lettuce').mechanics).toMatchObject({ coreStiffness: 0, gravity: 0, gravityTilt: 0, compoundGrowth: 0 })
  })

  it('keeps phases you made yourself', () => {
    const own: Phase[] = [{ mode: 'grow', steps: 80 }, { mode: 'relax', steps: 20 }]
    expect(presetPhases(built('lettuce').phases, own)).toBe(own)
    expect(presetPhases(built('bloom').phases, own)).toEqual(built('bloom').phases)
  })
})
