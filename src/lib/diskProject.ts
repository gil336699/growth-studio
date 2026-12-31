import type { BrainInfo, GrowthStlSource } from '../physics/growthStl'
import type { Applied } from './presets'
import { validChoice, type EdgeChoice } from './edgeChoices'
import { DISK_DEFAULTS, type DiskSnapshot } from '../physics/growingDisk'
import { validLayers } from '../physics/growthLayers'
import { RIM_ROUNDNESS, WALL_SHIFT, type RimProfile, type WallSide } from './thicken'
import { PRINT_ANGLE_DEFAULT, PRINT_ANGLE_RANGE } from './printCheck'
import { SHARP_ANGLE, SMOOTH_PASSES, type SmoothLevel } from './smoothSheet'

// Kept from Growth Lab so projects saved there still open here.
const SCHEMA = 'growth-lab/disk-project'
const VERSION = 2
export type DiskView = 'smooth' | 'triangles' | 'cells' | 'fans'
export type Overlay = 'field' | 'growth' | 'contact' | 'print' | 'none'
export type Symmetry = 'off' | 'mirror' | 'radial'
export type BrushSettings = { radius: number; strength: number; hardness: number; symmetry: Symmetry; copies: number }
export type Phase = { mode: 'grow' | 'relax'; steps: number }
export type StopAt = { kind: 'none' | 'size' | 'step' | 'strain'; value: number }
// Wall for printing, in millimeters. size is the default disk's longest side; an STL keeps its own millimeters.
// flatBase and baseCut cut a closed shape's outer layer flat at the bottom, baseCut mm up, so it sits on a print bed.
// smooth smooths an open sheet before its wall is added. Edges that bend more than sharpAngle degrees in the starting
// shape stay sharp, and bevel rounds them: 0 keeps them sharp, 1 rounds them like the rest of the surface.
export type Thickness = { on: boolean; wall: number; side: WallSide; rim: RimProfile; size: number; show: boolean; flatBase: boolean; baseCut: number; smooth: SmoothLevel; bevel: number; sharpAngle: number }

export const BRUSH_DEFAULTS: BrushSettings = { radius: 0.15, strength: 1, hardness: 0, symmetry: 'off', copies: 6 }
export const STOP_DEFAULTS: StopAt = { kind: 'none', value: 2 }
export const THICKNESS_DEFAULTS: Thickness = { on: false, wall: 1.2, side: 'both', rim: 'round', size: 100, show: true, flatBase: false, baseCut: 5, smooth: 'off', bevel: 0, sharpAngle: SHARP_ANGLE }

type ProjectSource = Omit<GrowthStlSource, 'positions' | 'indices'> & { positions: number[]; indices: number[] }
export type DiskProject = {
  source: ProjectSource | null
  disk: DiskSnapshot
  mechanics: typeof DISK_DEFAULTS
  revision: number
  centerExport?: boolean
  relaxing: boolean
  view: DiskView
  speed: number
  batch: number
  importSpeed: number
  importBatch: number
  brush?: BrushSettings
  overlay?: Overlay
  ghost?: boolean
  phases?: Phase[]
  stopAt?: StopAt
  thickness?: Thickness
  // The print check's support angle, in degrees up from the bed.
  printAngle?: number
  // Loops chosen with the Edges tool, to keep sharp or round on the print.
  edges?: EdgeChoice[]
  // The preset in use and what it changed (lib/presets), so the next one can take it off again.
  preset?: Applied | null
  // The edge length its surface was prepared at, which differs from Remesh edge length once that has changed.
  prepared?: number
  // Version 1 fields, converted on open.
  rimWidth?: number
  brushRadius?: number
  ringSelection?: number | null
  showField?: boolean
}

const finite = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
const count = (value: unknown, max = Number.MAX_SAFE_INTEGER) =>
  finite(value, 0, max) && Number.isInteger(value)
const floats = (values: unknown, length?: number, min = -1e30, max = 1e30) =>
  Array.isArray(values) && (length === undefined || values.length === length)
  && values.every(value => finite(value, min, max))
