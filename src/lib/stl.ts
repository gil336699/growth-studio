import { Box3, BufferAttribute, BufferGeometry, Float32BufferAttribute, Sphere, Vector3 } from 'three'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'
import type { HostModel } from '../types'
import { analyzeMeshTopology } from './meshTopology'

export class StlImportError extends Error {}

// How often a word stands in a file's bytes, up to `most` times.
function countWord(buffer: ArrayBuffer, word: string, most = Infinity) {
  const bytes = new Uint8Array(buffer), letters = [...word].map(letter => letter.charCodeAt(0)), last = letters.length - 1
  let count = 0
  // From each place its last letter could be, on by one letter past a match and by one byte otherwise.
  for (let i = last; i < bytes.length && count < most; i++) {
    if (bytes[i] !== letters[last]) continue
    let k = last - 1
    while (k >= 0 && bytes[i - last + k] === letters[k]) k--
    if (k < 0) count++
  }
  return count
}

// What a file says it holds, and what is there. A binary STL counts its triangles in the four bytes after its header. A
// text one has "solid" within its first few bytes, but so do the headers some programs write. In a text file those four
// bytes are letters, which read as a count of over a hundred million. A file that never names a facet or its end isn't
// text either.
function stlContents(buffer: ArrayBuffer): { text: boolean; says: number; holds: number } {
  const size = buffer.byteLength, says = size >= 84 ? new DataView(buffer).getUint32(80, true) : 0
  const start = String.fromCharCode(...new Uint8Array(buffer, 0, Math.min(10, size)))
  if (/^.{0,4}solid/s.test(start) && (size < 84 || says > 1e8 && (countWord(buffer, 'facet', 1) || countWord(buffer, 'endsolid', 1)))) {
    const facets = countWord(buffer, 'endfacet')
    return { text: true, says: facets, holds: facets }
  }
  // A triangle's last 2 bytes of 50 are spare, so it's all there without them.
  return { text: false, says, holds: Math.max(0, Math.floor((size - 82) / 50)) }
}

// The triangles in an STL, without reading them. A binary file with a stray byte or two still holds what it says.
export function stlTriangleCount(buffer: ArrayBuffer) {
  const { says, holds } = stlContents(buffer)
  return Math.min(says, holds)
}

const AGAIN = 'Export or download it again.'
// What is wrong with an STL file and what to do about it, or null if it holds what it says.
function stlProblem(buffer: ArrayBuffer) {
  if (!buffer.byteLength) return `The file is empty. ${AGAIN}`
  const { text, says, holds } = stlContents(buffer)
  if (text) return !says ? `It has no triangles. ${AGAIN}` : countWord(buffer, 'endsolid', 1) ? null : `It is cut short: the end of the file is missing. ${AGAIN}`
  if (says && says <= holds) return null
  if (!says && !holds && buffer.byteLength >= 84) return `It has no triangles. ${AGAIN}`
  // Another kind of file, such as a picture, has any number there.
  return says && holds && says < 100 * holds
    ? `It is cut short: only ${holds.toLocaleString()} of its ${says.toLocaleString()} triangles are there. ${AGAIN}`
    : 'It isn’t an STL mesh. Choose an STL or OBJ file.'
}

// Above this, preparing the surface can lock the browser; above the warning, a step takes about a tenth of a second or more.
export const MAX_TRIANGLES = 500_000
export const SLOW_TRIANGLES = 30_000

// What the page says about a mesh with more triangles than that, and where: a file can be made lighter, so the card about
// it says how, while a mesh that growth refined can only stop refining, which Stats says beside the count. An edge split
// adds at most two triangles. stopRefining names the setting that would stop it, if it's still refining. The count itself
// is left out: it changes with every split, and a screen reader would read each one out.
export function slowMeshNotice({ triangles, splits, fromRemeshStudio, stopRefining }: {
  triangles: number; splits: number; fromRemeshStudio: boolean; stopRefining: 'No limit' | 'Mesh detail limit' | null
}): { about: 'file' | 'growth'; text: string } | null {
  if (triangles <= SLOW_TRIANGLES) return null
  const light = SLOW_TRIANGLES.toLocaleString()
  if (triangles - 2 * splits > SLOW_TRIANGLES) return { about: 'file', text: `Steps take longer on a mesh this dense, so the shape changes slowly. The view stays responsive. To grow faster, ${
    fromRemeshStudio ? `remesh it at a larger Triangle size, to under ${light} triangles.` : `reduce the file to under ${light} triangles (Fusion: Mesh › Reduce).`}` }
  return { about: 'growth', text: `Growth has refined the mesh past ${light} triangles, so steps take longer and the shape changes slowly. The view stays responsive.${
    stopRefining ? ` To stop refining, ${stopRefining === 'No limit' ? 'turn off No limit' : 'lower Mesh detail limit'} under Simulation › Advanced.` : ''}` }
}

