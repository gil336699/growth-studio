// Makes the cell diagram for the Voronoi and Cell fans views: of a disk from its flat layout, or of an uploaded surface
// from its shape.
import type { CellRequest } from './cellDiagram'
import { buildDiskVoronoi } from './diskVoronoi'
import { buildSurfaceVoronoi } from './surfaceVoronoi'

export const makeCells = ({ layout, indices, imported, fans }: Omit<CellRequest, 'id'>) =>
  (imported ? buildSurfaceVoronoi : buildDiskVoronoi)(layout, indices, fans)
