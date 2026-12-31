import { expect, it } from 'vitest'
import { createGrowingDisk, DISK_DEFAULTS } from '../physics/growingDisk'
import { createLayer } from '../physics/growthLayers'
import { deserializeDiskProject, serializeDiskProject, STOP_DEFAULTS, THICKNESS_DEFAULTS, type DiskProject } from './diskProject'
import { applyPresetTo, PRESETS } from './presets'
import { SHARP_ANGLE } from './smoothSheet'

const settings = { relaxing: false, view: 'triangles' as const, speed: 3, batch: 100, importSpeed: 1, importBatch: 10 }
const sheet = () => ({
  name: 'Sheet.stl', scale: 10,
  positions: Float32Array.of(0, 0, 0, 0.3, 0, 0, 0, 0, 0.3),
  indices: Uint32Array.of(0, 1, 2),
})
const source = (input: ReturnType<typeof sheet>) => ({ ...input, positions: Array.from(input.positions), indices: Array.from(input.indices) })

it('reopens a painted surface with its layers and resumes from the same solver state', () => {
  const input = sheet()
  const mechanics = { ...DISK_DEFAULTS, gravity: 0.15, gravityTilt: 30 }
  const disk = createGrowingDisk(input)
  disk.paintStroke(disk.brushFootprint(0, [0, 0, 0], 0.03), 'erase')
  disk.setMechanics(mechanics)
  for (let step = 0; step < 19; step++) disk.step(true)

  const json = serializeDiskProject({ source: source(input), disk: disk.snapshot(), mechanics, revision: 19, ...settings })
  const project = deserializeDiskProject(json)
  const reopened = createGrowingDisk(project.source!, mechanics.remeshLength, project.disk)
  reopened.setMechanics(project.mechanics)
  expect(reopened.snapshot()).toEqual(disk.snapshot())
  expect(reopened.layers).toEqual(disk.layers)
  expect(reopened.hasPaint).toBe(true)
  expect(reopened.field[reopened.nearestVertex([0, 0, 0])]).toBe(0)
  disk.step(true)
  reopened.step(true)
  expect(reopened.snapshot()).toEqual(disk.snapshot())

  const invalid = JSON.parse(json)
  invalid.disk.indices[0] = 999_999
  expect(() => deserializeDiskProject(JSON.stringify(invalid))).toThrow('missing or damaged')
  const badLayer = JSON.parse(json)
  badLayer.disk.layers[0].width = -1
  expect(() => deserializeDiskProject(JSON.stringify(badLayer))).toThrow('missing or damaged')
})

it('keeps the preset in use and what it changed, so it can still be taken off, and the erase under a starting one', () => {
  // Collar on a sheet with a length and phases of its own, which the next preset gives back.
  const own = { ...DISK_DEFAULTS, remeshLength: 0.2 }, phases = [{ mode: 'grow' as const, steps: 80 }]
  const preset = applyPresetTo({ mechanics: own, stopAt: STOP_DEFAULTS, phases, grown: false, edge: 0.2 }, 'collar', PRESETS.find(({ id }) => id === 'collar')!.build(1), null)
  const disk = createGrowingDisk(sheet(), 0.2)
  disk.paintStroke(disk.brushFootprint(0, [0, 0, 0], 0.03), 'erase', 0.5)
  const painted = [...disk.paint.erase]
  disk.layErase(new Float32Array(painted.length).fill(1))
  const project = { source: source(sheet()), disk: disk.snapshot(), mechanics: preset.made, revision: 0, ...settings, stopAt: preset.stop.made, phases, preset }
  const read = deserializeDiskProject(serializeDiskProject(project))
  expect(read.preset).toEqual(preset)
  const reopened = createGrowingDisk(read.source!, 0.2, read.disk)
  expect(reopened.paint.erase.every(value => value === 1)).toBe(true)
  reopened.liftErase()
  expect([...reopened.paint.erase]).toEqual(painted)

  // One from before 0.21.0 has none. A damaged one is left out, and the design still opens.
  const open = (preset: unknown) => deserializeDiskProject(JSON.stringify({ ...JSON.parse(serializeDiskProject(project)), preset })).preset
  expect(open(undefined)).toBeNull()
  for (const damaged of [7, {}, { ...preset, was: { ...own, gravity: 9 } }, { ...preset, made: { ...own, bending: '0.1' } }, { ...preset, edge: 0 }, { ...preset, stop: {} },
    { ...preset, phases: { was: [{ mode: 'rest', steps: 1 }], made: [] } }, { ...preset, id: 4 }]) expect(open(damaged), JSON.stringify(damaged)?.slice(0, 80)).toBeNull()
  // So is a length that can't be, for the one the surface was prepared at.
  const prepared = (value: unknown) => deserializeDiskProject(JSON.stringify({ ...JSON.parse(serializeDiskProject(project)), prepared: value })).prepared
  expect([0.145, 9, '0.1', undefined].map(prepared)).toEqual([0.145, undefined, undefined, undefined])
  // Settings added since then open with their defaults.
  const { holdStill: _holdStill, ...before } = own
  void _holdStill
  expect(open({ ...preset, was: before })?.was).toEqual(own)
  const invalid = JSON.parse(serializeDiskProject(project))
  invalid.disk.ownErase[0][1] = 4
  expect(() => deserializeDiskProject(JSON.stringify(invalid))).toThrow('missing or damaged')
})

