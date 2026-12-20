/** #996: real editor deletion, Undo/Redo and room recreation; real backend promotion proof. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launch, check, finish } from './serve.mjs';
import { currentGraphFixture } from './helpers/graph-fixture.mjs';
import { projectViewPlanPair } from '../test-build/view-source-coordinates.js';

const seed = JSON.parse(readFileSync(new URL('../test/fixtures/996-room-opening-host.json', import.meta.url), 'utf8'));
const localPython = fileURLToPath(new URL('../.venv-ci/Scripts/python.exe', import.meta.url));
const python = process.env.PYTHON || (process.platform === 'win32'
  ? existsSync(localPython) ? localPython : 'python' : 'python3');
function proveRoomOpeningHost(payload) {
  try {
    return JSON.parse(execFileSync(python,
      [fileURLToPath(new URL('./helpers/partition-host-oracle.py', import.meta.url))], {
        input: JSON.stringify(payload), encoding: 'utf8',
      }));
  } catch (cause) {
    throw new Error(`Room-opening host Python oracle failed (${python}); set PYTHON to a working Python interpreter.`, { cause });
  }
}
// Fail before opening the browser: a missing interpreter otherwise becomes a
// caught config/set error and then an unrelated 30s settleWrites timeout (#1028).
assert.deepEqual(proveRoomOpeningHost({ config: seed, previous: seed }), { ok: true, code: null });
let { page, browser } = await launch({ width: 1400, height: 1000 });
const accepted = [];
const installOracle = () => page.exposeFunction('proveRoomOpeningHost', payload => {
  const result = proveRoomOpeningHost(payload);
  if (result.ok) accepted.push(structuredClone(payload));
  return result;
});
await installOracle();
async function settleWrites(expected) {
  await page.waitForFunction(n => window.__roomHost?.accepted >= n && window.__card._writesPending === 0
    && !window.__card._saveConfigDebounced.pending(), expected);
  await page.evaluate(() => window.__hpTest.settled());
}
async function clickPlan(x, y) {
  const point = await page.evaluate(([x, y]) => {
    const svg = window.__card.renderRoot.querySelector('.stage svg.plan-svg');
    const point = new DOMPoint(x * 1000, y * 1000).matrixTransform(svg.getScreenCTM());
    return { x: point.x, y: point.y };
  }, [x * seed.spaces[0].cell_cm, y * seed.spaces[0].cell_cm]);
  await page.mouse.click(point.x, point.y);
}
const history = kind => page.locator('[data-hp="toolbar"][data-kind="plan"] button')
  .filter({ has: page.locator(`ha-icon[icon="mdi:${kind}-variant"]`) });
try {
  for (const type of ['door', 'window']) {
    if (type === 'window') {
      await browser.close();
      ({ page, browser } = await launch({ width: 1400, height: 1000 }));
      await installOracle();
    }
    const raw = structuredClone(seed);
    raw.spaces[0].openings[0].type = type;
    if (type === 'window') for (const key of ['lock', 'flip_h', 'flip_v']) delete raw.spaces[0].openings[0][key];
    // This is a current delete/history/promotion test. First legacy migration
    // has its own tests; Undo here restores the exact accepted graph baseline.
    // Drop renderer-only symbol metadata at the simulated transport boundary.
    const config = structuredClone(projectViewPlanPair(currentGraphFixture(raw),{}).config);
    await page.evaluate(async config => {
      if (window.__roomHostBaseHass) window.__card.hass = window.__roomHostBaseHass;
      await window.__hpTest.setServerConfig(config);
      await window.__hpTest.switchSpace('floor');
      await window.__hpTest.setMode('plan');
      const card = window.__card, fallback = card.hass.callWS.bind(card.hass);
      window.__roomHostBaseHass = card.hass;
      const state = window.__roomHost = { saved: structuredClone(card._serverCfg), rev: card._cfgRev, accepted: 0, rejected: [] };
      card.hass = { ...card.hass, callWS: async message => {
        if (message.type === 'houseplan/config/get') return { config: structuredClone(state.saved), rev: state.rev, can_write: true, coordinate_api: 1 };
        if (message.type !== 'houseplan/config/set') return fallback(message);
        if (message.expected_rev !== state.rev) throw Object.assign(new Error('stale revision'), { code: 'conflict' });
        const candidate = structuredClone(message.config);
        const result = await window.proveRoomOpeningHost({ config: candidate, previous: state.saved });
        if (!result.ok) {
          state.rejected.push(result.code);
          throw Object.assign(new Error(result.code), { code: result.code });
        }
        state.saved = candidate; state.accepted++;
        return { ok: true, rev: ++state.rev, config: structuredClone(candidate) };
      } };
      await new Promise(resolve => setTimeout(resolve, 500));
    }, config);
    await page.locator('[data-editor-group="rooms"]').click();
    await page.locator('[data-group-item="delroom"]').click();
    await page.evaluate(() => window.__hpTest.settled());
    await clickPlan(0.3, 0.3);
    const deletion = page.locator('[data-hp="dialog"]').filter({ has: page.locator('ha-icon[icon="mdi:wall"]') });
    await deletion.locator('button').filter({ has: page.locator('ha-icon[icon="mdi:wall"]') }).click();
    await settleWrites(1);
    const deleted = await page.evaluate(() => window.__roomHost.saved.spaces[0]);
    assert.equal(deleted.rooms.length, 1);
    assert.equal(deleted.openings[0].host.kind, 'partition');
    for (let cycle = 0; cycle < 2; cycle++) {
      await history('undo').click(); await settleWrites(2 + cycle * 2);
      const restored = await page.evaluate(() => window.__roomHost.saved.spaces[0]);
      assert.deepEqual(restored, config.spaces[0], 'accepted Undo restores the exact physical snapshot');
      await history('redo').click(); await settleWrites(3 + cycle * 2);
      assert.deepEqual(await page.evaluate(() => window.__roomHost.saved.spaces[0]), deleted);
    }
    // #1176: completed free faces are offered by Select; Walls starts drawing.
    await page.evaluate(() => window.__hpTest.setTool('select'));
    await clickPlan(0.3, 0.3);
    const room = page.locator('[data-hp="dialog"][data-kind="room"]');
    await room.locator('#room-name').fill('Recreated');
    await room.locator('.dialog-action-commit [data-hp="dialog-confirm"]').click();
    await settleWrites(6);
    const recreated = await page.evaluate(() => ({ space: window.__roomHost.saved.spaces[0], rejected: window.__roomHost.rejected,
      rendered: !!window.__card.renderRoot.querySelector('[data-hp="opening"][data-id="opening"]') }));
    assert.equal(recreated.space.rooms.length, 2);
    assert.deepEqual(recreated.space.openings, config.spaces[0].openings);
    assert.deepEqual(recreated.space.rooms.find(r => r.id === 'neighbor'), config.spaces[0].rooms.find(r => r.id === 'neighbor'));
    assert.deepEqual(recreated.rejected, []);
    assert.equal(recreated.rendered, true);
    check(`${type}: durable Undo/Redo and recreated room retain the visible opening`, true);
  }
  check('all 12 physical transitions reached the production promotion proof',
    accepted.filter(p => p.config.spaces[0].rooms.length !== p.previous.spaces[0].rooms.length).length === 12);
} catch (error) {
  console.error('Writes', accepted.map(p => ({ before: p.previous.spaces[0].rooms.map(r => r.id),
    after: p.config.spaces[0].rooms.map(r => r.id), host: p.config.spaces[0].openings[0].host })));
  console.error(await page.evaluate(() => ({ mode: window.__card._mode, tool: window.__card._tool,
    deletion: window.__card._roomDeleteDialog, toast: window.__card._toast,
    dialogs: [...window.__card.renderRoot.querySelectorAll('[data-hp="dialog"]')].map(d => d.outerHTML.slice(0, 1000)) })));
  throw error;
} finally {
  await browser.close();
}
await finish();
