import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { optimizePlans } from '../test-build/plan-optimizer.js';
import { reconcileCoincidentPartitions } from '../test-build/coincident-partitions.js';
import { GRID_PITCH, GRID_STEP_N as S, spaceModels } from '../test-build/space-geometry.js';
import { wallIntervals, wallKey } from '../test-build/wall-thickness.js';
import { commitWallSegmentModel } from '../test-build/wall-segment-model.js';

const clone = (value) => structuredClone(value);
const fixture = JSON.parse(readFileSync(
  new URL('./fixtures/real-plan-second-floor.json', import.meta.url), 'utf8',
));
fixture.space.partitions.push({
  id: 'partition-room-mt7ijuyq-0',
  a: [-0.354166667, 2.2875], b: [-0.354166667, 3.866666667], cm: 20,
});
fixture.space.room_drafts = [{
  id: 'draft-mt7igts5',
  points: [[-0.354166667, 3.866666667], [1.058333333, 3.866666667]],
  segments: [{ cm: 30 }],
}];

const configOf = (space) => ({ model_version: 7, spaces: [space], markers: [], settings: {} });

test('#478 real second floor migrates legacy work and reconciles ordinary walls in one Optimize', () => {
  const input = configOf(clone(fixture.space));
  const before = clone(input);
  const result = optimizePlans(input, {});
  assert.deepEqual(input, before, 'preview must stay immutable');
  assert.equal(result.changed, true);
  assert.ok(result.report.partitionsReconciled >= 2);
  assert.equal(result.report.roomDraftsMigrated, 1);
  assert.equal(result.report.roomDraftSegmentsMigrated, 1);
  const space = result.config.spaces[0];
  assert.deepEqual(space.partitions, []);
  assert.equal(space.room_drafts, undefined);

  const leftProfile = wallIntervals(
    space.rooms, space.walls, [], S, (GRID_PITCH / space.cell_cm), 1,
  ).filter((interval) => Math.abs(interval.a[0] + 1.6708333333333334) < 1e-8
    && Math.abs(interval.b[0] + 1.6708333333333334) < 1e-8
    && Math.min(interval.a[1], interval.b[1]) >= 1.2666666666666666 - 1e-8
    && Math.max(interval.a[1], interval.b[1]) <= 3.8666666666666667 + 1e-8);
  assert.ok(leftProfile.length >= 3);
  assert.deepEqual(new Set(leftProfile.map((interval) => interval.cm)), new Set([30]));

  const second = optimizePlans(result.config, result.layout);
  assert.equal(second.changed, false);
  assert.equal(second.report.partitionsReconciled, 0);
  assert.equal(second.report.roomDraftsMigrated, 0);
  assert.equal(second.report.roomDraftSegmentsMigrated, 0);
  assert.deepEqual(second.config, result.config);
});

test('issue 296 reconciles the covered middle and keeps deterministic disjoint residuals', () => {
  const space = {
    id: 'partial', title: 'Partial', view_box: [-0.3, -0.3, 1.6, 1.6], cell_cm: 5,
    rooms: [{
      id: 'room', name: 'room', area: null,
      poly: [[0, 0], [1, 0], [1, 1], [0, 1]],
    }],
    walls: [{ key: wallKey([0, 0], [1, 0], S), a: [0, 0], b: [1, 0], cm: 15 }],
    partitions: [{ id: 'long-wall', a: [-0.25, 0], b: [1.25, 0], cm: 20 }],
  };
  // Final graph optimization has its own residual ownership now. Check the
  // legacy proposal too, before that independent repair can hide a bad result.
  const direct = reconcileCoincidentPartitions(space,spaceModels(configOf(space))[0],space.walls,[],
    {pitch:S,cellCm:5,gridPitch:GRID_PITCH,coordScale:1000});
  assert.equal(direct.partitionsReconciled,1);
  assert.deepEqual(direct.partitions.map(p=>[p.a,p.b]),[[[-.25,0],[0,0]],[[1,0],[1.25,0]]]);
  assert.equal(direct.partitions[0].id,'long-wall');
  assert.equal(direct.partitions[1].id,'long-wall~r-cwqje9','legacy residual IDs use their stable geometry hash');
  const first = optimizePlans(configOf(space), {});
  assert.equal(first.report.partitionsReconciled, 1);
  assert.equal(first.config.spaces[0].partitions.length, 2);
  assert.equal(first.config.spaces[0].partitions[0].id, 'long-wall');
  assert.match(first.config.spaces[0].partitions[1].id, /^long-wall~[1-9]\d*$/);
  assert.deepEqual(first.config.spaces[0].partitions.map((partition) => [partition.a, partition.b]), [
    [[-0.25, 0], [0, 0]],
    [[1, 0], [1.25, 0]],
  ]);
  const ids = first.config.spaces[0].partitions.map((partition) => partition.id);
  const second = optimizePlans(first.config, first.layout);
  assert.equal(second.changed, false);
  assert.deepEqual(second.config.spaces[0].partitions.map((partition) => partition.id), ids);
});