// An open tube with an upper and a lower rim.
const tube = () => {
  const positions = Float32Array.of(
    -0.2, 0, -0.2, 0.2, 0, -0.2, 0.2, 0, 0.2, -0.2, 0, 0.2,
    -0.2, 0.3, -0.2, 0.2, 0.3, -0.2, 0.2, 0.3, 0.2, -0.2, 0.3, 0.2,
  )
  const indices = Uint32Array.of(0, 4, 1, 1, 4, 5, 1, 5, 2, 2, 5, 6, 2, 6, 3, 3, 6, 7, 3, 7, 0, 0, 7, 4)
  return { name: 'Tube.stl', scale: 1, positions, indices }
}

it('grows only the upper rim layer through splits and reopening', () => {
  const input = tube()
  const disk = createGrowingDisk(input)
  expect(disk.openRims).toHaveLength(2)
  const [upper, lower] = disk.openRims
  disk.setLayers([createLayer('rim', { rim: 0, width: 0.2 }), createLayer('paint')])
  expect(upper.vertices.every(vertex => disk.field[vertex] === 1)).toBe(true)
  expect(lower.vertices.every(vertex => disk.field[vertex] === 0)).toBe(true)
  disk.setMechanics({ ...DISK_DEFAULTS, remeshLength: 0.09 })
  for (let i = 0; i < 20; i++) disk.step(true)
  expect(disk.splits).toBeGreaterThan(0)
  expect(lower.vertices.every(vertex => disk.field[vertex] === 0)).toBe(true)

  const json = serializeDiskProject({ source: source(input), disk: disk.snapshot(), mechanics: DISK_DEFAULTS, revision: 20, ...settings })
  const reopened = createGrowingDisk(deserializeDiskProject(json).source!, DISK_DEFAULTS.remeshLength, deserializeDiskProject(json).disk)
  expect(reopened.layers).toEqual(disk.layers)
  expect(reopened.field).toEqual(disk.field)
})

it('converts version 1 projects: disabled openings, rim width, and brush overrides', () => {
  const input = tube()
  const disk = createGrowingDisk(input)
  const [upper, lower] = disk.openRims
  const snapshot = disk.snapshot()
  const { layers: _layers, paintAdd: _add, paintErase: _erase, clock: _clock, ...rest } = snapshot
  void _layers; void _add; void _erase; void _clock
  const legacy = {
    schema: 'growth-lab/disk-project', version: 1, source: source(input), mechanics: DISK_DEFAULTS, revision: 0,
    rimWidth: 0.2, brushRadius: 0.2, ringSelection: upper.vertices.length, showField: true, ...settings,
    disk: { ...rest, brushOverrides: [[lower.vertices[0], 0.6]], disabledRims: [lower.id], sources: 0, zone: 0.3 },
  }
  const project = deserializeDiskProject(JSON.stringify(legacy))
  expect(project.brush.radius).toBe(0.2)
  const reopened = createGrowingDisk(project.source!, DISK_DEFAULTS.remeshLength, project.disk)
  const rimLayers = reopened.layers.filter(layer => layer.kind === 'rim')
  expect(rimLayers).toHaveLength(1)
  expect(rimLayers[0]).toMatchObject({ rim: 0, width: 0.2 })
  expect(upper.vertices.every(vertex => reopened.field[vertex] === 1)).toBe(true)
  expect(reopened.field[lower.vertices[0]]).toBeCloseTo(0.6, 6)
  expect(reopened.field[lower.vertices[1]]).toBe(0)
})

