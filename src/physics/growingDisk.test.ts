import { expect, it } from 'vitest'
import { createGrowingDisk, DISK_DEFAULTS, NO_LIMIT_VERTICES } from './growingDisk'
import { MAX_TRIANGLES } from '../lib/stl'
import { createDiskSelfContact } from './diskSelfContact'

it('moves an unsettled disk in Relax only without adding strain', () => {
  const disk = createGrowingDisk()
  for (let i = 0; i < 40; i++) disk.step(true)
  const strain = disk.strain
  const before = disk.positions.slice()
  disk.step(false)
  expect(disk.strain).toBe(strain)
  expect(disk.positions).not.toEqual(before)
  expect(disk.lastMotion).toBeGreaterThan(0)
})

it('detects a crossing between separate faces after their positions change', () => {
  const positions = new Float32Array([0, 0, 0, 2, 0, 0, 0, 2, 0, 1, 0, 2, 1, 1, 2, 1, 0, 3])
  const intersects = createDiskSelfContact(positions, new Uint32Array([0, 1, 2, 3, 4, 5]))
  expect(intersects()).toBe(false)
  positions[11] = -1
  expect(intersects()).toBe(true)
})

it('buckles the expanding rim while the matched control remains nearly flat', () => {
  const grown = createGrowingDisk(), control = createGrowingDisk()
  const initialVertices = grown.positions.length / 3
  for (let i = 0; i < 360; i++) {
    grown.step(true)
    control.step(false)
  }
  const heightRange = (positions: Float32Array) => {
    const heights = positions.filter((_, i) => i % 3 === 1)
    return Math.max(...heights) - Math.min(...heights)
  }
  expect(grown.positions.every(Number.isFinite)).toBe(true)
  expect(grown.strain).toBeGreaterThan(0.9)
  expect(grown.splits).toBeGreaterThan(0)
  expect(grown.positions.length / 3).toBe(initialVertices + grown.splits)
  expect(grown.indices.every(index => index < grown.positions.length / 3)).toBe(true)
  expect(control.splits).toBe(0)
  const strain = grown.strain, splits = grown.splits
  for (let i = 0; i < 10; i++) grown.step(false)
  expect(grown.strain).toBe(strain)
  expect(grown.splits).toBe(splits)
  expect(createDiskSelfContact(grown.positions, grown.indices)()).toBe(false)
  expect(heightRange(grown.positions)).toBeGreaterThan(0.2)
  expect(heightRange(control.positions)).toBeLessThan(0.01)
}, 15000)

it('pulls the sheet in the selected direction during relaxation without adding strain', () => {
  const down = createGrowingDisk()
  const up = createGrowingDisk()
  down.setMechanics({ ...DISK_DEFAULTS, gravity: 0.5 })
  up.setMechanics({ ...DISK_DEFAULTS, gravity: 0.5, gravityTilt: 180 })
  const meanHeight = (disk: ReturnType<typeof createGrowingDisk>) =>
    disk.positions.reduce((sum, y, i) => sum + (i % 3 === 1 ? y : 0), 0) / (disk.positions.length / 3)
  const start = meanHeight(down)
  for (let i = 0; i < 5; i++) {
    down.step(false)
    up.step(false)
  }
  expect(meanHeight(down)).toBeLessThan(start - 0.001)
  expect(meanHeight(up)).toBeGreaterThan(start + 0.001)
  expect(down.strain).toBe(0)
  expect(up.strain).toBe(0)
})

it('compounds growth on the current size when Compounding is selected', () => {
  const linear = createGrowingDisk(), compound = createGrowingDisk()
  compound.setMechanics({ ...DISK_DEFAULTS, compoundGrowth: 1 })
  for (let i = 0; i < 100; i++) {
    linear.step(true)
    compound.step(true)
  }
  expect(linear.rejectedSteps + compound.rejectedSteps).toBe(0)
  expect(linear.strain).toBeCloseTo(100 * DISK_DEFAULTS.growthRate, 9)
  expect(compound.strain).toBeCloseTo((1 + DISK_DEFAULTS.growthRate) ** 100 - 1, 9)
})

it('scales the mesh detail limit and keeps it through a saved snapshot', () => {
  const disk = createGrowingDisk()
  const base = disk.growthBudget
  disk.setMechanics({ ...DISK_DEFAULTS, detailScale: 2 })
  expect(disk.growthBudget).toBe(base * 2)
  const reopened = createGrowingDisk(undefined, DISK_DEFAULTS.remeshLength, disk.snapshot())
  reopened.setMechanics({ ...DISK_DEFAULTS, detailScale: 2 })
  expect(reopened.growthBudget).toBe(base * 2)
  reopened.setMechanics({ ...DISK_DEFAULTS, detailScale: 1 })
  expect(reopened.growthBudget).toBe(base)
})

