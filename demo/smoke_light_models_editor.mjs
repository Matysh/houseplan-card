/**
 * #1778 AC1, AC3, AC6, AC12, AC26, AC30, AC31: a light becomes a catalogue lamp and back in the Devices editor.
 * The device dialog, both pickers, pointer and keyboard on the model, one write and one undo step per command.
 */
import { check, finish, launch } from './serve.mjs';
import { settingsSection } from './helpers/settings-section.mjs';
import { cm, furniture, mountLamps } from './helpers/light-models-fixture.mjs';

const { page, browser } = await launch({ width: 1200, height: 860 }, 1, [], { reducedMotion: 'reduce' });
const evaluate = (fn, arg) => page.evaluate(fn, arg);
const STRIP = { id: 's', points: [[cm(100), cm(600)], [cm(300), cm(600)]], marker: 'a', active: false };
await mountLamps(page, { strips: [STRIP], decor: [furniture('table', 'test_table', 700, 250, 160, 90, { height_cm: 75, elevation_cm: 0 }),
  furniture('loose', 'test_table_lamp', 700, 250, 40, 40, { elevation_cm: 75 })], markers: { a: { height_cm: 90 } } });
await evaluate(() => __hpTest.setMode('devices'));
await page.waitForTimeout(700);

const plan = () => evaluate(() => {
  const space = __card._serverCfg.spaces[0], lamp = space.decor.find(item => item.light?.marker === 'a');
  return { form: space.led_strips.some(s => s.marker === 'a' && s.active !== false) ? 'strip' : lamp?.light.active ? 'model' : 'icon', lamp, strip: space.led_strips[0],
    marker: __card._serverCfg.markers.find(m => m.id === 'a'), layout: __card._layout.a, writes: __lamps.writes };
});
// A write that this scenario refuses on purpose rejects its queue as well.
const settled = async () => { await evaluate(() => __hpTest.waitForWrites().catch(error => { if (!__lamps.fail) throw error; })); await page.waitForTimeout(250); };
const dialog = async id => {
  await evaluate(id => __card._editorRuntime._openMarkerDialog(__card._devices.find(device => device.id === id)), id);
  await settingsSection(page.locator('houseplan-card hp-dialog[data-kind=marker]'), 'appearance');
  await page.waitForSelector('[data-light-form]');
};
const choose = async form => { await dialog('a'); await page.click(`label:has([data-field="light-form"][data-value="${form}"])`); await settled(); };

await choose('model');
check('the first choice of a model opens the picker', await page.locator('hp-dialog[data-kind="light-picker"] [data-field="light-model"]').count(), 3);
const cancelled = await plan();
await page.keyboard.press('Escape'); await page.waitForTimeout(200);
check('AC3: a cancelled picker changes nothing', (await plan()).writes === cancelled.writes && (await plan()).form === 'icon');
await choose('model');
await page.click('[data-field="light-model"][data-value="test_pendant"]'); await settled();
const made = await plan();
check('3.2: the lamp stands at the icon in one write', [made.form, made.writes - cancelled.writes, (made.lamp.x + made.lamp.w / 2).toFixed(4), (made.lamp.y + made.lamp.h / 2).toFixed(4)].join(), 'model,1,1.0000,1.0000');
check('3.4: with the real catalogue size', [made.lamp.height_cm, made.lamp.elevation_auto, 'elevation_cm' in made.lamp].join(), '40,true,false');
check('AC31: the icon keeps its own height', made.marker.height_cm, 90);

// ---------------------------------------------------------------- all six transitions, undo and redo
const stored = value => JSON.stringify([value.lamp && { ...value.lamp, light: 0 }, { ...value.strip, active: 0 }, value.marker.height_cm, value.layout]);
const kept = stored(made);
for (const form of ['strip', 'model', 'icon', 'strip', 'icon', 'model']) {
  const before = await plan(); await choose(form); const after = await plan();
  check(`AC1: ${before.form} → ${form} is one write and keeps the rest`, after.form === form && after.writes === before.writes + 1 && stored(after) === kept);
}
await page.keyboard.press('Control+z'); await settled(); check('AC1: undo returns the icon', (await plan()).form, 'icon');
await page.keyboard.press('Control+Shift+z'); await settled(); check('AC1: redo returns the model', (await plan()).form === 'model' && stored(await plan()) === kept);
await evaluate(() => { __lamps.fail = true; });
await choose('icon'); check('AC3: a refused write keeps the model', (await plan()).form, 'model');
await evaluate(() => { __lamps.fail = false; });

// ---------------------------------------------------------------- the model is the handle
const hit = () => page.locator('[data-hp="lamp-hit"][data-id="a"]').boundingBox();
const centre = b => [b.x + b.width / 2, b.y + b.height / 2];
check('AC26: the model without an icon', await evaluate(() => [__card.shadowRoot.querySelectorAll('.lamp-top').length, __card.shadowRoot.querySelectorAll('[data-hp="device"][data-id="a"]').length].join()), '1,0');
await evaluate(() => __card._fitAll()); await page.waitForTimeout(300);
let [x, y] = centre(await hit());
await page.mouse.click(x, y); await page.waitForTimeout(300);
check('AC26: a click selects the device', await evaluate(() => __card._selId), 'a');
const start = await plan(); [x, y] = centre(await hit());
await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 90, y + 40, { steps: 6 }); await page.mouse.up(); await settled();
const moved = await plan();
check('3.7: a drag moves the model in one write and leaves the icon place', moved.lamp.x > start.lamp.x + .1 && moved.writes === start.writes + 1 && JSON.stringify(moved.layout) === JSON.stringify(start.layout));
const knob = centre(await page.locator('[data-hp="lamp-turn"]').boundingBox());
await page.mouse.move(...knob); await page.mouse.down(); await page.mouse.move(knob[0] + 80, knob[1] + 60, { steps: 6 }); await page.mouse.up(); await settled();
const turned = await plan();
check('3.7: the knob turns it in one write', !!turned.lamp.angle && turned.writes === moved.writes + 1 && Math.abs(turned.lamp.x - moved.lamp.x) < 1e-9);
await page.keyboard.press('ArrowRight'); await page.waitForTimeout(900); await settled();
check('3.7: an arrow key moves it one step', (await plan()).lamp.x > turned.lamp.x);

