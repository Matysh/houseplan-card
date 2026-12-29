import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { startIsoPaintScene, settleIsoPaint } from './helpers/iso-paint-scene.mjs';
import { reportPageErrors } from './serve.mjs';
import { currentGraphFixture } from '../test/helpers/graph-fixture.mjs';
import { projectGraphSpace } from '../test-build/plan-graph.js';

const capture = async (page, name) => {
  const directory = process.env.HOUSEPLAN_PAINT_FRAMES;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: join(directory, name + '.png') });
};
const visibleSurface = (page, kind) => page.evaluate(kind => {
    const card = window.__isoPaint;
    const host = card._plan3dHost;
    const bounds = host.canvas.getBoundingClientRect();
    const model = card._spaceModel();
    const pick = (x, y) => {
      const hit = host.paintPick(x, y);
      return hit && card._editorSessions.session.hit({ clientX: x, clientY: y });
    };
    for (let y = Math.ceil(bounds.y) + 35; y < bounds.bottom - 35; y += 12) {
      for (let x = Math.ceil(bounds.x) + 35; x < bounds.right - 35; x += 12) {
        const selection = pick(x, y);
        if (selection?.kind !== kind) continue;
        if (kind === 'floor' && [[-5, 0], [5, 0], [0, -5], [0, 5]].some(([dx, dy]) =>
          pick(x + dx, y + dy)?.id !== selection.id)) continue;
        if (kind === 'wall' && !card._editorSessions.session.editor.host.selectTarget(selection).sections[0]?.group?.length) continue;
        if (kind === 'object' && selection.id !== 'stair:paint-test') continue;
        return { x, y, id: selection.id };
      }
    }
    throw new Error('No visible ' + kind + ' is eligible for painting');
  }, kind);
