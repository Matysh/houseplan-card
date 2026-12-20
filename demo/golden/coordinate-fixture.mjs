/** Materialize an old synthetic plan for a mock server with the current
 * write contract. Keep source scales separately for independently authored
 * probes. No original fixture or physical centimetre value is rewritten. */
export async function currentCoordinateFixture(fixture) {
  const { validatedSourceCoordinateFactor } = await import('../../test-build/physical-coordinates.js');
  const { projectViewPlanPair } = await import('../../test-build/view-source-coordinates.js');
  const coordinateScales = Object.fromEntries(fixture.config.spaces.map(space =>
    [space.id, validatedSourceCoordinateFactor(space)]));
  const pair = projectViewPlanPair(fixture.config, fixture.layout || {});
  if (pair.config.spaces.length !== fixture.config.spaces.length)
    throw new Error('Synthetic fixture lost a floor during coordinate projection');
  return { ...fixture, ...pair, coordinateScales, coordinateApi: 1 };
}
