import { sourceRenderUnitsPerCm } from '../test-build/physical-coordinates.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

import {decodePoint,pointToNumbers} from '../test-build/plan-exact.js';
import {canonicalizeConfigGeometry} from '../test-build/coordinate-canonicalization.js';
import {editGraphFixture} from './helpers/graph-fixture.mjs';
import { finalizeWallChainSpace } from '../test-build/writer-fixed-point.js';
import {
  captureMarkerRoomReferences, restoreMarkerRoomReferences, rewriteMarkerRoomReferences,
} from '../test-build/room-reference-transaction.js';
import { optimizePlans, PLAN_MODEL_VERSION } from '../test-build/plan-optimizer.js';
import { geometryOpenCuts } from '../test-build/plan-geometry-preflight.js';
import { commitWallSegmentModel } from '../test-build/wall-segment-model.js';
import {
  GRID_PITCH, GRID_STEP_N, spaceModels,
} from '../test-build/space-geometry.js';

const NORM_W = 1000;
const clone = (value) => structuredClone(value);
const configOf = (space, markers = []) => ({
  model_version: 10, // legacy partition finalizer input; finish() crosses the model11 graph boundary
  spaces: [space], markers, settings: {},
});
// Add the authored carrier through the current named graph producer. Merely
// appending projections to a graph fixture cannot create a physical partition.
const withCoincidentCarrier=(baseline,legacy,change=()=>{})=>{
  const config=clone(baseline),source=canonicalizeConfigGeometry(legacy).spaces[0];
  const graph=config.spaces[0].plan_graph;
  const endpointRefs=Object.fromEntries(source.partitions.map(p=>[p.id,[p.a,p.b].map(point=>{
    const nodes=graph.nodes.filter(n=>pointToNumbers(decodePoint(n.p)).every((v,i)=>Math.abs(v-point[i])<1e-9));
    assert.equal(nodes.length,1,'fixture endpoint names one existing shared-wall node');
    return {kind:'existing-node',node:nodes[0].id};
  })]));
  editGraphFixture(config,config.spaces[0].id,{kind:'partitions',ids:source.partitions.map(p=>p.id),endpointRefs},draft=>{
    draft.partitions=clone(source.partitions);draft.openings=clone(source.openings);change(draft);
  });
  return config;
};
const finish = (config, seedIds) => {
  const model = spaceModels(config)[0];
  const raw = config.spaces[0];
  const result = finalizeWallChainSpace(
    raw, model, geometryOpenCuts(raw, model), seedIds,
    {
      pitch: GRID_STEP_N,
      unitsPerCm: sourceRenderUnitsPerCm(raw),
      coordScale: NORM_W,
    },
  );
  const committed = commitWallSegmentModel({ ...config, spaces: [result.space] }).config;
  return { config: committed, report: result.report };
};

test('#477 finishes a two/three-segment collinear chain at the Optimize fixed point', () => {
  for (const count of [2, 3]) {
    const partitions = Array.from({ length: count }, (_, index) => ({
      id: `chain-${index}`,
      a: [index / count, 0.5], b: [(index + 1) / count, 0.5], cm: 15,
    }));
    const input = configOf({
      id: 'chain', cell_cm: 5, rooms: [], partitions,
    });
    const before = clone(input);
    const result = finish(input, partitions.map((partition) => partition.id));
    assert.deepEqual(input, before, 'the finalizer must not mutate the live candidate');
    assert.equal(result.report.partitionsMerged, count - 1);
    assert.equal(result.config.spaces[0].partitions.length, 1);
    assert.deepEqual(result.config.spaces[0].partitions[0], {
      id: 'chain-0', a: [0, 0.5], b: [1, 0.5], cm: 15,
    });
    const optimized = optimizePlans(result.config, {});
    assert.equal(optimized.changed, false);
    assert.deepEqual(optimized.config, result.config);
  }
});

