import { expect, it } from 'vitest'
import { independentOrder } from './independentOrder'

// The order may move an item only past items it shares no vertex with, so a loop over it gives the same numbers.
it('keeps every item after each earlier item it shares a vertex with', () => {
  let state = 3
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647
  for (const arity of [2, 4]) {
    for (const vertexCount of [5, 40, 300]) {
      const count = 400
      const items = Array.from({ length: count * arity }, () => Math.floor(random() * vertexCount))
      const order = independentOrder(items, arity, vertexCount)
      // Every item exactly once.
      expect(Array.from(order).sort((a, b) => a - b)).toEqual(Array.from({ length: count }, (_, i) => i))
      // Each item's place, then every pair that shares a vertex keeps its order.
      const place = new Int32Array(count)
      order.forEach((item, at) => { place[item] = at })
      const vertices = Array.from({ length: count }, (_, i) => items.slice(i * arity, i * arity + arity))
      let shared = 0, swapped = 0
      for (let i = 0; i < count; i++) {
        for (let j = i + 1; j < count; j++) {
          if (!vertices[i].some(v => vertices[j].includes(v))) continue
          shared++
          if (place[i] > place[j]) swapped++
        }
      }
      expect(shared).toBeGreaterThan(0)
      expect(swapped).toBe(0)
      // And items do move: with many vertices, most items share none with their neighbors in list order.
      if (vertexCount === 300) expect(Array.from(order).some((item, at) => item !== at)).toBe(true)
    }
  }
}, 30000)
