// Rim fold size, one control over how big the folds along the rims grow: every rim's growth width and the bend
// stiffness, scaled together from where they stood. Rims of different widths keep their proportions, as Bloom's lobes and
// ruffle do, and moving it back gives the design it started from.
export type RimFold = { widths: number[]; bending: number }

// The first rim's width, as a share of the model's radius, over which the control usually moves, and its steps.
export const RIM_FOLD_RANGE = [0.05, 0.35] as const
export const RIM_FOLD_STEP = 0.01
// What the controls for one rim's width and for bending can take.
const WIDTH = [0.03, 0.8] as const, BEND = [0, 0.3] as const

const within = (value: number, [low, high]: readonly [number, number]) => Number(Math.min(high, Math.max(low, value)).toFixed(4))
const same = (a: RimFold, b: RimFold) => a.widths.length === b.widths.length && Math.abs(a.bending - b.bending) < 1e-9
  && a.widths.every((width, i) => Math.abs(width - b.widths[i]) < 1e-9)

// What scaling started from, and what it made last. While nothing else has changed since, the next sizes come from the
// same start, so a drag to one end and back loses nothing to the limits.
export type RimFolds = { from: RimFold; made: RimFold }
const startOf = (now: RimFold, last: RimFolds | null) => last && same(last.made, now) ? last.from : now

// How far the control moves: over the usual range, and out to a start beyond it, so that it can go back there.
export function rimFoldRange(now: RimFold, last: RimFolds | null = null): [number, number] {
  const start = startOf(now, last).widths[0]
  return [Math.min(RIM_FOLD_RANGE[0], start), Math.max(RIM_FOLD_RANGE[1], start)]
}

// Where the control stands for a width: at the step nearest to it. A range input can stand nowhere else, and given a value
// between two steps it reports the step it took as a change of its own.
const stepAt = (width: number, [low, high]: readonly [number, number]) =>
  Number((low + Math.min(Math.round((width - low) / RIM_FOLD_STEP), Math.floor((high - low) / RIM_FOLD_STEP + 1e-6)) * RIM_FOLD_STEP).toFixed(9))
export const rimFoldAt = (now: RimFold, last: RimFolds | null = null) => stepAt(now.widths[0], rimFoldRange(now, last))

// The widths and bend with the first rim this wide. The step nearest to the start is the start itself, which can lie
// between two steps.
export function scaleRimFolds(now: RimFold, width: number, last: RimFolds | null = null): RimFolds {
  const from = startOf(now, last), times = width / from.widths[0]
  if (Math.abs(width - stepAt(from.widths[0], rimFoldRange(now, last))) < 1e-6) return { from, made: from }
  return { from, made: { widths: from.widths.map(each => within(each * times, WIDTH)), bending: within(from.bending * times, BEND) } }
}
