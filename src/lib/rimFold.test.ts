import { describe, expect, it } from 'vitest'
import { RIM_FOLD_RANGE, rimFoldRange, scaleRimFolds, type RimFold, type RimFolds } from './rimFold'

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

  it('starts from the new design when something else changed it', () => {
    const first = scaleRimFolds(bloom, 0.05)
    const edited: RimFold = { ...first.made, bending: 0.1 }
    expect(scaleRimFolds(edited, 0.1, first).made).toEqual({ widths: [0.1, 0.06], bending: 0.2 })
  })
})
