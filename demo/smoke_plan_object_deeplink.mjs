import assert from 'node:assert/strict';
import { launch, reportPageErrors } from './serve.mjs';
import { currentGraphFixture } from '../test/helpers/graph-fixture.mjs';
import { currentCoordinateFixture } from './golden/coordinate-fixture.mjs';

const { page, browser } = await launch({ width: 850, height: 760 }, 1, [], { reducedMotion: 'reduce' });
page.setDefaultTimeout(7500);
try {
  const floors = ['down', 'up'].map(id => ({
    id, title: id, cell_cm: 5, view_box: [0, 0, 1, .8], rooms: [], wall_segments: [],
    partitions: [{ id: 'shared', a: [.1, .2], b: [.45, .2], cm: 15 },
      { id: 'other', a: [.1, .4], b: [.45, .4], cm: 15 }],
    openings: [],
  }));
  const { config } = await currentCoordinateFixture({
    config: { model_version: 10, spaces: floors, markers: [], settings: { filter_seeded: true, known_devices: [], new_device_ids: [] } }, layout: {},
  });
  const card = page.locator('houseplan-card');
  await page.addStyleTag({ content: '#host { height: 720px; }' });
  const writes = [];
  await page.exposeFunction('countGeometryWrites', msg => { writes.push(msg); });
  await page.evaluate(async config => {
    const { __card: card, __hpTest: test } = window;
    card.panelHost = true;
    await test.setServerConfig(config);
    await test.switchSpace('down');
    await test.setMode('plan');
    await test.setTool('select');
    const ws = card.hass.callWS;
    card.hass.callWS = async msg => {
      if (/\/(set|patch|apply)$/.test(msg.type)) window.countGeometryWrites(msg.type);
      return ws(msg);
    };
  }, currentGraphFixture(config));
  await card.locator('[data-action="plan-object-search"]').click();
  const search = card.locator('hp-dialog[data-kind="plan-object-search"]');
  await search.locator('input').fill('shared');
  await search.locator('input').press('Enter');
  assert.equal(await search.locator('li button').count(), 2);
  await search.locator('li button').filter({ hasText: 'up' }).click();
  await page.waitForFunction(() => window.__card._space === 'up' && location.hash.includes('object=shared'));
  const id = card.locator('#hp-plan-object-id');
  await id.waitFor();
  assert.equal(await id.inputValue(), 'shared');

  const hash = value => page.evaluate(object => { location.hash = 'space=up&type=partition&object=' + object; }, value);
  const thickness = card.locator('[data-property="cm"] input');
  await thickness.fill('20');
  await hash('other');
  const confirm = card.locator('hp-confirm');
  await confirm.locator('.btn[data-hp="dialog-cancel"]').click();
  assert.equal(await id.inputValue(), 'shared');
  assert.equal(await thickness.inputValue(), '20');
  assert.match(page.url(), /object=shared/);
  await hash('other');
  await confirm.locator('[data-hp="dialog-confirm"]').click();
  await page.waitForFunction(() => location.hash.includes('object=other'));
  assert.equal(await id.inputValue(), 'other');

  const warmState = () => page.evaluate(() => {
    const current = window.__card;
    return {
      ready: current._loadOk, mode: current._mode, booting: current._booting,
      warmMode: current._warmModeRequest, busy: current._modeTransitionBusy,
      address: current._objectAcceptedHash, memo: current._warmSlot?.vp?.objectAddress,
      hash: location.hash, continuity: current._continuity.state, stage: current._stageEl?.clientHeight,
    };
  });
  const waitForStableCard = async () => {
    try {
      await page.waitForFunction(() => {
        const current = window.__card;
        return current._loadOk && current._mode === 'plan' && !current._booting
          && !current._warmModeRequest && !current._modeTransitionBusy
          && current._warmSlot?.vp?.objectAddress === location.hash;
      }, null, { timeout: 5000 });
    } catch (error) { throw new Error(JSON.stringify(await warmState()), { cause: error }); }
  };
  const camera = () => page.evaluate(() => JSON.stringify([window.__card._zoom, window.__card._view]));
  const remount = () => page.evaluate(async () => {
    const current = window.__card, parent = current.parentNode;
    const next = document.createElement('houseplan-card');
    next.panelHost = true;
    next.setConfig(current._config);
    const hass = current.hass;
    current.remove();
    window.__card = next;
    parent.append(next);
    await new Promise(resolve => setTimeout(resolve, 20));
    next.hass = hass;
  });
  await waitForStableCard();
  const centered = await camera();
  await page.evaluate(async () => {
    const current = window.__card, view = current._view;
    current._applyView(current._zoom * 1.4, view.x + view.w * .35, view.y + view.h * .55);
    current.requestUpdate();
    await window.__hpTest.settled();
  });
  const panned = await camera();
  assert.notEqual(panned, centered);
  await remount();
  await waitForStableCard();
  assert.equal(await id.inputValue(), 'other');
  assert.equal(await camera(), panned);

  await page.evaluate(() => window.__card._openSpaceDialog('edit', window.__card._space));
  const title = card.locator('hp-dialog[data-kind="space"] input[data-field$="-title"]');
  await title.fill('Unsaved floor title');
  await remount();
  await waitForStableCard();
  await title.waitFor();
  assert.equal(await title.inputValue(), 'Unsaved floor title');
  assert.equal(await camera(), panned);
  assert.match(page.url(), /object=other/);
  assert.deepEqual(writes, []);
  assert.equal(await reportPageErrors(), false);
  console.log('OK #2139 object links, draft decisions and warm camera and dialog restore');
} finally {
  await browser.close();
}