test('#477 seed scope merges the touched chain but leaves unrelated historical seams alone', () => {
  const input = configOf({
    id: 'bounded', cell_cm: 5, rooms: [], partitions: [
      { id: 'old-a', a: [0, 0.1], b: [0.25, 0.1], cm: 15 },
      { id: 'old-b', a: [0.25, 0.1], b: [0.5, 0.1], cm: 15 },
      { id: 'new-a', a: [0, 0.8], b: [0.25, 0.8], cm: 20 },
      { id: 'new-b', a: [0.25, 0.8], b: [0.5, 0.8], cm: 20 },
    ],
  });
  const result = finish(input, ['new-a', 'new-b']);
  assert.equal(result.report.partitionsMerged, 1);
  assert.deepEqual(result.config.spaces[0].partitions.map((partition) => partition.id),
    ['new-a', 'old-a', 'old-b']); // current graph collections use canonical ID order
  for (const id of ['old-a', 'old-b']) assert.deepEqual(
    result.config.spaces[0].partitions.find(p => p.id === id), input.spaces[0].partitions.find(p => p.id === id),
    'unrelated historical carriers retain every field');
});

test('#477 a missing writer seed cannot reconcile unrelated coincident partitions', () => {
  const legacy = JSON.parse(readFileSync(
    new URL('./fixtures/276-coincident-partition.json', import.meta.url), 'utf8',
  ));
  const baseline = optimizePlans({ ...legacy, spaces: [{
    ...legacy.spaces[0], partitions: [], openings: [],
  }] }, {}).config;
  const input = withCoincidentCarrier(baseline,legacy);
  const before = clone(input.spaces[0]);

  const result = finish(input, ['writer-seed-that-no-longer-exists']);
  assert.equal(result.report.partitionsReconciled, 0);
  assert.deepEqual(result.config.spaces[0], before);
});

test('#477 finishes a positive coincident wall with opening rehost at the Optimize fixed point', () => {
  const legacy = JSON.parse(readFileSync(
    new URL('./fixtures/276-coincident-partition.json', import.meta.url), 'utf8',
  ));
  const baseline = optimizePlans({ ...legacy, spaces: [{
    ...legacy.spaces[0], partitions: [], openings: [],
  }] }, {}).config;
  const input=withCoincidentCarrier(baseline,legacy);
  const raw = input.spaces[0];
  const beforeOpening = clone(raw.openings[0]);

  const result = finish(input, ['redundant']);
  assert.equal(result.report.partitionsReconciled, 1);
  assert.equal(result.report.openingsRehosted, 1);
  assert.deepEqual(result.config.spaces[0].partitions, []);
  const opening = result.config.spaces[0].openings[0];
  assert.equal(opening.host.kind, 'wall');
  assert.equal(opening.x, 121 / 240);
  assert.equal(opening.y, 0.5);
  assert.equal(opening.length, beforeOpening.length);
  assert.equal(opening.contact, beforeOpening.contact);
  assert.deepEqual(opening.future_field, beforeOpening.future_field);
  const optimized = optimizePlans(result.config, {});
  assert.equal(optimized.changed, false);
  assert.deepEqual(optimized.config, result.config);
});

test('#477 unsafe coincidence is fail-closed and byte-equivalent', () => {
  const legacy = JSON.parse(readFileSync(
    new URL('./fixtures/276-coincident-partition.json', import.meta.url), 'utf8',
  ));
  const current = optimizePlans({ ...legacy, spaces: [{
    ...legacy.spaces[0], partitions: [], openings: [],
  }] }, {}).config;
  const withCarrier = change => withCoincidentCarrier(current,legacy,change);
  const variants = [];
  const unknown = withCarrier(draft=>{draft.partitions[0].future_semantics = true;});
  variants.push(unknown);
  const column = withCarrier(draft=>{draft.wall_columns = [{
    id: 'column', shape: 'circle', center: [121 / 240, 0.5], cm: 20,
  }];});
  variants.push(column);
  // Current graph authority rejects an out-of-range new host before it can
  // become a saved carrier. The legacy codec finalizer still owes the original
  // full-byte no-op for an already stored malformed host.
  const currentBefore=clone(current);
  assert.throws(()=>withCarrier(draft=>{draft.openings[0].host.t=2;}),error=>error.code==='host-parameter');
  assert.deepEqual(current,currentBefore,'refused authored host cannot mutate current authority');
  const orphan=clone(legacy),raw=orphan.spaces[0];raw.openings[0].host.t=2;
  const orphanBefore=clone(raw),model=spaceModels(orphan)[0];
  const refused=finalizeWallChainSpace(raw,model,geometryOpenCuts(raw,model),['redundant'],
    {pitch:GRID_STEP_N,unitsPerCm:GRID_PITCH/5,coordScale:NORM_W});
  assert.equal(refused.report.partitionsReconciled,0);
  assert.deepEqual(refused.space,orphanBefore,'malformed stored legacy host retains complete carrier');
  assert.deepEqual(raw,orphanBefore,'legacy finalizer cannot mutate its input');

  for (const input of variants) {
    const before = clone(input.spaces[0]);
    const result = finish(input, ['redundant']);
    assert.equal(result.report.partitionsReconciled, 0);
    assert.deepEqual(result.config.spaces[0], before);
  }
});

