import assert from 'node:assert/strict';
import test from 'node:test';
import { bindEditorState } from '../test-build/editors/state/bind.js';

class StubState { _stubSel = null; _stubPath = []; }

function element() {
  class Card {
    updates = [];
    requestUpdate(name, before) { this.updates.push([name, before]); }
  }
  bindEditorState(Card, StubState, ['_stubSel']);
  return Card;
}

test('an editor field is readable and writable on the card under its own name', () => {
  const card = new (element())();
  assert.equal(card._stubSel, null);
  card._stubSel = 'lamp';
  assert.equal(card._stubSel, 'lamp');
  assert.equal('_stubPath' in card, true);
});

test('only a reactive field redraws the card, with the previous value', () => {
  const card = new (element())();
  card._stubPath = [[1, 2]];
  assert.deepEqual(card.updates, []);
  card._stubSel = 'lamp';
  card._stubSel = null;
  assert.deepEqual(card.updates, [['_stubSel', null], ['_stubSel', 'lamp']]);
});

test('two cards on one page never share editor state', () => {
  const Card = element();
  const [a, b] = [new Card(), new Card()];
  a._stubPath.push([1, 2]);
  a._stubSel = 'lamp';
  assert.deepEqual(b._stubPath, []);
  assert.equal(b._stubSel, null);
});
