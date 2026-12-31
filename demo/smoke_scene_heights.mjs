import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { launch, checkAll, finish } from './serve.mjs';
import { currentGraphFixture } from './helpers/graph-fixture.mjs';
import { makeStaticWallOpeningsFixture } from './fixtures/static-wall-openings.mjs';
import { prepareDesktopControls } from './helpers/desktop-controls.mjs';
import { modelGlbFixture } from './helpers/model-glb-fixture.mjs';

const { row: glb, bytes: glbBytes } = modelGlbFixture();
const evidence = process.env.HP_FURNITURE_PLACEMENT_EVIDENCE;
if (evidence) await mkdir(evidence, { recursive: true });
const authored = makeStaticWallOpeningsFixture({ currentFrame: true });
Object.assign(authored.spaces[0].openings.find(opening => opening.id === 'shared-window'),
  { angle: -90, contact: null, lock: null });
Object.assign(authored.spaces[0].openings.find(opening => opening.id === 'shared-passage'), { angle: -90 });
const secondFloor = structuredClone(authored.spaces[0]);
secondFloor.id = 'f2';
secondFloor.title = 'Second floor';
secondFloor.settings.wall_section_height_cm = 110;
authored.spaces.push(secondFloor);
for (const space of authored.spaces) {
  Object.assign(space.settings, { show_names: true, label_temp: true });
  space.rooms.find(room => room.id === 'Alpha').settings.temp_source = 'entity:sensor.label_height_temperature';
}
authored.spaces[0].decor = [
  { id: 'desk', kind: 'furniture', symbol: 'desk', x: .3, y: .31, w: .16, h: .11, height_cm: 84, elevation_cm: 12 },
  { id: 'tv', kind: 'furniture', symbol: 'tv', x: .62, y: .32, w: .08, h: .04 },
  { id: 'full-computer', kind: 'furniture', symbol: 'computer', x: .31, y: .32, w: .11, h: .09 },
  { id: 'cabinet', kind: 'furniture', symbol: 'cabinet_tv', x: .43, y: .41, w: .14, h: .07, angle: 35 },
  { id: 'mounted-tv', kind: 'furniture', symbol: 'tv', x: .68, y: .7, w: .08, h: .04,
    angle: 8, tv_cabinet_id: 'cabinet', elevation_cm: 15, color: '#607d8b', opacity: 1, width_cm: 3.6 },
].map(({ x, y, w, h, ...shape }) => ({ ...shape, x: x * 5, y: y * 5, w: w * 5, h: h * 5 }));
const fixture = currentGraphFixture(authored);
const { page, browser } = await launch({ width: 1280, height: 960 });
page.setDefaultTimeout(10000);
const results = {};
const dialog = kind => page.locator('hp-dialog[data-kind="' + kind + '"]');
const confirm = form => form.locator('[data-hp="dialog-confirm"]');
const field = (form, name) => form.locator('input[data-field="' + name + '"]');
const savedSpace = (id = 'f1') => page.evaluate(async id => {
  const response = await window.__card.hass.callWS({ type: 'houseplan/config/get' });
  return response.config.spaces.find(space => space.id === id);
}, id);
const save = async (form, expected, fault) => {
  await confirm(form).click();
  await form.waitFor({ state: 'hidden' });
  for (let attempts = 0; attempts < 120; attempts++) {
    const actual = await savedSpace();
    if (expected(actual)) {
      await page.evaluate(() => window.__hpTest.settled());
      return actual;
    }
    await delay(50);
  }
  throw Error(fault);
};
const expectInvalid = async (form, input, raw) => {
  await input.fill(raw);
  assert.equal(await input.getAttribute('aria-invalid'), 'true');
  assert.equal(await confirm(form).isDisabled(), true);
};

