// Gauss-Seidel loops (springs, hinges) move each item's vertices in turn, so an item reads what earlier items wrote.
// Two items that share no vertex touch different numbers, so swapping them changes nothing, bit for bit. This orders
// items by level, each one level past the deepest earlier item it shares a vertex with, keeping list order within a
// level: every item still comes after each earlier item it shares a vertex with, so the loop gives exactly the same
// numbers, while neighbors in the new order are independent and the processor can work on several at once.
// `items` holds `arity` vertex numbers per item; the result lists the original item numbers in the new order.
export function independentOrder(items: ArrayLike<number>, arity: number, vertexCount: number) {
  const count = items.length / arity
  const level = new Int32Array(count), last = new Int32Array(vertexCount)
  let levels = 0
  for (let i = 0; i < count; i++) {
    let deepest = 0
    for (let k = 0; k < arity; k++) deepest = Math.max(deepest, last[items[i * arity + k]])
    level[i] = deepest + 1
    for (let k = 0; k < arity; k++) last[items[i * arity + k]] = deepest + 1
    levels = Math.max(levels, deepest + 1)
  }
  // A counting sort by level keeps list order within each level.
  const start = new Int32Array(levels + 2)
  for (let i = 0; i < count; i++) start[level[i] + 1]++
  for (let l = 1; l <= levels + 1; l++) start[l] += start[l - 1]
  const order = new Int32Array(count)
  for (let i = 0; i < count; i++) order[start[level[i]]++] = i
  return order
}