export function prepareGeometry(source: BufferGeometry, fileName: string): HostModel & { sourceCenter: [number, number, number] } {
  const position = source.getAttribute('position')
  if (!position || position.count < 3 || position.count % 3 !== 0) {
    throw new StlImportError(`It has no triangles. ${AGAIN}`)
  }

  for (let index = 0; index < position.count; index += 1) {
    if (![position.getX(index), position.getY(index), position.getZ(index)].every(Number.isFinite)) {
      throw new StlImportError('Some of its points aren’t numbers. Repair it in your CAD tool, for example Fusion’s Mesh › Repair, or export it again.')
    }
  }

  const geometry = toCreasedNormals(source.clone(), Math.PI / 3)
  geometry.computeBoundingBox()

  const bounds = geometry.boundingBox as Box3
  const dimensions = bounds.getSize(new Vector3())
  const maxDimension = Math.max(dimensions.x, dimensions.y, dimensions.z)
  if (!Number.isFinite(maxDimension) || maxDimension <= 0) {
    geometry.dispose()
    throw new StlImportError('All its points lie in one place, so it has no size. Export it again.')
  }

  const center = bounds.getCenter(new Vector3())
  geometry.translate(-center.x, -center.y, -center.z)
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()

  const topology = analyzeMeshTopology(geometry)
  geometry.setAttribute('color', new BufferAttribute(topology.vertexColors, 3))
  return {
    fileName,
    geometry,
    dimensions,
    sourceCenter: center.toArray(),
    triangleCount: position.count / 3,
    radius: (geometry.boundingSphere as Sphere).radius,
    topology,
  }
}

// The loader takes a file for binary only at the size its count gives, or without "solid" at its start. So a binary file
// loses the bytes after its last triangle, and gets back a spare one or two missing at its end.
function atItsSize(buffer: ArrayBuffer) {
  const { text, says } = stlContents(buffer), size = 84 + says * 50
  if (text || buffer.byteLength === size) return buffer
  const whole = new Uint8Array(size)
  whole.set(new Uint8Array(buffer, 0, Math.min(size, buffer.byteLength)))
  return whole.buffer
}

export function parseStl(buffer: ArrayBuffer, fileName: string): HostModel & { sourceCenter: [number, number, number] } {
  const problem = stlProblem(buffer)
  if (problem) throw new StlImportError(problem)
  try {
    return prepareGeometry(new STLLoader().parse(atItsSize(buffer)), fileName)
  } catch (error) {
    if (error instanceof StlImportError) throw error
    throw new StlImportError(`It couldn’t be read as an STL mesh. ${AGAIN}`)
  }
}

// OBJ: points and faces only (normals and texture coordinates are ignored); polygons become fans of triangles. Like
// STL, it has no units, so its numbers are millimetres.
export function parseObj(text: string, fileName: string): HostModel & { sourceCenter: [number, number, number] } {
  // Points first, then faces, since a file may list faces before their points; a tab may separate fields too.
  const points: number[] = [], faces: number[][] = [], corners: number[] = []
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (/^v\s/.test(line)) {
      const p = line.split(/\s+/)
      points.push(+p[1], +p[2], +p[3])
    } else if (/^f\s/.test(line)) {
      // Negative numbers count back from the points read so far.
      const seen = points.length / 3
      faces.push(line.split(/\s+/).slice(1).map(t => {
        const i = parseInt(t.split('/')[0], 10)
        return i < 0 ? seen + i : i - 1
      }))
    }
  }
  for (const ids of faces) {
    if (ids.some(i => !(i >= 0 && i < points.length / 3))) throw new StlImportError(`One of its faces uses a point the file doesn’t have, so it is cut short or damaged. ${AGAIN}`)
    for (let k = 1; k + 1 < ids.length; k++) for (const i of [ids[0], ids[k], ids[k + 1]]) corners.push(points[3 * i], points[3 * i + 1], points[3 * i + 2])
  }
  if (!corners.length) throw new StlImportError('It has no faces. Export it again as a mesh.')
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(corners, 3))
  try { return prepareGeometry(geometry, fileName) } finally { geometry.dispose() }
}

export const isObj = (name: string) => /\.obj$/i.test(name)

// STL or OBJ, by the file's name.
export function parseMeshFile(buffer: ArrayBuffer, fileName: string) {
  if (!isObj(fileName)) return parseStl(buffer, fileName)
  try {
    return parseObj(new TextDecoder().decode(buffer), fileName)
  } catch (error) {
    if (error instanceof StlImportError) throw error
    throw new StlImportError(`It couldn’t be read as an OBJ mesh. ${AGAIN}`)
  }
}

// Remesh Studio's OBJ starts "# Remesh Studio 0.4.0, split length 4.00 mm": a mesh it prepared, with the split length
// it was made for. null for any other file.
export function remeshStudioHeader(buffer: ArrayBuffer): { version: string; splitLength: number } | null {
  const head = new TextDecoder().decode(buffer.slice(0, 200)).split('\n')[0]
  const m = /^# Remesh Studio (\S+), split length ([0-9.]+) mm/.exec(head)
  return m ? { version: m[1], splitLength: +m[2] } : null
}

// Triangles in an OBJ, counted from its face lines (a polygon with n corners is n − 2 triangles).
export function objTriangleCount(buffer: ArrayBuffer) {
  const text = new TextDecoder().decode(buffer)
  let count = 0
  for (const m of text.matchAll(/^f\s+(.+)$/gm)) count += Math.max(0, m[1].trim().split(/\s+/).length - 2)
  return count
}

export function formatDimension(value: number): string {
  if (value >= 1000) return value.toLocaleString(undefined, { maximumFractionDigits: 0 })
  if (value >= 10) return value.toLocaleString(undefined, { maximumFractionDigits: 1 })
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 })
}