// ---------------------------------------------------------------- an item becomes a device
await evaluate(() => __hpTest.setMode('decor')); await page.waitForTimeout(500);
await evaluate(async () => { const lights = __card._lightEditor('smoke') ?? await new Promise(r => setTimeout(() => r(__card._lightEditor('smoke')), 800)); await lights.decorAction('light-link', __card._decorList.find(item => item.id === 'loose')); });
await page.waitForSelector('hp-dialog[data-kind="light-device-picker"]');
check('AC5: a device with a lamp cannot take a second one', await page.locator('[data-field="light-device"][data-value="a"]').isDisabled());
await page.click('[data-field="light-device"][data-value="b"]'); await settled();
const linked = await evaluate(() => __card._serverCfg.spaces[0].decor.find(item => item.id === 'loose'));
check('AC6: the item keeps its place, takes its real height and stands on the table by itself', [linked.light?.marker, linked.light?.active, linked.x.toFixed(4), linked.height_cm, linked.elevation_auto, linked.elevation_cm ?? 'auto'].join(),
  ['b', true, cm(680).toFixed(4), 50, true, 'auto'].join());
check('AC12: on the table', await evaluate(() => { const f = __card._fixture('b'); return [f.size.from, f.size.elevation].join(); }), 'support,75');
await evaluate(async () => { await __hpTest.setServerConfig(cfg => { cfg.spaces[0].decor = cfg.spaces[0].decor.filter(item => item.id !== 'table'); }); });
check('AC12: and on the floor when the table is gone', await evaluate(() => { const f = __card._fixture('b'); return [f.size.from, f.size.elevation].join(); }), 'floor,0');

// ---------------------------------------------------------------- "New device…" and the height of the lamp
for (const [what, typed, expected, refused] of [['an untouched field keeps the height', null, 120], ['a refused write is saved again with its lamp', null, 120, 'plan'], ['a refused position is saved again with its lamp', null, 120, 'position'], ['a typed height wins', '95', 95], ['an emptied field is automatic', '', 'auto']]) {
  await evaluate(async () => { await __hpTest.setServerConfig(cfg => {
    cfg.markers = cfg.markers.filter(marker => ['a', 'b', 'c'].includes(marker.id));
    cfg.spaces[0].decor = [...cfg.spaces[0].decor.filter(item => item.id !== 'wall'),
      { id: 'wall', kind: 'furniture', symbol: 'test_sconce', x: .5, y: .5, w: 40 / 240, h: 20 / 240, width_cm: 2, elevation_cm: 120 }];
  }); });
  await evaluate(() => __card._lightModels.newDevice('wall'));
  const form = page.locator('houseplan-card hp-dialog[data-kind=marker]'), height = form.locator('#marker-height');
  await height.waitFor({ state: 'attached' });
  check('AC6: the dialog shows the height of the lamp and the automatic one', [await height.inputValue(), await height.getAttribute('placeholder')].join(), '120,150');
  await settingsSection(form, 'basics'); await form.locator('#marker-name').fill('New sconce');
  if (typed !== null) { await settingsSection(form, 'appearance'); await height.fill(typed); }
  if (refused === 'position') {
    await evaluate(() => {
      const hass = __card.hass; let refuse = true; __lamps.places = [];
      __card.hass = { ...hass, callWS: async message => {
        if (message.type === 'houseplan/layout/update') {
          __lamps.places.push([message.device_id, JSON.stringify(message.pos)].join());
          if (refuse) { refuse = false; throw new Error('layout unavailable'); }
        }
        return hass.callWS(message);
      } };
    });
    await form.locator('[data-hp="dialog-confirm"]').click(); await settled();
    check('#2073: a refused position leaves the dialog open on the device that has the lamp', await evaluate(() => {
      const light = __card._serverCfg.spaces[0].decor.find(row => row.id === 'wall').light;
      return !!light && __card._markerDialog?.devId === light.marker && !__card._markerDialog.busy; }), true);
  }
  if (refused === 'plan') {
    await evaluate(() => { __lamps.fail = true; });
    await form.locator('[data-hp="dialog-confirm"]').click(); await settled();
    check('AC6: a refused write leaves the dialog open and the lamp free', await evaluate(() => [!!__card._markerDialog && !__card._markerDialog.busy, !!__card._serverCfg.spaces[0].decor.find(row => row.id === 'wall').light].join()), 'true,false');
    await evaluate(() => { __lamps.fail = false; });
  }
  await form.locator('[data-hp="dialog-confirm"]').click(); await settled();
  check(`AC6: ${what}`, await evaluate(() => { const item = __card._serverCfg.spaces[0].decor.find(row => row.id === 'wall'), marker = __card._serverCfg.markers.find(row => row.id === item.light?.marker);
    return [item.light?.active, item.elevation_cm ?? 'auto', marker?.name, marker?.height_cm ?? 'none'].join(); }), [true, expected, 'New sconce', 'none'].join());
  if (refused === 'position') check('#2073: one device, and its position is sent again', await evaluate(() => [
    __card._serverCfg.markers.filter(row => row.name === 'New sconce').length, __lamps.places.length, new Set(__lamps.places).size, !__card._markerDialog].join()), '1,2,1,true');
}
await finish(browser);