test('#478 legacy unfinished work is preserved losslessly as ordinary partitions', () => {
  const space = {
    id: 'drafts', title: 'Drafts', view_box: [-0.2, -0.2, 1.4, 1.4], cell_cm: 5,
    rooms: [{
      id: 'room', name: 'room', area: null,
      poly: [[0, 0], [1, 0], [1, 1], [0, 1]],
    }],
    walls: [
      { key: wallKey([0, 1], [1, 1], S), a: [0, 1], b: [1, 1], cm: 15 },
    ],
    room_drafts: [
      { id: 'hidden', points: [[0, 0], [1, 0]], segments: [{ cm: 15 }] },
      { id: 'free', points: [[0, 0.5], [1, 0.5]], segments: [{ cm: 15 }] },
      { id: 'partial', points: [[-0.1, 0], [0.5, 0]], segments: [{ cm: 15 }] },
      { id: 'thicker', points: [[0, 1], [1, 1]], segments: [{ cm: 30 }] },
    ],
  };
  const result = optimizePlans(configOf(space), {});
  assert.equal(result.report.roomDraftsMigrated, 4);
  assert.equal(result.report.roomDraftSegmentsMigrated, 4);
  assert.equal(result.config.spaces[0].room_drafts, undefined);
  const current=result.config.spaces[0],partitions=current.partitions;
  // Current graph import splits overlapping legacy carriers at named endpoints
  // and folds the identical covered atom. The full physical coverage, not the
  // obsolete number of projection records, is the losslessness contract.
  assert.deepEqual(partitions.map(p=>[p.a,p.b,p.cm]),[
    [[-.1,0],[0,0],15], [[0,0],[.5,0],15],
    [[0,.5],[1,.5],15], [[.5,0],[1,0],15],
  ]);
  for(const draft of space.room_drafts.filter(d=>d.id!=='thicker')){
    const [a,b]=draft.points;
    const runs=partitions.filter(p=>p.a[1]===a[1]&&p.b[1]===b[1]&&p.cm===draft.segments[0].cm)
      .map(p=>[p.a[0],p.b[0]]).filter(([lo,hi])=>hi>a[0]&&lo<b[0]).sort((x,y)=>x[0]-y[0]);
    let covered=a[0];for(const[lo,hi]of runs){assert.ok(lo<=covered,'legacy work has no coverage gap');covered=Math.max(covered,hi);}
    assert.ok(covered>=b[0],'every original unfinished segment survives');
  }
  const bottom=wallIntervals(current.rooms,current.walls,[],S,(GRID_PITCH / 5),1)
    .filter(w=>w.a[1]===1&&w.b[1]===1);
  assert.ok(bottom.length>0&&bottom.every(w=>w.cm===30),'consumed thicker work remains the actual room wall thickness');
  assert.ok(result.config.spaces[0].partitions.every((partition) => partition.id.startsWith('wall-')));
});

