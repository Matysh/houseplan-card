import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';

/** Find the real lazy namespace without depending on Rollup's private export aliases. */
export function bundledGlbPath() {
  const chunks = readdirSync(new URL('../srv/assets/houseplan-assets/', import.meta.url))
    .filter(name => /^lab-models-.*\.js$/.test(name));
  assert.equal(chunks.length, 1, 'fresh compiled GLB module');
  return '/assets/houseplan-assets/' + chunks[0];
}
