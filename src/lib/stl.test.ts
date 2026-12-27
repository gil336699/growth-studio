import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { formatDimension, MAX_TRIANGLES, parseObj, parseStl, prepareGeometry, SLOW_TRIANGLES, slowMeshNotice, StlImportError, stlTriangleCount } from './stl'
import { boxTriangles, stl } from './testStl'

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
    expect(() => prepareGeometry(geometry, 'bad.stl')).toThrow('Some of its points aren’t numbers')
  })
})

describe('formatDimension', () => {
  it('keeps practical precision across model scales', () => {
    expect(formatDimension(4.126)).toBe('4.13')
    expect(formatDimension(40.126)).toBe('40.1')
  })
})

const facet = 'facet normal 0 0 1\n outer loop\n  vertex 0 0 0\n  vertex 1 0 0\n  vertex 0 1 0\n endloop\nendfacet\n'
const text = (words: string) => new TextEncoder().encode(words).buffer as ArrayBuffer

describe('triangle count before import', () => {
  it('counts the triangles of binary and text STLs without reading them', () => {
    const binary = new ArrayBuffer(84 + 3 * 50)
    new DataView(binary).setUint32(80, 3, true)
    expect(stlTriangleCount(binary)).toBe(3)
    expect(stlTriangleCount(text(`solid x\n${facet.repeat(40)}endsolid x\n`))).toBe(40)
  })

  it('still sees that a binary STL is too big with a stray byte at its end', () => {
    // Such a file was taken for text and guessed at a fifth of its triangles, so one twice the limit got in.
    const triangles = 2 * MAX_TRIANGLES, file = new ArrayBuffer(84 + triangles * 50 + 1)
    new DataView(file).setUint32(80, triangles, true)
    expect(stlTriangleCount(file)).toBe(triangles)
  })

  it('believes the count in a binary STL only as far as its bytes go', () => {
    const box = stl(boxTriangles(30, 20, 10))
    expect(stlTriangleCount(box.slice(0, 84 + 7 * 50 + 20))).toBe(7)
    // More bytes after the triangles, as some tools leave.
    const longer = new Uint8Array(box.byteLength + 500)
    longer.set(new Uint8Array(box))
    expect(stlTriangleCount(longer.buffer)).toBe(12)
  })
})

describe('a file that can’t be read says what is wrong with it and what to do', () => {
  const why = (file: ArrayBuffer) => { try { parseStl(file, 'file.stl') } catch (error) { return (error as Error).message } return 'read' }
  const box = stl(boxTriangles(30, 20, 10))

  it('for an STL', () => {
    expect(why(box)).toBe('read')
    // A stray byte does no harm.
    const stray = new Uint8Array(box.byteLength + 1)
    stray.set(new Uint8Array(box))
    expect(why(stray.buffer)).toBe('read')
    // Some CAD tools start a binary STL with the word that starts a text one, and some tools a text one with a blank line.
    const named = box.slice(0)
    new Uint8Array(named).set(new TextEncoder().encode('solid Part 1'))
    expect(why(named)).toBe('read')
    expect(stlTriangleCount(named)).toBe(12)
    expect(why(named.slice(0, 84 + 7 * 50 + 20))).toBe('It is cut short: only 7 of its 12 triangles are there. Export or download it again.')
    expect(why(text(`\r\n solid x\n${facet.repeat(3)}endsolid x\n`))).toBe('read')
    expect(why(new ArrayBuffer(0))).toBe('The file is empty. Export or download it again.')
    expect(why(stl(boxTriangles(0, 0, 0)))).toBe('All its points lie in one place, so it has no size. Export it again.')
    expect(why(box.slice(0, 84 + 7 * 50 + 20))).toBe('It is cut short: only 7 of its 12 triangles are there. Export or download it again.')
    expect(why(text(`solid x\n${facet.repeat(3)}facet normal 0`))).toBe('It is cut short: the end of the file is missing. Export or download it again.')
    expect(why(text('solid x\nendsolid x\n'))).toBe('It has no triangles. Export or download it again.')
    expect(why(text(`solid ${'a long name '.repeat(20)}\nendsolid\n`))).toBe('It has no triangles. Export or download it again.')
    expect(why(new ArrayBuffer(84))).toBe('It has no triangles. Export or download it again.')
    expect(why(text('solid x\n'))).toBe('It has no triangles. Export or download it again.')
    // A text and a picture renamed to .stl.
    expect(why(text('Dear all, the model is in the other mail. '.repeat(20)))).toBe('It isn’t an STL mesh. Choose an STL or OBJ file.')
    const picture = Uint8Array.from({ length: 5000 }, (_, i) => (i * 7919 + 137) % 256)
    expect(why(picture.buffer)).toBe('It isn’t an STL mesh. Choose an STL or OBJ file.')
  })

  it('but reads a binary STL that has all its triangles, whatever its header and its last bytes', () => {
    // A header can also name a facet or an end, as a text file does.
    for (const words of ['', 'solid Part 1', 'COLOR=abcd', 'solid by Facet, 12 facets, endsolid']) for (const more of [-2, -1, 0, 1, 7, 60]) {
      const file = new Uint8Array(box.byteLength + more)
      file.set(new Uint8Array(box, 0, Math.min(box.byteLength, file.length)))
      file.set(new TextEncoder().encode(words))
      const model = parseStl(file.buffer, 'file.stl'), about = `${words || 'plain'} header, ${more} bytes`
      expect(model.triangleCount, about).toBe(12)
      expect(model.dimensions.toArray(), about).toEqual([30, 20, 10])
    }
    // With three bytes missing, the last triangle's own numbers are.
    const facets = box.slice(0)
    new Uint8Array(facets).set(new TextEncoder().encode('solid by Facet, 12 facets, endsolid'))
    for (const file of [box, facets]) expect(why(file.slice(0, file.byteLength - 3))).toBe('It is cut short: only 11 of its 12 triangles are there. Export or download it again.')
  })

  it('for an OBJ', () => {
    expect(() => parseObj('', 'file.obj')).toThrow('It has no faces. Export it again as a mesh.')
    expect(() => parseObj('v 0 0 0\nv 1 0 0\nf 1 2 3\n', 'file.obj')).toThrow('One of its faces uses a point the file doesn’t have')
  })
})

