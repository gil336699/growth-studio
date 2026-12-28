import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { createGrowingDisk, DISK_DEFAULTS } from './growingDisk'
import { createLayer } from './growthLayers'
import { growthExportPositions, readGrowthStl } from './growthStl'
import { exportBinaryStl, exportObj } from '../lib/meshExport'
import { balanceSurfaceTriangles } from './balanceSurfaceTriangles'

it('replaces a poor planar diagonal but preserves that diagonal across a crease', () => {
  const points = new Float32Array([-1, 0, 0, 1, 0, 0, 0, 0.2, 0, 0, -0.2, 0])
  const faces = new Uint32Array([0, 1, 2, 1, 0, 3])
  expect(balanceSurfaceTriangles(points, faces).flips).toBe(1)
  points[11] = 0.2
  expect(balanceSurfaceTriangles(points, faces).indices).toEqual(faces)
})

it('refines the cube without moving original vertices or changing its sharp faces', () => {
  const file = readFileSync('test-fixtures/cube.stl')
  const buffer = Uint8Array.from(file).buffer
  const input = readGrowthStl(buffer, 'cube.stl')
  const shell = createGrowingDisk(input)
  expect(shell.preparationSplits).toBeGreaterThan(0)
  expect(shell.preparationPatches).toBeGreaterThan(0)
  expect(shell.initialOverlap).toBe(false)
  expect(shell.positions.slice(0, input.positions.length)).toEqual(input.positions)
  const prepared = shell.positions.slice()
  shell.step(true)
  expect(shell.positions).toEqual(prepared)
  expect(shell.strain).toBe(0)
  const point = shell.positions.subarray(shell.indices[0] * 3, shell.indices[0] * 3 + 3)
  shell.paintStroke(shell.brushFootprint(0, [...point], 0.15), 'paint')
  expect(shell.hasField).toBe(true)
  expect(shell.field.some(weight => weight === 0)).toBe(true)
  shell.paintStroke(shell.brushFootprint(0, [...point], 0.15), 'erase')
  expect(shell.hasField).toBe(false)
  const extent = Math.max(...input.positions)
  for (let i = 0; i < shell.indices.length; i += 3) {
    const face = shell.indices.subarray(i, i + 3)
    expect([0, 1, 2].some(axis => [-extent, extent].some(plane =>
      face.every(vertex => Math.abs(shell.positions[vertex * 3 + axis] - plane) < 1e-6),
    ))).toBe(true)
  }
})

it('exports an offset STL in its original coordinate frame and can center the export', () => {
  const sourcePoints = Float32Array.of(12, -15, 40, 16, -15, 40, 12, -9, 46)
  const face = Uint32Array.of(0, 1, 2)
  const input = readGrowthStl(exportBinaryStl(sourcePoints, face), 'offset.stl')
  const originalFrame = growthExportPositions(input.positions, input, false)
  expect(Array.from(originalFrame)).toEqual(Array.from(sourcePoints))
  const centeredFrame = growthExportPositions(input.positions, input, true)
  expect(Array.from(centeredFrame)).toEqual([-2, -3, -3, 2, -3, -3, -2, 3, 3])
  expect(exportObj(originalFrame, input.indices)).toContain('v 12.0000000 -40.0000000 -15.0000000')
})

it('undoes a brush stroke on a closed surface without leaving a growth field', () => {
  const buffer = Uint8Array.from(readFileSync('test-fixtures/cube.stl')).buffer
  const shell = createGrowingDisk(readGrowthStl(buffer, 'cube.stl'))
  const before = shell.field.slice()
  const vertex = shell.indices[0] * 3
  const point = Array.from(shell.positions.subarray(vertex, vertex + 3))
  const footprint = shell.brushFootprint(0, point, 0.15)
  expect(footprint.length).toBeGreaterThan(0)
  shell.beginBrushStroke()
  shell.paintStroke(footprint, 'paint')
  expect(shell.hasField).toBe(true)
  shell.beginBrushStroke()
  shell.paintStroke(footprint, 'erase')
  expect(shell.hasField).toBe(false)
  shell.undoBrush()
  expect(shell.hasField).toBe(true)
  shell.undoBrush()
  expect(shell.field).toEqual(before)
  expect(shell.hasPaint).toBe(false)
})