test('#477 room reference transaction rewrites direct and cross-space vacuum references only', () => {
  const markers = [
    { id: 'direct', space: 's1', room_id: 'drop', hidden: true, future: { keep: 1 } },
    { id: 'vac', space: 's2', vacuum: {
      entity: 'vacuum.bot', segment_map: { 1: 'drop', 2: 'keep', 3: 'elsewhere' },
      calibration: { keep: true },
    } },
    { id: 'unrelated', space: 's1', room_id: 'keep', custom: 7 },
  ];
  const merged = rewriteMarkerRoomReferences(markers, {
    kind: 'merge', dropId: 'drop', keepId: 'keep',
  });
  assert.equal(merged.changed, 2);
  assert.equal(merged.markers[0].room_id, 'keep');
  assert.deepEqual(merged.markers[1].vacuum.segment_map,
    { 1: 'keep', 2: 'keep', 3: 'elsewhere' });
  assert.deepEqual(merged.markers[0].future, { keep: 1 });
  assert.deepEqual(merged.markers[1].vacuum.calibration, { keep: true });
  assert.deepEqual(merged.markers[2], markers[2]);

  const later = clone(merged.markers);
  later[0].future.keep = 2;
  later[1].vacuum.calibration.keep = 'later';
  restoreMarkerRoomReferences(later, merged.before);
  assert.equal(later[0].room_id, 'drop');
  assert.equal(later[0].future.keep, 2, 'unrelated later marker fields survive Undo');
  assert.deepEqual(later[1].vacuum.segment_map,
    { 1: 'drop', 2: 'keep', 3: 'elsewhere' });
  assert.equal(later[1].vacuum.calibration.keep, 'later');

  const deleted = rewriteMarkerRoomReferences(markers, { kind: 'delete', roomId: 'drop' });
  assert.equal('room_id' in deleted.markers[0], false);
  assert.deepEqual(deleted.markers[1].vacuum.segment_map,
    { 2: 'keep', 3: 'elsewhere' });
  assert.deepEqual(captureMarkerRoomReferences(markers, ['direct', 'vac']), deleted.before);

  const onlyMap = rewriteMarkerRoomReferences([{
    id: 'only-map', vacuum: { segment_map: { 9: 'drop' } },
  }], { kind: 'delete', roomId: 'drop' });
  assert.equal('vacuum' in onlyMap.markers[0], false);
});

