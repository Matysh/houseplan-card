/**
 * #1778 AC2, AC10, AC11, AC13, AC21, AC25, AC27, AC28, AC32: a lamp that stands for a device, in View.
 * One command per press on the body or on the small icon, no room zoom, the state look, the light of a
 * lamp whose model file is missing, and no lamp code on a plan that has no linked lamp.
 */
import { check, finish, launch } from './serve.mjs';
import { installHpTestOnPage } from './helpers/hp-test.mjs';
import { furniture, LAMP_FILES, mountLamps } from './helpers/light-models-fixture.mjs';

const { page, browser } = await launch({ width: 1200, height: 860 }, 1, [], { reducedMotion: 'reduce' });
const evaluate = (fn, arg) => page.evaluate(fn, arg);
const chunks = [];
page.on('request', request => { if (/light-model-(?:runtime|editor)-/.test(request.url())) chunks.push(request.url()); });
const frame = () => evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const services = async run => { await evaluate(() => { __lamps.services.length = 0; }); await run(); await page.waitForTimeout(500); return evaluate(() => __lamps.services.join()); };
const box = selector => page.locator(selector).first().boundingBox();
const middle = b => [b.x + b.width / 2, b.y + b.height / 2];
const sameCall = value => /lamp_a$/.test(value) && !value.includes(',');

const lamp = (extra = {}) => furniture('l', 'test_pendant', 480, 330, 60, 60, { height_cm: 40, elevation_auto: true, ...extra });
const link = { light: { marker: 'a', active: true } };
const decorOf = decor => evaluate(async decor => { await __hpTest.setServerConfig(cfg => { cfg.spaces[0].decor = decor; }); }, decor);

const ceilingSettings = { wall_section_height_cm: 270 };
await mountLamps(page, { decor: [lamp({ elevation_auto: undefined })], settings: ceilingSettings });
await page.waitForTimeout(600);
check('AC25: an ordinary catalogue lamp loads no lamp code', chunks.length, 0);
check('AC25: and stays an ordinary item', await evaluate(() => __card.shadowRoot.querySelectorAll('[data-hp="lamp-hit"]').length), 0);

// ---------------------------------------------------------------- flat View
await decorOf([lamp(link)]);
await page.waitForSelector('[data-hp="lamp-hit"][data-id="a"]', { state: 'attached' });
await page.waitForTimeout(500);
check('only the View chunk is loaded', chunks.length === 1 && /light-model-runtime-/.test(chunks[0]));
const zoom = () => evaluate(() => [__card._zoom, __card._selId ?? null].join());
const before = await zoom();
check('AC28: the pointer over the model', await evaluate(() => getComputedStyle(__card.shadowRoot.querySelector('[data-hp="lamp-hit"]')).cursor), 'pointer');
check('AC10: a press on the model is one command', sameCall(await services(async () => page.mouse.click(...middle(await box('[data-hp="lamp-hit"][data-id="a"]'))))));
check('AC32: a press on the small icon is the same one command', sameCall(await services(async () => page.mouse.click(...middle(await box('[data-hp="device"][data-id="a"]'))))));
check('AC10: Enter on the small icon is one command', sameCall(await services(async () => { await page.locator('[data-hp="device"][data-id="a"]').focus(); await page.keyboard.press('Enter'); })));
check('AC28: no press moved the camera', await zoom(), before);
const corner = () => evaluate(() => {
  const root = __card.shadowRoot, icon = root.querySelector('[data-hp="device"][data-id="a"]').getBoundingClientRect(), body = root.querySelector('.lamp-top').getBoundingClientRect();
  const x = icon.x + icon.width / 2, y = icon.y + icon.height / 2;
  return { right: x > body.x + body.width * .9, above: y < body.y + body.height * .1, small: icon.width < root.querySelector('[data-hp="device"][data-id="b"]').getBoundingClientRect().width * .75 };
});
const placed = { right: true, above: true, small: true };
check('AC32: a small icon at the top right corner', await corner(), placed);
for (const angle of [90, 215]) { await decorOf([lamp({ ...link, angle })]); await frame(); check(`AC32: also for a model turned by ${angle}°`, await corner(), placed); }
await decorOf([lamp(link)]);
await evaluate(async () => { __lamps.set('light.lamp_a', 'unavailable'); await __card.updateComplete; });
check('AC11: an unavailable lamp shows its state on the model', await evaluate(() => __card.shadowRoot.querySelector('[data-hp="lamp-model"]').dataset.alert), 'unavailable');
await evaluate(async () => { __lamps.set('light.lamp_a', 'off'); await __card.updateComplete; });
check('AC11: and loses it when the device is back', await evaluate(() => __card.shadowRoot.querySelector('[data-hp="lamp-model"]').dataset.alert ?? ''), '');
await evaluate(async () => { await __hpTest.setServerConfig(cfg => { cfg.spaces[0].settings.hide_decor = true; cfg.spaces[0].decor.push({ ...cfg.spaces[0].decor[0], id: 'plain', x: .5, y: .5, light: undefined }); }); });
check('AC27: hidden decor keeps the lamp of a device', await evaluate(() => [__card._spaceDisplayForRender().hideDecor, __card.shadowRoot.querySelectorAll('.lamp-top').length,
  __card.shadowRoot.querySelectorAll('[data-hp="decor"][data-id="plain"]').length].join()), 'true,1,0');