it('opens projects saved before newer mechanics settings existed', () => {
  const input = sheet()
  const disk = createGrowingDisk(input)
  const project: DiskProject = { source: source(input), disk: disk.snapshot(), mechanics: DISK_DEFAULTS, revision: 0, ...settings }
  const legacy = JSON.parse(serializeDiskProject(project))
  delete legacy.mechanics.compoundGrowth
  delete legacy.mechanics.repelDistance
  delete legacy.mechanics.repelStrength
  delete legacy.mechanics.detailScale
  delete legacy.mechanics.holdStill // before 0.13.1: it opens with Hold still off
  delete legacy.mechanics.holdBottom // before 0.22.0
  delete legacy.disk.baseBudget
  delete legacy.disk.growthThrottle
  expect(deserializeDiskProject(JSON.stringify(legacy)).mechanics).toEqual(DISK_DEFAULTS)
  expect(() => deserializeDiskProject(JSON.stringify({ ...legacy, mechanics: { ...legacy.mechanics, holdStill: 2 } }))).toThrow('missing or damaged')
  legacy.disk.growthThrottle = 0
  expect(() => deserializeDiskProject(JSON.stringify(legacy))).toThrow('missing or damaged')
  legacy.disk.growthThrottle = 0.5
  legacy.mechanics.repelStrength = 5
  expect(() => deserializeDiskProject(JSON.stringify(legacy))).toThrow('missing or damaged')
})

it('keeps the print thickness settings, and opens older projects with thickness off', () => {
  const disk = createGrowingDisk()
  const base = { source: null, disk: disk.snapshot(), mechanics: DISK_DEFAULTS, revision: 0, ...settings }
  const thickness = { on: true, wall: 0.8, side: 'inside' as const, rim: 'soft' as const, size: 140, show: false, flatBase: true, baseCut: 3.5, smooth: 'strong' as const, bevel: 0.35, sharpAngle: 25 }
  expect(deserializeDiskProject(serializeDiskProject({ ...base, thickness })).thickness).toEqual(thickness)
  expect(deserializeDiskProject(serializeDiskProject(base)).thickness).toEqual(THICKNESS_DEFAULTS)
  expect(() => deserializeDiskProject(serializeDiskProject({ ...base, thickness: { ...thickness, rim: 'chamfer' as never } }))).toThrow('missing or damaged')
  expect(() => deserializeDiskProject(serializeDiskProject({ ...base, thickness: { ...thickness, wall: 0 } }))).toThrow('missing or damaged')
  expect(() => deserializeDiskProject(serializeDiskProject({ ...base, thickness: { ...thickness, side: 'middle' as never } }))).toThrow('missing or damaged')
  // Lists where names belong, which once passed and then blanked the page.
  expect(() => deserializeDiskProject(serializeDiskProject({ ...base, thickness: { ...thickness, side: ['outside'] as never } }))).toThrow('missing or damaged')
  expect(() => deserializeDiskProject(serializeDiskProject({ ...base, thickness: { ...thickness, rim: ['round'] as never } }))).toThrow('missing or damaged')
  // Saved by 0.7.0, before the wall could go on one side.
  const older: Partial<typeof thickness> = { ...thickness }
  delete older.side
  expect(deserializeDiskProject(serializeDiskProject({ ...base, thickness: older as never })).thickness).toEqual({ ...thickness, side: 'both' })
  // Saved by 0.9.0, before the flat base: it opens with the base off.
  const noBase: Partial<typeof thickness> = { ...thickness }
  delete noBase.flatBase
  delete noBase.baseCut
  expect(deserializeDiskProject(serializeDiskProject({ ...base, thickness: noBase as never })).thickness).toEqual({ ...thickness, flatBase: false, baseCut: 5 })
  expect(() => deserializeDiskProject(serializeDiskProject({ ...base, thickness: { ...thickness, baseCut: -1 } }))).toThrow('missing or damaged')
  // Saved by 0.10.0, before smoothing: it opens with smoothing off.
  const noSmooth: Partial<typeof thickness> = { ...thickness }
  delete noSmooth.smooth
  expect(deserializeDiskProject(serializeDiskProject({ ...base, thickness: noSmooth as never })).thickness).toEqual({ ...thickness, smooth: 'off' })
  expect(() => deserializeDiskProject(serializeDiskProject({ ...base, thickness: { ...thickness, smooth: 'extra' as never } }))).toThrow('missing or damaged')
  expect(() => deserializeDiskProject(serializeDiskProject({ ...base, thickness: { ...thickness, smooth: ['light'] as never } }))).toThrow('missing or damaged')
  // Saved by 0.11, before bevel and the angle: smoothed, it opens at 100% so it exports as it did; unsmoothed, with sharp
  // edges kept; either way at the default angle.
  const noBevel: Partial<typeof thickness> = { ...thickness }
  delete noBevel.bevel
  delete noBevel.sharpAngle
  expect(deserializeDiskProject(serializeDiskProject({ ...base, thickness: noBevel as never })).thickness).toEqual({ ...thickness, bevel: 1, sharpAngle: SHARP_ANGLE })
  expect(deserializeDiskProject(serializeDiskProject({ ...base, thickness: { ...noBevel, smooth: 'off' } as never })).thickness).toEqual({ ...thickness, smooth: 'off', bevel: 0, sharpAngle: SHARP_ANGLE })
  const neither: Partial<typeof thickness> = { ...noBevel }
  delete neither.smooth
  expect(deserializeDiskProject(serializeDiskProject({ ...base, thickness: neither as never })).thickness).toEqual({ ...thickness, smooth: 'off', bevel: 0, sharpAngle: SHARP_ANGLE })
  for (const bad of [-0.1, 1.5, '0.5', Number.NaN]) expect(() => deserializeDiskProject(serializeDiskProject({ ...base, thickness: { ...thickness, bevel: bad as never } }))).toThrow('missing or damaged')
  // Saved by 0.12.0, with a bevel but no angle: it opens at the 40° that version used, so it exports as it did.
  const noAngle: Partial<typeof thickness> = { ...thickness }
  delete noAngle.sharpAngle
  expect(deserializeDiskProject(serializeDiskProject({ ...base, thickness: noAngle as never })).thickness).toEqual({ ...thickness, sharpAngle: 40 })
  for (const bad of [0, 180, '30', Number.NaN]) expect(() => deserializeDiskProject(serializeDiskProject({ ...base, thickness: { ...thickness, sharpAngle: bad as never } }))).toThrow('missing or damaged')
})

