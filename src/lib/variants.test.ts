import { expect, it } from 'vitest'
import { createGrowingDisk, DISK_DEFAULTS } from '../physics/growingDisk'
import { deserializeDiskProject, serializeDiskProject, type DiskProject } from './diskProject'
import { VARIED, variantValues, type Varied } from './variants'

const project = (mechanics: Partial<typeof DISK_DEFAULTS>) => {
  const disk = createGrowingDisk()
  return serializeDiskProject({
    source: null, disk: disk.snapshot(), mechanics: { ...DISK_DEFAULTS, ...mechanics }, revision: 0, relaxing: false,
    view: 'cells', speed: 1, batch: 100, importSpeed: 1, importBatch: 10,
  } as unknown as DiskProject)
}
const settings = (Object.keys(VARIED) as Varied[]).filter(setting => setting !== 'width')

it('gives four different values around the one in use', () => {
  expect(variantValues('bending', 0.1).map(value => +value.toFixed(4))).toEqual([0.04, 0.07, 0.1, 0.16])
  expect(variantValues('width', 0.16).map(value => +value.toFixed(4))).toEqual([0.08, 0.12, 0.16, 0.24])
  for (const setting of Object.keys(VARIED) as Varied[]) for (const share of [0, 0.01, 0.3, 0.7, 0.9, 1]) {
    const values = variantValues(setting, share * VARIED[setting].max)
    expect(new Set(values).size).toBe(4)
    expect([...values].sort((a, b) => a - b)).toEqual(values)
    if (share) expect(values.some(value => Math.abs(value - share * VARIED[setting].max) < 1e-12)).toBe(true)
  }
})

it('names each value in the unit of its slider', () => {
  expect(VARIED.repelDistance.format(0.02, 50)).toBe('1.00 mm')
  expect((['width', 'bending', 'growthRate', 'coreStiffness'] as const).map(setting => (VARIED[setting] as { format: (value: number, mm: number) => string }).format(0.005, 50)))
    .toEqual(['1%', '0.5%', '0.50%', '0.50%'])
})

it('never varies a setting past what a saved project can hold', () => {
  // Bend stiffness 20% × 1.6 and Growth rate 0.6% × 1.5 did, and the project saved from that variant was refused.
  for (const setting of settings) for (const share of [0.5, 0.75, 1]) for (const value of variantValues(setting, share * VARIED[setting].max)) {
    expect(value).toBeLessThanOrEqual(VARIED[setting].max)
    expect(deserializeDiskProject(project({ [setting]: value })).mechanics[setting as 'bending']).toBe(value)
  }
})

it('opens projects saved from the variants of 0.20.0 and before, which could go past the sliders', () => {
  for (const mechanics of [{ bending: 0.3 * 1.6 }, { growthRate: 0.008 * 1.5 }, { repelDistance: 24 }]) {
    expect(deserializeDiskProject(project(mechanics)).mechanics).toMatchObject(mechanics)
  }
  expect(() => deserializeDiskProject(project({ bending: 0.6 }))).toThrow('missing or damaged')
})
