import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { startIsoPaintScene, settleIsoPaint } from './helpers/iso-paint-scene.mjs';
import { reportPageErrors } from './serve.mjs';
import { currentGraphFixture } from '../test/helpers/graph-fixture.mjs';
import { projectGraphSpace } from '../test-build/plan-graph.js';
import { defaultFinish, FINISH_MATERIALS } from '../test-build/finishes/catalog.js';

const capture = async (page, name) => {
  const directory = process.env.HOUSEPLAN_PAINT_FRAMES;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: join(directory, name + '.png') });
};
const visibleSurface = (page, kind, ids) => page.evaluate(({ kind, ids }) => {
    const card = window.__isoPaint;
    const host = card._plan3dHost;
    const bounds = host.canvas.getBoundingClientRect();
    const model = card._spaceModel();
    const pick = (x, y) => {
      const hit = host.paintPick(x, y);
      return hit && card._editorSessions.session.hit({ clientX: x, clientY: y });
    };
    const step = kind === 'opening' ? 8 : 12;
    for (let y = Math.ceil(bounds.y) + 35; y < bounds.bottom - 35; y += step) {
      for (let x = Math.ceil(bounds.x) + 35; x < bounds.right - 35; x += step) {
        const selection = pick(x, y);
        if (selection?.kind !== kind || (ids && !ids.includes(selection.id))) continue;
        if (kind === 'floor' && [[-5, 0], [5, 0], [0, -5], [0, 5]].some(([dx, dy]) =>
          pick(x + dx, y + dy)?.id !== selection.id)) continue;
        if (kind === 'wall' && !card._editorSessions.session.editor.host.selectTarget(selection).sections[0]?.group?.length) continue;
        if (kind === 'object' && selection.id !== 'stair:paint-test') continue;
        return { x, y, id: selection.id };
      }
    }
    throw new Error('No visible ' + kind + ' is eligible for painting');
  }, { kind, ids });
