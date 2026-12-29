// Product cold-view fixtures import the actual URL to instrument the same class
// the renderer uses. Rollup may fold the entry into an exported namespace.
export async function loadBundledPlan3dHost(path) {
  const bundle = await import('/assets/' + path);
  const Host = bundle.Plan3dHost ?? Object.values(bundle).find(value => typeof value?.Plan3dHost === 'function')?.Plan3dHost;
  if (typeof Host !== 'function') throw Error('Plan3dHost is missing from the product WebGL chunk');
  return Host;
}
