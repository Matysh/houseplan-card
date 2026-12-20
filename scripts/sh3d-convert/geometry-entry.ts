/** Build-only adapter: reuse the real, DOM-free House Plan writer. */
export { commitWallSegmentModel, WALL_SEGMENT_MODEL_VERSION } from '../../src/wall-segment-model';
export { wallKey } from '../../src/wall-thickness';
export { canonicalizeConfigGeometryInPlace } from '../../src/coordinate-canonicalization';
export { COORDINATE_FACTOR, canonicalizeNumber, canonicalizeLatticeCoordinate } from '../../src/coordinate-canonicalization';
export { planLengthFromCm, planLengthToCm } from '../../src/physical-coordinates';
export { GRID_STEP_N } from '../../src/canvas-constants';
export { FURNITURE } from '../../src/furniture';