// The advice has to fit where the triangles came from. Up to 0.20.0 a disk that growth had refined past 30,000 triangles
// was told to reduce its file in Fusion.
describe('the notice about a slow mesh', () => {
  const mesh = { triangles: 60_000, splits: 0, fromRemeshStudio: false, stopRefining: null }

  it('says nothing up to 30,000 triangles', () => {
    expect(slowMeshNotice({ ...mesh, triangles: SLOW_TRIANGLES })).toBeNull()
    expect(slowMeshNotice({ ...mesh, triangles: SLOW_TRIANGLES + 2 })).not.toBeNull()
  })

  it('says to make a dense file lighter, where it was made', () => {
    expect(slowMeshNotice(mesh)).toEqual({ about: 'file', text: expect.stringMatching(/reduce the file to under 30,000 triangles \(Fusion/) })
    expect(slowMeshNotice({ ...mesh, fromRemeshStudio: true })?.text).toMatch(/larger Triangle size, to under 30,000/)
    // Still dense without what growth added.
    expect(slowMeshNotice({ ...mesh, splits: 14_000, stopRefining: 'No limit' })?.text).toMatch(/reduce the file/)
  })

  it('names the setting that stops growth refining it, while it still does', () => {
    const grown = { ...mesh, splits: 29_000 }
    expect(slowMeshNotice({ ...grown, stopRefining: 'No limit' })).toEqual({ about: 'growth', text: expect.stringMatching(/turn off No limit under Simulation › Advanced\.$/) })
    expect(slowMeshNotice({ ...grown, stopRefining: 'Mesh detail limit' })?.text).toMatch(/lower Mesh detail limit under Simulation › Advanced\.$/)
    expect(slowMeshNotice(grown)?.text).toMatch(/Growth has refined .* stays responsive\.$/)
    for (const stopRefining of ['No limit', 'Mesh detail limit', null] as const) expect(slowMeshNotice({ ...grown, stopRefining })?.text).not.toMatch(/Fusion|file/)
  })

  it('says the same while growth goes on, so that nobody hears it again at every split', () => {
    expect(slowMeshNotice({ ...mesh, triangles: 61_234, splits: 29_600, stopRefining: 'No limit' })).toEqual(slowMeshNotice({ ...mesh, splits: 29_000, stopRefining: 'No limit' }))
  })
})