const mesh = (positions: unknown, indices: unknown): positions is number[] =>
  Array.isArray(positions) && positions.length >= 9 && positions.length % 3 === 0 && floats(positions)
  && Array.isArray(indices) && indices.length >= 3 && indices.length % 3 === 0
  && indices.every(index => count(index, positions.length / 3 - 1))
const pairs = (value: unknown, vertices: number) => Array.isArray(value) && value.every(pair =>
  Array.isArray(pair) && pair.length === 2 && count(pair[0], vertices - 1) && finite(pair[1], 0, 1))

const ranges: Record<keyof typeof DISK_DEFAULTS, [number, number]> = {
  // Brain mode's Fine fold size splits at 0.07; projects from before it never go below 0.09.
  // Growth rate and Bend stiffness end at 0.008 and 0.3, but until 0.20.0 a variant could take them, and Repel distance,
  // past that, up to 1.5, 1.6 and 2.4 times.
  growthRate: [0, 0.012], bending: [0, 0.48], damping: [0.02, 0.9], remeshLength: [0.05, 0.25],
  gravity: [0, 1], gravityTilt: [0, 180], gravityHeading: [0, 359],
  // Repel distance is set in mm, 0 to 12 mm: on a small STL that can be many model units.
  compoundGrowth: [0, 1], repelDistance: [0, 24], repelStrength: [0.1, 1], detailScale: [1, 4],
  coreStiffness: [0, 0.05], coreGrowth: [0, 1], holdStill: [0, 1], holdBottom: [0, 1],
  // Fold size made finer while growing: up to MAX_BUDGET_SCALE in lib/brain.
  budgetScale: [1, 4],
  unlimitedDetail: [0, 1],
}

export function serializeDiskProject(project: DiskProject) {
  return JSON.stringify({ schema: SCHEMA, version: VERSION, ...project })
}

const validBrush = (brush: BrushSettings) => finite(brush.radius, 0.01, 0.6) && finite(brush.strength, 0, 1)
  && finite(brush.hardness, 0, 1) && ['off', 'mirror', 'radial'].includes(brush.symmetry) && count(brush.copies, 24) && brush.copies >= 2
// As many and as long as the page lets you make them: a limit only here saved projects that couldn't be opened again.
const validPhases = (phases: Phase[]) => Array.isArray(phases)
  && phases.every(phase => (phase.mode === 'grow' || phase.mode === 'relax') && count(phase.steps) && phase.steps > 0)
const validBrain = (brain: BrainInfo) => typeof brain === 'object' && brain !== null && typeof brain.builtin === 'boolean'
  && ['fine', 'medium', 'broad'].includes(brain.foldSize)
  && (brain.smoothing === undefined || ['light', 'medium', 'strong'].includes(brain.smoothing))
const validStop = (stop: StopAt) => ['none', 'size', 'step', 'strain'].includes(stop.kind) && finite(stop.value, 0, Number.MAX_SAFE_INTEGER)
const validThickness = (thickness: Thickness) => typeof thickness === 'object' && thickness !== null
  && typeof thickness.on === 'boolean' && finite(thickness.wall, 0.05, 50)
  && typeof thickness.rim === 'string' && Object.hasOwn(RIM_ROUNDNESS, thickness.rim)
  // Projects from 0.7.0 have no side and open with the wall on both sides.
  && (thickness.side === undefined || (typeof thickness.side === 'string' && Object.hasOwn(WALL_SHIFT, thickness.side)))
  && finite(thickness.size, 1, 10_000) && typeof thickness.show === 'boolean'
  // Projects from before 0.9.1 have no flat base.
  && (thickness.flatBase === undefined || typeof thickness.flatBase === 'boolean')
  && (thickness.baseCut === undefined || finite(thickness.baseCut, 0.1, 1000))
  // Projects from before 0.11.0 have no smoothing and open with it off.
  && (thickness.smooth === undefined || (typeof thickness.smooth === 'string' && Object.hasOwn(SMOOTH_PASSES, thickness.smooth)))
  // Projects from before 0.12.0 have no bevel; see deserializeDiskProject.
  && (thickness.bevel === undefined || finite(thickness.bevel, 0, 1))
  && (thickness.sharpAngle === undefined || finite(thickness.sharpAngle, 1, 179))