const assetId = 'c'.repeat(64);
const assetUrl = '/api/houseplan/content/assets/_/' + assetId + '.png';
const { page, browser } = await startIsoPaintScene({
  editableFinishes: true,
  configureFixture(fixture) {
    fixture.decorAssets = [{ asset_id: assetId, name: 'Tile photo', mime: 'image/png',
      width: 120, height: 60, bytes: 42, url: assetUrl }];
  },
  initScript: () => {
    const canvas = document.createElement('canvas');
    canvas.width = 120; canvas.height = 60;
    const context = canvas.getContext('2d');
    context.fillStyle = '#327782'; context.fillRect(0, 0, canvas.width, canvas.height);
    window.__isoPaintAssetUrls = { ['/api/houseplan/content/assets/_/' + 'c'.repeat(64) + '.png']: canvas.toDataURL() };
  },
});
try {
  const panel = page.locator('houseplan-card [data-hp="paint-panel"]');
  const paint = page.locator('houseplan-card [data-mode="paint"]');
  await paint.click();
  await panel.waitFor();
  await page.waitForFunction(() => window.__isoPaint._plan3dHost?.world.paintPick);
  await settleIsoPaint(page);
  assert.equal(await page.locator('houseplan-card .dev[data-hp-3d-native]').count(), 0);
  assert.equal(await panel.locator('[data-empty]').count(), 1);
  await capture(page, 'desktop-idle');
  const position = await visibleSurface(page, 'floor');
  const canvas = page.locator('houseplan-card canvas[data-hp-plan-3d-ready]');
  const before = await canvas.boundingBox();
  await page.mouse.click(position.x, position.y);
  await panel.locator('[data-hp-material="tile"]').waitFor();
  assert.ok(await panel.locator('[data-hp-material="tile"] canvas').evaluate(canvas =>
    canvas.getContext('2d').getImageData(1, 1, 1, 1).data[3] === 255), 'the catalog renders the actual material preview');
  assert.deepEqual(await canvas.boundingBox(), before, 'selecting a room must not resize the canvas');
  await page.keyboard.press('Escape');
  await panel.locator('[data-empty]').waitFor({ timeout: 3000 });

  await page.mouse.click(position.x, position.y);
  await panel.locator('[data-hp-material="tile"]').waitFor();
  await page.evaluate(() => {
    const dialog = document.createElement('dialog');
    dialog.dataset.paintTestDialog = '';
    dialog.append(document.createElement('input'));
    window.__isoPaint.renderRoot.append(dialog);
    dialog.showModal();
  });
  await page.keyboard.press('Escape');
  await page.locator('[data-paint-test-dialog]:not([open])').waitFor({ state: 'attached' });
  await page.locator('[data-paint-test-dialog]').evaluate(dialog => dialog.remove());
  assert.equal(await panel.locator('[data-empty]').count(), 0, 'Escape belongs to the open dialog');

  await panel.locator('[data-hp-material="tile"]').click();
  assert.equal(await page.evaluate(() => window.__paintConfigWrites.length), 0);
  await page.waitForFunction(id => window.__isoPaint._plan3dHost.world.floorFinishes?.covered.has(id), position.id);
  const widthInput = panel.getByRole('spinbutton', { name: 'Width', exact: true });
  await widthInput.focus();
  await page.keyboard.press('Escape');
  await widthInput.waitFor({ state: 'detached' });
  await page.waitForFunction(id => !window.__isoPaint._plan3dHost.world.floorFinishes?.covered.has(id), position.id);
  await panel.locator('[data-hp-material="tile"]').waitFor();
  assert.equal(await page.evaluate(() => window.__isoPaint._editorSessions.session.editor.outline(false)?.pulse), false);
  await page.keyboard.press('Escape');
  await panel.locator('[data-empty]').waitFor();
  assert.equal(await page.evaluate(() => window.__paintConfigWrites.length), 0);
  await page.mouse.click(position.x, position.y);
  await panel.locator('[data-hp-material="image"]').click();
  await panel.getByRole('button', { name: 'Tile photo' }).click();
  const choose = async (field, label) => {
    const control = panel.locator('hp-settings-select:has(select[name="' + field + '"])');
    await control.locator('button').click();
    await control.getByRole('option', { name: label, exact: true }).click();
  };
  const enterNumber = async (label, value) => {
    const control = panel.getByRole('spinbutton', { name: label, exact: true });
    await control.fill(String(value));
    await control.press('Tab');
  };
  assert.equal(await panel.getByRole('spinbutton', { name: 'Joint width', exact: true }).inputValue(), '0');
  await panel.getByRole('checkbox', { name: 'Keep proportions' }).check();
  await enterNumber('Width', 90);
  assert.equal(await panel.getByRole('spinbutton', { name: 'Height', exact: true }).inputValue(), '45');
  await choose('paint-layout', 'Staggered');
  await enterNumber('Joint width', 5);
  await choose('paint-fit', 'Fit');
  assert.equal(await panel.locator('hp-color-opacity').evaluateAll(fields =>
    fields.some(field => field.label === 'Margin color')), true);
  await panel.locator('hp-color-opacity').first().evaluate(field => field.dispatchEvent(
    new CustomEvent('hp-color-opacity-change', { bubbles: true, composed: true, detail: { color: '#347788' } })));
  const image = await page.evaluate(() => window.__isoPaint._editorSessions.session.editor.edits()[0]?.after);
  assert.equal(image.image.fit, 'contain');
  assert.equal(image.color, '#347788');
  assert.equal(image.layout, 'half');
  assert.equal(image.joint.mm, 5);
  assert.deepEqual(image.cell_cm, [90, 45]);
  for (const [material, expectedHeight] of [['tile', 30], ['brick', 6.5]]) {
    await panel.locator('[data-hp-material="' + material + '"]').click();
    assert.equal(await panel.getByRole('checkbox', { name: 'Keep proportions' }).count(), 0);
    await enterNumber('Width', 72);
    assert.deepEqual(await page.evaluate(() => window.__isoPaint._editorSessions.session.editor.edits()[0]?.after.cell_cm),
      [72, expectedHeight], 'an image proportion lock must not apply to ' + material);
  }
  await panel.getByRole('button', { name: 'Cancel', exact: true }).click();
  await panel.locator('[data-empty]').waitFor();
  assert.equal(await page.evaluate(() => window.__paintConfigWrites.length), 0);
  await page.mouse.click(position.x, position.y);
  await panel.locator('[data-hp-material="wood"]').click();
  await settleIsoPaint(page);
  await capture(page, 'desktop-floor');
  await panel.getByRole('button', { name: 'Save', exact: true }).click();
  const saved = await page.waitForFunction(id => window.__isoPaint._serverCfg.spaces.some(
    space => space.rooms.some(room => room.id === id && room.finish?.floor?.material === 'wood')), position.id);
  assert.equal(await saved.jsonValue(), true);
  const written = await page.evaluate(() => window.__paintConfigWrites);
  assert.equal(written.length, 1);
  assert.equal(written[0].surface_finish_api, 1);
  assert.equal(written[0].expected_rev, 1);
  await panel.locator('[data-empty]').waitFor();
  await page.waitForFunction(() => window.__isoPaint._editorSessions.acceptsInput && window.__isoPaint._plan3dHost?.world.paintPick);
  await settleIsoPaint(page);
  const stale = await visibleSurface(page, 'floor');
  await page.mouse.click(stale.x, stale.y);
  await panel.locator('[data-hp-material="stone"]').click();
  await page.evaluate(() => { window.__paintConfigConflict = true; });
  await panel.getByRole('button', { name: 'Save', exact: true }).click();
  await panel.getByRole('alert').getByText('The plan changed in another session.').waitFor();
  assert.equal(await panel.getByRole('button', { name: 'Save', exact: true }).isDisabled(), true);
  await panel.getByRole('button', { name: 'Discard draft and reload plan', exact: true }).click();
  await panel.locator('[data-empty]').waitFor();
  await panel.getByRole('button', { name: 'Close editor' }).click();
  await panel.waitFor({ state: 'detached' });
  await page.waitForFunction(id => {
    const card = window.__isoPaint;
    return !card._editorSessions.session && card._plan3dHost?.world.floorFinishes?.covered.has(id)
      && card._spaceModel().rooms.find(room => room.id === id)?.finish?.floor?.material === 'wood';
  }, position.id);
  assert.deepEqual(await page.evaluate(() => window.__isoPaintWrites), []);
  if (await reportPageErrors()) throw new Error('Uncaught browser exception during paint editor scenario');
  console.log('OK: 3D paint, scene and field Escape, dialog focus, image-only ratio, image layout/joints/margins, one revision-bound save');
} finally { await browser.close(); }