it('keeps the print check and its support angle, and opens older projects at the 45° default', () => {
  const input = sheet()
  const disk = createGrowingDisk(input)
  const json = serializeDiskProject({
    source: source(input), disk: disk.snapshot(), mechanics: DISK_DEFAULTS, revision: 0, ...settings, overlay: 'print', printAngle: 30,
  })
  const project = deserializeDiskProject(json)
  expect(project.overlay).toBe('print')
  expect(project.printAngle).toBe(30)
  const older = JSON.parse(json)
  delete older.printAngle
  expect(deserializeDiskProject(JSON.stringify(older)).printAngle).toBe(45)
  const flat = JSON.parse(json)
  flat.printAngle = 5
  expect(() => deserializeDiskProject(JSON.stringify(flat))).toThrow('missing or damaged')
})

it('keeps No limit for the mesh detail, opens older projects with the limit on, and refuses other values', () => {
  const input = sheet()
  const disk = createGrowingDisk(input)
  const json = serializeDiskProject({ source: source(input), disk: disk.snapshot(), mechanics: { ...DISK_DEFAULTS, unlimitedDetail: 1 }, revision: 0, ...settings })
  expect(deserializeDiskProject(json).mechanics.unlimitedDetail).toBe(1)
  const older = JSON.parse(json)
  delete older.mechanics.unlimitedDetail
  expect(deserializeDiskProject(JSON.stringify(older)).mechanics.unlimitedDetail).toBe(0)
  const odd = JSON.parse(json)
  odd.mechanics.unlimitedDetail = 2
  expect(() => deserializeDiskProject(JSON.stringify(odd))).toThrow('missing or damaged')
})

it('keeps a Repel distance set in millimeters, from 0 up to many model units on a small STL', () => {
  const input = sheet()
  const disk = createGrowingDisk(input)
  const save = (repelDistance: number) => serializeDiskProject({ source: source(input), disk: disk.snapshot(), mechanics: { ...DISK_DEFAULTS, repelDistance }, revision: 0, ...settings })
  // 0 mm lets folds touch; 12 mm on a 12 mm wide STL is 2 model units.
  expect(deserializeDiskProject(save(0)).mechanics.repelDistance).toBe(0)
  expect(deserializeDiskProject(save(2)).mechanics.repelDistance).toBe(2)
  expect(() => deserializeDiskProject(save(-0.01))).toThrow('missing or damaged')
  // The slider ends at 10 units, and a variant could take it to 24 (lib/variants).
  expect(() => deserializeDiskProject(save(25))).toThrow('missing or damaged')
})