test('#477 source contract routes every explicit chain finish through one finalizer', () => {
  const runtime = readFileSync(new URL('../src/houseplan-editor-runtime.ts', import.meta.url), 'utf8');
  const card = readFileSync(new URL('../src/houseplan-card.ts', import.meta.url), 'utf8');
  const planMode = readFileSync(new URL('../src/editors/mode/plan.ts', import.meta.url), 'utf8');
  const transaction = readFileSync(new URL('../src/draft-live-commit.ts', import.meta.url), 'utf8');
  const finishTransaction = transaction.slice(
    transaction.indexOf('export function commitWallChainFinishGeometry'),
    transaction.indexOf('const rejectUnsafe'),
  );
  assert.match(runtime, /public _finishWallChain\(\): boolean[\s\S]*?_finalizeWallChainPartitions/);
  assert.match(runtime, /_finishWallChainForNavigation\(\(\) => this\._activateMarkupTool\('select'\)\)[\s\S]{0,300}btn\.reset/);
  assert.match(runtime, /public _finishWallChainForNavigation[\s\S]{0,180}return finishWallChainForNavigation\(this, navigate, interactive\)/);
  assert.match(readFileSync(new URL('../src/editor-chain-exit.ts', import.meta.url), 'utf8'),
    /if \(runtime\._finishWallChain\(\)\) return true/);
  assert.match(runtime, /if \(!accepted\.length\)[\s\S]{0,300}_finalizeWallChainPartitions/);
  assert.match(runtime, /_keepClosedAsPartitions[\s\S]*?_finalizeWallChainPartitions/);
  assert.match(card.slice(card.indexOf('private _slideTo('), card.indexOf('/** Direct space tabs')),
    /_modeEditor\?\.finishDrawing\?\.\(resume\) === false/);
  assert.match(card.slice(card.indexOf('private _onHashChange ='), card.indexOf('private _drag:')),
    /_modeEditor\?\.finishDrawing\?\.\(resume\) === false/);
  assert.match(planMode, /finishDrawing\([\s\S]{0,120}_tool !== 'draw' \|\| this\.runtime\._finishWallChainForNavigation\(resume\)/);
  assert.match(planMode, /Escape releases the active wall chain[\s\S]{0,400}_finishWallChainForNavigation/);
  assert.doesNotMatch(runtime, /_markupClick[\s\S]{0,1200}_finalizeWallChainPartitions/,
    'the latency-critical terminal click must not run the finalizer');
  assert.match(finishTransaction,
    /safe = wallModelOffGridValueCount[\s\S]{0,500}host\._checkSpacePhysicalGeometry/,
    'the finish candidate must be judged by the bounded production physical proof');
  assert.match(finishTransaction, /if \(!safe\) return rejectUnsafe\(runtime, before\);/);
  assert.ok(
    finishTransaction.indexOf('host._checkSpacePhysicalGeometry')
      < finishTransaction.indexOf('if (!safe) return rejectUnsafe(runtime, before);')
      &&
    finishTransaction.indexOf('if (!safe) return rejectUnsafe(runtime, before);')
      < finishTransaction.indexOf('adoptWallSegmentModelCandidateInPlace'),
    'the finish candidate must pass the physical guard before live adoption',
  );
});

test('#477 executable writer manifest rejects an unclassified geometry writer', () => {
  const manifest = JSON.parse(readFileSync(
    new URL('./fixtures/477-writer-fixed-point-writers.json', import.meta.url), 'utf8',
  ));
  assert.equal(manifest.schema, 1);
  const byOwner = new Map(manifest.cases.map((entry) => [entry.owner, entry]));
  assert.equal(byOwner.size, manifest.cases.length, 'writer owners must be unique');
  const repo = fileURLToPath(new URL('..', import.meta.url));
  for (const entry of manifest.cases) {
    assert.ok(entry.class && entry.witness, `incomplete manifest row: ${entry.owner}`);
    assert.equal(existsSync(`${repo}/${entry.witness}`), true, `missing witness: ${entry.witness}`);
  }

  const source = readFileSync(new URL('../src/houseplan-editor-runtime.ts', import.meta.url), 'utf8');
  const file = ts.createSourceFile(
    'houseplan-editor-runtime.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS,
  );
  const discovered = new Set();
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const expression = node.expression.getText(file);
      if (expression.endsWith('._commitPhysicalGeometry')
          || expression.endsWith('._recordGeometry')) {
        let owner = node.parent;
        while (owner && !ts.isMethodDeclaration(owner) && !ts.isPropertyDeclaration(owner)) {
          owner = owner.parent;
        }
        const name = owner?.name?.getText(file);
        if (name && name !== '_commitPhysicalGeometry') discovered.add(name);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  assert.deepEqual(
    [...discovered].filter((owner) => !byOwner.has(owner)), [],
    'every new geometry writer must declare its fixed-point witness or exception',
  );
});