test('issue 296 an opening across a structural breakpoint keeps the source partition intact', () => {
  const space = {
    id: 'opening-boundary', title: 'Opening boundary', view_box: [0, 0, 1, 1], cell_cm: 5,
    rooms: [
      { id: 'left', name: 'left', area: null,
        poly: [[0, 0], [0.5, 0], [0.5, 1], [0, 1]] },
      { id: 'right', name: 'right', area: null,
        poly: [[0.5, 0], [1, 0], [1, 1], [0.5, 1]] },
    ],
    walls: [
      { key: wallKey([0, 0], [0.5, 0], S), a: [0, 0], b: [0.5, 0], cm: 20 },
      { key: wallKey([0.5, 0], [1, 0], S), a: [0.5, 0], b: [1, 0], cm: 20 },
    ],
    partitions: [{ id: 'host', a: [0, 0], b: [1, 0], cm: 20 }],
    openings: [{
      id: 'door', type: 'door', x: 0, y: 0, angle: 0, length: 0.2,
      host: { kind: 'partition', id: 'host', t: 0.5 },
    }],
  };
  const baseline = commitWallSegmentModel(configOf(space)).config.spaces[0];
  const result = optimizePlans(configOf(space), {});
  assert.equal(result.report.partitionsReconciled, 0);
  assert.deepEqual(result.config.spaces[0].partitions, baseline.partitions,
    'both named migration children survive across the full opening footprint');
  assert.deepEqual(result.config.spaces[0].openings, baseline.openings,
    'the whole opening, exact child host and physical centre remain unchanged');
  assert.equal(result.config.spaces[0].openings[0].x, .5);
});

test('issue 296 keeps an opening wholly on a residual with exact absolute geometry', () => {
  const space = {
    id: 'residual-opening', title: 'Residual opening', view_box: [-0.5, -0.5, 2, 2], cell_cm: 5,
    rooms: [{ id: 'room', name: 'room', area: null,
      poly: [[0, 0], [1, 0], [1, 1], [0, 1]] }],
    walls: [{ key: wallKey([0, 0], [1, 0], S), a: [0, 0], b: [1, 0], cm: 20 }],
    partitions: [{ id: 'host', a: [-0.25, 0], b: [1.25, 0], cm: 20 }],
    openings: [{
      id: 'door', type: 'door', x: 0, y: 0, angle: 0, length: 0.1,
      host: { kind: 'partition', id: 'host', t: 0.9 },
    }],
  };
  const result = optimizePlans(configOf(space), {});
  const opening = result.config.spaces[0].openings[0];
  assert.match(opening.host.id, /^host~[1-9]\d*$/);
  assert.equal(opening.x, 1.1);
  assert.equal(opening.y, 0);
  assert.equal(opening.angle, 0);
  assert.equal(result.report.openingsRehosted, 0);
});

test('issue 296 computes max thickness independently for disjoint safe pieces', () => {
  const space = {
    id: 'piece-thickness', title: 'Piece thickness', view_box: [-0.2, -0.2, 3.4, 1.4], cell_cm: 5,
    rooms: [
      { id: 'left', name: 'left', area: null, poly: [[0, 0], [1, 0], [1, 1], [0, 1]] },
      { id: 'right', name: 'right', area: null, poly: [[2, 0], [3, 0], [3, 1], [2, 1]] },
    ],
    walls: [
      { key: wallKey([0, 0], [1, 0], S), a: [0, 0], b: [1, 0], cm: 15 },
      { key: wallKey([2, 0], [3, 0], S), a: [2, 0], b: [3, 0], cm: 25 },
    ],
    partitions: [{ id: 'split', a: [0, 0], b: [3, 0], cm: 20 }],
  };
  const result = optimizePlans(configOf(space), {});
  assert.equal(result.report.partitionsReconciled, 2);
  assert.deepEqual(result.config.spaces[0].partitions.map((item) => [item.a, item.b]), [
    [[1, 0], [2, 0]],
  ]);
  const bottom = wallIntervals(
    result.config.spaces[0].rooms, result.config.spaces[0].walls, [], S, (GRID_PITCH / 5), 1,
  ).filter((item) => item.a[1] === 0 && item.b[1] === 0);
  assert.equal(bottom.find((item) => Math.min(item.a[0], item.b[0]) === 0)?.cm, 20);
  assert.equal(bottom.find((item) => Math.min(item.a[0], item.b[0]) === 2)?.cm, 25);
});