const mobile = await startIsoPaintScene({
  width: 420, height: 900, editableFinishes: true, isMobile: true, hasTouch: true, startFlat: true,
  async beforeFixture(page) {
    await page.evaluate(() => {
      const viewport = document.createElement('meta');
      viewport.name = 'viewport';
      viewport.content = 'width=device-width, initial-scale=1';
      document.head.append(viewport);
      Object.assign(document.getElementById('host').style, {
        width: '100%', maxWidth: '100%', boxSizing: 'border-box',
      });
      document.documentElement.style.overflowX = 'hidden';
    });
    await page.waitForFunction(() => window.innerWidth === 420 && window.visualViewport.scale === 1);
  },
});
try {
  const header = mobile.page.locator('houseplan-card .head');
  const paint = header.locator('[data-mode="paint"]');
  if (await paint.isVisible()) await paint.tap();
  else {
    await header.locator('[data-hp="header-actions-trigger"]').tap();
    await mobile.page.getByRole('menuitem', { name: 'Paint', exact: true }).tap();
  }
  const panel = mobile.page.locator('houseplan-card [data-hp="paint-panel"][data-compact]');
  await panel.waitFor();
  const canvas = mobile.page.locator('houseplan-card canvas[data-hp-plan-3d-ready]');
  await canvas.waitFor();
  await mobile.page.waitForFunction(() => window.__isoPaint._editorSessions.acceptsInput && window.__isoPaint._plan3dHost?.world.paintPick);
  await settleIsoPaint(mobile.page);
  const planBox = await canvas.boundingBox(), panelBox = await panel.boundingBox();
  assert.ok(planBox.y + planBox.height <= panelBox.y + 2, 'compact inspector uses a separate area below the plan');
  await capture(mobile.page, 'mobile-idle');
  const position = await visibleSurface(mobile.page, 'floor');
  await mobile.page.touchscreen.tap(position.x, position.y);
  await panel.locator('[data-hp-material="tile"]').waitFor();
  const selected = await mobile.page.evaluate(() => window.__isoPaint._editorSessions.session.editor.target?.selection);
  assert.deepEqual(selected, { kind: 'floor', id: position.id });
  await panel.locator('[data-hp-material="tile"]').tap();
  await panel.getByRole('button', { name: 'Save', exact: true }).tap();
  await mobile.page.waitForFunction(id => window.__isoPaint._serverCfg.spaces.some(
    space => space.rooms.some(room => room.id === id && room.finish?.floor?.material === 'tile')), position.id, { timeout: 8000 })
    .catch(async error => {
      const diagnosis = await mobile.page.evaluate(() => ({ rev: window.__isoPaint._cfgRev,
        changes: window.__isoPaint._editorSessions.session?.editor.edits(), writes: window.__paintConfigWrites.length,
        failure: window.__isoPaint._editorSessions.session?.editor.error || window.__isoPaint._plan3dFailure }));
      throw new Error('Mobile paint save did not settle: ' + JSON.stringify(diagnosis), { cause: error });
    });
  await panel.locator('[data-empty]').waitFor();
  await panel.getByRole('button', { name: 'Close editor' }).tap();
  await mobile.page.waitForFunction(() => window.__isoPaint._renderProjection === 'flat' && !window.__isoPaint._editorSessions.session);
  assert.equal(await mobile.page.evaluate(() => window.__paintConfigWrites.length), 1);
  if (await reportPageErrors()) throw new Error('Uncaught browser exception during mobile paint editor scenario');
  console.log('OK: mobile Paint entered from flat View, painted a floor by touch and returned to flat with no extra writes');
} finally { await mobile.browser.close(); }

