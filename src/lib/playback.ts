// Playback rules shared by the page and the simulation worker: timeline snapshots and when playback stops.
import type { GrowingDisk, DiskSnapshot } from '../physics/growingDisk'
import type { Phase, StopAt } from './diskProject'
import { formSize } from './formReadouts'

export type SnapshotMark = { step: number; strain: number; size: number }
export type Snap = { mark: SnapshotMark; snapshot: DiskSnapshot }
// The timeline keeps up to 80 snapshots, and up to 2 million vertices in all of them. Each holds the whole model, about
// 150 bytes a vertex, so by count alone a disk grown with No limit could fill gigabytes, and the browser would end the
// page. In all, 2 million come to about 300 MB: 80 snapshots of up to 25,000 vertices, or 8 of the largest.
const MAX_SNAPSHOTS = 80, MAX_VERTICES = 2_000_000
const tooMany = (snaps: Snap[]) => snaps.length > MAX_SNAPSHOTS
  || snaps.length > 2 && snaps.reduce((sum, { snapshot }) => sum + snapshot.positions.length / 3, 0) > MAX_VERTICES
// Keeps the first snapshot and the newest half, and drops every second one of the older half until they fit.
export function keepSnapshots(snaps: Snap[]): Snap[] {
  while (tooMany(snaps)) {
    const half = snaps.length / 2
    snaps = snaps.filter((_, i) => i >= half || i % 2 === 0)
  }
  return snaps
}
// Puts a snapshot on the timeline, in place of the one at the same step. What was painted, or a layer or preset changed,
// while growth stood at a snapshot is part of the model at that step too.
export function putSnapshot(snaps: Snap[], snap: Snap): Snap[] {
  const at = snaps.findIndex(s => s.mark.step >= snap.mark.step)
  if (at < 0) return [...snaps, snap]
  return [...snaps.slice(0, at), snap, ...snaps.slice(at + (snaps[at].mark.step === snap.mark.step ? 1 : 0))]
}
export const hasSnapshotAt = (snaps: Snap[], step: number) => snaps.some(snap => snap.mark.step === step)
// What led to a shape, up to it: kept with the variants grown from it, since the timeline can go another way meanwhile.
export const historyTo = (snaps: Snap[], snap: Snap): Snap[] => putSnapshot(snaps.filter(s => s.mark.step <= snap.mark.step), snap)
// Whether the timeline holds growth that isn't part of that history, and would go with it.
export const growsPast = (snaps: Snap[], history: Snap[]) => {
  const end = history[history.length - 1].mark.step
  return snaps.some(snap => !history.includes(snap) && snap.mark.step !== end)
}
// Settings that can change while playback runs.
export type PlayConfig = { stepsPerUpdate: number; relaxing: boolean; every: number; stopAt: StopAt; phases: Phase[] }

const percent = (value: number) => `${(value * 100).toFixed(0)}%`

export const snapOfDisk = (disk: GrowingDisk): Snap => ({
  mark: { step: disk.clock, strain: disk.strain, size: formSize(disk.positions, disk.referencePositions).multiple },
  snapshot: disk.snapshot(),
})

// The message shown when Stop at is reached, or '' to keep going.
export function stopReached(disk: GrowingDisk, stopAt: StopAt): string {
  if (stopAt.kind === 'step' && disk.clock >= stopAt.value) return `Stopped at step ${disk.clock}.`
  if (stopAt.kind === 'strain' && disk.strain >= stopAt.value) return `Stopped at ${percent(disk.strain)} target strain.`
  if (stopAt.kind === 'size') {
    const size = formSize(disk.positions, disk.referencePositions).multiple
    if (size >= stopAt.value) return `Stopped at ${size.toFixed(2)}× the starting size.`
  }
  return ''
}
