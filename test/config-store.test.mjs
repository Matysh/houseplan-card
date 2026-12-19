import assert from 'node:assert/strict';
import test from 'node:test';

const loadFresh = (name) => import(new URL(
  `../test-build/config-store.js?case=${name}-${Date.now()}`,
  import.meta.url,
));

test('#434 config snapshots learn and revoke only exact decor API v1', async () => {
  let capability = 1;
  const hass = {
    callWS: async ({ type }) => type === 'houseplan/config/get'
      ? { config: { spaces: [] }, rev: 4, decor_assets_api: capability }
      : { layout: {}, rev: 1 },
  };
  const { getConfig } = await loadFresh('capability');
  assert.equal((await getConfig(hass)).decorAssetsApi, 1);

  capability = 2;
  assert.equal((await getConfig(hass, true)).decorAssetsApi, null);
  capability = undefined;
  assert.equal((await getConfig(hass, true)).decorAssetsApi, null);
});

test('#434 localStorage snapshot cannot grant a server runtime capability', async () => {
  const previous = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: () => JSON.stringify({
      config: { spaces: [] }, rev: 8, layout: {}, decor_assets_api: 1,
    }),
  };
  try {
    const { cachedSnapshot } = await loadFresh('seed');
    assert.equal(cachedSnapshot()?.decorAssetsApi, null);
  } finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
});

test('#1848 static cards ignore a cached pair from before the coordinate cutover', async () => {
  const previous = globalThis.localStorage;
  const rows = new Map([
    ['houseplan_card_cfg_v1', JSON.stringify({config:{spaces:[{id:'floor',cell_cm:5}]}, layout:{}})],
  ]);
  globalThis.localStorage = {getItem: key => rows.get(key) ?? null};
  try {
    const config = await loadFresh('coordinate-cutover');
    assert.equal(config.cachedSnapshot(), null);
    rows.set('houseplan_card_cfg_v2', JSON.stringify({config:{spaces:[{id:'floor',coordinate_version:1}]}, layout:{}}));
    assert.equal(config.cachedSnapshot()?.config.spaces[0].coordinate_version, 1);
  } finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
});
