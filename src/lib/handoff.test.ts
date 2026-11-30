import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'
import { createGrowingDisk, DISK_DEFAULTS } from '../physics/growingDisk'
import { checkRecord, deleteRecord, getRecord, putRecord, recordToStl, waitForRecord, type HandoffRecord } from './handoff'
import { objTriangleCount, remeshStudioHeader } from './stl'
import { latheTriangles, stl } from './testStl'
import { readUpload } from './upload'

// An open cup with a flat bottom, as Remesh Studio sends a vase: the bottom is a fan of 48 flat triangles.
const cup = () => latheTriangles([[0, 0], [30, 0], [30, 40]])

// The same triangles as an OBJ, its points shared, with Remesh Studio's first line when header is given.
function obj(tris: number[][][], header = '') {
  const ids = new Map<string, number>(), lines: string[] = header ? [header] : [], faces: string[] = []
  for (const t of tris) {
    faces.push('f ' + t.map(p => {
      const key = p.join(',')
      if (!ids.has(key)) { ids.set(key, ids.size + 1); lines.push(`v ${p.join(' ')}`) }
      return ids.get(key)
    }).join(' '))
  }
  return new TextEncoder().encode([...lines, ...faces].join('\n') + '\n').buffer
}

function record(tris: number[][][], splitLength: number | null): HandoffRecord {
  const ids = new Map<string, number>(), P: number[] = [], F: number[] = []
  for (const t of tris) for (const p of t) {
    const key = p.join(',')
    if (!ids.has(key)) { ids.set(key, P.length / 3); P.push(...p) }
    F.push(ids.get(key)!)
  }
  return {
    schema: 'gil336699.handoff', version: 1, id: 'test-1', from: 'remesh-studio', appVersion: '0.4.0', sentAt: Date.now(), name: 'Cup remeshed',
    units: 'mm', up: 'z', positions: Float32Array.from(P), indices: Uint32Array.from(F), splitLength, sharpAngle: 30, closed: false, rims: 1, prepared: splitLength !== null,
  }
}

describe('OBJ upload', () => {
  it('opens an OBJ as the same surface as the STL of it', () => {
    const tris = cup()
    const a = readUpload(stl(tris), 'cup.stl'), b = readUpload(obj(tris), 'cup.obj')
    expect(b.closed).toBe(a.closed)
    expect(b.source.indices.length).toBe(a.source.indices.length)
    expect(b.source.scale).toBeCloseTo(a.source.scale, 5)
    expect([...b.source.positions].reduce((s, v) => s + v, 0)).toBeCloseTo([...a.source.positions].reduce((s, v) => s + v, 0), 3)
  })

  it('reads Remesh Studio’s first line and counts OBJ triangles', () => {
    const buf = obj(cup(), '# Remesh Studio 0.4.0, split length 4.00 mm')
    expect(remeshStudioHeader(buf)).toEqual({ version: '0.4.0', splitLength: 4 })
    expect(remeshStudioHeader(obj(cup()))).toBeNull()
    expect(objTriangleCount(buf)).toBe(cup().length)
  })
})

describe('prepared meshes', () => {
  it('keeps the flat bottom of a mesh Remesh Studio prepared (fails if the flat-area pass runs)', () => {
    const { source } = readUpload(stl(cup()), 'cup.stl')
    const plain = createGrowingDisk(source, DISK_DEFAULTS.remeshLength)
    const prepared = createGrowingDisk({ ...source, prepared: { from: 'remesh-studio', splitLength: 4 } }, DISK_DEFAULTS.remeshLength)
    expect(plain.preparationPatches).toBeGreaterThan(0)
    expect(prepared.preparationPatches).toBe(0)
  })
})

describe('handoff from Remesh Studio', () => {
  it('reads a sent mesh, opens it like an upload, and deletes it', async () => {
    const db = new IDBFactory(), sent = record(cup(), 4)
    await putRecord(sent, db)
    const r = checkRecord(await waitForRecord(sent.id, 1000, db))
    const { source, closed } = readUpload(recordToStl(r), `${r.name}.stl`)
    expect(closed).toBe(false)
    expect(source.indices.length).toBe(readUpload(stl(cup()), 'cup.stl').source.indices.length)
    await deleteRecord(r.id, db)
    expect(await getRecord(r.id, db)).toBeUndefined()
  })

  it('says when a record is gone, without waiting forever', async () => {
    const t = Date.now()
    expect(await waitForRecord('missing', 300, new IDBFactory())).toBeNull()
    expect(Date.now() - t).toBeLessThan(2000)
  })
})
