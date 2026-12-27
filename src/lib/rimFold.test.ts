import { describe, expect, it } from 'vitest'
import { RIM_FOLD_RANGE, RIM_FOLD_STEP, rimFoldAt, rimFoldRange, scaleRimFolds, type RimFold, type RimFolds } from './rimFold'

describe('Rim fold size', () => {
  // Bloom: six lobes with a narrow ruffle over them.
  const bloom: RimFold = { widths: [0.25, 0.07], bending: 0.06 }

  it('scales every rim and the bend in proportion', () => {
    const { made } = scaleRimFolds(bloom, 0.125)
    expect(made).toEqual({ widths: [0.125, 0.035], bending: 0.03 })
  })

  it('gives the design back when it is moved back, even from where a limit cut in', () => {
    let last = null, now = bloom
    // To the narrow end, where the ruffle would pass the least width a rim can have, to the wide end, and back.
    for (const width of [0.2, 0.1, RIM_FOLD_RANGE[0], 0.15, RIM_FOLD_RANGE[1], 0.25]) { last = scaleRimFolds(now, width, last); now = last.made }
    expect(now).toEqual(bloom)
  })

  it('reaches out to a start beyond its usual range, so that it can go back there', () => {
    expect(rimFoldRange(bloom)).toEqual([...RIM_FOLD_RANGE])
    for (const [start, range] of [[0.5, [0.05, 0.5]], [0.03, [0.03, 0.35]]] as [number, [number, number]][]) {
      const design: RimFold = { widths: [start], bending: 0.065 }
      let last: RimFolds | null = null, now = design
      for (const width of [0.34, 0.06, start]) {
        expect(rimFoldRange(now, last)).toEqual(range)
        last = scaleRimFolds(now, width, last); now = last.made
      }
      expect(now).toEqual(design)
    }
  })

  it('gives back a start that lies between its steps', () => {
    const design: RimFold = { widths: [0.2549, 0.0711], bending: 0.0651234 }
    const away = scaleRimFolds(design, 0.24)
    expect(away.made.widths[0]).toBe(0.24)
    expect(scaleRimFolds(away.made, 0.25, away).made).toEqual(design)
  })

  it('moves by one step with each arrow key, and comes back to the start, wherever that lies', () => {
    // Half-way between two steps, just beside one, on one, and beyond both ends of the usual range.
    for (const start of [0.125, 0.135, 0.1249, 0.2549, 0.2, 0.043, 0.05, 0.3551, 0.505, 0.8]) for (const by of [1, -1] as const) {
      const design: RimFold = { widths: [start, start / 3], bending: 0.065 }
      let last: RimFolds | null = null, now = design
      // A range input reports the step it stands on once more after a key, when that isn't the very value it was given.
      const press = (way: number) => {
        const [low, high] = rimFoldRange(now, last), at = rimFoldAt(now, last), to = Number((at + way * RIM_FOLD_STEP).toFixed(9))
        if (to < low - 1e-9 || to > high + 1e-9) return at
        for (let time = 0; time < 2; time++) { last = scaleRimFolds(now, time ? rimFoldAt(now, last) : to, last); now = last.made }
        expect(rimFoldAt(now, last), `${start}: from ${at} to ${to}`).toBeCloseTo(to, 9)
        return to
      }
      const steps = [by, by, by, -by, -by, -by, -by, -by, by, by], seen = steps.map(press)
      expect(new Set(seen).size, `${start}: ${seen}`).toBeGreaterThan(3)
      const away = () => rimFoldAt(design) - rimFoldAt(now, last)
      for (let presses = 0; presses < 20 && Math.abs(away()) > 1e-9; presses++) press(Math.sign(away()))
      expect(now, `${start}`).toBe(design)
    }
  })

  it('starts from the new design when something else changed it', () => {
    const first = scaleRimFolds(bloom, 0.05)
    const edited: RimFold = { ...first.made, bending: 0.1 }
    expect(scaleRimFolds(edited, 0.1, first).made).toEqual({ widths: [0.1, 0.06], bending: 0.2 })
  })
})
