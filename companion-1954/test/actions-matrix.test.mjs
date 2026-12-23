import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACTIONS, ACTIONS_3D, OBJECTS, OBJECTS_3D, OTHER_TOOLS, testOf, VIEW_3D } from '../tests/actions/matrix.mjs';
import { AFTER, FITTED, GESTURES, PLACES, STATES, titlesOf, TOOLS } from '../tests/actions/camera-matrix.mjs';
import { PHONE, phoneTitles } from '../tests/actions/phone-matrix.mjs';
import { cameraReadme, cameraWritten, phoneReadme, phoneWritten, readme, written } from '../scripts/actions-table.mjs';
import { difference } from '../tests/lib/actions-difference.mjs';
import { flatDocuments } from '../tests/lib/actions-flat.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const contract = JSON.parse(readFileSync(resolve(ROOT, 'contract/data-hp-contract.json'), 'utf8'));

/** Every test Playwright would run, as `file › title`. */
const listed = (() => {
  const report = JSON.parse(execFileSync(process.execPath, ['node_modules/playwright/cli.js', 'test', '--list', '--reporter=json'],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, E2E_RUN_DIR: resolve(ROOT, 'no-such-run') } }));
  const found = new Set();
  const walk = (suite) => { for (const spec of suite.specs ?? []) found.add(`tests/${spec.file} › ${spec.title}`); (suite.suites ?? []).forEach(walk); };
  report.suites.forEach(walk);
  return found;
})();
const exists = (file, title) => listed.has(`${file} › ${title}`);
const folder = [...listed].filter((name) => name.startsWith('tests/actions/')).map((name) => name.split(' › ').slice(1).join(' › '));
const ownTitles = folder.filter((title) => !/^(camera|phone) /.test(title));

const cells = [
  ...OBJECTS.flatMap((row) => [...Object.keys(ACTIONS).map((action) => [row, action, row.cells[action]]), ...Object.entries(row.more ?? {}).map(([action, cell]) => [row, action, cell])]),
  ...OBJECTS_3D.flatMap((row) => Object.keys(ACTIONS_3D).map((action) => [row, action, row.cells[action]])),
];

test('every cell has a status, and every test it names exists', () => {
  for (const [row, action, cell] of cells) {
    assert.ok(cell && Object.keys(cell).length === 1, `${row.id} · ${action} has one status`);
    if (cell.own) assert.ok(ownTitles.includes(testOf(row, action, cell)), `there is no test "${testOf(row, action, cell)}"`);
    else if (cell.by) assert.ok(exists(cell.by.file, cell.by.title), `${cell.by.file} has no test "${cell.by.title}"`);
    else assert.ok((cell.none ?? cell.gap)?.length > 5, `${row.id} · ${action} says why`);
  }
  for (const { file, title } of VIEW_3D) assert.ok(file ? exists(file, title) : ownTitles.includes(title), `there is no test "${title}"`);
});

test('every test of the folder has a cell, and its title is its own', () => {
  const known = new Set([...cells.filter(([, , cell]) => cell.own).map(([row, action, cell]) => testOf(row, action, cell)), ...VIEW_3D.map((v) => v.title)]);
  assert.deepEqual(ownTitles.filter((title) => !known.has(title)), [], 'tests outside the table');
  assert.equal(new Set(ownTitles).size, ownTitles.length, 'titles are unique');
});

test('every tool and decor kind of the product belongs to a row', () => {
  const tools = new Set([...OBJECTS.flatMap((row) => row.tools ?? []), ...Object.keys(OTHER_TOOLS)]);
  const kinds = new Set(OBJECTS.flatMap((row) => row.kinds ?? []));
  assert.deepEqual(contract.hooks.tool.attributes['data-tool'].filter((tool) => !tools.has(tool)), [], 'a new tool needs a row in tests/actions/matrix.mjs');
  assert.deepEqual(contract.hooks.decor.attributes['data-kind'].filter((kind) => !kinds.has(kind)), [], 'a new kind of decor needs a row');
  assert.deepEqual([...tools].filter((tool) => !contract.hooks.tool.attributes['data-tool'].includes(tool)), [], 'the product no longer has these tools');
});