async function saveAcrossPaintedFrames(page, popup, nextOpening) {
  await settleIsoPaint(page);
  await page.evaluate(closing => {
    const card = window.__isoPaint;
    const host = card._plan3dHost;
    const viewport = host.viewport;
    const ensure = card._ensureFloorPreparation.bind(card);
    const revision = card._cfgRev;
    const frames = [];
    let held = false, release = false;
    // Force the usual same-floor preparation gap to span several browser frames.
    card._ensureFloorPreparation = () => {
      if (card._cfgRev <= revision) return ensure();
      if (!held) {
        held = true;
        let remainingFrames = 5;
        const wait = () => {
          if (--remainingFrames) requestAnimationFrame(wait);
          else { release = true; card.requestUpdate(); }
        };
        requestAnimationFrame(wait);
      }
      return release && ensure();
    };
    const cameraState = (current = card._plan3dHost?.viewport.painted?.camera) => {
      if (!current) return;
      const lens = [...current.projectionMatrix.elements];
      // The inspector closes into a wider viewport. Measure focal scale in
      // output pixels while keeping the view transform and lens centre exact.
      if (closing) {
        const { width, height } = card._plan3dHost.canvas;
        lens[0] *= width;
        lens[5] *= height;
      }
      return [...lens, ...current.matrixWorldInverse.elements];
    };
    const baseline = cameraState();
    const painted = [];
    let lastPaint = baseline;
    const onPaint = viewport.onPaint;
    viewport.onPaint = frame => {
      lastPaint = cameraState(frame.camera);
      painted.push(lastPaint);
      onPaint(frame);
    };
    let live = true;
    const sample = () => {
      if (!live) return;
      const retainedHost = card._plan3dHost === host && host.canvas.isConnected;
      // ResizeObserver invalidates the pick frame before its next copy.
      // Until then the connected canvas still presents its last paint.
      frames.push({ holding: card._floorHolding, editor: !!card._editorSessions.session,
        retainedHost, camera: cameraState() ?? (retainedHost ? lastPaint : undefined) });
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    window.__finishPaintCamera = () => {
      live = false;
      card._ensureFloorPreparation = ensure;
      viewport.onPaint = onPaint;
      return { baseline, frames, painted, final: cameraState() };
    };
  }, !nextOpening);
  await popup.getByRole('button', { name: 'Save', exact: true }).click();
  await popup.waitFor({ state: 'detached' });
  await page.waitForFunction(id => {
    const session = window.__isoPaint._editorSessions.session;
    return id ? session?.editor.target?.selection.id === id : !session;
  }, nextOpening);
  await page.waitForFunction(() => !window.__isoPaint._floorHolding);
  await settleIsoPaint(page);
  const { baseline, frames, painted, final } = await page.evaluate(() => window.__finishPaintCamera());
  const retained = frames.filter(frame => frame.holding).length;
  assert.ok(retained >= 2, 'observed multiple retained frames during the save');
  assert.ok(frames.every(frame => !frame.holding || frame.retainedHost), 'the prepared floor keeps its visible WebGL host');
  if (!nextOpening) assert.ok(frames.some(frame => frame.holding && !frame.editor),
    'the same floor was still being prepared after Paint closed');
  for (const [index, camera] of [...frames.map(frame => frame.camera), ...painted, final].entries()) {
    assert.ok(camera?.every((value, i) => Math.abs(value - baseline[i]) < 1e-5), 'paint save changed camera at frame ' + index);
  }
  console.log(`OK: camera stable ${nextOpening ? 'between surfaces' : 'on Paint exit'} across ${frames.length} display ticks and ${painted.length} paints, ${retained} retained ticks`);
}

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
  const choose = async (field, label) => {
    const control = panel.locator('hp-settings-select:has(select[name="' + field + '"])');
    await control.locator('button').click();
    await control.getByRole('option', { name: label, exact: true }).click();
  };
  const assetReplies = [];
  page.on('response', response => {
    if (new URL(response.url()).pathname.includes('/houseplan-assets/finish-')) assetReplies.push(response);
  });
  const leadingSpace = () => panel.locator('.hp-prop-scroll > .hp-prop-group').first()
    .evaluate(element => getComputedStyle(element).paddingBlockStart);
  await paint.click();
  await panel.waitFor();
  await page.waitForFunction(() => window.__isoPaint._plan3dHost?.world.paintPick);
  await settleIsoPaint(page);
  assert.equal(await page.locator('houseplan-card .dev[data-hp-3d-native]').count(), 0);
  assert.equal(await panel.locator('[data-empty]').count(), 1);
  assert.equal(await leadingSpace(), '0px');
  await capture(page, 'desktop-idle');
  const cut = await visibleSurface(page, 'wallCut');
  await page.mouse.click(cut.x, cut.y);
  await panel.getByText('Wall cross-section', { exact: true }).waitFor();
  const cutPreview = await page.evaluate(() => {
    const session = window.__isoPaint._editorSessions.session;
    const editor = session.editor;
    const part = editor.target.sections[0];
    editor.set(part, { material: 'paint', color: '#0055aa' });
    return { selected: editor.target.selection, edits: editor.edits(), preview: editor.visual(part.address) };
  });
  assert.deepEqual(cutPreview.selected, { kind:'wallCut', id:'all' });
  assert.equal(cutPreview.edits.length, 1);
  assert.deepEqual(cutPreview.edits[0].address, cutPreview.selected);
  assert.equal(cutPreview.preview.color, '#0055aa');
  await page.evaluate(() => window.__isoPaint._editorSessions.session.editor.abandon());
  await panel.locator('[data-empty]').waitFor();
  const position = await visibleSurface(page, 'floor');
  const canvas = page.locator('houseplan-card canvas[data-hp-plan-3d-ready]');
  const before = await canvas.boundingBox();
  await page.mouse.click(position.x, position.y);
  await panel.locator('[data-hp-material="tile"]').waitFor();
  assert.equal(await leadingSpace(), '8px');
  if (!assetReplies.some(response => response.url().includes('finish-previews-') && response.ok())) {
    await page.waitForResponse(response => response.url().includes('finish-previews-') && response.ok());
  }
  assert.equal(assetReplies.filter(response => response.url().includes('finish-previews-')).length, 1);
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
  const tileFinish = () => page.evaluate(() => window.__isoPaint._editorSessions.session.editor.edits()[0]?.after);
  await choose('paint-pattern', 'Subway');
  assert.deepEqual((await tileFinish()).cell_cm, [20, 10]);
  assert.equal((await tileFinish()).layout, 'half');
  await choose('paint-pattern', 'Square');
  assert.deepEqual((await tileFinish()).cell_cm, [30, 30]);
  assert.equal((await tileFinish()).layout, 'grid');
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
  await panel.locator('[data-hp-material="tile"]').click();
  assert.equal(await panel.getByRole('checkbox', { name: 'Keep proportions' }).count(), 0);
  await enterNumber('Width', 72);
  assert.deepEqual((await tileFinish()).cell_cm, [72, 30], 'image proportions must not apply to tile');
  await panel.locator('[data-hp-material="brick"]').click();
  assert.equal(await panel.getByRole('spinbutton', { name: 'Width', exact: true }).count(), 0);
  assert.equal(await panel.getByRole('spinbutton', { name: 'Height', exact: true }).count(), 0);
  assert.deepEqual((await tileFinish()).cell_cm, [25, 6.5]);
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
  assert.equal(written[0].surface_finish_api, 2);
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
    await mobile.page.getByRole('menuitem', { name: 'Finishes', exact: true }).tap();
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
  await settleIsoPaint(mobile.page);
  await mobile.page.evaluate(() => {
    const card = window.__isoPaint;
    const opening = card._openingsR.find(item => item.type === 'door');
    card._editorSessions.session.pick({ kind: 'opening', id: opening.id });
  });
  const common = panel.locator('[data-hp="paint-common"] .hp-paint-section-title');
  await common.tap();
  assert.equal(await panel.locator('.hp-paint-section-title[aria-expanded="true"]').count(), 0);
  await panel.locator('.hp-paint-section-title').nth(1).tap();
  assert.equal(await panel.locator('.hp-paint-section-title[aria-expanded="true"]').count(), 1);
  await panel.getByRole('button', { name: 'Close editor' }).tap();
  await mobile.page.waitForFunction(() => window.__isoPaint._renderProjection === 'flat' && !window.__isoPaint._editorSessions.session);
  assert.equal(await mobile.page.evaluate(() => window.__paintConfigWrites.length), 1);
  if (await reportPageErrors()) throw new Error('Uncaught browser exception during mobile paint editor scenario');
  console.log('OK: mobile Paint entered from flat View, painted a floor by touch and returned to flat with no extra writes');
} finally { await mobile.browser.close(); }

