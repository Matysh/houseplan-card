import assert from 'node:assert/strict';
import test from 'node:test';
import { modelBudget, readModelAssets } from '../test-build/model-assets.js';
import { decodeModelAsset } from '../test-build/lab-models.js';
import { modelGlbFixture } from '../demo/helpers/model-glb-fixture.mjs';

test('#1627 the catalog accepts exact GLB paths and bounded canonical metrics', () => {
  const { row } = modelGlbFixture();
  assert.deepEqual(readModelAssets({ assets: [row] }), [row]);
  assert.deepEqual(readModelAssets({ assets: [
    { ...row, url: row.url + '?external=true' },
    { ...row, model: { ...row.model, packets: 129 } },
    { ...row, model: { ...row.model, max: [0,1.2,.75] } },
    { ...row, mime: 'image/png' },
  ] }), []);
});

test('#1627 saved placement order charges every draw and counts shared textures once', () => {
  const { row } = modelGlbFixture();
  const hashes = ['1', '2', '3', '4'].map(value => value.repeat(64));
  const rows = hashes.map((asset_id, i) => [asset_id, {
    ...row, asset_id, model: { ...row.model, triangles: 100000, texels: 8_000_000, packets: [40, 128, 60, 20][i] },
  }]);
  const shapes = [
    { id: 'first', asset_id: hashes[0] },
    { id: 'same', asset_id: hashes[0] },
    { id: 'over', asset_id: hashes[1] },
    { id: 'later', asset_id: hashes[2] },
    { id: 'last', asset_id: hashes[3] },
    { id: 'missing', asset_id: 'x' },
  ];
  assert.deepEqual([...modelBudget(shapes, new Map(rows))], [
    ['first', 'pending'], ['same', 'pending'], ['over', 'over-budget'], ['later', 'pending'],
    ['last', 'pending'], ['missing', 'missing'],
  ]);
});

test('#1627 actual GLB decode merges compatible triangle lists and leaves BLEND draw packets sortable', async () => {
  const fixtures = [
    [modelGlbFixture({ repetitions: 130 }), 1],
    [modelGlbFixture({ repetitions: 3, materials: [{ alphaMode: 'BLEND', doubleSided: true,
      pbrMetallicRoughness: { baseColorFactor: [.8,.2,.1,.4] } }] }), 3],
  ];
  for (const [{ bytes, row }, draws] of fixtures) {
    const asset = await decodeModelAsset(row, Uint8Array.from(bytes).buffer);
    const geometry = [];
    asset.scene.traverse(node => { if (node.isMesh) geometry.push(node.geometry); });
    assert.equal(geometry.length, draws);
    assert.equal(geometry.reduce((count, mesh) => count + mesh.getAttribute('position').count / 3, 0), row.model.triangles);
  }
});
