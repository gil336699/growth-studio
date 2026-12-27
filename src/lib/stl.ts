import { Box3, BufferAttribute, BufferGeometry, Float32BufferAttribute, Sphere, Vector3 } from 'three'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'
import type { HostModel } from '../types'
import { analyzeMeshTopology } from './meshTopology'

export class StlImportError extends Error {}

// Triangle count from the file size and header, without parsing: exact for binary STL, estimated for ASCII.
export function stlTriangleCount(buffer: ArrayBuffer) {
  if (buffer.byteLength >= 84) {
    const count = new DataView(buffer).getUint32(80, true)
    if (84 + count * 50 === buffer.byteLength) return count
  }
  return Math.round(buffer.byteLength / 250)
}

// Above this, preparing the surface can lock the browser; above the warning, a step takes about a tenth of a second or more.
export const MAX_TRIANGLES = 500_000
export const SLOW_TRIANGLES = 30_000

// What the page says about a mesh with more triangles than that, by where they came from: a file can be made lighter,
// while a mesh that growth refined can only stop refining. An edge split adds at most two triangles. stopRefining names
// the setting that would stop it, if it's still refining.
export function slowMeshNotice({ triangles, splits, fromRemeshStudio, stopRefining }: {
  triangles: number; splits: number; fromRemeshStudio: boolean; stopRefining: 'No limit' | 'Mesh detail limit' | null
}): string | null {
  if (triangles <= SLOW_TRIANGLES) return null
  const count = triangles.toLocaleString(), light = SLOW_TRIANGLES.toLocaleString()
  if (triangles - 2 * splits > SLOW_TRIANGLES) return `${count} triangles: steps take longer on a mesh this dense, so the shape changes slowly. The view stays responsive. To grow faster, ${
    fromRemeshStudio ? `remesh it at a larger Triangle size, to under ${light}.` : `reduce the file to under ${light} (Fusion: Mesh › Reduce).`}`
  return `${count} triangles: growth has refined the mesh this far, so steps take longer and the shape changes slowly. The view stays responsive.${
    stopRefining ? ` To stop refining, ${stopRefining === 'No limit' ? 'turn off No limit' : 'lower Mesh detail limit'} under Simulation › Advanced.` : ''}`
}

export function prepareGeometry(source: BufferGeometry, fileName: string): HostModel & { sourceCenter: [number, number, number] } {
  const position = source.getAttribute('position')
  if (!position || position.count < 3 || position.count % 3 !== 0) {
    throw new StlImportError('This STL does not contain a valid triangle mesh.')
  }

  for (let index = 0; index < position.count; index += 1) {
    if (![position.getX(index), position.getY(index), position.getZ(index)].every(Number.isFinite)) {
      throw new StlImportError('This STL contains invalid vertex coordinates.')
    }
  }

  const geometry = toCreasedNormals(source.clone(), Math.PI / 3)
  geometry.computeBoundingBox()

  const bounds = geometry.boundingBox as Box3
  const dimensions = bounds.getSize(new Vector3())
  const maxDimension = Math.max(dimensions.x, dimensions.y, dimensions.z)
  if (!Number.isFinite(maxDimension) || maxDimension <= 0) {
    geometry.dispose()
    throw new StlImportError('This STL has no measurable size.')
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

export function parseStl(buffer: ArrayBuffer, fileName: string): HostModel & { sourceCenter: [number, number, number] } {
  try {
    return prepareGeometry(new STLLoader().parse(buffer), fileName)
  } catch (error) {
    if (error instanceof StlImportError) throw error
    throw new StlImportError('It could not be read as an STL mesh.')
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
    if (ids.some(i => !(i >= 0 && i < points.length / 3))) throw new StlImportError('This OBJ has a face with a missing point.')
    for (let k = 1; k + 1 < ids.length; k++) for (const i of [ids[0], ids[k], ids[k + 1]]) corners.push(points[3 * i], points[3 * i + 1], points[3 * i + 2])
  }
  if (!corners.length) throw new StlImportError('This OBJ has no faces.')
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
    throw new StlImportError('It could not be read as an OBJ mesh.')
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