it('lets growth refine with no limit, up to as many vertices as an STL Growth Studio can open again', () => {
  const disk = createGrowingDisk()
  const base = disk.growthBudget
  disk.setMechanics({ ...DISK_DEFAULTS, detailScale: 2, unlimitedDetail: 1 })
  expect(disk.growthBudget).toBe(NO_LIMIT_VERTICES)
  // A closed surface has 2V − 4 + 4 per handle triangles, so even with 2,000 handles its sheet's export still opens.
  expect(NO_LIMIT_VERTICES * 2 - 4 + 4 * 2000).toBeLessThanOrEqual(MAX_TRIANGLES)
  // Through a saved snapshot, and back to the limit when it's turned off.
  const reopened = createGrowingDisk(undefined, DISK_DEFAULTS.remeshLength, disk.snapshot())
  reopened.setMechanics({ ...DISK_DEFAULTS, unlimitedDetail: 1 })
  expect(reopened.growthBudget).toBe(NO_LIMIT_VERTICES)
  reopened.setMechanics({ ...DISK_DEFAULTS, detailScale: 2 })
  expect(reopened.growthBudget).toBe(base * 2)
})

it('scales the vertex limit by budgetScale on top of the detail limit, never below the current count', () => {
  const disk = createGrowingDisk()
  const base = disk.growthBudget
  disk.setMechanics({ ...DISK_DEFAULTS, detailScale: 2, budgetScale: 1.5 })
  expect(disk.growthBudget).toBe(Math.round(base * 3))
  disk.setMechanics({ ...DISK_DEFAULTS, budgetScale: 0.25 })
  expect(disk.growthBudget).toBe(Math.max(disk.positions.length / 3, Math.round(base * 0.25)))
})

it('grows past the default vertex limit when the detail limit is raised', () => {
  const capped = createGrowingDisk(), raised = createGrowingDisk()
  capped.setMechanics({ ...DISK_DEFAULTS, growthRate: 0.008 })
  raised.setMechanics({ ...DISK_DEFAULTS, growthRate: 0.008, detailScale: 2 })
  for (let i = 0; i < 400; i++) {
    capped.step(true)
    raised.step(true)
  }
  const vertices = (disk: ReturnType<typeof createGrowingDisk>) => disk.positions.length / 3
  expect(vertices(capped)).toBeLessThanOrEqual(capped.growthBudget)
  expect(vertices(raised)).toBeGreaterThan(capped.growthBudget)
  // Lowering the limit below the current count stops further splits without removing vertices.
  raised.setMechanics({ ...DISK_DEFAULTS, growthRate: 0.008, detailScale: 1 })
  expect(raised.growthBudget).toBe(vertices(raised))
}, 60000)

it('holds the model outside the growth field in place under sideways gravity', () => {
  const disk = createGrowingDisk()
  disk.setMechanics({ ...DISK_DEFAULTS, gravity: 1, gravityTilt: 90 })
  const start = disk.positions.slice()
  for (let i = 0; i < 40; i++) disk.step(true)
  const fixed = [...disk.field.keys()].filter(vertex => disk.field[vertex] === 0)
  const loaded = [...disk.field.keys()].filter(vertex => disk.field[vertex] > 0.5)
  const shiftX = (vertices: number[]) =>
    vertices.reduce((sum, vertex) => sum + disk.positions[vertex * 3] - start[vertex * 3], 0) / vertices.length
  expect(fixed.length).toBeGreaterThan(0)
  expect(fixed.every(vertex => [0, 1, 2].every(axis => disk.positions[vertex * 3 + axis] === start[vertex * 3 + axis]))).toBe(true)
  expect(shiftX(loaded)).toBeGreaterThan(0.001)
})

it('holds the parts that do not grow in place with Hold still, without gravity', () => {
  const run = (holdStill: number) => {
    const disk = createGrowingDisk()
    disk.setMechanics({ ...DISK_DEFAULTS, growthRate: 0.008, holdStill })
    const start = disk.positions.slice()
    for (let i = 0; i < 40; i++) disk.step(true)
    const fixed = [...disk.field.keys()].filter(vertex => disk.field[vertex] === 0 && vertex < start.length / 3)
    const moved = fixed.filter(vertex => [0, 1, 2].some(axis => disk.positions[vertex * 3 + axis] !== start[vertex * 3 + axis]))
    return { fixed: fixed.length, moved: moved.length }
  }
  const held = run(1), free = run(0)
  expect(held.fixed).toBeGreaterThan(0)
  expect(held.moved).toBe(0)
  // Without it, the growing rim drags some of them along.
  expect(free.moved).toBeGreaterThan(0)
})

it('adds a starting erase on top of the paint, which brush Undo leaves', () => {
  const disk = createGrowingDisk()
  expect(disk.hasField).toBe(true)
  const n = disk.field.length
  // Erase half the disk, then all of it at half strength: each vertex keeps the most erase it was given.
  disk.layErase(Float32Array.from({ length: n }, (_, v) => v % 2))
  expect([...disk.field].filter((_, v) => v % 2 === 1).every(weight => weight === 0)).toBe(true)
  disk.layErase(new Float32Array(n).fill(0.5))
  expect(disk.paint.erase.every((value, v) => value === (v % 2 ? 1 : 0.5))).toBe(true)
  disk.undoBrush()
  expect(disk.paint.erase[1]).toBe(1)
  disk.layErase(new Float32Array(n).fill(1))
  expect(disk.hasField).toBe(false)
})

