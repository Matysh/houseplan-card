// #1995: a position left behind by a deleted floor. The server's converter is
// held to the same cases in tests_backend/test_coordinate_scale_migration.py.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { projectViewPlanPair } from '../test-build/view-source-coordinates.js';

const { grids, markers, position, cases, refused } =
  JSON.parse(readFileSync(new URL('./fixtures/deleted-floor-positions.json', import.meta.url), 'utf8'));
const floors = Object.entries(grids).map(([id, cell_cm]) => ({ id, title: id, cell_cm, rooms: [], wall_segments: [],
  view_box: [0, 0, 1, 1], plan_graph: { version: 1, nodes: [], edges: [], rooms: [], dependencies: [] } }));
const project = (item, spaces = floors) => {
  const layout = { [item.key]: { ...position, ...('s' in item ? { s: item.s } : {}) } };
  return { source: layout[item.key], layout: projectViewPlanPair({ spaces, markers }, layout).layout };
};

for (const item of cases) {
  test(`#1995 ${item.what}: ${item.factor === null ? 'not carried over' : `times ${item.factor}`}`, () => {
    const { source, layout } = project(item);
    assert.deepEqual(layout, item.factor === null ? {}
      : { [item.key]: { ...source, x: source.x * item.factor, y: source.y * item.factor } });
  });
}

test('#1995 floors of one scale follow the same rule', () => {
  const same = floors.map(space => ({ ...space, cell_cm: 5 }));
  assert.deepEqual(project({ key: 'grp_old', s: 'gone' }, same).layout, {});
  assert.equal(project({ key: 'device' }, same).layout.device.y, 2.5);
});

test('#1995 a position the server refuses is not guessed by the view', () => {
  assert.deepEqual(project(refused).layout, {});
});

test('#1995 a floor of unknown version is not a deleted floor', () => {
  const unknown = [floors[0], { ...floors[1], coordinate_version: 2 }];
  assert.deepEqual(project({ key: 'lamp_five', s: 'one' }, unknown).layout, {});
  assert.deepEqual(project({ key: 'lamp_one' }, unknown).layout, {});
});
