import assert from 'node:assert/strict';
import test from 'node:test';
import { CardViewportPreference } from '../test-build/card-viewport-preference.js';

const one = ['installation-a:user-a', '/dashboard/view', 'view:slot-a'];
const camera = { zoom: 1.34, center:[245,321], showFar:false };
const pose = { position:[1,5,7], focus:[10,0,13], yaw:-.6, elevation:.8,
  lens:[1,0,0,0,0,2,0,0,.1,.2,-1,-1,0,0,-.2,0], aspect:1.55, minimum:1 };
const record = new Map();
const access = () => ({
  getItem:key=>record.get(key) ?? null,
  setItem:(key,value)=>record.set(key,value),
});

test('a fresh instance recovers an exact camera only for the same installation, user, slot, floor and projection', () => {
  const writer = new CardViewportPreference(access);
  writer.configure(one);
  writer.set('ground','flat',camera);
  writer.set('ground','iso',{ ...camera,pose });
  const cold = new CardViewportPreference(access);
  cold.configure(one);
  assert.deepEqual(cold.get('ground','flat'),camera);
  assert.deepEqual(cold.get('ground','iso'),{ ...camera,pose });
  assert.equal(cold.get('upstairs','flat'),null);
  for (const address of [
    ['installation-a:user-b',one[1],one[2]],
    ['installation-b:user-a',one[1],one[2]],
    [one[0],'/dashboard/other',one[2]],
    [one[0],one[1],'view:slot-b'],
  ]) {
    cold.configure(address);
    assert.equal(cold.get('ground','flat'),null);
  }
});

test('#2141 saved free camera retains the chosen wall tilt after auto-levelling', () => {
  const saved = { ...camera, pose: { ...pose, wallCutElevation: 1.1 } };
  const writer = new CardViewportPreference(access);
  writer.configure(one);
  writer.set('zoomed','iso',saved);
  const cold = new CardViewportPreference(access);
  cold.configure(one);
  assert.deepEqual(cold.get('zoomed','iso'), saved);
});

test('invalid saved numbers cannot create a camera; unowned previews do not write', () => {
  const values = new Map();
  const open = () => new CardViewportPreference(() => ({
    getItem:key=>values.get(key) ?? null,
    setItem:(key,value)=>values.set(key,value),
  }));
  const card = open();
  card.set('ground','flat',camera);
  assert.equal(values.size,0);
  card.configure(one);
  card.set('ground','flat',camera);
  const key = [...values.keys()][0];
  for (const value of [
    '{invalid', JSON.stringify({...camera,zoom:-1}), JSON.stringify({...camera,center:[0,null]}),
    JSON.stringify({...camera,pose:{...pose,lens:[0,1]}}),
    JSON.stringify({...camera,pose:{...pose,wallCutElevation:4}}),
  ]) {
    values.set(key,value);
    const cold = open();
    cold.configure(one);
    assert.equal(cold.get('ground','flat'),null);
  }
});

test('storage unavailable does not interrupt viewport controls', () => {
  const denied = new CardViewportPreference(() => { throw new Error('storage not permitted'); });
  denied.configure(one);
  assert.equal(denied.get('ground','flat'),null);
  denied.set('ground','flat',camera);
  assert.deepEqual(denied.get('ground','flat'),camera);
  denied.configure(null);
  assert.equal(denied.get('ground','flat'),null);
});