it('takes a starting erase away again, leaving what was painted by hand before it and since', () => {
  // Strokes by hand, each on its own faces and across the last one, on a disk with a starting erase laid after the first
  // two and lifted at the end, and on one without it: what is left is the same, and so is each Undo.
  const plain = createGrowingDisk(), n = plain.field.length
  const start = Float32Array.from({ length: n }, (_, v) => v % 3 === 0 ? 1 : v % 3 === 1 ? 0.4 : 0)
  const strokes = [['erase', 0, 0.5], ['paint', 40, 0.8], ['erase', 20, 1], ['paint', 4, 0.6], ['smooth', 22, 0.7], ['erase', 41, 0.3]] as const
  type Disk = typeof plain
  const middle = (disk: Disk, face: number): [number, number, number] => {
    const at: [number, number, number] = [0, 0, 0]
    for (let c = 0; c < 3; c++) for (let axis = 0; axis < 3; axis++) at[axis] += disk.positions[disk.indices[face * 3 + c] * 3 + axis] / 3
    return at
  }
  const brush = (disk: Disk, [mode, face, strength]: typeof strokes[number]) => disk.brush([{ face, point: middle(disk, face) }], 0.35, 0.3, mode, strength, true)
  const paint = (disk: Disk) => ({ add: [...disk.paint.add], erase: [...disk.paint.erase], field: [...disk.field] })
  // Handed to another thread and back while the erase is laid, it still knows both.
  for (const moved of [false, true]) {
    let disk = createGrowingDisk()
    for (const stroke of strokes.slice(0, 2)) { brush(plain, stroke); brush(disk, stroke) }
    disk.layErase(start)
    expect([...disk.paint.erase].every((value, v) => value >= start[v])).toBe(true)
    for (const stroke of strokes.slice(2)) { brush(plain, stroke); brush(disk, stroke) }
    if (moved) { const { snapshot, live } = structuredClone(disk.liveState()); disk = createGrowingDisk(undefined, undefined, snapshot, live) }
    disk.liftErase()
    expect(disk.hasOwnPaint).toBe(true)
    expect(paint(disk)).toEqual(paint(plain))
    while (plain.canUndoBrush) {
      plain.undoBrush(); disk.undoBrush()
      expect(paint(disk)).toEqual(paint(plain))
    }
    expect(disk.canUndoBrush).toBe(false)
    expect(disk.hasOwnPaint).toBe(false)
  }
})

it('undoes a stroke from before a starting erase without taking that away', () => {
  let disk = createGrowingDisk()
  const start = new Float32Array(disk.field.length).fill(1, 0, 60)
  const middle = Array.from({ length: 3 }, (_, axis) => [0, 1, 2].reduce((sum, c) => sum + disk.positions[disk.indices[c] * 3 + axis] / 3, 0)) as [number, number, number]
  disk.brush([{ face: 0, point: middle }], 0.6, 1, 'erase', 0.5, true)
  disk.layErase(start)
  expect(disk.hasOwnPaint).toBe(true)
  // Also on another thread, as while it grows.
  const { snapshot, live } = structuredClone(disk.liveState())
  disk = createGrowingDisk(undefined, undefined, snapshot, live)
  disk.undoBrush()
  expect([...disk.paint.erase]).toEqual([...start])
  expect(disk.hasOwnPaint).toBe(false)
  disk.liftErase()
  expect(disk.paint.erase.every(value => value === 0)).toBe(true)
  // An older project's erase holds the starting one already: only what goes over it, or lies outside it, was painted.
  const older = createGrowingDisk(), n = older.field.length
  older.paint.erase.set(Array.from({ length: n }, (_, v) => v < 30 ? 0.5 : v < 60 ? 1 : v < 80 ? 0.75 : 0))
  older.layErase(new Float32Array(n).fill(0.5, 0, 60), true)
  expect(older.paint.erase[0]).toBe(0.5)
  older.liftErase()
  expect([...older.paint.erase]).toEqual(Array.from({ length: n }, (_, v) => v < 30 ? 0 : v < 60 ? 1 : v < 80 ? 0.75 : 0))
})

it('repels a vertex from a nearby face even when all three face vertices are far away', () => {
  const positions = Float32Array.of(
    -1, 0, -1, 1, 0, -1, 0, 0, 1,
    0, 0.004, 0, -0.1, 0.1, 0, 0.1, 0.1, 0,
  )
  const indices = Uint32Array.of(0, 1, 2, 3, 4, 5)
  const contact = createDiskSelfContact(positions, indices)
  expect(contact.repel(positions.slice())).toBe(1)
  expect(positions[10]).toBeGreaterThan(0.004)
  expect(positions[7]).toBeLessThan(0)
  expect(contact()).toBe(false)
})
