import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { launch, checkAll, finish } from './serve.mjs';
import { currentGraphFixture } from './helpers/graph-fixture.mjs';
import { makeStaticWallOpeningsFixture } from './fixtures/static-wall-openings.mjs';
import { prepareDesktopControls } from './helpers/desktop-controls.mjs';

const authored = makeStaticWallOpeningsFixture();
Object.assign(authored.spaces[0].openings.find(opening => opening.id === 'shared-window'),
  { angle: -90, contact: null, lock: null });
const secondFloor = structuredClone(authored.spaces[0]);
secondFloor.id = 'f2';
secondFloor.title = 'Second floor';
secondFloor.settings.wall_section_height_cm = 110;
authored.spaces.push(secondFloor);
authored.spaces[0].decor = [
  { id: 'desk', kind: 'furniture', symbol: 'desk', x: .3, y: .31, w: .16, h: .11, height_cm: 84, elevation_cm: 12 },
  { id: 'tv', kind: 'furniture', symbol: 'tv', x: .34, y: .345, w: .08, h: .04 },
];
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
  await page.evaluate(async config => {
    const card = window.__card;
    const callWS = card.hass.callWS.bind(card.hass);
    window.__heightWriteRequests = [];
    card.hass = { ...card.hass, callWS: async request => {
      if (request.type === 'houseplan/config/set') window.__heightWriteRequests.push(structuredClone(request));
      const result = await callWS(request);
      return request.type === 'houseplan/config/get'
        ? { ...result, opening_features_api: 1, scene_heights_api: 1 } : result;
    } };
    await window.__hpTest.setServerConfig(config);
    await window.__hpTest.switchSpace('f1');
  }, fixture);

  const space = dialog('space');
  await page.evaluate(async () => {
    window.__card._openSpaceDialog('edit', 'f1');
    await window.__hpTest.settled();
  });
  await space.locator('[data-hp="settings-section"][data-section="appearance"]').click();
  const cut = field(space, 'wall-section-height');
  assert.equal(await cut.getAttribute('placeholder'), '140');
  await expectInvalid(space, cut, '0');
  await cut.fill('225');
  await save(space, value => value.settings.wall_section_height_cm === 225, 'The wall cut did not save');
  assert.equal((await savedSpace('f2')).settings.wall_section_height_cm, 110);
  await page.evaluate(async () => {
    await window.__hpTest.switchSpace('f2');
    window.__card._openSpaceDialog('edit', 'f2');
  });
  await space.locator('[data-hp="settings-section"][data-section="appearance"]').click();
  assert.equal(await cut.inputValue(), '110');
  await space.locator('button[data-hp="dialog-cancel"]:not(.close)').click();
  await page.evaluate(() => window.__hpTest.switchSpace('f1'));
  results.wallCutWritesPerSpace = true;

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
  await editOpening('outer-gate');
  assert.equal(await openingHeight.count(), 0);
  await opening.locator('button[data-hp="dialog-cancel"]:not(.close)').click();
  results.windowHeightIndependentAndResettable = true;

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
  await furnitureHeight.fill('76.5');
  await furnitureElevation.fill('15');
  const actor = space => space.decor.find(item => item.id === 'tv');
  const furnitureSaved = actor(await save(furniture, value => {
    const row = actor(value);
    return row.height_cm === 76.5 && row.elevation_cm === 15;
  }, 'Furniture dimensions did not save'));
  await page.evaluate(async () => {
    const card = window.__card;
    card._decorSel = 'tv';
    card.requestUpdate();
    await window.__hpTest.settled();
  });
  await page.locator('[data-action="decor-place-on"]').click();
  for (let attempts = 0; attempts < 120 && actor(await savedSpace()).elevation_cm !== 96; attempts++) await delay(50);
  assert.deepEqual(actor(await savedSpace()), { ...furnitureSaved, elevation_cm: 96 });
  results.furnitureSupportChangesHeightOnce = true;
  const writes = await page.evaluate(() => window.__heightWriteRequests);
  assert.ok(writes.length >= 5 && writes.every(request => request.scene_heights_api === 1));
  results.writesDeclareSceneHeightSupport = true;
  checkAll(results);
} finally {
  await finish(browser, results);
}
