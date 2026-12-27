// Rim fold size, one control over how big the folds along the rims grow: every rim's growth width and the bend
// stiffness, scaled together from where they stood. Rims of different widths keep their proportions, as Bloom's lobes and
// ruffle do, and moving it back gives the design it started from.
export type RimFold = { widths: number[]; bending: number }

// The first rim's width, as a share of the model's radius, over which the control moves.
export const RIM_FOLD_RANGE = [0.05, 0.35] as const
// What the controls for one rim's width and for bending can take.
const WIDTH = [0.03, 0.8] as const, BEND = [0, 0.3] as const

const within = (value: number, [low, high]: readonly [number, number]) => Number(Math.min(high, Math.max(low, value)).toFixed(4))
const same = (a: RimFold, b: RimFold) => a.widths.length === b.widths.length && Math.abs(a.bending - b.bending) < 1e-9
  && a.widths.every((width, i) => Math.abs(width - b.widths[i]) < 1e-9)

// The widths and bend with the first rim this wide. `last` is what this returned the time before: while nothing else has
// changed since, the new sizes come from the same start, so a drag to one end and back loses nothing to the limits.
export function scaleRimFolds(now: RimFold, width: number, last: { from: RimFold; made: RimFold } | null = null) {
  const from = last && same(last.made, now) ? last.from : now
  const times = width / from.widths[0]
  return { from, made: { widths: from.widths.map(each => within(each * times, WIDTH)), bending: within(from.bending * times, BEND) } }
}