const validMechanics = (mechanics: typeof DISK_DEFAULTS) =>
  Object.entries(ranges).every(([key, [min, max]]) => finite(mechanics[key as keyof typeof mechanics], min, max))
// Settings a preset recorded, with those added since at their defaults; null if any part of them isn't sound. A project
// opens without them, as those from before 0.21.0 do.
function readPreset(preset: DiskProject['preset']): Applied | null {
  try {
    if (!preset) return null
    const read = { ...preset, was: { ...DISK_DEFAULTS, ...preset.was }, made: { ...DISK_DEFAULTS, ...preset.made } }
    const sound = typeof read.id === 'string' && validMechanics(read.was) && validMechanics(read.made)
      && validStop(read.stop.was) && validStop(read.stop.made) && validPhases(read.phases.was) && validPhases(read.phases.made)
      && finite(read.edge, ...ranges.remeshLength)
    return sound ? read : null
  } catch { return null }
}

type StoredProject = DiskProject & { schema: unknown; version: unknown }

export function deserializeDiskProject(json: string) {
  let project: StoredProject
  try {
    project = JSON.parse(json) as StoredProject
  } catch {
    throw new Error('It is cut short or damaged. Open an earlier copy, or download it again.')
  }
  if (project?.schema !== SCHEMA) throw new Error('It is not a Growth Studio project. Choose a file that ends in .growthstudio.json.')
  if (typeof project.version === 'number' && project.version > VERSION) {
    throw new Error('It was saved by a newer version of Growth Studio. Reload this page to get that version, then open it again.')
  }
  const legacy = project.version === 1
  // Projects saved before a setting existed open with its default.
  const mechanics = { ...DISK_DEFAULTS, ...project.mechanics }
  let sound = false
  try {
    sound = (legacy || project.version === VERSION) && Boolean(project.mechanics) && soundProject(project, mechanics, legacy)
  } catch { /* A part that isn't there at all, such as an empty layer. */ }
  if (!sound) throw new Error('Part of its design is missing or damaged. Open an earlier copy, or download it again.')
  const { disk, source } = project
  return {
    ...project,
    mechanics,
    disk: legacy ? { ...disk, legacyRimWidth: project.rimWidth } : disk,
    brush: project.brush ?? { ...BRUSH_DEFAULTS, radius: project.brushRadius ?? BRUSH_DEFAULTS.radius },
    overlay: project.overlay ?? (project.showField === false ? 'none' : 'field'),
    ghost: project.ghost ?? false,
    phases: project.phases ?? [],
    stopAt: project.stopAt ?? STOP_DEFAULTS,
    printAngle: project.printAngle ?? PRINT_ANGLE_DEFAULT,
    // Projects from before 0.18.0 have no edge choices.
    edges: project.edges ?? [],
    preset: readPreset(project.preset),
    prepared: finite(project.prepared, ...ranges.remeshLength) ? project.prepared : undefined,
    // Growth Lab's version 1 had no thickness.
    // Projects from before 0.12.0 have no bevel. Those smoothed with 0.11 open at 100%, so they export as they did then;
    // the rest open with sharp edges kept sharp. Projects from 0.12.0 have a bevel but no angle: they used 40°.
    thickness: legacy ? THICKNESS_DEFAULTS : {
      ...THICKNESS_DEFAULTS, ...project.thickness,
      bevel: project.thickness?.bevel ?? (project.thickness?.smooth && project.thickness.smooth !== 'off' ? 1 : 0),
      sharpAngle: project.thickness?.sharpAngle ?? (project.thickness?.bevel !== undefined ? 40 : SHARP_ANGLE),
    },
    // Only the built-in brain keeps its brain info: an upload that brain mode rebuilt before 0.16.0 opens as an ordinary
    // closed shape, its rebuilt mesh kept.
    source: source && {
      ...source, positions: Float32Array.from(source.positions), indices: Uint32Array.from(source.indices),
      brain: source.brain?.builtin ? { builtin: true, foldSize: source.brain.foldSize } : undefined,
    },
  }
}