test('README.md, CAMERA.md and PHONE.md are made from the tables', () => {
  assert.equal(written(), readme(), 'run npm run actions:table');
  assert.equal(cameraWritten(), cameraReadme(), 'run npm run actions:table');
  assert.equal(phoneWritten(), phoneReadme(), 'run npm run actions:table');
});

test('the camera table names every camera test, every tool, and a reason for what is not checked', () => {
  const all = [...PLACES.flatMap((row) => Object.keys(GESTURES).map((key) => row.cells[key])), ...TOOLS.flatMap((row) => Object.keys(STATES).map((key) => row.cells[key])), ...[...FITTED, ...AFTER].map(([, cell]) => cell)];
  const flat = all.flatMap((cell) => (Array.isArray(cell) ? cell : [cell]));
  for (const cell of flat) {
    assert.ok(cell, 'every cell has a status');
    if (cell.by) assert.ok(exists(cell.by.file, cell.by.title), `there is no test "${cell.by.title}"`);
    else if (typeof cell !== 'string' && !cell.known) assert.ok((cell.none ?? cell.gap)?.length > 5, 'a reason');
  }
  const named = new Set(all.flatMap(titlesOf).map((title) => `camera ${title}`)), camera = folder.filter((title) => title.startsWith('camera '));
  assert.deepEqual([...named].filter((title) => !camera.includes(title)), [], 'the table names tests that do not exist');
  assert.deepEqual(camera.filter((title) => !named.has(title)), [], 'tests outside the table');
  const tools = new Set(TOOLS.flatMap((row) => row.tools));
  assert.deepEqual(contract.hooks.tool.attributes['data-tool'].filter((tool) => !tools.has(tool)), [], 'a new tool needs a row in camera-matrix.mjs');
  // a defect is marked in the table and in the test alike
  const source = ['camera-view', 'camera-editors', 'camera-3d'].map((file) => readFileSync(resolve(ROOT, `tests/actions/${file}.spec.mjs`), 'utf8')).join('');
  const marked = [...new Set([...source.matchAll(/'houseplan-card#(\d+)'/g)].map((match) => Number(match[1])))].sort();
  assert.deepEqual([...new Set(flat.filter((cell) => cell.known).map((cell) => cell.known))].sort(), marked);
});

test('the phone list names every phone test, and its defects are the ones the tests know', () => {
  assert.deepEqual(folder.filter((title) => title.startsWith('phone ')).sort(), phoneTitles().sort());
  const source = ['view', 'editors', 'webkit'].map((file) => readFileSync(resolve(ROOT, `tests/actions/phone-${file}.spec.mjs`), 'utf8')).join('');
  const marked = [...new Set([...source.matchAll(/'houseplan-card#(\d+)'/g)].map((match) => Number(match[1])))].sort();
  assert.deepEqual(PHONE.flatMap(({ rows }) => rows.flatMap((row) => row.defect ?? [])).sort(), marked);
});

const flat = () => structuredClone(flatDocuments({ settings: {} }, { image: 'i', model: 'm', plan: '/p.png' }));
test('the comparison names the changed field in centimetres and nothing else', () => {
  const [before, after] = [flat(), flat()];
  after.config.spaces[0].openings.find((o) => o.id === 'door').y += 50 / 240;
  assert.deepEqual(difference(before, after), { changed: { door: { y: 250 } }, added: [], removed: [], other: {} });
});
test('the comparison sees a neighbour that moved, a lost object, a new one and a change elsewhere', () => {
  const [before, after] = [flat(), flat()];
  const [space, other] = after.config.spaces;
  space.decor.find((d) => d.id === 'sofa').x += 1 / 240;
  space.wall_columns = [];
  space.decor.push({ id: 'new', kind: 'line', x1: 1 });
  space.title = 'Else';
  other.plan_x = 0.1;
  after.layout.lamp.x += 0.5;
  const seen = difference(before, after);
  assert.deepEqual(seen.changed, { sofa: { x: 21 }, lamp: { x: 400 } });
  assert.deepEqual(seen.removed, ['column']);
  assert.deepEqual(seen.added, [{ kind: 'line', x1: 240 }]);
  assert.deepEqual(Object.keys(seen.other), ['space.title', 'config.spaces']);
});
