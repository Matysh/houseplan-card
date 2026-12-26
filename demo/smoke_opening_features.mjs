/** #1024: native parent/nested forms, persisted writer and current live state. */
import assert from 'node:assert/strict';
import { launch, finish } from './serve.mjs';
import { currentGraphFixture } from './helpers/graph-fixture.mjs';
import { prepareDesktopControls } from './helpers/desktop-controls.mjs';
import { wallKey } from '../test-build/wall-thickness.js';
import { projectViewPlanPair } from '../test-build/view-source-coordinates.js';
import { openingHitPoint } from './helpers/opening-hit.mjs';

const fixtureScale = 5;
const poly = [[.1,.1],[.9,.1],[.9,.8],[.1,.8]];
const legacy = currentGraphFixture({ spaces: [{ id: 'f1', title: 'Opening features', cell_cm: fixtureScale,
  rooms: [{ id: 'room', name: 'Room', poly }],
  walls: poly.map((a, i) => { const b = poly[(i + 1) % poly.length]; return { a, b, cm:20, key:wallKey(a,b,1/240) }; }),
  openings: [{ id: 'window', type: 'window', x: .4, y: .1, angle: 0, length: .2 },
    { id: 'door', type: 'door', x: .4, y: .8, angle: 0, length: .1 },
    { id: 'gate', type: 'gate', x: .65, y: .8, angle: 0, length: .15,
      opening_features: { version: 1, mechanism: 'slide', slide_direction: 'start', manual: 'open' } }],
}], markers: [], settings: { filter_seeded: true } });
const { config } = projectViewPlanPair(legacy, {});
const { page, browser } = await launch({ width: 1600, height: 1100 });
page.setDefaultTimeout(10000);
try {
  await prepareDesktopControls(page);
  await page.evaluate(async config => {
    const c = window.__card, call = c.hass.callWS.bind(c.hass);
    window.__featureWrites = [];
    window.__featureApi = 1;
    c.hass = { ...c.hass, callWS: async message => {
      if (message.type === 'houseplan/config/set') window.__featureWrites.push(structuredClone(message));
      const response = await call(message);
      return message.type === 'houseplan/config/get' ? { ...response, opening_features_api: window.__featureApi } : response;
    } };
    await window.__hpTest.setServerConfig(config);
    await window.__hpTest.switchSpace('f1');
    await window.__hpTest.setMode('plan'); await window.__hpTest.setTool('select');
    await window.__hpTest.waitForWrites();
    window.__featureWrites = [];
  }, config);
  const card = page.locator('houseplan-card');
  await card.locator('[data-hp="zoom-fit"]').click();
  await page.evaluate(() => window.__hpTest.settled());
  const dialog = () => card.locator('hp-dialog[data-kind="opening"]');
  const settle = () => page.evaluate(() => window.__hpTest.settled());
  const writes = () => page.evaluate(() => window.__featureWrites.length);
  const saved = () => page.evaluate(() => structuredClone(window.__card._serverCfg.spaces.find(s => s.id === 'f1').openings));
  const open = async id => {
    const point = await openingHitPoint(card.locator(`[data-hp="opening"][data-id="${id}"] > .op-hit`));
    await page.mouse.dblclick(point.x, point.y); await dialog().waitFor(); await settle();
  };
  const choose = async (field, text) => {
    const control = dialog().locator(`hp-settings-select:has(select[name="${field}"])`);
    await control.locator('button').click();
    await control.getByRole('option', { name:text, exact:true }).click(); await settle();
  };
  const baseline = await saved();
  await open('window');
  assert.equal(await dialog().locator('[data-action="opening-leaf-edit"]').count(), 2);
  await dialog().locator('[data-action="opening-leaf-edit"]').first().click(); await settle();
  await choose('opening-leaf-hinge', 'Opens upward');
  await choose('opening-leaf-position', 'Open');
  await dialog().locator('[data-hp="dialog-confirm"]').click(); await settle();
  assert.equal(await writes(), 0, 'nested Done does not write');
  await dialog().locator('[data-action="opening-leaf-edit"]').first().click(); await settle();
  await choose('opening-leaf-hinge', 'Right');
  await page.keyboard.press('Escape'); await settle();
  assert.equal(await dialog().count(), 1, 'Escape cancels only the nested form');
  await dialog().locator('[data-action="opening-leaf-edit"]').first().click(); await settle();
  assert.equal(await dialog().locator('select[name="opening-leaf-hinge"]').inputValue(), 'top');
  await dialog().getByRole('button', { name: 'Cancel', exact: true }).click(); await settle();
  await dialog().locator('[data-hp="dialog-confirm"]').click();
  await page.evaluate(() => window.__hpTest.waitForWrites()); await settle();
  const accepted = await saved();
  if (await writes() !== 1) console.log('save diagnostics', await page.evaluate(() => ({
    draft: window.__card._openingDialog, toast: window.__card._toast,
    spaceH: window.__card._spaceH, saved: JSON.stringify(window.__card._curSpaceCfg),
    text: window.__card.renderRoot.textContent.slice(-1800),
  })));
  assert.equal(await writes(), 1);
  assert.equal(accepted[0].opening_features.leaves[0].hinge, 'top');
  assert.equal(accepted[0].opening_features.leaves[0].manual, 'open');
  assert.equal('contact' in accepted[0], false);
  assert.equal(await page.evaluate(() => window.__featureWrites[0].opening_features_api), 1);
  await page.keyboard.press('Control+z'); await page.evaluate(() => window.__hpTest.waitForWrites()); await settle();
  assert.deepEqual(await saved(), baseline, 'Undo restores implicit old form');
  await page.keyboard.press('Control+y'); await page.evaluate(() => window.__hpTest.waitForWrites()); await settle();
  assert.deepEqual(await saved(), accepted, 'Redo restores the whole nested configuration');
  await open('window');
  await dialog().locator('[data-action="opening-leaf-add"]').click(); await settle();
  await dialog().getByRole('button', { name: 'Cancel', exact: true }).click(); await settle();
  assert.deepEqual(await saved(), accepted, 'parent Cancel discards leaf count changes');
  await open('window');
  await dialog().locator('[data-action="opening-leaf-add"]').click(); await settle();
  await dialog().locator('[data-action="opening-leaf-add"]').click(); await settle();
  assert.equal(await dialog().locator('[data-action="opening-leaf-edit"]').count(), 4);
  assert.equal(await dialog().locator('[data-action="opening-leaf-add"]').isDisabled(), true);
  await dialog().locator('[data-action="opening-leaf-edit"]').last().click(); await settle();
  const contact = await dialog().locator('select[name="opening-leaf-contact"] option').evaluateAll(options =>
    options.filter(option => option.value).map(option => ({value:option.value,label:option.textContent}))[0]);
  assert.ok(contact, 'fixture exposes a real compatible sensor');
  await choose('opening-leaf-contact', contact.label);
  assert.equal(await dialog().locator('select[name="opening-leaf-position"]').isDisabled(), true);
  const beforeState = await writes();
  await page.evaluate(id => {
    const card=window.__card, source=card.hass.states[id];
    card.hass={...card.hass,states:{...card.hass.states,[id]:{...source,state:'unavailable'}}};
  },contact.value); await settle();
  assert.equal(await dialog().locator('select[name="opening-leaf-position"]').inputValue(),'unknown');
  assert.equal(await dialog().locator('.op-leaf-unknown').count(),1);
  assert.equal(await writes(),beforeState,'a live source change is not a config write');
  await page.keyboard.press('Escape'); await settle();
  await dialog().getByRole('button',{name:'Cancel',exact:true}).click();await settle();
  const width = dialog().locator('[data-field="opening-length"]');
  const gap = dialog().locator('[data-field="opening-gap"]');
  const confirm = dialog().locator('[data-hp="dialog-confirm"]');
  const acceptGeometry = async () => {
    await confirm.click();
    await page.evaluate(() => window.__hpTest.waitForWrites());
    await settle();
    assert.equal(await dialog().count(), 0);
    return (await saved()).find(opening => opening.id === 'door');
  };
  await open('door');
  const original = (await saved()).find(opening => opening.id === 'door');
  const initialWidth = Number(await width.inputValue());
  const initialGap = Number(await gap.inputValue());
  assert.ok(initialWidth > 25 && initialGap > 5, 'the fixture has room to change both dimensions');
  await width.fill(String(initialWidth - 5));
  const resized = await acceptGeometry();
  assert.deepEqual([resized.x, resized.y], [original.x, original.y], 'width-only edits keep the centre');
  assert.ok(resized.length < original.length);
  await open('door');
  await width.fill(String(initialWidth));
  await gap.fill('10000');
  assert.equal(await confirm.isDisabled(), true);
  assert.deepEqual((await saved()).find(opening => opening.id === 'door'), resized);
  const requestedGap = initialGap - 5;
  await gap.fill(String(requestedGap));
  const positioned = await acceptGeometry();
  assert.equal(positioned.length, original.length);
  assert.notEqual(positioned.x, original.x);
  await page.keyboard.press('Control+z');
  await page.evaluate(() => window.__hpTest.waitForWrites());
  assert.deepEqual((await saved()).find(opening => opening.id === 'door'), resized, 'undo restores width and position together');
  await open('door');
  await gap.fill(String(requestedGap));
  await dialog().getByRole('button', { name: 'Cancel', exact: true }).click();
  assert.deepEqual((await saved()).find(opening => opening.id === 'door'), resized);

  // A new authoritative read revokes capabilities; UI must not retain an old
  // permission merely because this card previously saw a compatible backend.
  await page.evaluate(async()=>{
    window.__featureApi = undefined;
    await window.__hpTest.setServerConfig(structuredClone(window.__card._serverCfg));
  });
  await open('window');
  assert.equal(await dialog().locator('[data-hp="dialog-confirm"]').isDisabled(),true);
  assert.equal(await dialog().locator('[data-action="opening-leaf-add"]').isDisabled(),true);
  await dialog().getByRole('button',{name:'Cancel',exact:true}).click();await settle();
  await open('door');
  await dialog().locator('[data-hp="dialog-confirm"]').click();
  await page.evaluate(()=>window.__hpTest.waitForWrites());await settle();
  assert.equal('opening_features' in (await saved()).find(opening=>opening.id==='door'),false,
    'ordinary legacy Save does not materialize a feature namespace');
  await page.evaluate(async()=>{
    window.__featureApi=1;
    await window.__hpTest.setServerConfig(structuredClone(window.__card._serverCfg));
  });
  await open('window');await dialog().locator('[data-action="opening-leaf-edit"]').first().click();await settle();
  const beforeDelete=await writes();
  await page.evaluate(()=>window.__hpTest.setServerConfig(config=>{
    const space=config.spaces.find(space=>space.id==='f1');
    space.openings=space.openings.filter(opening=>opening.id!=='window');return config;
  }));await settle();
  assert.equal(await dialog().count(),0,'remote parent deletion retires the nested draft');
  assert.equal((await saved()).some(opening=>opening.id==='window'),false);
  assert.equal(await writes(),beforeDelete,'retiring a remote-deleted draft cannot recreate its parent');
  // These sources deliberately have no marker, HA Area or device sibling.
  // They must enter the same immutable frame as the opening, not just dialogs.
  await page.evaluate(async config=>{
    const c=window.__card;
    c.hass={...c.hass,states:{...c.hass.states,
      'binary_sensor.only_opening':{state:'off',attributes:{}},
      'cover.only_shade':{state:'closed',attributes:{}},
    }};
    const next=structuredClone(config);
    next.spaces[0].openings[0].opening_features={version:1,side:'negative',leaves:[
      {id:'off-plan-leaf',hinge:'start',contact:'binary_sensor.only_opening',
        shade:{enabled:true,contact:'cover.only_shade'}},
    ]};
    await window.__hpTest.setServerConfig(next);await window.__hpTest.setMode('view');
  },config);
  await page.waitForFunction(()=>!window.__card._modeTransitionBusy);await settle();
  const painted=()=>card.locator('[data-hp="opening"][data-id="window"]');
  assert.equal(await painted().locator('.op-leaf-unknown').count(),0,'unplaced source is known on the actual plan');
  const closed=await painted().locator('.op-leaf').first().getAttribute('style');
  assert.equal(await painted().locator('.op-shade-indicator path').getAttribute('data-icon'),'mdi:weather-sunny-off');
  const beforeForeign=await writes();
  await page.evaluate(()=>{
    const c=window.__card;c.hass={...c.hass,states:{...c.hass.states,
      'binary_sensor.only_opening':{state:'on',attributes:{}},
      'cover.only_shade':{state:'open',attributes:{}},
    }};
  });await settle();
  assert.notEqual(await painted().locator('.op-leaf').first().getAttribute('style'),closed);
  assert.equal(await painted().locator('.op-shade-indicator path').getAttribute('data-icon'),'mdi:weather-sunny');
  assert.equal(await writes(),beforeForeign,'external source updates are read-only');
  const gate = card.locator('[data-hp="opening"][data-id="gate"]');
  assert.match(await gate.locator('.op-leaf').getAttribute('style'), /translateX\(-[1-9]/,
    'existing lateral gate still slides along the wall');
  await page.evaluate(async () => { await window.__hpTest.setMode('plan'); await window.__hpTest.setTool('select'); });
  await page.waitForFunction(() => !window.__card._modeTransitionBusy); await settle();
  await open('door');
  await choose('opening-mechanism', 'Sliding');
  assert.deepEqual(await dialog().locator('select[name="opening-slide-direction"] option')
    .evaluateAll(options => options.map(option => option.value).filter(Boolean)), ['start', 'end']);
  await dialog().getByRole('button', { name: 'Cancel', exact: true }).click(); await settle();
  await open('gate');
  await choose('opening-slide-direction', 'Up');
  await choose('opening-position', 'Closed');
  await dialog().locator('[data-hp="dialog-confirm"]').click();
  await page.evaluate(() => window.__hpTest.waitForWrites()); await settle();
  assert.equal((await saved()).find(opening => opening.id === 'gate').opening_features.slide_direction, 'up');
  await page.evaluate(() => window.__hpTest.setServerConfig(structuredClone(window.__card._serverCfg)));
  await open('gate');
  assert.equal(await dialog().locator('select[name="opening-slide-direction"]').inputValue(), 'up');
  await choose('opening-mechanism', 'Swing');
  assert.equal(await dialog().locator('select[name="opening-slide-direction"]').count(), 0);
  await dialog().getByRole('button', { name: 'Cancel', exact: true }).click(); await settle();
  await page.evaluate(() => window.__hpTest.setMode('view'));
  await page.waitForFunction(() => !window.__card._modeTransitionBusy); await settle();
  assert.equal(await gate.locator('.op-leaf').count(), 1);
  const gateManual = position => page.evaluate(position => window.__hpTest.setServerConfig(config => {
    config.spaces[0].openings.find(opening => opening.id === 'gate').opening_features.manual = position;
    return config;
  }), position);
  await gateManual('open'); await settle();
  assert.equal(await gate.locator('.op-leaf').count(), 0, 'flat plan leaves the upward opening clear');
  await page.evaluate(() => window.__hpTest.setVolumetricView(true));
  await card.locator('canvas[data-hp-plan-3d-ready]').waitFor();
  const gateVolume = () => page.evaluate(() => {
    const host = window.__card._plan3dHost;
    const gate = host.world.liftingGates.get('gate');
    return { position: gate?.shown, meshes: gate?.group.children.length,
      aperture: host.presentation.world.physical.openings.find(opening => opening.id === 'gate') };
  });
  const volumeAt = amount => page.waitForFunction(amount => {
    const gate = window.__card._plan3dHost?.world.liftingGates.get('gate');
    return gate?.shown === amount;
  }, amount);
  await volumeAt(1);
  const openVolume = await gateVolume();
  assert.equal(openVolume.meshes, 0);
  assert.ok(openVolume.aperture);
  await gateManual('closed'); await volumeAt(0);
  const closedVolume = await gateVolume();
  assert.ok(closedVolume.meshes > 0);
  assert.deepEqual(closedVolume.aperture, openVolume.aperture);
  await page.evaluate(() => window.__hpTest.setServerConfig(config => {
    const gate = config.spaces[0].openings.find(opening => opening.id === 'gate');
    gate.contact = 'binary_sensor.only_opening';
    gate.opening_features.manual = 'open';
    return config;
  }));
  const contactState = state => page.evaluate(state => {
    const card = window.__card, entity = 'binary_sensor.only_opening';
    card.hass = { ...card.hass, states: { ...card.hass.states, [entity]: { ...card.hass.states[entity], state } } };
  }, state);
  const sampled = () => page.evaluate(() => {
    const host = window.__card._plan3dHost;
    if (window.__gateDrawHost !== host) {
      window.__gateDrawHost = host;
      const draw = host.world.drawGateLifts.bind(host.world);
      host.world.drawGateLifts = time => {
        const active = draw(time);
        window.__gateFrames.push(host.world.liftingGates.get('gate')?.shown);
        return active;
      };
    }
    window.__gateFrames = [];
  });
  const midFrame = () => page.evaluate(() => window.__gateFrames.some(value => value > 0 && value < 1));
  await volumeAt(1);
  await sampled(); await contactState('off'); await volumeAt(0);
  assert.equal(await midFrame(), true, 'the contact lowers the gate through intermediate WebGL positions');
  await sampled(); await contactState('on'); await volumeAt(1);
  assert.equal(await midFrame(), true, 'the contact raises the gate through intermediate WebGL positions');
  await page.evaluate(() => window.__hpTest.setVolumetricView(false)); await settle();
  await gate.locator('.op-leaf').waitFor({ state: 'detached' });
  await contactState('off');
  await gate.locator('.op-leaf').waitFor({ state: 'visible' });
  assert.equal(await page.evaluate(() => window.__serviceCalls.length), 0, 'editing never commands a real entity');
} finally { await finish(browser, {}); }