test('#478 applies column blockers and treats migrated legacy work as ordinary walls', () => {
  const base = {
    id: 'piece-blockers', title: 'Piece blockers', view_box: [-0.2, -0.2, 3.4, 1.4], cell_cm: 5,
    rooms: [
      { id: 'left', name: 'left', area: null, poly: [[0, 0], [1, 0], [1, 1], [0, 1]] },
      { id: 'right', name: 'right', area: null, poly: [[2, 0], [3, 0], [3, 1], [2, 1]] },
    ],
    // Actual positive masonry is required for a hidden-body proof. In model11
    // an absent legacy overlay becomes an explicit zero contour, not material.
    walls: [
      {key:wallKey([0,0],[1,0],S),a:[0,0],b:[1,0],cm:15},
      {key:wallKey([2,0],[3,0],S),a:[2,0],b:[3,0],cm:15},
    ], partitions: [{ id: 'split', a: [0, 0], b: [3, 0], cm: 15 }],
    wall_columns: [{ id: 'column', shape: 'circle', center: [0.5, 0], cm: 20 }],
  };
  const columnResult = optimizePlans(configOf(base), {});
  assert.equal(columnResult.report.partitionsReconciled, 1);
  const baseline = commitWallSegmentModel(configOf(base)).config.spaces[0];
  assert.deepEqual(columnResult.config.spaces[0].partitions,baseline.partitions.filter(p=>p.a[0]<2),
    'the column-blocked [0,1] and uncovered [1,2] atoms both remain byte-identical');

  const draftSpace = clone(base);
  delete draftSpace.wall_columns;
  draftSpace.walls = [];
  draftSpace.rooms = [base.rooms[0]];
  draftSpace.partitions = [{ id: 'blocked', a: [0, 0], b: [1, 0], cm: 15 }];
  draftSpace.room_drafts = [{
    id: 'unfinished', points: [[0, 0], [0.5, 0]], segments: [{ cm: 30 }],
  }];
  const draftResult = optimizePlans(configOf(draftSpace), {});
  assert.equal(draftResult.report.roomDraftsMigrated, 1);
  assert.equal(draftResult.report.partitionsReconciled, 0);
  assert.equal(draftResult.config.spaces[0].room_drafts, undefined);
  assert.deepEqual(draftResult.config.spaces[0].partitions,
    commitWallSegmentModel(configOf(draftSpace)).config.spaces[0].partitions,
    'all split source atoms retain the independent 15cm and 30cm materials');
});

test('issue 296 fails closed at MAX_PARTITIONS and MAX_WALLS', () => {
  const room = { id: 'room', name: 'room', area: null,
    poly: [[0, 0], [1, 0], [1, 1], [0, 1]] };
  const target = { id: 'a-target', a: [-0.25, 0], b: [1.25, 0], cm: 15 };
  const partitions = [target, ...Array.from({ length: 1999 }, (_, index) => ({
    id: `z-${index}`, a: [10 + index * 2, 10], b: [11 + index * 2, 10], cm: 15,
  }))];
  const partitionLimited = reconcileCoincidentPartitions(
    { partitions, openings: [], room_drafts: [] },
    { rooms: [room], partitions, room_drafts: [], wall_columns: [] },
    [], [], { pitch: S, cellCm: 5, gridPitch: GRID_PITCH, coordScale: 1 },
  );
  assert.equal(partitionLimited.partitionsReconciled, 0);
  assert.deepEqual(partitionLimited.partitions[0], target);

  const count = 501;
  const polygon = Array.from({ length: count }, (_, index) => {
    const angle = 2 * Math.PI * index / count;
    return [10 + Math.cos(angle), 10 + Math.sin(angle)];
  });
  const walls = Array.from({ length: count - 1 }, (_, index) => ({
    key: wallKey(polygon[index + 1], polygon[(index + 2) % count], S),
    a: polygon[index + 1], b: polygon[(index + 2) % count], cm: 15,
  }));
  const edgePartition = { id: 'edge', a: polygon[0], b: polygon[1], cm: 20 };
  const wallLimited = reconcileCoincidentPartitions(
    { partitions: [edgePartition], openings: [], room_drafts: [] },
    { rooms: [{ id: 'many', name: 'many', poly: polygon }],
      partitions: [edgePartition], room_drafts: [], wall_columns: [] },
    walls, [], { pitch: S, cellCm: 5, gridPitch: GRID_PITCH, coordScale: 1 },
  );
  assert.equal(wallLimited.partitionsReconciled, 0);
  assert.deepEqual(wallLimited.partitions, [edgePartition]);
});
