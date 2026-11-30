// The handoff between Gil's apps on gil336699.github.io: Remesh Studio writes a mesh to IndexedDB and Growth Studio
// reads it, without a file. The same file is in both apps (src/lib/handoff.ts); keep them alike.
//
// - One record per send, in database gil336699-handoff, store meshes, deleted once read; records older than a day go.
// - BroadcastChannel gil336699-handoff: Growth Studio says hello when it opens and answers a ping, so the sender knows
//   whether one is open. Each tab has its own id; the sender posts the record's id to the tab that answered last, which
//   acknowledges it at once and asks before replacing unsaved work. A tab that closes says bye.
//   If none is, the sender opens ../growth-studio/?from=remesh-studio&id=<id> in a new, unnamed tab, at once inside
//   the click (Safari blocks a window opened after waiting), and the new tab waits a few seconds for the record.
// - Arrays are stored as copies, never views into WebAssembly memory, which would store the engine's whole memory.

export const HANDOFF_DB = 'gil336699-handoff'
export const HANDOFF_STORE = 'meshes'
export const HANDOFF_CHANNEL = 'gil336699-handoff'
export const HANDOFF_SCHEMA = 'gil336699.handoff'
export const HANDOFF_VERSION = 1
export const HANDOFF_MAX_AGE = 24 * 60 * 60 * 1000

export type HandoffRecord = {
  schema: typeof HANDOFF_SCHEMA; version: number; id: string; from: 'remesh-studio'; appVersion: string; sentAt: number; name: string
  units: 'mm'; up: 'z'; positions: Float32Array; indices: Uint32Array
  splitLength: number | null; sharpAngle: number; closed: boolean; rims: number; prepared: boolean
}

export type ChannelMessage =
  | { type: 'hello'; app: 'growth-studio'; tab: string }
  | { type: 'bye'; tab: string }
  | { type: 'ping'; from: 'remesh-studio' }
  | { type: 'sent'; id: string; to: string }
  | { type: 'got'; id: string; tab: string }
  | { type: 'received'; id: string; name: string; triangles: number }

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

function open(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = factory.open(HANDOFF_DB, 1)
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(HANDOFF_STORE)) req.result.createObjectStore(HANDOFF_STORE, { keyPath: 'id' }) }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('The browser’s storage couldn’t be opened.'))
  })
}

async function run<T>(factory: IDBFactory, mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open(factory)
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(HANDOFF_STORE, mode)
      const req = work(tx.objectStore(HANDOFF_STORE))
      tx.oncomplete = () => resolve(req ? req.result : undefined)
      tx.onerror = () => reject(tx.error ?? new Error('The browser’s storage refused the handoff.'))
      tx.onabort = () => reject(tx.error ?? new Error('The browser’s storage refused the handoff, perhaps because it is full.'))
    })
  } finally { db.close() }
}

export const putRecord = (r: HandoffRecord, factory: IDBFactory = indexedDB) => run(factory, 'readwrite', s => { s.put(r) })
export const getRecord = (id: string, factory: IDBFactory = indexedDB) => run<HandoffRecord | undefined>(factory, 'readonly', s => s.get(id) as IDBRequest<HandoffRecord | undefined>)
export const deleteRecord = (id: string, factory: IDBFactory = indexedDB) => run(factory, 'readwrite', s => { s.delete(id) })

// Removes records older than a day, such as one sent to a tab that was closed before it read it.
export async function pruneRecords(now = Date.now(), factory: IDBFactory = indexedDB) {
  const all = (await run<HandoffRecord[]>(factory, 'readonly', s => s.getAll() as IDBRequest<HandoffRecord[]>)) ?? []
  const old = all.filter(r => !(now - r.sentAt < HANDOFF_MAX_AGE))
  if (old.length) await run(factory, 'readwrite', s => { for (const r of old) s.delete(r.id) })
  return old.length
}

// Reads a record, waiting for it up to a few seconds: a tab opened by Send starts before the record is written.
export async function waitForRecord(id: string, ms = 6000, factory: IDBFactory = indexedDB): Promise<HandoffRecord | null> {
  const end = Date.now() + ms
  for (;;) {
    const r = await getRecord(id, factory)
    if (r) return r
    if (Date.now() > end) return null
    await new Promise(res => setTimeout(res, 150))
  }
}

export function checkRecord(r: unknown): HandoffRecord {
  const x = r as Partial<HandoffRecord> | null
  if (!x || x.schema !== HANDOFF_SCHEMA) throw new Error('This isn’t a mesh sent from Remesh Studio.')
  if (!Number.isInteger(x.version) || x.version! < 1) throw new Error('This mesh has no version this app knows.')
  if (x.version! > HANDOFF_VERSION) throw new Error('This mesh was sent by a newer Remesh Studio. Reload this app to update it.')
  if (!(x.positions instanceof Float32Array) || !(x.indices instanceof Uint32Array) || !x.indices.length) throw new Error('The mesh sent has no triangles.')
  const points = x.positions.length / 3
  if (x.positions.length % 3 || x.indices.length % 3) throw new Error('The mesh sent is cut short: its points or triangles are incomplete.')
  if (!x.positions.every(Number.isFinite)) throw new Error('The mesh sent has points with invalid coordinates.')
  if (x.indices.some(i => i >= points)) throw new Error('The mesh sent has triangles with missing points.')
  if (!(typeof x.sentAt === 'number' && Number.isFinite(x.sentAt))) throw new Error('The mesh sent has no time it was sent.')
  if (x.splitLength !== null && !(typeof x.splitLength === 'number' && Number.isFinite(x.splitLength) && x.splitLength > 0)) throw new Error('The mesh sent has an invalid split length.')
  return { ...x, name: typeof x.name === 'string' && x.name ? x.name : 'Mesh from Remesh Studio', prepared: x.prepared === true } as HandoffRecord
}

// A binary STL of the record, in millimetres, so the receiver can open it exactly as it opens an uploaded STL.
export function recordToStl(r: HandoffRecord): ArrayBuffer {
  const nf = r.indices.length / 3, buffer = new ArrayBuffer(84 + nf * 50), view = new DataView(buffer), P = r.positions, F = r.indices
  view.setUint32(80, nf, true)
  for (let f = 0; f < nf; f++) {
    const o = 84 + f * 50
    const a = 3 * F[3 * f], b = 3 * F[3 * f + 1], c = 3 * F[3 * f + 2]
    const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], w = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], len = Math.hypot(n[0], n[1], n[2]) || 1
    for (let k = 0; k < 3; k++) view.setFloat32(o + 4 * k, n[k] / len, true)
    for (let k = 0; k < 9; k++) view.setFloat32(o + 12 + 4 * k, P[[a, b, c][Math.floor(k / 3)] + (k % 3)], true)
  }
  return buffer
}
