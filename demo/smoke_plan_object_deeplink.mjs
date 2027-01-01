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
  const poly = [[.05, .05], [.8, .05], [.8, .7], [.05, .7]];
  const walls = poly.map((a, index) => ({ id: 'outside-' + index, a, b: poly[(index + 1) % poly.length], cm: 15 }));
  Object.assign(floors[1], {
    rooms: [{ id: 'bedroom', name: 'Bedroom', area: null, poly, wall_ids: walls.map(wall => wall.id) }],
    wall_segments: walls,
    openings: [{ id: 'saved-window', type: 'window', x: .425, y: .05, length: .08, angle: 0,
      host: { kind: 'wall', id: walls[0].id, t: .5 } }],
  });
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
  assert.equal(await id.getAttribute('readonly'), '');
  const copy = card.locator('[data-action="plan-object-copy-link"]');
  assert.ok(await copy.getAttribute('aria-label'));
  assert.ok(await copy.getAttribute('data-hp-tooltip'));
  assert.equal(await copy.locator('svg').count(), 1);
  const copyBox = await copy.boundingBox(), idBox = await id.boundingBox();
  assert.ok(Math.abs(copyBox.width - copyBox.height) < 1);
  assert.ok(Math.abs(copyBox.y + copyBox.height / 2 - idBox.y - idBox.height / 2) < 1);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true, value: { writeText: async url => { window.__copiedPlanObjectLink = url; } },
    });
  });
  await copy.click();
  const url = await page.evaluate(() => window.__copiedPlanObjectLink);
  assert.equal(new URL(url).pathname, new URL(page.url()).pathname);
  assert.equal(new URL(url).hash, '#space=up&type=partition&object=shared');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true, value: { writeText: async () => { throw new DOMException('Denied', 'NotAllowedError'); } },
    });
  });
  await copy.click();
  const fallback = card.locator('[data-field="plan-object-link"]');
  await fallback.waitFor();
  assert.equal(await fallback.inputValue(), url);
  await fallback.focus();
  assert.deepEqual(await fallback.evaluate(input => [input.selectionStart, input.selectionEnd]), [0, url.length]);
  await page.evaluate(() => { delete navigator.clipboard; });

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
  const remount = (delay = null) => page.evaluate(async delay => {
    const current = window.__card, parent = current.parentNode;
    const next = document.createElement('houseplan-card');
    next.panelHost = true;
    next.setConfig(current._config);
    if (delay === 'editor') {
      const pending = new Promise(resolve => { window.releaseObjectEditor = resolve; });
      const install = next._ensureEditorRuntime.bind(next);
      next._ensureEditorRuntime = async (...args) => {
        await pending; // Delay the real lazy-runtime boundary without replacing it.
        return install(...args);
      };
    }
    if (delay === 'floor') {
      let ready = false;
      const prepare = next._ensureFloorPreparation.bind(next);
      next._ensureFloorPreparation = (...args) => ready && prepare(...args);
      window.releaseObjectFloor = () => {
        ready = true;
        next._retryFloorPreparation();
        next.requestUpdate();
      };
    }
    const hass = current.hass;
    current.remove();
    window.__card = next;
    parent.append(next);
    await new Promise(resolve => setTimeout(resolve, 20));
    next.hass = hass;
  }, delay);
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

  const coldOpen = async (target, constraints = {}) => {
    await page.evaluate(({ target, constraints }) => {
      const current = window.__card, parent = current.parentNode;
      const config = { ...current._config, default_floor: 'down', kiosk: !!constraints.kiosk };
      current.remove();
      customElements.get('houseplan-card')._warmBootReset();
      localStorage.removeItem('houseplan_card_nav_v1');
      history.replaceState(history.state, '', '#' + new URLSearchParams(target));
      const next = document.createElement('houseplan-card');
      next.panelHost = true;
      next.setConfig(config);
      const hass = window.__mkHass(), ws = hass.callWS;
      hass.user = { ...hass.user, is_admin: !constraints.readOnly };
      hass.callWS = async msg => {
        if (/\/(set|patch|apply)$/.test(msg.type)) window.countGeometryWrites(msg.type);
        const result = await ws(msg);
        return constraints.readOnly && msg.type === 'houseplan/config/get' ? { ...result, can_write: false } : result;
      };
      next.hass = hass;
      window.__card = next;
      parent.append(next);
    }, { target, constraints });
    await page.waitForFunction(() => window.__card._loadOk && window.__card._objectInitialHashRead);
  };

  const up = { space: 'up' };
  const selection = () => page.evaluate(() => {
    const current = window.__card;
    return [current._space, current._mode,
      current._editorRuntime?.properties.identity?.kind, current._editorRuntime?.properties.identity?.objectId];
  });
  for (const [type, kind, object] of [['wall', 'contour', walls[0].id], ['opening', 'opening', 'saved-window']]) {
    await coldOpen({ ...up, type, object });
    await id.waitFor();
    assert.equal(await id.inputValue(), object);
    assert.deepEqual(await selection(), ['up', 'plan', kind, object]);
  }

  await waitForStableCard();
  await remount('editor');
  await page.waitForFunction(() => {
    const current = window.__card;
    return current._loadOk && current._space === 'up' && current._warmModeRequest
      && !current._objectInitialHashRead;
  });
  await page.evaluate(() => window.__hpTest.switchSpace('down'));
  await page.evaluate(async () => {
    window.releaseObjectEditor();
    await window.__hpTest.settled();
  });
  assert.equal(new URL(page.url()).hash, '#space=down');
  assert.deepEqual((await selection()).slice(0, 2), ['down', 'view']);

  await coldOpen({ ...up, type: 'opening', object: 'saved-window' });
  await id.waitFor();
  await waitForStableCard();
  await remount('floor');
  await page.waitForFunction(() => {
    const current = window.__card;
    return current._loadOk && current._space === 'up' && current._floorPendingMode?.warm
      && !current._objectInitialHashRead;
  });
  await card.locator('[data-hp="mode-tab"][data-mode="devices"]').click();
  await page.evaluate(() => window.releaseObjectFloor());
  await page.waitForFunction(() => ['plan', 'devices'].includes(window.__card._mode)
    && !window.__card._floorPendingMode);
  assert.equal((await selection())[1], 'devices');
  assert.equal(new URL(page.url()).hash, '#space=up');
  assert.deepEqual((await selection()).slice(0, 2), ['up', 'devices']);

  await coldOpen({ ...up, type: 'opening', object: 'removed-window' });
  await card.getByText('Object not found.', { exact: true }).waitFor();
  assert.equal(new URL(page.url()).hash, '#space=up');
  assert.equal(await id.count(), 0);

  for (const constraints of [{ readOnly: true }, { kiosk: true }]) {
    await coldOpen({ ...up, type: 'wall', object: walls[0].id }, constraints);
    await card.getByText('This plan cannot be opened in the editor.', { exact: true }).waitFor();
    assert.deepEqual((await selection()).slice(0, 2), ['down', 'view']);
    assert.equal(await id.count(), 0);
  }

  await coldOpen({ ...up, type: 'wall', object: walls[0].id });
  await id.waitFor();
  await page.evaluate(async ({ host }) => {
    const current = window.__card, ws = current.hass.callWS;
    const diagnostic = { reason: 'fit', type: 'opening', id: 'saved-window', space: 'up', host };
    current.hass.callWS = async msg => {
      if (msg.type === 'houseplan/export/create') {
        throw { code: 'invalid_config', geometry_object: { ...diagnostic, origin: 'plan' } };
      }
      return ws(msg);
    };
    current.hass.fetchWithAuth = async path => {
      if (path.startsWith('/api/houseplan/import/preview')) {
        return Response.json({ error: 'invalid_config',
          geometry_object: { ...diagnostic, origin: 'source_file' } }, { status: 400 });
      }
      throw new Error('Unexpected HTTP operation: ' + path);
    };
    current._openBackupExport();
    await current.updateComplete;
  }, { host: walls[0].id });
  const exportDialog = card.locator('hp-dialog[data-kind="backup"]');
  await exportDialog.locator('[data-hp="dialog-confirm"]').click();
  const report = card.locator('[data-kind="geometry-object-error"]');
  await report.getByText('saved-window', { exact: true }).waitFor();
  await report.locator('[data-action="plan-object-show"]').click();
  await exportDialog.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => window.__card._editorRuntime.properties.identity?.objectId === 'saved-window');
  assert.deepEqual(await selection(), ['up', 'plan', 'opening', 'saved-window']);

  await page.evaluate(() => window.__card._editorRuntime._importBackupFile(
    new File(['{}'], 'bad-source.json', { type: 'application/json' }),
  ));
  await report.getByText('Source file', { exact: true }).waitFor();
  assert.equal(await report.getByText('saved-window', { exact: true }).count(), 1);
  assert.equal(await report.locator('[data-action="plan-object-show"]').count(), 0);
  assert.deepEqual(writes, []);
  assert.equal(await reportPageErrors(), false);
  console.log('OK #2139 saved object links, permissions, diagnostics, draft and warm restoration');
} finally {
  await browser.close();
}
