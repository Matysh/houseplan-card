import assert from 'node:assert/strict';
import test from 'node:test';
import { beginPlan3dStartup } from '../test-build/plan-3d-startup-guard.js';

function documentWindow(session = new Map(), sessionUnavailable = false) {
  const local = new Map();
  const storage = values => ({
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  });
  const win = new EventTarget();
  Object.defineProperty(win, 'sessionStorage', {
    get() {
      if (sessionUnavailable) throw new DOMException('Unavailable');
      return storage(session);
    },
  });
  return Object.assign(win, { localStorage: storage(local) });
}

test('an unfinished GPU startup survives an interrupted page and requires explicit retry', () => {
  const session = new Map();
  const original = documentWindow(session);
  beginPlan3dStartup(original, 'build-a', 'floor', false);
  const reopened = documentWindow(session);
  assert.equal(beginPlan3dStartup(reopened, 'build-a', 'floor', false), 'interrupted');
  assert.equal(beginPlan3dStartup(reopened, 'build-a', 'floor', false), 'interrupted');
  beginPlan3dStartup(reopened, 'build-a', 'floor', true).finish();
  assert.equal(session.size, 0);
});

test('one frame leaves another simultaneous startup armed; orderly navigation clears its lease', () => {
  const session = new Map();
  const current = documentWindow(session);
  const first = beginPlan3dStartup(current, 'build-a', 'floor', false);
  beginPlan3dStartup(current, 'build-a', 'floor', false);
  first.finish();
  assert.equal(session.size, 1);
  current.dispatchEvent(new Event('pagehide'));
  assert.equal(session.size, 0);
});

test('a different build ignores the interrupted version and other browser tabs keep their own state', () => {
  const session = new Map();
  beginPlan3dStartup(documentWindow(session), 'build-a', 'floor', false);
  beginPlan3dStartup(documentWindow(session), 'build-b', 'floor', false).finish();
  assert.equal(session.size, 0);
  beginPlan3dStartup(documentWindow(), 'build-a', 'floor', false);
  beginPlan3dStartup(documentWindow(), 'build-a', 'floor', false).finish();
  beginPlan3dStartup(documentWindow(new Map(), true), 'build-a', 'floor', false).finish();
});