it('keeps the loops chosen with the Edges tool, and opens older projects with none', () => {
  const input = sheet(), disk = createGrowingDisk(input)
  const base: DiskProject = { source: source(input), disk: disk.snapshot(), mechanics: DISK_DEFAULTS, revision: 0, ...settings }
  const edges = [{ id: 'edge-1', points: [0, 0, 0, 0.3, 0, 0, 0, 0, 0.3], closed: true, action: 'round' as const, radius: 2.5 }]
  expect(deserializeDiskProject(serializeDiskProject({ ...base, edges })).edges).toEqual(edges)
  expect(deserializeDiskProject(serializeDiskProject(base)).edges).toEqual([])
  expect(() => deserializeDiskProject(serializeDiskProject({ ...base, edges: [{ ...edges[0], radius: 50 }] }))).toThrow('missing or damaged')
})

it('says what is wrong with a file it can’t open, and what to do', () => {
  const input = sheet(), disk = createGrowingDisk(input)
  const json = serializeDiskProject({ source: source(input), disk: disk.snapshot(), mechanics: DISK_DEFAULTS, revision: 0, ...settings })
  type Raw = ReturnType<typeof JSON.parse>
  const why = (file: string) => { try { deserializeDiskProject(file) } catch (error) { return (error as Error).message } return 'opened' }
  const changed = (change: (project: Raw) => void) => { const project = JSON.parse(json); change(project); return why(JSON.stringify(project)) }
  expect(why(json)).toBe('opened')
  expect(why(json.slice(0, json.length / 2))).toBe('It is cut short or damaged. Open an earlier copy, or download it again.')
  expect(why('{"name":"package"}')).toBe('It is not a Growth Studio project. Choose a file that ends in .growthstudio.json.')
  expect(why('null')).toMatch(/^It is not a Growth Studio project/)
  // A later version used to be told it wasn't a project at all.
  expect(changed(project => { project.version += 1 })).toBe('It was saved by a newer version of Growth Studio. Reload this page to get that version, then open it again.')
  // Parts missing or damaged deeper down used to give the browser's own words, such as "Cannot read properties of null".
  const damaged = 'Part of its design is missing or damaged. Open an earlier copy, or download it again.'
  const damages: ((project: Raw) => void)[] = [
    project => { delete project.disk },
    project => { delete project.mechanics },
    project => { project.disk.layers[0] = null },
    project => { project.disk.layers[0].kind = 'moss' },
    project => { delete project.disk.layers[0].timing },
    project => { project.disk.paintAdd = [null] },
    project => { project.disk.clock = 'x' },
    project => { project.thickness = null },
    project => { project.brush = null },
    project => { project.phases = [null] },
    project => { project.edges = [null] },
    project => { project.version = 0 },
  ]
  for (const damage of damages) expect(changed(damage), String(damage)).toBe(damaged)
})

it('opens a project with as many and as large values as the page lets you set', () => {
  const disk = createGrowingDisk(), many = <T>(count: number, make: (i: number) => T) => Array.from({ length: count }, (_, i) => make(i))
  const line = createLayer('line', { points: many(300, i => [i / 300, 0, 0]) })
  const late = createLayer('rim', { timing: { start: 2e9, end: 3e9, keys: [{ step: 2.5e9, value: 1 }] } })
  disk.setLayers([line, late, ...many(40, () => createLayer('noise')), createLayer('paint')])
  const phases = [{ mode: 'grow' as const, steps: 150_000 }, ...many(40, () => ({ mode: 'relax' as const, steps: 10 }))]
  const stopAt = { kind: 'step' as const, value: 2_000_000 }
  const opened = deserializeDiskProject(serializeDiskProject({ source: null, disk: disk.snapshot(), mechanics: DISK_DEFAULTS, revision: 0, ...settings, phases, stopAt }))
  expect(opened.phases).toEqual(phases)
  expect(opened.stopAt).toEqual(stopAt)
  expect(opened.disk.layers).toEqual(disk.layers)
})
