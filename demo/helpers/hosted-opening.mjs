import { annotateSpaceGraphOpeningRuns } from '../../test-build/graph-opening-run.js';
import { resolveGraphRoomOpeningHost } from '../../test-build/wall-segment-model.js';

// Match the Plan editor's host selection for a real opening on a current
// graph. A bad fixture must fail at setup, not silently test an orphan.
export function hostedRoomOpening(space, opening) {
  const { wall_segments } = annotateSpaceGraphOpeningRuns(space);
  const result = resolveGraphRoomOpeningHost(opening, wall_segments ?? []);
  if (!result) {
    throw new Error(`Fixture ${space.id}: no wall host for ${opening.id}`);
  }
  return { ...opening, host: result.host, x: result.center[0], y: result.center[1] };
}
