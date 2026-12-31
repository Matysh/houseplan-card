import test from 'node:test';
import assert from 'node:assert/strict';
import {
  planObjectHash, planObjectMatches, readPlanObjectHash, readPlanGeometryDiagnostic,
} from '../test-build/plan-object-reference.js';

test('#2139 address preserves exact IDs and other hash fields', () => {
  const ref = { space: 'Level + 2', kind: 'opening', id: 'WW&+ü# /' };
  const hash = planObjectHash('#lab=next&type=wall&object=previous', ref.space, ref);
  assert.deepEqual(readPlanObjectHash(hash), ref);
  assert.match(hash, /lab=next/);
  assert.equal(readPlanObjectHash(planObjectHash(hash, ref.space)), undefined);
  assert.equal(readPlanObjectHash('#space=one'), undefined);
  assert.equal(readPlanObjectHash('#space=one&type=wall'), 'invalid');
  assert.equal(readPlanObjectHash('#space=one&type=wall&object=id&space=two'), 'invalid');
  assert.equal(readPlanObjectHash('#space=one&type=room&object=id'), 'invalid');
});

test('#2139 exact lookup keeps matches distinct by floor and saved object type', () => {
  const row = { id: 'A', a: [0, 0], b: [1, 0], cm: 10 };
  const spaces = [
    { id: 'a', title: 'Ground floor', wall_segments: [row], partitions: [row], rooms: [{name:'Room', wall_ids:['A']}] },
    { id: 'b', title: 'Upstairs', openings: [{ id: 'A' }] },
  ];
  assert.deepEqual(planObjectMatches(spaces, 'A').map(({space, kind, room}) => [space,kind,room]),
    [['a','wall','Room'], ['a','partition',undefined], ['b','opening',undefined]]);
  assert.equal(planObjectMatches(spaces, 'a').length, 0);
  assert.equal(planObjectMatches(spaces, 'A', { space: 'a', kind: 'partition' }).length, 1);
});

test('#2139 accepts only known diagnostic reasons and bounded context', () => {
  assert.equal(readPlanGeometryDiagnostic({ code: 'invalid_config' }), undefined);
  const source = { reason: 'fit', type: 'opening', origin: 'source_file', id: 'window', host: 'wall',
    space: 'one', room: 'x'.repeat(257), raw: '/private/source.json' };
  const detail = readPlanGeometryDiagnostic({ geometry_object: source });
  assert.equal(detail.room, undefined);
  assert.equal(detail.host, 'wall');
  assert.equal(detail.origin, 'source_file');
  assert.equal('raw' in detail, false);
  assert.equal(readPlanGeometryDiagnostic({ geometry_object: { ...source, type: 'device' } }), undefined);
});