const finishToCopy = defaultFinish('paint', FINISH_MATERIALS.paint.colors[0]);
const grouped = await startIsoPaintScene({
  editableFinishes: true,
  initScript: () => {
    localStorage.setItem('houseplan.paint.recent-materials', JSON.stringify(['wood']));
    localStorage.setItem('houseplan.paint.recent-styles',
      JSON.stringify({ wood: { material: 'wood', variant: 'board', gloss: 'satin', angle: 35, offset_cm: [1, 3] } }));
  },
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
    const floor = fixture.config.spaces[0];
    floor.rooms[0].settings = { fill_mode: 'custom', custom_fill: { c: '#346788', a: 1 } };
    floor.stairs = [{ id: 'paint-test', kind: 'straight',
      x: .145, y: .157, length: .115, width: .075, height_cm: 250, angle: 90, railing: 'left', direction: 'forward' }];
    floor.openings.filter(opening => opening.type === 'window').at(-1).opening_features = {
      version: 2, side: 'negative', leaves: [{ id: 'door', hinge: 'start', door: true }, { id: 'fixed', hinge: 'fixed' }],
    };
    const neighbor = { ...structuredClone(floor), id: 'paint-neighbor' };
    const previousRoomId = neighbor.rooms[0].id;
    const floorId = previousRoomId + '-reflective';
    neighbor.rooms[0].id = floorId;
    neighbor.rooms[0].finish = { floor: { material: 'wood', variant: 'board', gloss: 'satin' } };
    const graphRoom = neighbor.plan_graph.rooms.find(room => room.room === previousRoomId);
    if (graphRoom) graphRoom.room = floorId;
    fixture.config.spaces.push(neighbor);
    const doors = floor.openings.filter(opening => opening.type === 'door');
    const parts = ['leaf_a', 'leaf_b', 'leaf_edge', 'frame', 'reveal'];
    const colors = ['#553355', '#446644', '#773322', '#455570', '#886545'];
    doors[0].finish = Object.fromEntries(parts.map(part => [part, finishToCopy]));
    doors[1].finish = Object.fromEntries(parts.map((part, index) => [part, { material: 'paint', color: colors[index] }]));
  },
});
try {
  const page = grouped.page;
  const panel = page.locator('houseplan-card [data-hp="paint-panel"]');
  await page.locator('houseplan-card [data-mode="paint"]').click();
  await panel.waitFor();
  await page.waitForFunction(() => window.__isoPaint._plan3dHost?.world.paintPick);
  await settleIsoPaint(page);
  const currentEdits = () => page.evaluate(() => window.__isoPaint._editorSessions.session.editor.edits());
  const changeRotation = async (scope, before = '35', after = '71') => {
    const input = scope.getByRole('spinbutton', { name: 'Rotation', exact: true });
    assert.equal(await input.inputValue(), before);
    await input.fill(after);
    await input.press('Tab');
  };
  const recentWood = scope => scope.getByRole('group', { name: 'Recent materials' })
    .getByRole('button', { name: 'Wood', exact: true });
  const clearDraft = async () => {
    await panel.getByRole('button', { name: 'Cancel', exact: true }).click();
    await panel.locator('[data-empty]').waitFor();
  };
  const customId = await page.evaluate(() => window.__isoPaint._curSpaceCfg.rooms[0].id);
  await page.evaluate(id => window.__isoPaint._editorSessions.session.pick({ kind: 'floor', id }), customId);
  await recentWood(panel).click();
  assert.equal((await currentEdits())[0]?.after.color, '#346788');
  await clearDraft();
  const position = await visibleSurface(page, 'wall');
  await page.mouse.click(position.x, position.y);
  const checkbox = panel.getByRole('checkbox');
  await checkbox.check();
  await recentWood(panel).click();
  await changeRotation(panel);
  const variedWalls = await currentEdits();
  assert.ok(new Set(variedWalls.map(edit => edit.after.color)).size > 1);
  assert.ok(variedWalls.every(edit => edit.after.color === edit.before.color
    && edit.after.angle === 71 && edit.after.gloss === 'satin'));
  await clearDraft();
  await page.mouse.click(position.x, position.y);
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
  const openings = await page.evaluate(() => {
    const card = window.__isoPaint;
    return Object.fromEntries(['door', 'window', 'gate'].map(type => [
      type, card._openingsR.filter(opening => opening.type === type).map(opening => opening.id),
    ]));
  });
  assert.ok(openings.door.length > 1 && openings.window.length > 1 && openings.gate.length);
  const pick = id => page.evaluate(id => window.__isoPaint._editorSessions.session.pick({ kind: 'opening', id }), id);
  const material = name => panel.locator('[data-hp-material="' + name + '"]');
  const headings = panel.locator('.hp-paint-section-title');
  const common = panel.locator('[data-hp="paint-common"]');
  const doorGroup = panel.getByRole('checkbox', { name: 'Apply to all doors in this space' });
  const windowGroup = panel.getByRole('checkbox', { name: 'Apply to all windows in this space' });
  const closeTool = page.locator('[data-mode="paint"] + .editor-close-slot [data-hp="editor-close"]');
  const popup = page.locator('houseplan-card hp-dialog[data-paint-unsaved]');
  const selected = () => page.evaluate(() => window.__isoPaint._editorSessions.session?.editor.target?.selection.id);
  const edits = () => page.evaluate(() => window.__isoPaint._editorSessions.session.editor.edits());
  const writeCount = () => page.evaluate(() => window.__paintConfigWrites.length);

  await pick(openings.door[1]);
  await doorGroup.check();
  await recentWood(common).click();
  assert.equal(await common.locator('[data-hp-material="wood"]').getAttribute('aria-pressed'), 'true');
  await changeRotation(common, '71', '96');
  const variedDoors = (await edits()).filter(edit => openings.door.slice(0, 2).includes(edit.address.id));
  assert.equal(variedDoors.length, 10);
  assert.ok(new Set(variedDoors.map(edit => edit.after.color)).size >= 5);
  assert.ok(variedDoors.every(edit => edit.after.color === edit.before.color
    && edit.after.angle === 96 && edit.after.gloss === 'satin'));
  const recoloredAddresses = await page.evaluate(() => {
    const { target } = window.__isoPaint._editorSessions.session.editor;
    const { address, group } = target.sections[1];
    return [address, ...group ?? []];
  });
  const recolorOnePart = async color => {
    await headings.nth(2).click();
    await panel.locator('hp-color-opacity').first().evaluate((field, color) =>
      field.dispatchEvent(new CustomEvent('hp-color-opacity-change', { bubbles: true, composed: true, detail: { color } })), color);
    await headings.first().click();
  };
  const recolored = address => recoloredAddresses.some(peer => peer.id === address.id && peer.part === address.part);
  await recolorOnePart('#6122aa');
  await changeRotation(common, '96', '117');
  const groupedOverrides = await edits();
  assert.ok(groupedOverrides.filter(edit => recolored(edit.address)).length > 1);
  assert.ok(groupedOverrides.every(edit => edit.after.angle === 117
    && edit.after.color === (recolored(edit.address) ? '#6122aa' : edit.before?.color ?? edit.after.color)));
  await doorGroup.uncheck();
  await recolorOnePart('#873322');
  await changeRotation(common, '117', '130');
  const localOverrides = await edits();
  assert.equal(localOverrides.length, 5);
  assert.ok(localOverrides.every(edit => edit.address.id === openings.door[1] && edit.after.angle === 130
    && edit.after.color === (recolored(edit.address) ? '#873322' : edit.before.color)));
  await clearDraft();
  await pick(openings.door[0]);
  await common.getByRole('button', { name: 'Original finish', exact: true }).click();
  await common.getByRole('group', { name: 'Color', exact: true })
    .getByRole('button', { name: finishToCopy.color, exact: true }).click();
  assert.deepEqual(await edits(), [], 'the chosen color matches all saved parts of the selected door');
  await doorGroup.check();
  const copied = await edits();
  assert.deepEqual(new Set(copied.map(edit => edit.address.id)), new Set(openings.door.slice(1)));
  assert.equal(copied.length, 5 * (openings.door.length - 1));
  assert.ok(copied.every(edit => edit.after.material === 'paint' && edit.after.color === finishToCopy.color));
  await headings.nth(1).click();
  await material('metal').click();
  const oneDoorSide = await edits();
  assert.equal(oneDoorSide.length, copied.length + 1);
  assert.equal(oneDoorSide.filter(edit => edit.after.material === 'metal').length, openings.door.length);
  assert.ok(oneDoorSide.filter(edit => edit.after.material === 'paint').every(edit => edit.after.color === finishToCopy.color));
  await panel.getByRole('button', { name: 'Cancel', exact: true }).click();
  await panel.locator('[data-empty]').waitFor();

  const door = await visibleSurface(page, 'opening', openings.door);
  await page.mouse.click(door.x, door.y);
  await material('wood').waitFor();
  assert.equal(await panel.locator('[data-hp-material="image"]').count(), 0, 'common choice requires compatibility with every part');
  await material('wood').click();
  const color = common.getByRole('group', { name: 'Color', exact: true }).getByRole('button').first();
  const chosenColor = await color.getAttribute('aria-label');
  await color.click();
  await color.click();
  const recent = common.getByRole('group', { name: 'Recently used colors' });
  assert.equal(await recent.getByRole('button', { name: chosenColor, exact: true }).count(), 1);
  assert.equal(await recent.getByRole('button').first().getAttribute('aria-label'), chosenColor);
  assert.equal(await (await edits()).length, 5);
  await headings.nth(1).click();
  await material('metal').click();
  await headings.nth(1).click();
  assert.equal(await panel.locator('.hp-paint-section-title[aria-expanded="true"]').count(), 0);
  assert.equal(await common.getByText('Mixed finishes', { exact: true }).count(), 1);
  assert.equal((await edits()).filter(edit => edit.after.material === 'metal').length, 1);
  await headings.first().click();
  const commonColor = common.getByRole('group', { name: 'Color', exact: true }).getByRole('button').last();
  const sharedColor = await commonColor.getAttribute('aria-label');
  await commonColor.click();
  await doorGroup.check();
  const allDoors = await edits();
  assert.deepEqual(new Set(allDoors.map(edit => edit.address.id)), new Set(openings.door));
  assert.equal(allDoors.length, 5 * openings.door.length);
  assert.equal(allDoors.filter(edit => edit.after.material === 'metal').length, openings.door.length);
  assert.equal(allDoors.filter(edit => edit.after.material === 'wood').length, 4 * openings.door.length);
  assert.ok(allDoors.every(edit => edit.after.color === sharedColor), 'common color preserves selected materials across the whole draft');
  await doorGroup.uncheck();
  assert.equal((await edits()).length, 5);
  await doorGroup.check();
  await page.locator('houseplan-card [data-mode="paint"]').click();
  assert.equal(await selected(), door.id);
  assert.deepEqual(await edits(), allDoors);
  const before = await writeCount();
  await closeTool.click();
  await popup.getByRole('button', { name: 'Keep editing', exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await popup.waitFor({ state: 'detached' });
  assert.equal(await selected(), door.id);
  await pick(openings.window[0]);
  await popup.getByRole('button', { name: 'Keep editing', exact: true }).waitFor();
  await popup.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await popup.waitFor({ state: 'detached' });
  assert.deepEqual(await edits(), allDoors);
  await pick(openings.window[0]);
  await popup.getByRole('button', { name: 'Keep editing', exact: true }).waitFor();
  await page.evaluate(() => { window.__paintConfigFailure = 'Simulated write failure'; });
  await popup.getByRole('button', { name: 'Save', exact: true }).click();
  await popup.getByRole('alert').getByText(/Simulated write failure/).waitFor();
  assert.equal(await writeCount(), before + 1);
  assert.equal(await selected(), door.id);
  assert.deepEqual(await edits(), allDoors);
  await page.evaluate(() => { window.__paintConfigFailure = undefined; });
  await saveAcrossPaintedFrames(page, popup, openings.window[0]);
  assert.equal(await selected(), openings.window[0]);
  assert.equal(await writeCount(), before + 2);
  const doorsStored = await page.evaluate(() => window.__isoPaint._serverCfg.spaces.map(space =>
    space.openings.map(({ id, type, finish }) => ({ id, type, finish }))));
  assert.equal(doorsStored[0].filter(row => row.finish && row.type === 'door').length, openings.door.length);
  assert.ok(doorsStored[0].every(row => row.type === 'door' || !row.finish));
  assert.ok(doorsStored[1].every(row => !row.finish), 'bulk finish does not cross into another space');

  await material('paint').click();
  await windowGroup.check();
  const windows = await edits();
  assert.deepEqual(new Set(windows.map(edit => edit.address.id)), new Set(openings.window));
  const composite = windows.filter(edit => edit.address.id === openings.window.at(-1));
  assert.deepEqual(new Set(composite.map(edit => edit.address.part)), new Set(['frame', 'reveal', 'sill', 'leaf_a', 'leaf_b', 'leaf_edge']));
  const moved = await page.evaluate(() => {
    const host = window.__isoPaint._plan3dHost;
    const seed = host.viewport.painted.camera;
    const direction = seed.getWorldDirection(seed.position.clone());
    const yaw = Math.atan2(-direction.x, -direction.z);
    const orbited = host.navigate('orbit', 115, -32);
    host.releaseOrbit(performance.now());
    const orbit = host.freeCameraPose;
    const zoomed = host.navigate('dolly', -180);
    const zoom = host.freeCameraPose;
    host.settleGesture();
    const distance = (a, b) => Math.hypot(...a.map((value, i) => value - b[i]));
    return orbited && zoomed && !!orbit && !!zoom
      && distance(orbit.position, zoom.position) > 1
      && Math.abs(Math.sin(orbit.yaw - yaw)) > .01;
  });
  assert.equal(moved, true, 'the second save starts from a turned and zoomed free camera');
  await page.waitForFunction(() => {
    const host = window.__isoPaint._plan3dHost;
    return host.freeCamera && !host.zooming && !host.viewport.painted?.motion;
  });
  await settleIsoPaint(page);
  await pick(door.id);
  await popup.getByRole('button', { name: 'Keep editing', exact: true }).waitFor();
  await saveAcrossPaintedFrames(page, popup, door.id);
  const allWindowsWritten = await page.evaluate(() => window.__paintConfigWrites.at(-1).config.spaces[0].openings
    .filter(opening => opening.type === 'window' && opening.finish?.frame?.material === 'paint').map(opening => opening.id));
  assert.deepEqual(new Set(allWindowsWritten), new Set(openings.window));
  await panel.locator('.hp-prop-tools button').first().click();
  await page.waitForFunction(count => window.__paintConfigWrites.length >= count, before + 4);
  await page.evaluate(() => window.__isoPaint._writeChain);
  assert.equal(await page.evaluate(() => window.__paintConfigWrites.at(-1).config.spaces[0].openings
    .every(opening => opening.type !== 'window' || !opening.finish)), true);
  assert.equal(await writeCount(), before + 4, 'one save and one undo for the entire bulk change');
  await pick(door.id);
  await material('plaster').click();
  await closeTool.click();
  await popup.getByRole('button', { name: 'Save', exact: true }).waitFor();
  await saveAcrossPaintedFrames(page, popup);
  await panel.waitFor({ state: 'detached' });
  assert.equal(await writeCount(), before + 5);
  await page.waitForFunction(() => window.__isoPaint._renderProjection === 'iso');
  await page.locator('houseplan-card [data-mode="paint"]').click();
  await panel.waitFor();
  await pick(openings.window[0]);
  await material('wood').click();
  await panel.getByRole('button', { name: 'Close editor' }).click();
  await popup.getByRole('button', { name: 'Keep editing', exact: true }).waitFor();
  await popup.locator('[data-hp="paint-discard"]').click();
  await panel.waitFor({ state: 'detached' });
  assert.equal(await writeCount(), before + 5, 'discard continues without a write');
  await page.locator('houseplan-card [data-mode="paint"]').click();
  await panel.waitFor();
  await page.evaluate(() => window.__isoPaint._pickSpace('paint-neighbor'));
  await page.waitForFunction(() => {
    const card = window.__isoPaint, world = card._plan3dHost?.world;
    return card._space === 'paint-neighbor' && world?.paintPick &&
      [...(world.floorFinishes?.covered ?? [])].some(id => id.endsWith('-reflective'));
  });
  assert.equal(await page.evaluate(() => {
    const world = window.__isoPaint._plan3dHost.world;
    const id = [...world.floorFinishes.covered].find(id => id.endsWith('-reflective'));
    return world.light.reflections.floor(id)?.map.value;
  }), null, 'the second floor already owns a CPU probe but Paint does not capture it');
  await closeTool.click();
  await panel.waitFor({ state: 'detached' });
  await page.waitForFunction(() => {
    const card = window.__isoPaint, world = card._plan3dHost?.world;
    const id = [...(world?.floorFinishes?.covered ?? [])].find(id => id.endsWith('-reflective'));
    return card._space === 'paint-neighbor' && !!id && !world.paintPick &&
      !!world.light.reflections.floor(id)?.map.value;
  });
  assert.equal(await writeCount(), before + 5, 'switching floors and closing Paint requires no write');
  if (await reportPageErrors()) throw new Error('Uncaught browser exception during group and detail scenario');
  console.log('OK: wall and opening groups, part overrides, color history, both close buttons, retained camera, retries and discard');
} finally { await grouped.browser.close(); }
