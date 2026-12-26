import { DataTexture, FloatType, RedFormat, type WebGLProgramParametersWithUniforms } from 'three'

// Places a cell diagram's lines on the sheet, on the graphics chip. Each point of a line is given by a face of the mesh
// and its weights there (physics/cellDiagram), and the shader looks up where the face's corners are now. A frame then
// sends only the sheet's positions, once each: 0.20.0 worked out every point of every line on the page for each frame.
const PER_ROW = 512

export function createCellShader() {
  const uniforms = { uSheet: { value: null as DataTexture | null } }
  const onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = `attribute uvec3 corner;
attribute vec2 weight;
uniform highp sampler2D uSheet;
vec3 onSheet(uint vertex) {
  ivec2 at = ivec2(int(vertex % ${PER_ROW}u) * 3, int(vertex / ${PER_ROW}u));
  return vec3(texelFetch(uSheet, at, 0).r, texelFetch(uSheet, at + ivec2(1, 0), 0).r, texelFetch(uSheet, at + ivec2(2, 0), 0).r);
}
` + shader.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = onSheet(corner.x) * (1.0 - weight.x - weight.y)
    + onSheet(corner.y) * weight.x + onSheet(corner.z) * weight.y;`)
  }
  // Where the vertices are now, three numbers each, 512 vertices to a row of the texture.
  const update = (positions: Float32Array) => {
    const rows = Math.max(1, Math.ceil(positions.length / 3 / PER_ROW))
    let sheet = uniforms.uSheet.value
    // A texture can't change size: a mesh that outgrows it gets one with room to spare.
    if (!sheet || sheet.image.height < rows) {
      sheet?.dispose()
      const room = sheet ? Math.ceil(rows * 1.5) : rows
      sheet = uniforms.uSheet.value = new DataTexture(new Float32Array(PER_ROW * 3 * room), PER_ROW * 3, room, RedFormat, FloatType)
    }
    ;(sheet.image.data as Float32Array).set(positions)
    sheet.needsUpdate = true
  }
  const dispose = () => { uniforms.uSheet.value?.dispose(); uniforms.uSheet.value = null }
  return { onBeforeCompile, cacheKey: () => 'cell-lines', update, dispose }
}