it('opens a cup with flat, upright sides without calling it crossed, and holds only its flat bottom', () => {
  // 46 sides, 36 mm across and 52 mm high. Until 0.22.0 it opened with "The starting surface crosses itself".
  const ring = 46, rows = 8, r = 18, height = 52, points = [0, 0, 0], faces: number[] = [], at = (j: number, k: number) => 1 + j * ring + k % ring
  for (let j = 0; j <= rows; j++) for (let k = 0; k < ring; k++) {
    const turn = 2 * Math.PI * k / ring
    points.push(Math.fround(Math.cos(turn)) * r, Math.fround(height / r * j / rows) * r, Math.fround(Math.sin(turn)) * r)
  }
  for (let k = 0; k < ring; k++) faces.push(0, at(0, k + 1), at(0, k))
  for (let j = 0; j < rows; j++) for (let k = 0; k < ring; k++) faces.push(at(j, k), at(j, k + 1), at(j + 1, k + 1), at(j, k), at(j + 1, k + 1), at(j + 1, k))
  const bytes = exportBinaryStl(Float32Array.from(points), Uint32Array.from(faces), 'cup')
  const cup = createGrowingDisk(readGrowthStl(bytes, 'cup.stl'))
  expect(cup.initialOverlap).toBe(false)
  expect(cup.standsFlat).toBe(true)
  // The default disk is flat all over, so it has no bottom of its own to hold.
  expect(createGrowingDisk().standsFlat).toBe(false)
  // Grown as it opens, from its rim: held, the bottom doesn't move at all; free, it sinks and bends.
  const lowest = Math.min(...cup.rest.filter((_, p) => p % 3 === 1))
  const grownAsOpened = (holdBottom: number) => {
    const source = readGrowthStl(bytes, 'cup.stl'), free = createGrowingDisk(source)
    free.setMechanics({ ...DISK_DEFAULTS, holdBottom })
    for (let step = 0; step < 150; step++) free.step(true)
    let most = 0
    for (let v = 0; v < free.field.length; v++) if (free.rest[v * 3 + 1] < lowest + 1e-6) most = Math.max(most, Math.abs(free.positions[v * 3 + 1] - free.rest[v * 3 + 1]))
    return most * source.scale // mm
  }
  expect(grownAsOpened(1)).toBe(0)
  expect(grownAsOpened(0)).toBeGreaterThan(0.02)
  // Growth painted on the bottom still grows there: only the rest of it is held.
  cup.setLayers([createLayer('paint')])
  cup.setMechanics({ ...DISK_DEFAULTS, growthRate: 0.008, holdBottom: 1 })
  const middle = [...cup.positions.slice(0, 3)]
  cup.paintStroke(cup.brushFootprint([...cup.indices].indexOf(0) / 3 | 0, middle, 0.12), 'paint')
  for (let step = 0; step < 60; step++) cup.step(true)
  const low = Math.min(...cup.rest.filter((_, p) => p % 3 === 1)), moved = { held: 0, grown: 0 }
  for (let v = 0; v < cup.field.length; v++) if (cup.rest[v * 3 + 1] < low + 1e-6) {
    const kind = cup.field[v] > 0 ? 'grown' : 'held'
    moved[kind] = Math.max(moved[kind], Math.hypot(...[0, 1, 2].map(axis => cup.positions[v * 3 + axis] - cup.rest[v * 3 + axis])))
  }
  expect(moved.held).toBe(0)
  expect(moved.grown).toBeGreaterThan(0.01)
})
