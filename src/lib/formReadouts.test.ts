import { describe, expect, it } from 'vitest'
import { rimWaves } from './formReadouts'

// A round rim of n points whose height goes up and down waves times.
const rim = (n: number, waves: number) => {
  const rest = new Float32Array(n * 3), positions = new Float32Array(n * 3)
  for (let v = 0; v < n; v++) {
    const angle = 2 * Math.PI * v / n
    rest.set([Math.cos(angle), 0, Math.sin(angle)], v * 3)
    positions.set([Math.cos(angle), 0.2 * Math.sin(waves * angle + 0.3), Math.sin(angle)], v * 3)
  }
  return { rim: { vertices: Array.from({ length: n }, (_, v) => v) }, rest, positions }
}

describe('rimWaves', () => {
  it('counts the waves along a rim', () => {
    for (const waves of [2, 5, 11]) { const r = rim(400, waves); expect(rimWaves(r.rim, r.rest, r.positions)).toBe(waves) }
  })

  it('counts them on a rim of any length', () => {
    // The height range used to come from Math.max(...heights), which throws on a long rim: it's counted while the page
    // draws, so that would have taken the page down.
    const r = rim(200_000, 7)
    expect(rimWaves(r.rim, r.rest, r.positions)).toBe(7)
  })
})
