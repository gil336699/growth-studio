import { describe, expect, it } from 'vitest'
import { flatBottom, heldBottom } from './flatBottom'

// A shape turned about Y from rings of [radius, height], closed at the bottom with a fan when the first radius is 0.
function lathe(profile: [number, number][], sides = 64) {
  const rest = profile.flatMap(([r, y]) => Array.from({ length: sides }, (_, k) => [r * Math.cos(2 * Math.PI * k / sides), y, r * Math.sin(2 * Math.PI * k / sides)]).flat())
  const indices = profile.slice(1).flatMap((_, j) => Array.from({ length: sides }, (_, k) => {
    const a = j * sides + k, b = j * sides + (k + 1) % sides
    return [a, b, b + sides, a, b + sides, a + sides]
  }).flat())
  return { rest, indices }
}
const cup: [number, number][] = [[0, 0], [15, 0], [30, 0], [30, 5], [30, 60]]

describe('flatBottom', () => {
  it('finds the bottom a shape stands on, at any size', () => {
    for (const scale of [1e-3, 1, 1e4]) {
      const { rest, indices } = lathe(cup.map(([r, y]) => [r * scale, (y + 7) * scale]))
      const { low, height } = flatBottom(rest, indices)!
      expect(low / scale).toBeCloseTo(7, 9)
      expect(height / scale).toBeCloseTo(60, 9)
    }
  })

  it('doesn\'t take a round bottom, a flat sheet or an upright one for one', () => {
    // A pot 60 across with a half ball for its bottom, low and tall. At 200 tall it counted as flat.
    const ball = Array.from({ length: 61 }, (_, i): [number, number] => [30 * Math.sin(i * Math.PI / 120), 30 - 30 * Math.cos(i * Math.PI / 120)])
    for (const height of [60, 200, 600]) {
      const { rest, indices } = lathe([...ball, [30, height]])
      expect(flatBottom(rest, indices), `${height} tall`).toBeNull()
    }
    expect(flatBottom([0, 0, 0, 1, 0, 0, 0, 0, 1], [0, 2, 1])).toBeNull()
    expect(flatBottom([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2])).toBeNull()
  })

  it('takes a sheet that is flat but for a small bump or lip for a flat sheet, and a plate with a low rim for a plate', () => {
    const stands = (profile: [number, number][]) => { const { rest, indices } = lathe(profile); return flatBottom(rest, indices) !== null }
    expect(stands([[0, 4], [8, 4], [12, 0], [50, 0]]), 'bump').toBe(false)
    expect(stands([[0, 0], [48, 0], [50, 1]]), 'lip').toBe(false)
    expect(stands([[0, 0], [45, 0], [55, 5]]), 'plate').toBe(true)
    // An upright wall counts too, though it covers nothing seen from below.
    expect(stands([[0, 0], [45, 0], [45, 15]]), 'tray').toBe(true)
  })
})

it('says what holding the bottom does now', () => {
  const { rest, indices } = lathe(cup), field = new Float32Array(rest.length / 3), at = 64 // on the ring halfway along the bottom
  const say = (positions: number[], now: Float32Array | null) => heldBottom({ rest, positions, indices, field: now }, 0.2)
  expect(say(rest, field)).toBe('still')
  // The rim growing says nothing about the bottom, and one that sank as a whole is still flat.
  field[field.length - 1] = 1
  expect(say(rest.map((value, i) => i % 3 === 1 ? value - 3 : value), field)).toBe('still')
  expect(say(rest, null)).toBe('grows')
  field[at] = 0.1
  expect(say(rest, field)).toBe('grows')
  const bent = [...rest]; bent[at * 3 + 1] -= 0.19
  expect(say(bent, field)).toBe('grows')
  bent[at * 3 + 1] -= 0.02
  expect(say(bent, field)).toBe('bent')
  expect(heldBottom({ rest: [0, 0, 0, 1, 0, 0, 0, 0, 1], positions: [0, 0, 0, 1, 0, 0, 0, 0, 1], indices: [0, 2, 1], field: null }, 0.2)).toBeNull()
})
