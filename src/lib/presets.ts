import { DISK_DEFAULTS } from '../physics/growingDisk'
import { createLayer, type GrowthLayer } from '../physics/growthLayers'
import { STOP_DEFAULTS, type Phase, type StopAt } from './diskProject'

type Mechanics = typeof DISK_DEFAULTS
export type Preset = {
  id: string
  name: string
  description: string
  // Builds layers for a surface with the given number of open rims. Every preset says when it stops, so none stops where
  // the one before it did.
  build: (rimCount: number) => { layers: GrowthLayer[]; mechanics: Partial<Mechanics>; stopAt: StopAt; phases?: Phase[] }
}

// What each preset starts from, so nothing of the one before it stays on: no gravity, and no core, which belongs to Brain
// folds and would hold a rim's folds down.
const PLAIN = { compoundGrowth: 0, gravity: 0, gravityTilt: 0, gravityHeading: 0, coreStiffness: 0, coreGrowth: DISK_DEFAULTS.coreGrowth }

// Grow the top rim of a vase with two openings, or every rim otherwise.
const rimTarget = (rimCount: number) => rimCount === 2 ? 0 : 'all' as const

export const PRESETS: Preset[] = [
  {
    id: 'lettuce', name: 'Lettuce edge', description: 'Tight ruffles along a narrow rim band. For finer frills, lower Remesh edge length and press Reset.',
    build: rimCount => ({
      layers: [createLayer('rim', { name: 'Ruffled rim', rim: rimTarget(rimCount), width: 0.08, falloff: 'linear' }), createLayer('paint')],
      mechanics: { ...PLAIN, growthRate: 0.004, bending: 0.03 },
      // Strain stops work on any surface; a rim ruffle barely changes a tall vase's overall size.
      stopAt: { kind: 'strain', value: 3 },
    }),
  },
  {
    id: 'petal', name: 'Petal', description: 'A few broad lobes that cup and fold.',
    build: rimCount => ({
      layers: [createLayer('rim', { name: 'Petals', rim: rimTarget(rimCount), width: 0.28, lobes: 5, falloff: 'soft' }), createLayer('paint')],
      mechanics: { ...PLAIN, growthRate: 0.003, bending: 0.09 },
      stopAt: { kind: 'strain', value: 1.5 },
    }),
  },
  {
    id: 'coral', name: 'Coral', description: 'Irregular, accelerating growth with organic variation.',
    build: rimCount => ({
      layers: [
        createLayer('rim', { name: 'Growing edge', rim: rimTarget(rimCount), width: 0.2, falloff: 'soft' }),
        createLayer('noise', { name: 'Variation', strength: 0.7, scale: 0.15, seed: 7 }),
        createLayer('paint'),
      ],
      mechanics: { ...PLAIN, growthRate: 0.002, bending: 0.05, compoundGrowth: 1 },
      stopAt: { kind: 'strain', value: 8 },
    }),
  },
  {
    id: 'collar', name: 'Collar', description: 'A wide, soft flare that droops under gravity.',
    build: rimCount => ({
      layers: [createLayer('rim', { name: 'Collar', rim: rimTarget(rimCount), width: 0.35, falloff: 'soft' }), createLayer('paint')],
      mechanics: { ...PLAIN, growthRate: 0.003, bending: 0.14, gravity: 0.35 },
      stopAt: { kind: 'strain', value: 1.2 },
    }),
  },
  {
    id: 'collar-upright', name: 'Collar, upright', description: 'The Collar flare with gravity pulling up instead, so it stands up in pleats, with no overhang under the flare.',
    build: rimCount => ({
      layers: [createLayer('rim', { name: 'Collar', rim: rimTarget(rimCount), width: 0.35, falloff: 'soft' }), createLayer('paint')],
      mechanics: { ...PLAIN, growthRate: 0.003, bending: 0.14, gravity: 0.35, gravityTilt: 180 },
      stopAt: { kind: 'strain', value: 1.2 },
    }),
  },
  {
    id: 'bloom', name: 'Bloom', description: 'Lobes grow first, then a fine ruffle joins later.',
    build: rimCount => ({
      layers: [
        createLayer('rim', { name: 'Lobes', rim: rimTarget(rimCount), width: 0.25, lobes: 6, falloff: 'soft' }),
        createLayer('rim', { name: 'Late ruffle', rim: rimTarget(rimCount), width: 0.07, falloff: 'linear', timing: { start: 250, end: null, keys: [{ step: 250, value: 0 }, { step: 350, value: 1 }] } }),
        createLayer('paint'),
      ],
      mechanics: { ...PLAIN, growthRate: 0.003, bending: 0.06 },
      stopAt: STOP_DEFAULTS,
      phases: [{ mode: 'grow', steps: 600 }, { mode: 'relax', steps: 100 }],
    }),
  },
  {
    id: 'brain', name: 'Brain folds', description: 'The whole surface grows over a soft core, so it buckles into folds like a brain. Best on a closed shape.',
    build: () => ({
      layers: [createLayer('surface', { name: 'Whole surface' }), createLayer('paint')],
      mechanics: { ...PLAIN, growthRate: 0.003, bending: 0.2, coreStiffness: 0.005, coreGrowth: 0.1, detailScale: 3.5 },
      stopAt: { kind: 'step', value: 420 },
    }),
  },
]

