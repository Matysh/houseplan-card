import test from 'node:test';
import assert from 'node:assert/strict';
import { reflectionZones, splitThresholds } from '../test-build/finishes/reflection-zones.js';

const polygon = (x, y, w, h) => [[[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]];
const room = (id, x, y, w, h) => ({ id, geometry: [polygon(x, y, w, h)] });
const opening = (id, start, end, type = 'door') => ({
  id, type, axis: { start: [5, start], end: [5, end] },
  face: { depth: .8, selectedStart: [4.6, start], selectedEnd: [4.6, end],
    oppositeStart: [5.4, start], oppositeEnd: [5.4, end] },
});

test('#2160 virtual wall joins irregular reflection geometry but keeps independent room identities', () => {
  const first = room('a', 0, 0, 5, 5), second = room('b', 5, 0, 3, 3);
  first.geometry[0].push(polygon(1, 1, 2, 1)[0].reverse());
  const separated = room('c', 8.5, 0, 5, 5);
  const scene = reflectionZones([first, second, separated], []);
  assert.equal(scene.zones.length, 2);
  assert.equal(scene.owner.get('a'), scene.owner.get('b'));
  assert.notEqual(scene.owner.get('a'), scene.owner.get('c'));
  assert.equal(scene.zones[0].geometry[0].length, 2);
});

test('#2160 adjoining thresholds retain separate zones and windows do not blend', () => {
  const first = room('a', 0, 0, 5, 5), second = room('b', 5, 0, 5, 5);
  const windows = opening('window', 1, 2, 'window');
  const scene = reflectionZones([first, second], [opening('one', 0, 1), windows, opening('two', 2, 5)]);
  assert.notEqual(scene.owner.get('a'), scene.owner.get('b'));
  assert.deepEqual(scene.thresholds.map(t => t.opening.id), ['one', 'two']);
  const parts = splitThresholds(first.geometry, scene.thresholds);
  assert.equal(parts.length, 3);
  const virtual = reflectionZones([first, second], [opening('one', 0, 1), opening('two', 2, 5)]);
  assert.equal(virtual.owner.get('a'), virtual.owner.get('b'));
  assert.equal(virtual.thresholds.length, 0);
});