await evaluate(async () => { await __hpTest.setServerConfig(cfg => { cfg.spaces[0].settings.hide_decor = false; cfg.spaces[0].decor.pop(); }); });
await decorOf([lamp({ light: { marker: 'a', active: false } })]); await frame();
check('AC2: a hidden model is neither drawn nor pressed', await evaluate(() => [...__card.shadowRoot.querySelectorAll('[data-hp="lamp-hit"], .lamp-top, [data-hp="decor"][data-id="l"]')].length), 0);

// ---------------------------------------------------------------- 3D
await decorOf([lamp(link)]);
await evaluate(async () => { await __hpTest.setVolumetricView(true); __card._fitAll(); });
const painted = () => page.waitForFunction(() => { const h = __card._plan3dHost; return h?.canvas?.hasAttribute('data-hp-plan-3d-ready') && h.viewport.painted === h.viewport.frame && !__card._cameraTransition.target; });
await page.waitForFunction(() => __card._fixture('a')?.shown); await painted(); await page.waitForTimeout(400);
const body = () => evaluate(() => {
  const h = __card._plan3dHost, r = h.canvas.getBoundingClientRect(), hits = [];
  for (let y = r.top + 4; y < r.bottom; y += 6) for (let x = r.left + 4; x < r.right; x += 6) if (h.pick(x, y) === 'a') hits.push([x, y]);
  return hits[hits.length >> 1];
});
const at = await body();
check('AC10: the painted body is pickable', !!at);
const space = await evaluate(() => JSON.stringify([__card._zoom, __card._view]));
check('AC10: a press on the painted body is one command', sameCall(await services(() => page.mouse.click(...at))));
check('AC28: and moves neither room nor camera', await evaluate(() => JSON.stringify([__card._zoom, __card._view])), space);
await page.mouse.move(at[0] + 1, at[1]); await frame();
check('AC28: the pointer over the painted body', await evaluate(() => { const s = __card.shadowRoot; return [...s.querySelectorAll('.stage, .stage canvas')].some(el => getComputedStyle(el).cursor === 'pointer'); }));
const probes = at => evaluate(([x, y]) => {
  const h = __card._plan3dHost, own = Object.getPrototypeOf(h).pickPaintedDevice; let count = 0;
  h.pickPaintedDevice = function (...args) { count++; return own.apply(this, args); };
  try { return [__card._lampAt({ clientX: x, clientY: y, pointerType: 'mouse' })?.id ?? 'none', count]; } finally { delete h.pickPaintedDevice; }
}, at);
const edge = await evaluate(([x, y]) => { // the first empty pixel left of the body
  const h = __card._plan3dHost; let left = x; while (h.pick(left, y) === 'a') left--; return [left - 1, y];
}, at);
const away = await evaluate(() => { const r = __card._plan3dHost.canvas.getBoundingClientRect(); return [r.left + 12, r.top + 12]; });
const beside = await probes(edge);
check('AC28: a near miss still finds the lamp', beside[0] === 'a' && beside[1] > 0 && beside[1] <= 8);
check('AC28: away from the lamps nothing is probed', (await probes(away)).join(), 'none,0');
check('4.2: the keyboard reaches the lamp once', sameCall(await services(async () => { await page.locator('.lamp-target[data-id="a"]').focus(); await page.keyboard.press('Enter'); })));
check('no ordinary icon over the shown model', await evaluate(() => __card.shadowRoot.querySelectorAll('[data-hp="device"][data-id="a"]:not(.lamp-target)').length), 0);

