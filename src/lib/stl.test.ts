import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { formatDimension, prepareGeometry, SLOW_TRIANGLES, slowMeshNotice, StlImportError } from './stl'

describe('prepareGeometry', () => {
  it('centers a valid triangle and reports metadata', () => {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 2, 0, 0, 0, 4, 0], 3))
    const model = prepareGeometry(geometry, 'triangle.stl')
    expect(model.fileName).toBe('triangle.stl')
    expect(model.triangleCount).toBe(1)
    expect(model.dimensions.toArray()).toEqual([2, 4, 0])
    expect(model.geometry.boundingBox?.getCenter(new Vector3()).toArray()).toEqual([0, 0, 0])
  })

  it('rejects empty geometry', () => {
    expect(() => prepareGeometry(new BufferGeometry(), 'empty.stl')).toThrow(StlImportError)
  })

  it('rejects invalid coordinates', () => {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, Number.NaN, 1, 0], 3))
    expect(() => prepareGeometry(geometry, 'bad.stl')).toThrow('invalid vertex coordinates')
  })
})

describe('formatDimension', () => {
  it('keeps practical precision across model scales', () => {
    expect(formatDimension(4.126)).toBe('4.13')
    expect(formatDimension(40.126)).toBe('40.1')
  })
})

describe('triangle count before import', () => {
  it('reads binary STL counts exactly and estimates ASCII', async () => {
    const { stlTriangleCount } = await import('./stl')
    const binary = new ArrayBuffer(84 + 3 * 50)
    new DataView(binary).setUint32(80, 3, true)
    expect(stlTriangleCount(binary)).toBe(3)
    const ascii = new TextEncoder().encode('solid x\n' + 'facet normal 0 0 1\n outer loop\n  vertex 0 0 0\n  vertex 1 0 0\n  vertex 0 1 0\n endloop\nendfacet\n'.repeat(40)).buffer
    // The estimate assumes about 250 bytes per facet, typical of CAD exports; this sample is terser.
    expect(stlTriangleCount(ascii)).toBeGreaterThan(10)
    expect(stlTriangleCount(ascii)).toBeLessThan(80)
  })
})

// The advice has to fit where the triangles came from. Up to 0.20.0 a disk that growth had refined past 30,000 triangles
// was told to reduce its file in Fusion.
describe('the notice about a slow mesh', () => {
  const mesh = { triangles: 60_000, splits: 0, fromRemeshStudio: false, stopRefining: null }

  it('says nothing up to 30,000 triangles', () => {
    expect(slowMeshNotice({ ...mesh, triangles: SLOW_TRIANGLES })).toBeNull()
    expect(slowMeshNotice({ ...mesh, triangles: SLOW_TRIANGLES + 2 })).toContain('30,002 triangles')
  })

  it('says to make a dense file lighter, where it was made', () => {
    expect(slowMeshNotice(mesh)).toMatch(/reduce the file to under 30,000 \(Fusion/)
    expect(slowMeshNotice({ ...mesh, fromRemeshStudio: true })).toMatch(/larger Triangle size, to under 30,000/)
    // Still dense without what growth added.
    expect(slowMeshNotice({ ...mesh, splits: 14_000, stopRefining: 'No limit' })).toMatch(/reduce the file/)
  })

  it('names the setting that stops growth refining it, while it still does', () => {
    const grown = { ...mesh, splits: 29_000 }
    expect(slowMeshNotice({ ...grown, stopRefining: 'No limit' })).toMatch(/turn off No limit under Simulation › Advanced\.$/)
    expect(slowMeshNotice({ ...grown, stopRefining: 'Mesh detail limit' })).toMatch(/lower Mesh detail limit under Simulation › Advanced\.$/)
    expect(slowMeshNotice(grown)).toMatch(/growth has refined .* stays responsive\.$/)
    for (const stopRefining of ['No limit', 'Mesh detail limit', null] as const) expect(slowMeshNotice({ ...grown, stopRefining })).not.toMatch(/Fusion|file/)
  })
})
