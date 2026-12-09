import assert from 'node:assert/strict';
import test from 'node:test';
import { makeLargeHouseFixture } from '../demo/fixtures/large-house.mjs';
import { computeFloorJob } from '../test-build/floor-cache-compute.js';
import { FloorCacheRuntime } from '../test-build/floor-cache-runtime.js';
import { FloorCacheScheduler } from '../test-build/floor-cache-scheduler.js';
import { WallNodeEditor } from '../test-build/wall-node-editor.js';
import { prepareWallNodeTopology } from '../test-build/wall-node-topology.js';
import { WALL_SEGMENT_MODEL_VERSION } from '../test-build/wall-segment-model.js';

const legacy = makeLargeHouseFixture().config.spaces[0];

test('worker and interactive wall-node reads use the same detached migration and strict projection', async () => {
  const raw = structuredClone(legacy), before = JSON.stringify(raw);
  const original = prepareWallNodeTopology(undefined, raw);
  assert.ok(original?.source.plan_graph && original.nodes.length > 10);
  assert.equal(JSON.stringify(raw), before);
  const result = await computeFloorJob({ kind: 'wall-node-topology', raw, modelVersion: undefined });
  assert.deepEqual(result.wallNodeTopology, original);
  assert.deepEqual(prepareWallNodeTopology(WALL_SEGMENT_MODEL_VERSION, original.source), original);
  assert.equal(prepareWallNodeTopology(WALL_SEGMENT_MODEL_VERSION, {
    ...original.source, wall_segments: [],
  }), null, 'render preparation never repairs mismatched canonical projection');
  assert.equal(prepareWallNodeTopology(WALL_SEGMENT_MODEL_VERSION + 1, raw), null);
});

test('a late prepared wall topology cannot cross a floor, revision or in-place geometry edit', async () => {
  const raw = structuredClone(legacy), data = prepareWallNodeTopology(undefined, raw);
  let context = { space: raw.id, revision: 1, api: true, enabled: true };
  const screens = [{ ...raw, id: 'alternative-floor' }, raw];
  const editor = new WallNodeEditor({
    document: {}, context: () => context, config: () => ({ spaces: screens }),
  });
  for (const change of [
    () => { context = { ...context, space: screens[0].id }; },
    () => { context = { ...context, revision: context.revision + 1 }; },
    () => { raw.walls[0].cm += 1; },
  ]) {
    context = { ...context, space: raw.id };
    let publish;
    const pending = editor.prepareTopology(() => new Promise(resolve => { publish = resolve; }), () => true);
    change();
    publish(data);
    assert.equal(await pending, false);
  }
  const accepted = prepareWallNodeTopology(undefined, raw);
  assert.equal(await editor.prepareTopology(async () => accepted, () => true), true);
  assert.equal(await editor.prepareTopology(() => assert.fail('same exact floor reuses the topology'), () => true), true);
});

test('speculative wall-node worker failure never shifts migration onto the main-thread fallback', async () => {
  const scheduler = new FloorCacheScheduler(() => { throw Error('worker unavailable'); },
    () => assert.fail('speculative topology must not load the fallback main-thread worker'));
  try {
    assert.equal(await scheduler.run({ kind: 'wall-node-topology', raw: legacy, modelVersion: undefined }, 'summary'), null);
  } finally { scheduler.dispose(); }
});

test('a canonically prepared floor can use the topology worker without a persisted-cache selection', async () => {
  const runtime = new FloorCacheRuntime({ selection: () => null, hydrate() {}, changed() {} });
  let release, calls = 0, current = true;
  runtime.scheduler.run = (job, priority) => {
    calls++;
    assert.deepEqual(job, { kind: 'wall-node-topology', raw: legacy, modelVersion: undefined });
    assert.equal(priority, 'summary', 'never preempt real navigation or lighting');
    return new Promise(resolve => { release = resolve; });
  };
  try {
    const pending = runtime.wallNodeTopology(undefined, legacy, () => current);
    assert.equal(calls, 1);
    current = false;
    release({ wallNodeTopology: { source: legacy, nodes: [] } });
    assert.equal(await pending, undefined, 'late result cannot escape its accepted navigation');
  } finally { runtime.dispose(); }
});