const grouped = await startIsoPaintScene({
  editableFinishes: true,
  configureFixture(fixture) {
    fixture.config = currentGraphFixture(fixture.config);
    const space = fixture.config.spaces[0];
    const edges = space.plan_graph.edges.map((edge, index) => {
      if (edge.cm <= 0) return edge;
      const color = '#' + (0x553320 + 9130 * index).toString(16).padStart(6, '0');
      const finish = { material: 'paint', color };
      return { ...edge, props: { ...edge.props, finish: { left: finish, right: finish } } };
    });
    fixture.config.spaces[0] = projectGraphSpace(space, { ...space.plan_graph, edges }).space;
    fixture.config.spaces[0].stairs = [{ id: 'paint-test', kind: 'straight',
      x: .145, y: .157, length: .115, width: .075, height_cm: 250, angle: 90, railing: 'left', direction: 'forward' }];
  },
});
try {
  const page = grouped.page;
  const panel = page.locator('houseplan-card [data-hp="paint-panel"]');
  await page.locator('houseplan-card [data-mode="paint"]').click();
  await panel.waitFor();
  await page.waitForFunction(() => window.__isoPaint._plan3dHost?.world.paintPick);
  await settleIsoPaint(page);
  const position = await visibleSurface(page, 'wall');
  await page.mouse.click(position.x, position.y);
  const checkbox = panel.getByRole('checkbox');
  const save = panel.getByRole('button', { name: 'Save', exact: true });
  assert.equal(await save.isDisabled(), true);
  await checkbox.check();
  const applied = await page.evaluate(() => window.__isoPaint._editorSessions.session.editor.edits());
  assert.ok(applied.length > 1, 'a saved material is copied to the other walls without a new edit');
  assert.equal(new Set(applied.map(change => change.after.color)).size, 1);
  assert.equal(await save.isDisabled(), false);
  await checkbox.uncheck();
  assert.equal(await save.isDisabled(), true);
  await checkbox.check();
  await save.click();
  await panel.locator('[data-empty]').waitFor();
  const persisted = await page.evaluate(() => window.__paintConfigWrites);
  assert.equal(persisted.length, 1);
  for (const { address, after } of applied) {
    const edge = persisted[0].config.spaces[0].plan_graph.edges.find(edge => edge.id === address.edge.id);
    assert.deepEqual(edge.props.finish[address.face], after);
  }

  await settleIsoPaint(page);
  const stair = await visibleSurface(page, 'object');
  await page.mouse.click(stair.x, stair.y);
  const sections = panel.locator('button[aria-expanded]');
  await sections.nth(2).waitFor();
  await sections.nth(1).hover();
  const hover = await page.evaluate(() => window.__isoPaint._editorSessions.session.editor.outline(false)?.object);
  assert.deepEqual(hover, { id: 'stair:paint-test', part: 'stair.riser' });
  await sections.nth(2).focus();
  await sections.nth(2).press('Enter');
  const highlighted = await page.evaluate(() => {
    const card = window.__isoPaint, input = card._plan3dPresentation.world, world = card._plan3dHost.world;
    const target = card._editorSessions.session.editor.outline(false);
    const meshes = world.paintOutlineTargets(target, input.paintSources, input.rooms, input.renderWallHeight).objects;
    return { selected: target.object, parts: meshes.map(mesh => mesh.userData.plan3dPick.part) };
  });
  assert.deepEqual(highlighted.selected, { id: 'stair:paint-test', part: 'stair.frame' });
  assert.ok(highlighted.parts.length && highlighted.parts.every(part => part === 'stair.frame'));
  const furniture = await page.evaluate(() => {
    const card = window.__isoPaint, input = card._plan3dPresentation.world, world = card._plan3dHost.world;
    const id = 'iso-perf-furniture-0';
    const meshesFor = part => world.paintOutlineTargets({ addresses: [], object: { id, part } },
      input.paintSources, input.rooms, input.renderWallHeight).objects.map(mesh => mesh.uuid);
    return { full: meshesFor(), part: meshesFor('furn.body') };
  });
  assert.ok(furniture.full.length > 0, 'the fixture has visible fallback geometry for the sofa');
  assert.deepEqual(furniture.part, furniture.full, 'selecting a part keeps the fallback furniture outlined');
  if (await reportPageErrors()) throw new Error('Uncaught browser exception during group and detail scenario');
  console.log('OK: saved wall finish group; one write; stair parts highlighted; fallback furniture outlined');
} finally { await grouped.browser.close(); }
