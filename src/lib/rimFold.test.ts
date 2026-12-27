import { describe, expect, it } from 'vitest'
import { RIM_FOLD_RANGE, scaleRimFolds, type RimFold } from './rimFold'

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

  it('starts from the new design when something else changed it', () => {
    const first = scaleRimFolds(bloom, 0.05)
    const edited: RimFold = { ...first.made, bending: 0.1 }
    expect(scaleRimFolds(edited, 0.1, first).made).toEqual({ widths: [0.1, 0.06], bending: 0.2 })
  })
})