const floor = () => evaluate(async () => {
  await new Promise(resolve => setTimeout(resolve, 900));
  const h = __card._plan3dHost; h.viewport.render?.();
  const world = h.presentation.world;
  return { lights: world.lights.filter(light => !light.sun && light.intensity > .001).map(light => [Math.round(light.x ?? light.position?.[0] ?? 0), Math.round((light.height ?? 0))].join(':')) };
});
const level = async clip => {
  const data = (await page.screenshot({ clip })).toString('base64');
  return evaluate(async data => {
    const image = new Image(); image.src = 'data:image/png;base64,' + data; await image.decode();
    const canvas = new OffscreenCanvas(image.width, image.height), context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, image.width, image.height).data; let sum = 0;
    for (let i = 0; i < pixels.length; i += 4) sum += pixels[i] + pixels[i + 1] + pixels[i + 2];
    return sum / (pixels.length / 4) / 3;
  }, data);
};
const under = await evaluate(() => {
  const h = __card._plan3dHost, r = h.canvas.getBoundingClientRect(), { camera } = h.viewport.painted, [x, , z] = __card._fixture('a').emission.source;
  const p = camera.position.clone().set(x, 0, z).project(camera);
  return { x: Math.round(r.left + (p.x + 1) * r.width / 2) - 12, y: Math.round(r.top + (1 - p.y) * r.height / 2) - 8, width: 24, height: 16 };
});
const set = value => evaluate(async value => { __lamps.set('light.lamp_a', value); await __card.updateComplete; }, value);
await set('off'); await page.waitForTimeout(900); const dark = await level(under);
await set('on'); await page.waitForTimeout(900); const lit = await level(under), on = await floor();
check(`AC18: the lamp lights the floor under itself (${dark.toFixed(1)} → ${lit.toFixed(1)})`, lit > dark * 1.25);
console.log('light sources', on.lights);
check('AC19: one light source for one device', on.lights.length, 1);
await set('unavailable'); await page.waitForTimeout(900);
check('AC11: an unavailable lamp gives no light and has a small icon', Math.abs(await level(under) - dark) < 3 && await evaluate(() => __card.shadowRoot.querySelectorAll('[data-lamp-alert="a"].unavailable').length) === 1);
await set('on');

// The actual scene submits both models to the painter at the authored cut.
const ceiling = async (cm, height, explicit) => {
  await evaluate(async ({ cm, height, explicit, records }) => {
    await __hpTest.setServerConfig(cfg => {
      cfg.spaces[0].settings.wall_section_height_cm = cm;
      cfg.spaces[0].decor = records;
    });
  }, { cm, height, explicit, records: [
    lamp({ ...link, height_cm: height, elevation_cm: explicit }),
    furniture('flush', 'test_flush', 620, 330, 45, 45),
  ] });
  await page.waitForFunction(([cm, bottom]) => {
    const h = __card._plan3dHost, models = h?.presentation?.world?.modelShapes;
    return models?.some(model => model.id === 'l' && model.elevation_cm === bottom)
      && models.some(model => model.id === 'flush' && model.elevation_cm === cm - 12);
  }, [cm, explicit ?? cm - height]);
  await painted();
  return evaluate(() => {
    const unit = __card._lampUnit, h = __card._plan3dHost, fixture = __card._fixture('a');
    const models = h.presentation.world.modelShapes;
    const top = id => { const m = models.find(model => model.id === id); return m.height_cm + m.elevation_cm; };
    return [top('l'), top('flush'), Math.round(fixture.emission.source[1] / unit), Math.round(h.presentation.physical.wallHeight / unit)];
  });
};
check('#2134 pendant and standalone flush mount meet the wall cut', await ceiling(270, 40), [270, 270, 230, 270]);
check('#2134 both models and the linked source move with the cut', await ceiling(300, 40), [300, 300, 260, 300]);
check('#2134 a taller pendant still meets the cut', await ceiling(300, 60), [300, 300, 240, 300]);
check('#2134 explicit zero puts the pendant on the floor', await ceiling(300, 60, 0), [60, 300, 0, 300]);
check('#2134 clearing manual height restores ceiling placement', await ceiling(300, 60), [300, 300, 240, 300]);

// ---------------------------------------------------------------- a missing model file
await page.reload(); await page.waitForFunction(() => window.__card?._loadOk);
await installHpTestOnPage(page);
await page.unroute(LAMP_FILES);
await mountLamps(page, { decor: [lamp(link)], broken: true, settings: ceilingSettings });
await evaluate(async () => { __lamps.set('light.lamp_a', 'on'); await __hpTest.setVolumetricView(true); __card._fitAll(); });
await painted(); await page.waitForTimeout(1500);
check('AC21: without the file the icon works at the point of light', await evaluate(() => [__card._fixture('a')?.shown, __card.shadowRoot.querySelectorAll('[data-hp="device"][data-id="a"]').length].join()), 'false,1');
check('AC21: the light stays', (await floor()).lights, on.lights);
check('AC21: the choice stays in the plan', await evaluate(() => __card._serverCfg.spaces[0].decor[0].light.active), true);
await finish(browser);
