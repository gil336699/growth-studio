import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry, Color } from 'three'
import type { CellDiagram } from '../physics/cellDiagram'
import type { createCellShader } from './cellShader'

const BORDER = new Color().setRGB(0.025, 0.07, 0.1), SPOKE = new Color().setRGB(0.72, 0.22, 0.045)

// The lines of the Voronoi and Cell fans views, placed on the sheet by the shader.
export function CellLines({ diagram, shader, fans }: { diagram: CellDiagram; shader: ReturnType<typeof createCellShader>; fans: boolean }) {
  const [borders, spokes] = useMemo(() => {
    const corner = new BufferAttribute(diagram.corners, 3), weight = new BufferAttribute(diagram.weights, 2)
    return [diagram.borders, diagram.spokes].map(lines => {
      const geometry = new BufferGeometry()
      geometry.setAttribute('corner', corner)
      geometry.setAttribute('weight', weight)
      geometry.setIndex(new BufferAttribute(lines, 1))
      return geometry
    })
  }, [diagram])
  useEffect(() => () => { borders.dispose(); spokes.dispose() }, [borders, spokes])
  // The geometry holds no positions to tell whether it's in view.
  return <>{[borders, spokes].map((geometry, i) => (i === 0 || fans) && <lineSegments key={i} geometry={geometry} frustumCulled={false}>
    <lineBasicMaterial color={i ? SPOKE : BORDER} onBeforeCompile={shader.onBeforeCompile} customProgramCacheKey={shader.cacheKey} />
  </lineSegments>)}</>
}