try {
  await prepareDesktopControls(page);
  await page.evaluate(async ({ config, glb, bytes }) => {
    window.__addRegistryEntity('sensor.label_height_temperature', null, '22.6', 'demo', {},
      { device_class: 'temperature', unit_of_measurement: '°C' });
    const card = window.__card;
    const callWS = card.hass.callWS.bind(card.hass);
    const glbUrl = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: glb.mime }));
    window.__heightWriteRequests = [];
    const fetchWithAuth = card.hass.fetchWithAuth?.bind(card.hass);
    window.__heightModelReads = 0;
    card.hass = { ...card.hass, fetchWithAuth: async (path, init) => {
      if (path !== glb.url) return fetchWithAuth ? fetchWithAuth(path, init) : new Response(null, { status: 404 });
      window.__heightModelReads++;
      return fetch(glbUrl);
    }, callWS: async request => {
      if (request.type === 'houseplan/config/set') window.__heightWriteRequests.push(structuredClone(request));
      if (request.type === 'houseplan/assets/list' || request.type === 'houseplan/assets/resolve') return { assets: [glb] };
      const result = await callWS(request);
      return request.type === 'houseplan/config/get'
        ? { ...result, opening_features_api: 1, scene_heights_api: 1, opening_height_defaults_api: 1, opening_span_height_api: 1, wall_segment_height_api: 1, model_assets_api: 1 } : result;
    } };
    await window.__hpTest.setServerConfig(config);
    await window.__hpTest.switchSpace('f1');
  }, { config: fixture, glb, bytes: [...glbBytes] });

  const enterMode = mode => page.evaluate(async mode => {
    await window.__hpTest.setMode(mode);
    await window.__hpTest.settled();
  }, mode);
  const space = dialog('space');
  await page.evaluate(async () => {
    window.__card._openSpaceDialog('edit', 'f1');
    await window.__hpTest.settled();
  });
  await space.locator('[data-hp="settings-section"][data-section="3d"]').click();
  const cut = field(space, 'wall-section-height');
  const labelHeight = field(space, 'room-label-height');
  const doorDefault = field(space, 'doorHeightDefault');
  const sillDefault = field(space, 'windowSillDefault');
  const windowDefault = field(space, 'windowHeightDefault');
  assert.equal(await doorDefault.getAttribute('placeholder'), '128.8');
  assert.equal(await sillDefault.getAttribute('placeholder'), '53.2');
  assert.equal(await windowDefault.getAttribute('placeholder'), '86.8');
  await expectInvalid(space, doorDefault, '0');
  await doorDefault.fill('175');
  await sillDefault.fill('35');
  await expectInvalid(space, windowDefault, '601');
  await windowDefault.fill('105');
  assert.equal(await cut.getAttribute('placeholder'), '140');
  assert.equal(await labelHeight.getAttribute('placeholder'), '30');
  await expectInvalid(space, labelHeight, '-1');
  await labelHeight.fill('65.5');
  await expectInvalid(space, cut, '0');
  await cut.fill('225');
  await save(space, ({settings}) => settings.wall_section_height_cm === 225 && settings.room_label_height_cm === 65.5
    && settings.door_height_default_cm === 175 && settings.window_sill_default_cm === 35
    && settings.window_height_default_cm === 105, 'The wall cut or opening defaults did not save');
  assert.equal((await savedSpace('f2')).settings.wall_section_height_cm, 110);
  await page.evaluate(async () => {
    await window.__hpTest.switchSpace('f2');
    window.__card._openSpaceDialog('edit', 'f2');
  });
  await space.locator('[data-hp="settings-section"][data-section="3d"]').click();
  assert.equal(await cut.inputValue(), '110');
  assert.equal(await labelHeight.inputValue(), '');
  assert.equal(await windowDefault.inputValue(), '');
  await space.locator('button[data-hp="dialog-cancel"]:not(.close)').click();
  await page.evaluate(() => window.__hpTest.switchSpace('f1'));
  results.wallCutWritesPerSpace = true;

  const roomBounds = id => page.evaluate(async id => {
    await window.__hpTest.switchSpace(id);
    const card = window.__card;
    const model = card._spaceModel();
    return card._roomFitBounds(model.rooms.find(room => room.id === 'Alpha'), model);
  }, id);
  await enterMode('view');
  const highFlat = await roomBounds('f1');
  const lowFlat = await roomBounds('f2');
  assert.ok(highFlat && lowFlat);
  assert.deepEqual(highFlat, lowFlat);
  await page.evaluate(async () => {
    await window.__hpTest.switchSpace('f1');
    await window.__hpTest.setVolumetricView(true);
  });
  const labelElevation = cm => page.waitForFunction(cm => {
    const card = window.__card, host = card._plan3dHost;
    if (!host?.keepsFullPixels) return false;
    const elevation = cm * (1000 / 240);
    const labels = [...card.renderRoot.querySelectorAll('.roomlabel[data-hp-world]')];
    return labels.length === 2 && labels.every(label => {
      const captions = host.captions.measured.get(label);
      return Number(label.dataset.hpWorld.split(',')[2]) === elevation
        && captions?.length === 1 && captions[0].anchor[1] === elevation
        && (label.dataset.id !== 'Alpha' || captions[0].paint.some(paint => paint.text === '22.6'));
    });
  }, cm);
  await labelElevation(65.5);
  await page.evaluate(() => window.__hpTest.switchSpace('f2'));
  await labelElevation(30);
  await page.evaluate(async () => {
    await window.__hpTest.switchSpace('f1');
    window.__card._openSpaceDialog('edit', 'f1');
  });
  await space.locator('[data-hp="settings-section"][data-section="3d"]').click();
  assert.equal(await labelHeight.inputValue(), '65.5');
  await labelHeight.fill('0');
  await labelElevation(0);
  await labelHeight.fill('');
  await labelElevation(30);
  await save(space, ({settings}) => !('room_label_height_cm' in settings), 'Clearing the room label height did not restore the default');
  await labelElevation(30);
  results.roomLabelElevationPreviewsAndSavesPerSpace = true;
  const high3d = await roomBounds('f1');
  const low3d = await roomBounds('f2');
  assert.ok(high3d.y < low3d.y && high3d.h > low3d.h, 'fitting includes each floor’s actual wall tops');
  await page.evaluate(async () => {
    await window.__hpTest.setVolumetricView(false);
    await window.__hpTest.switchSpace('f1');
  });
  results.roomFitFollowsActiveFloorCutIn3d = true;


  const opening = dialog('opening');
  const editOpening = id => page.evaluate(async id => {
    const card = window.__card;
    card._editorRuntime._editOpening(card._openingsR.find(opening => opening.id === id));
    await card.updateComplete;
  }, id);
  const findOpening = (space, id) => space.openings.find(opening => opening.id === id);
  const windowBefore = findOpening(await savedSpace(), 'shared-window');
  await page.evaluate(async () => {
    await window.__hpTest.setMode('plan');
    await window.__hpTest.setTool('select');
  });
  await editOpening('shared-window');
  const openingHeight = field(opening, 'height_cm');
  const sill = field(opening, 'sill_height_cm');
  assert.equal(await openingHeight.getAttribute('placeholder'), '105');
  assert.equal(await sill.getAttribute('placeholder'), '35');
  await expectInvalid(opening, sill, '601');
  await openingHeight.fill('141.25');
  await sill.fill('0');
  const windowAfter = findOpening(await save(opening, value => {
    const row = findOpening(value, 'shared-window');
    return row.height_cm === 141.25 && row.sill_height_cm === 0;
  }, 'Window size or zero sill did not save'), 'shared-window');
  assert.deepEqual(windowAfter, { ...windowBefore, height_cm: 141.25, sill_height_cm: 0 });
  assert.equal((await savedSpace()).settings.wall_section_height_cm, 225);
  await editOpening('shared-window');
  assert.equal(await openingHeight.inputValue(), '141.25');
  await openingHeight.fill('');
  await save(opening, value => !('height_cm' in findOpening(value, 'shared-window')),
    'Clearing an opening dimension did not restore its default');
  results.windowHeightIndependentAndResettable = true;

  const fixedHeight = opening.locator('[data-field="opening-fixed-span-height"]');
  const openingShape = ({ contact, lock, ...rest }) => ({
    ...rest, contact: contact ?? null, lock: lock ?? null,
  });
  for (const id of ['outer-gate', 'shared-passage']) {
    const before = findOpening(await savedSpace(), id);
    await editOpening(id);
    assert.equal(await openingHeight.isDisabled(), true);
    assert.equal(await openingHeight.inputValue(), '');
    await fixedHeight.click();
    assert.equal(await openingHeight.isEnabled(), true);
    assert.equal(await openingHeight.inputValue(), '225');
    await expectInvalid(opening, openingHeight, '');
    await openingHeight.fill('150');
    const changed = await save(opening, value => findOpening(value, id).height_cm === 150,
      'Opening span height did not save');
    assert.deepEqual(openingShape(findOpening(changed, id)), openingShape({ ...before, height_cm: 150 }));
    await editOpening(id);
    assert.equal(await openingHeight.inputValue(), '150');
    await expectInvalid(opening, openingHeight, '');
    assert.equal(await openingHeight.isEnabled(), true);
    await openingHeight.fill('160');
    await save(opening, value => findOpening(value, id).height_cm === 160,
      'Replacing a saved opening span height did not save');
    await editOpening(id);
    assert.equal(await openingHeight.inputValue(), '160');
    await fixedHeight.click();
    assert.equal(await openingHeight.isDisabled(), true);
    const reset = await save(opening, value => !('height_cm' in findOpening(value, id)),
      'Turning off the fixed span did not reset the opening height');
    assert.deepEqual(openingShape(findOpening(reset, id)), openingShape(before));
  }
  for (const [type, x, y] of [['passage', .38, .8125], ['gate', .125, .5]]) {
    const ids = new Set((await savedSpace()).openings.map(row => row.id));
    await page.evaluate(async ({ type, x, y }) => {
      const card = window.__card;
      card._activateOpeningPlacement(type);
      card._openingClick([x * 5000, y * card._spaceH * 5]);
      await card.updateComplete;
    }, { type, x, y });
    assert.equal(await openingHeight.isDisabled(), true);
    const created = await save(opening, space => space.openings.some(row => !ids.has(row.id)),
      'The opening with its inherited height did not save');
    assert.equal(created.openings.find(row => !ids.has(row.id)).type, type);
    assert.ok(!('height_cm' in created.openings.find(row => !ids.has(row.id))));
  }
  results.gatesAndPassagesFollowWallCutOrKeepFixedHeight = true;

  await page.evaluate(async () => {
    window.__card._openSpaceDialog('edit', 'f1');
    await window.__hpTest.settled();
  });
  await space.locator('[data-hp="settings-section"][data-section="3d"]').click();
  assert.equal(await windowDefault.inputValue(), '105');
  await windowDefault.fill('');
  await save(space, ({settings}) => !('window_height_default_cm' in settings)
    && settings.door_height_default_cm === 175 && settings.window_sill_default_cm === 35,
    'Clearing the default height did not restore automatic windows');
  await editOpening('shared-window');
  assert.equal(await openingHeight.getAttribute('placeholder'), '86.8');
  assert.equal(await sill.inputValue(), '0');
  await opening.locator('button[data-hp="dialog-cancel"]:not(.close)').click();
  results.openingDefaultsPersistAndResetIndependently = true;

  const furniture = dialog('decor');
  const editFurniture = id => page.evaluate(async id => {
    const card = window.__card;
    card._editorRuntime._openDecorProperties(card._decorList.find(item => item.id === id));
    await card.updateComplete;
  }, id);
  await page.evaluate(async () => {
    await window.__hpTest.setMode('decor');
    await window.__hpTest.setTool('select');
  });
  await editFurniture('tv');
  const furnitureHeight = field(furniture, 'decor-furnitureHeightCm');
  const furnitureElevation = field(furniture, 'decor-furnitureElevationCm');
  await expectInvalid(furniture, furnitureHeight, '0');
  const diagonal = furniture.locator('select[data-field="decor-tv-diagonal"]');
  assert.ok((await diagonal.locator('option').allTextContents()).some(label => label === '55″'));
  await furnitureHeight.fill('76.5');
  await furnitureElevation.fill('15');
  const actor = space => space.decor.find(item => item.id === 'tv');
  await save(furniture, value => {
    const row = actor(value);
    return row.height_cm === 76.5 && row.elevation_cm === 15;
  }, 'Furniture dimensions did not save');
  const point = (x, y) => page.evaluate(([x, y]) => {
    const card = window.__card;
    const layer = card.renderRoot.querySelector('.decorlayer');
    return new DOMPoint(x * 1000, y * card._decorH).matrixTransform(layer.getScreenCTM()).toJSON();
  }, [x, y]);
  const refreshWrites = async () => {
    await page.evaluate(() => window.__hpTest.waitForWrites());
    return (await savedSpace()).decor;
  };
  const pickDesktop = async () => {
    await page.locator('[data-kind="decor"] [data-tool="furniture"]').click();
    await page.locator('[data-action="furniture-category-filter"]').click();
    const category = page.locator('[data-hp="furniture-category"][data-id="computer"]');
    assert.ok(await category.locator('svg path').count(), 'category uses theme-aware vector art');
    if (evidence) await category.locator('..').screenshot({ path: join(evidence, 'categories.png') });
    await category.click();
    const desktop = page.locator('[data-hp="furniture-item"][data-id="computer_desktop"]');
    assert.ok(await desktop.locator('svg path').count(), 'item uses theme-aware vector art');
    assert.ok(await desktop.isVisible(), 'responsive library shows the computer option');
    if (evidence) await desktop.locator('..').screenshot({ path: join(evidence, 'computers.png') });
    await desktop.click();
  };
  const placeDesktop = async (x, y) => {
    const existing = new Set((await refreshWrites()).map(item => item.id));
    await pickDesktop();
    const target = await point(x, y);
    await page.keyboard.down('Shift');
    await page.mouse.click(target.x, target.y);
    await page.keyboard.up('Shift');
    const all = await refreshWrites();
    const placed = all.find(item => item.symbol === 'computer_desktop' && !existing.has(item.id));
    assert.ok(placed, 'desktop placement persisted a new object');
    return placed;
  };
  await page.setViewportSize({ width: 2000, height: 960 });
  await page.locator('[data-hp="zoom-fit"]:visible').click();
  await page.waitForFunction(() => !window.__card._cameraTransition.active && !window.__card._modeTransitionBusy);
  const onDesk = await placeDesktop(2.09, 1.825);
  assert.equal(onDesk.elevation_cm, 96);
  assert.equal((await savedSpace()).decor.find(item => item.id === 'full-computer').elevation_cm, undefined);
  assert.equal(await page.locator('[data-action="decor-place-on"]').count(), 0);
  await enterMode('view');
  await page.evaluate(() => window.__hpTest.setVolumetricView(true));
  await page.waitForFunction(({ id, cm }) => {
    const card = window.__card, all = card._plan3dHost?.world.furniture.children ?? [];
    const meshes = all.filter(mesh => mesh.name.startsWith('furniture:' + id + ':'));
    if (!meshes.length || meshes.some(mesh => /tower/.test(mesh.name))) return false;
    const bottom = Math.min(...meshes.map(mesh => {
      mesh.geometry.computeBoundingBox();
      return mesh.geometry.boundingBox.min.y;
    }));
    return Math.abs(bottom - cm * 1000 / 240) < 1e-4;
  }, { id: onDesk.id, cm: 96 });
  if (evidence) await page.screenshot({ path: join(evidence, 'on-desk-3d.png') });
  await enterMode('decor');
  await editFurniture(onDesk.id);
  await furnitureElevation.fill('92');
  await save(furniture, s => s.decor.find(item => item.id === onDesk.id).elevation_cm === 92,
    'Manual height should still work after an automatic placement');
  // Returning from 3D leaves the camera chosen there. Restore a visible
  // floor target before checking another actual placement in the editor.
  await page.evaluate(() => { window.__card._fitAll(); return window.__hpTest.settled(); });
  const onFloor = await placeDesktop(1.3, 2.85);
  assert.equal(onFloor.elevation_cm, undefined);
  const hit = await page.locator(`path.dfurniturehit[data-id="${onFloor.id}"]:not(.dfurniturefill)`).first().evaluate(path => {
    const { x, y } = path.getPointAtLength(4).matrixTransform(path.getScreenCTM());
    return { x, y };
  });
  const origin = await point(onFloor.x + onFloor.w / 2, onFloor.y + onFloor.h / 2);
  const destination = await point(1.7, 1.8);
  await page.keyboard.down('Shift');
  await page.mouse.move(hit.x, hit.y);
  await page.mouse.down();
  await page.mouse.move(hit.x + destination.x - origin.x, hit.y + destination.y - origin.y, {steps: 12});
  await page.mouse.up();
  await page.keyboard.up('Shift');
  const afterDrag = (await refreshWrites()).find(item => item.id === onFloor.id);
  assert.equal(afterDrag.elevation_cm, 96, 'the moved object should reach the tabletop');
  await page.keyboard.press('Control+z');
  assert.deepEqual((await refreshWrites()).find(item => item.id === onFloor.id), onFloor);
  await page.keyboard.press('Control+Shift+z');
  assert.deepEqual((await refreshWrites()).find(item => item.id === onFloor.id), afterDrag);
  results.furnitureSupportChangesHeightOnce = true;
  await page.locator('[data-hp="tool"][data-tool="model3d"]').click();
  const glbCatalog = page.locator('[data-model-dialog="catalog"]');
  await glbCatalog.getByText(glb.name, { exact: true }).waitFor();
  for (const [name, cm] of [['length', '14'], ['width', '12'], ['height', '10']]) {
    await glbCatalog.locator('[data-model-field="' + name + '"]').fill(cm);
  }
  await glbCatalog.locator('[data-model-action="place"]').click();
  await glbCatalog.waitFor({ state: 'hidden' });
  const glbTarget = await point(1.72, 1.7);
  await page.keyboard.down('Shift');
  await page.mouse.click(glbTarget.x, glbTarget.y);
  await page.keyboard.up('Shift');
  const placedGlb = (await refreshWrites()).find(item => item.kind === 'model3d' && item.asset_id === glb.asset_id);
  assert.equal(placedGlb?.elevation_cm, 96, 'the saved GLB lands on the desk surface');
  assert.equal(placedGlb.height_cm, 10);
  assert.ok(await page.evaluate(() => window.__heightModelReads) > 0, 'the uploaded model is read by its direct path');
  results.modelPlacementUsesSameSupport = true;
  const mountedTv = space => space.decor.find(item => item.id === 'mounted-tv');
  const mountedBefore = mountedTv(await savedSpace());
  const mountedDrawing = page.locator('path.dfurn[data-id="mounted-tv"]');
  const planarBefore = await mountedDrawing.getAttribute('transform');
  assert.ok(planarBefore && planarBefore.includes('rotate(35'), 'render uses the cabinet angle');
  // Each return to View after GLB placement rebuilds the scene on
  // software WebGL. Wait for a ready canvas and normal input together.
  const enterLoadedView = async () => {
    await page.locator('.editor-close-slot [data-hp="editor-close"]:visible').click();
    await page.waitForFunction(() => {
      const card = window.__card;
      const stage = card.renderRoot.querySelector('.stage');
      return card._mode === 'view' && stage && !stage.closest('[inert]')
        && !!stage.querySelector('canvas[data-hp-plan-3d-ready]');
    }, undefined, { timeout: 15000 });
    await page.evaluate(() => window.__hpTest.settled());
  };
  const readVolumetricTv = async () => {
    await enterLoadedView();
    await page.waitForFunction(() => window.__card._plan3dHost?.world.furniture.children
      .some(mesh => mesh.name.startsWith('furniture:mounted-tv:')));
    return page.evaluate(() => {
      const card = window.__card;
      const { shape } = card._plan3dPresentation.world.furniture.find(item => item.record.id === 'mounted-tv');
      const meshes = card._plan3dHost.world.furniture.children
        .filter(mesh => mesh.name.startsWith('furniture:mounted-tv:'));
      const bottoms = meshes.map(mesh => {
        mesh.geometry.computeBoundingBox();
        return mesh.geometry.boundingBox.min.y;
      });
      return { pose: [shape.x, shape.y, shape.angle], bottom: Math.min(...bottoms),
        unitsPerCm: 1000 / 240 };
    });
  };
  const volumetricBefore = await readVolumetricTv();
  assert.notDeepEqual(volumetricBefore.pose, [mountedBefore.x, mountedBefore.y, mountedBefore.angle]);
  const expectMountedElevation = async elevation => {
    assert.deepEqual(mountedTv(await savedSpace()), { ...mountedBefore, elevation_cm: elevation });
    assert.equal(await mountedDrawing.getAttribute('transform'), planarBefore);
    const { pose, bottom, unitsPerCm } = await readVolumetricTv();
    assert.deepEqual(pose, volumetricBefore.pose);
    assert.ok(Math.abs(bottom - elevation * unitsPerCm) < 1e-4, 'native meshes use the saved elevation');
  };
  await enterMode('decor');
  assert.equal(await page.evaluate(() => window.__card._editorRuntime.properties.select('furniture', 'mounted-tv')), true);
  const panelElevation = page.locator('[data-hp="properties-panel"] [data-property="furniture_elevation"] input');
  await panelElevation.fill('37.5');
  await panelElevation.press('Enter');
  await page.locator('[data-hp="properties-panel"] [data-action="properties-save"]').click();
  await page.waitForFunction(() => !window.__card._editorRuntime.properties.fields.draft);
  await expectMountedElevation(37.5);

  await enterMode('decor');
  await editFurniture('mounted-tv');
  await furnitureElevation.fill('52.5');
  await save(furniture, space => mountedTv(space).elevation_cm === 52.5, 'Mounted TV dialog elevation did not save');
  await expectMountedElevation(52.5);
  results.mountedTvElevationPreservesPoseInBothEditors = true;

  await enterMode('plan');
  await page.evaluate(() => window.__hpTest.setTool('select'));
  const wallHeight = page.locator('[data-hp="properties-panel"] [data-property="height_cm"] input');
  const selectWall = (kind, id) => page.evaluate(({ kind, id }) =>
    window.__card._editorRuntime.properties.select(kind, id), { kind, id });
  for (const [kind, fieldName, id, height] of [
    ['contour', 'wall_segments', 'south-east', 240], ['partition', 'partitions', 'divider', 75],
  ]) {
    const wall = document => document[fieldName].find(row => row.id === id);
    const baseline = await savedSpace();
    assert.equal(await selectWall(kind, id), true);
    assert.equal(await wallHeight.inputValue(), '');
    assert.equal(await wallHeight.getAttribute('placeholder'), '225');
    await wallHeight.fill(String(height));
    await wallHeight.press('Enter');
    await page.locator('[data-hp="properties-panel"] [data-action="properties-save"]').click();
    await page.waitForFunction(() => !window.__card._editorRuntime.properties.fields.draft);
    const saved = await savedSpace();
    assert.deepEqual(wall(saved), { ...wall(baseline), height_cm: height });
    const kindInGraph = kind === 'contour' ? 'wall' : kind;
    assert.equal(saved.plan_graph.edges.find(edge => edge.kind === kindInGraph && edge.id === id).props.height_cm, height);
    await enterLoadedView();
    await enterMode('plan');
    await page.evaluate(() => window.__hpTest.setTool('select'));
    assert.equal(await selectWall(kind, id), true);
    assert.equal(await wallHeight.inputValue(), String(height));
    await wallHeight.fill('');
    await wallHeight.press('Enter');
    await page.locator('[data-hp="properties-panel"] [data-action="properties-save"]').click();
    await page.waitForFunction(() => !window.__card._editorRuntime.properties.fields.draft);
    assert.deepEqual(wall(await savedSpace()), wall(baseline));
  }
  results.segmentHeightSavesReopensAndClearsInPlanProperties = true;

  const writes = await page.evaluate(() => window.__heightWriteRequests);
  assert.ok(writes.length >= 5 && writes.every(request => request.scene_heights_api === 3));
  results.writesDeclareSceneHeightSupport = true;
  checkAll(results);
} finally {
  await finish(browser, results);
}