// Whether every part of a project is there and within its limits.
function soundProject(project: StoredProject, mechanics: typeof DISK_DEFAULTS, legacy: boolean) {
  const { disk, source } = project
  if (!disk || !mesh(disk.rest, disk.indices)) return false
  const vertices = disk.rest.length / 3
  if (!floats(disk.positions, disk.rest.length) || !floats(disk.previous, disk.rest.length)
    || !floats(disk.field, vertices, 0, 1) || !floats(disk.localGrowth, vertices, 0)
    || ![disk.acceptedSteps, disk.rejectedSteps, disk.splits, disk.growthBudget, disk.preparationSplits,
      disk.preparationFlips, disk.preparationPatches, project.revision].every(value => count(value))
    || (disk.baseBudget !== undefined && !count(disk.baseBudget))
    || (disk.growthThrottle !== undefined && !finite(disk.growthThrottle, 1 / 8, 1))
    || !finite(disk.strain, 0, 1e30)
    || (source !== null && (!source || typeof source.name !== 'string' || !finite(source.scale, Number.MIN_VALUE, 1e30)
      || !mesh(source.positions, source.indices)
      || (source.sourceCenter !== undefined && !floats(source.sourceCenter, 3))
      || (source.brain !== undefined && !validBrain(source.brain))))
    || (project.centerExport !== undefined && typeof project.centerExport !== 'boolean')
    || !validMechanics(mechanics)
    || typeof project.relaxing !== 'boolean'
    || !['smooth', 'triangles', 'cells', 'fans'].includes(project.view)
    || ![1, 2, 3, 4, 5].includes(project.speed) || ![1, 2, 3].includes(project.importSpeed)
    || ![10, 20, 30].includes(project.importBatch) || !count(project.batch, 100)
    || project.batch < 10 || project.batch % 10 !== 0) return false
  if (legacy) {
    if (!pairs(disk.brushOverrides, vertices)
      || (disk.disabledRims !== undefined && (!Array.isArray(disk.disabledRims) || !disk.disabledRims.every(id => count(id, vertices - 1))))
      || ![0, 3, 4, 5, 6].includes(disk.sources ?? -1) || !finite(disk.zone, 0.1, 0.8)
      || !finite(project.rimWidth, 0.03, 0.8) || !finite(project.brushRadius, 0.03, 0.5)
      || typeof project.showField !== 'boolean') return false
  } else if (!validLayers(disk.layers) || !pairs(disk.paintAdd, vertices) || !pairs(disk.paintErase, vertices)
    || (disk.ownErase !== undefined && !pairs(disk.ownErase, vertices))
    || !count(disk.clock)
    || (disk.ignoredOverlaps !== undefined && (!Array.isArray(disk.ignoredOverlaps) || !disk.ignoredOverlaps.every(v => count(v, vertices - 1))))
    || (project.brush !== undefined && !validBrush(project.brush))
    || (project.overlay !== undefined && !['field', 'growth', 'contact', 'print', 'none'].includes(project.overlay))
    || (project.ghost !== undefined && typeof project.ghost !== 'boolean')
    || (project.phases !== undefined && !validPhases(project.phases))
    || (project.stopAt !== undefined && !validStop(project.stopAt))
    || (project.thickness !== undefined && !validThickness(project.thickness))
    || (project.printAngle !== undefined && !finite(project.printAngle, PRINT_ANGLE_RANGE[0], PRINT_ANGLE_RANGE[1]))
    || (project.edges !== undefined && !(Array.isArray(project.edges) && project.edges.every(validChoice)))) return false
  return true
}
