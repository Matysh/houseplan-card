import { legacyCellCentimetres, RENDER_UNITS_PER_CM } from '../../test-build/physical-coordinates.js';

// The archived canvas used the source factor. This is only an independent
// comparison fixture for the canonical renderer's physical marks.
export function archivedSceneProjection(value) {
  const sourceFactor = legacyCellCentimetres(value);
  return { canonicalToScene: 1 / sourceFactor, sceneUnitsPerCm: RENDER_UNITS_PER_CM / sourceFactor,
    backdropRasterToScene: 5 / sourceFactor };
}