// What the last preset changed, so the next one, or the next surface, starts as if it had never been there. What you
// changed yourself since then stays. edge is the length the surface was prepared at before it. Saved in projects.
export type Applied = {
  id: string; was: Mechanics; made: Mechanics; stop: { was: StopAt; made: StopAt }; phases: { was: Phase[]; made: Phase[] }; edge: number
}
// What Brain folds fits to its folds: edges split at about half the length, room for many times the points, and a flat
// bottom held still.
export const FOLD_MESH = ['remeshLength', 'detailScale', 'budgetScale', 'holdStill'] as const

// The settings without what the preset set, or without only those of it that are named.
export function takeOff(now: Mechanics, preset: Applied | null, names: readonly (keyof Mechanics)[] = Object.keys(now) as (keyof Mechanics)[]): Mechanics {
  const next = { ...now }
  if (preset) for (const name of names) if (now[name] === preset.made[name]) next[name] = preset.was[name]
  return next
}
export const takeOffStop = (now: StopAt, preset: Applied | null) =>
  preset && now.kind === preset.stop.made.kind && now.value === preset.stop.made.value ? preset.stop.was : now
const samePhases = (a: Phase[], b: Phase[]) => a.length === b.length && a.every((phase, i) => phase.mode === b[i].mode && phase.steps === b[i].steps)
export const takeOffPhases = (now: Phase[], preset: Applied | null) => preset && samePhases(now, preset.phases.made) ? preset.phases.was : now

// What applying a preset makes of the settings: its own, over those of before the last preset. Once the surface has grown
// they go over the ones in use, since the mesh Brain folds refined has more points than a sheet's limit. A preset without
// phases of its own keeps yours. flatBottom: the shape stands on one and has a rim to grow, so it is held still. Otherwise
// the whole sheet settles as its rim grows, and the bottom bends: by up to 0.6 mm on a vase base with Lettuce edge, and
// by 2.3 mm with Coral, which left 0.7 of its 28 cm² on the bed. Only the bottom: with everything that doesn't grow held,
// Lettuce edge's ruffles came out tighter and shallower. Brain folds also holds the part of the wall it leaves out.
export function applyPresetTo(now: { mechanics: Mechanics; stopAt: StopAt; phases: Phase[]; grown: boolean; edge: number; flatBottom?: boolean }, id: string,
  built: Pick<ReturnType<Preset['build']>, 'mechanics' | 'stopAt' | 'phases'>, last: Applied | null): Applied {
  const was = takeOff(now.mechanics, last), phases = takeOffPhases(now.phases, last)
  return {
    id, was, made: { ...(now.grown ? now.mechanics : was), ...built.mechanics, ...(now.flatBottom ? id === 'brain' ? { holdStill: 1 } : { holdBottom: 1 } : {}) },
    stop: { was: takeOffStop(now.stopAt, last), made: built.stopAt }, phases: { was: phases, made: built.phases ?? phases }, edge: last?.edge ?? now.edge,
  }
}

// The preset in use in a project saved before 0.21.0, which doesn't say: the one whose layers are all there, by name, with
// the most of its settings. Those are taken off again, and the ones changed since stay. What they were before it isn't
// known, so they go back to a sheet's own. A stop or phases that came with any preset count as this one's, since Bloom
// kept the stop of the one before it, and the others kept Bloom's phases. edge: the length its surface was prepared at.
export function presetIn(now: { mechanics: Mechanics; stopAt: StopAt; phases: Phase[] }, layers: GrowthLayer[], edge: number): Applied | null {
  const all = PRESETS.map(({ id, build }) => ({ id, ...build(1) }))
  const kept = (mechanics: Partial<Mechanics>) => (Object.keys(mechanics) as (keyof Mechanics)[]).filter(name => now.mechanics[name] === mechanics[name])
  const [found] = all.filter(preset => preset.layers.every(({ kind, name }) => kind === 'paint' || layers.some(layer => layer.kind === kind && layer.name === name))
    // A Whole surface layer can be added by hand; the core only comes with Brain folds.
    && (preset.id !== 'brain' || kept(preset.mechanics).includes('coreStiffness')))
    .sort((a, b) => kept(b.mechanics).length - kept(a.mechanics).length)
  if (!found) return null
  const { id, mechanics } = found, folds = id === 'brain', was = { ...now.mechanics }
  for (const name of [...Object.keys(mechanics) as (keyof Mechanics)[], ...folds ? FOLD_MESH : []]) was[name] = DISK_DEFAULTS[name]
  const stop = all.find(({ stopAt }) => stopAt.kind === now.stopAt.kind && stopAt.value === now.stopAt.value)?.stopAt ?? found.stopAt
  const phases = all.find(preset => preset.phases && samePhases(preset.phases, now.phases))?.phases ?? found.phases ?? []
  return { id, was, made: { ...now.mechanics, ...mechanics }, stop: { was: STOP_DEFAULTS, made: stop }, phases: { was: [], made: phases }, edge: folds ? DISK_DEFAULTS.remeshLength : edge }
}
