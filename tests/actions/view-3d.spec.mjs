// The same flat in 3D (houseplan-card#1922): every object stands where the plan
// says, a change made in an editor reaches 3D, and 3D answers the mouse.
// Points are centimetres of the plan; heights are centimetres above the floor.
import { BACKDROP } from '../lib/actions-flat.mjs';
import { expect, test } from '../lib/actions.mjs';
import { currentSpace } from '../lib/plan.mjs';
import { colourAt, heightOf, onScreen, painted } from '../lib/scene-3d.mjs';

const SOFA = [70, 515]; // the left seat: the middle of the sofa is the gap between two
const WALL = 140; // walls are cut at this height so that rooms can be seen

/** The flat with 3D on; `editor` starts in an editor, which is always flat. */
async function open(plan, editor, { stairsTo, ...options } = {}) {
  await plan.prepare({ volume: true, stairsTo });
  // the software renderer of a test machine draws a smaller picture in time
  await plan.page.setViewportSize({ width: 1280, height: 800 });
  await plan.open(editor, editor ? options : { ...options, area: null });
  if (!editor) await painted(plan.host);
  else if (editor === 'plan') await plan.tool('select');
}
/** Every object ends where it should: inside there is something, a little outside nothing. */
async function footprint(plan, part, [x1, y1, x2, y2], inside = 6, outside = 12) {
  for (const [x, y] of [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]) {
    const [dx, dy] = [x === x1 ? 1 : -1, y === y1 ? 1 : -1];
    expect(await heightOf(plan.host, part, [x + dx * inside, y + dy * inside]), `${part} in the corner ${x}, ${y}`).toBeGreaterThan(0);
    expect(await heightOf(plan.host, part, [x - dx * outside, y - dy * outside]), `${part} outside the corner ${x}, ${y}`).toBeNull();
  }
}
const heights = async (plan, part, points) => Object.fromEntries(await Promise.all(Object.entries(points).map(async ([name, at]) => [name, await heightOf(plan.host, part, at)])));
const differs = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

test('3d walls · shown', async ({ plan }) => {
  await open(plan);
  expect(await heights(plan, 'walls', { outer: [300, 0], shared: [400, 50], corner: [700, 300], partition: [100, 200], column: [660, 40], floor: [300, 220], garden: [240, 450] }))
    .toEqual({ outer: WALL, shared: WALL, corner: WALL, partition: WALL, column: WALL, floor: 0, garden: null });
  for (const id of ['living', 'bedroom']) await expect(plan.host.locator(plan.selector.hook('room-label', { id })).first()).toBeVisible();
  await plan.evidence();
});
test('3d walls · change', async ({ plan }) => {
  await open(plan, 'plan');
  await plan.select([100, 200]);
  await plan.properties({ height_cm: 90 });
  await plan.select([300, 0]);
  await plan.properties({ cm: 40 });
  await plan.look3d();
  // the partition is lower, the outer wall reaches 20 cm to each side
  expect(await heights(plan, 'walls', { partition: [100, 200], inner: [300, 18], beyond: [300, 24] })).toEqual({ partition: 90, inner: WALL, beyond: 0 });
  await plan.evidence();
});

test('3d openings · shown', async ({ plan }) => {
  await open(plan);
  const got = await heights(plan, 'walls', { passage: [550, 300], besidePassage: [605, 300], gate: [150, 300], besideGate: [265, 300], window: [700, 150], besideWindow: [700, 225] });
  expect(got).toEqual({ passage: 0, besidePassage: WALL, gate: 0, besideGate: WALL, window: expect.any(Number), besideWindow: WALL });
  expect(got.window, 'the wall under the window').toBeGreaterThan(20);
  expect(got.window, 'the wall under the window').toBeLessThan(120);
  await plan.evidence();
});
test('3d openings · change', async ({ plan }) => {
  await open(plan, 'plan');
  await plan.drag([550, 300], [620, 300]);
  await plan.properties({ length: 60 });
  await plan.look3d();
  expect(await heights(plan, 'walls', { before: [550, 300], now: [620, 300], beside: [660, 300] })).toEqual({ before: WALL, now: 0, beside: WALL });
  await plan.evidence();
});

test('3d stairs · shown', async ({ plan }) => {
  await open(plan);
  const steps = await heights(plan, 'stairs', { first: [450, 60], middle: [530, 60], last: [610, 60], beside: [530, 115] });
  expect(steps).toEqual({ first: expect.any(Number), middle: expect.any(Number), last: WALL, beside: null });
  expect(steps.first).toBeLessThan(steps.middle);
  expect(steps.middle).toBeLessThan(steps.last);
  expect(await heightOf(plan.host, 'models', [500, 170]), 'the spiral stairs').toBeGreaterThan(5);
  await plan.evidence();
});
test('3d stairs · change', async ({ plan }) => {
  await open(plan, 'plan');
  await plan.select([560, 75]);
  await plan.properties({ stair_height: 90, x: 540 });
  await plan.look3d();
  expect(await heights(plan, 'stairs', { last: [625, 60], before: [443, 60] })).toEqual({ last: 90, before: null });
  await plan.evidence();
});

test('3d skylight · shown', async ({ plan }) => {
  await open(plan);
  expect(await heightOf(plan.host, 'skylights', [60, 80]), 'above the walls').toBeGreaterThan(WALL);
  expect(await heightOf(plan.host, 'skylights', [130, 80])).toBeNull();
  await plan.evidence();
});

test('3d strip · shown', async ({ plan }) => {
  await open(plan);
  expect(await heights(plan, 'strips', { on: [250, 40], end: [355, 40], beside: [250, 55], after: [370, 40] }))
    .toEqual({ on: expect.any(Number), end: expect.any(Number), beside: null, after: null });
  await plan.evidence();
});
test('3d strip · change', async ({ plan }) => {
  await open(plan, 'devices');
  await plan.select([280, 40]);
  for (const node of [0, 1]) {
    await plan.field('properties-led_node', String(node)).click();
    await plan.properties({ [`led_height_${node}`]: 80 });
  }
  await plan.look3d();
  expect(Math.abs(await heightOf(plan.host, 'strips', [250, 40]) - 80), 'the strip hangs at 80 cm').toBeLessThan(3);
  await plan.evidence();
});

test('3d decor · shown', async ({ plan }) => {
  await open(plan);
  const ground = await colourAt(plan.page, plan.host, [240, 450]);
  for (const [name, at] of Object.entries({ rect: [60, 400], oval: [180, 400], line: [310, 400] })) {
    expect(differs(await colourAt(plan.page, plan.host, at), ground), `${name} is drawn on the ground`).toBeGreaterThan(12);
  }
  // the orange circle in the middle of the test picture
  const [r, g, b] = await colourAt(plan.page, plan.host, [610, 400]);
  expect(r - b, 'the picture lies on the ground').toBeGreaterThan(80);
  expect(r).toBeGreaterThan(g);
  await plan.evidence();
});
test('3d backdrop · shown', async ({ plan }) => {
  await plan.prepare({ volume: true });
  await plan.page.setViewportSize({ width: 1280, height: 800 });
  await plan.open(null, { space: BACKDROP, area: null });
  await painted(plan.host);
  const [r, , b] = await colourAt(plan.page, plan.host, [120, 120]);
  expect(r - b, 'the picture of the floor').toBeGreaterThan(80);
  await plan.evidence();
});

test('3d furniture · shown', async ({ plan }) => {
  await open(plan);
  await footprint(plan, 'models', [20, 465, 200, 555], 18); // the sofa has round corners
  expect(await heightOf(plan.host, 'models', SOFA), 'the seat').toBeGreaterThan(25);
  await plan.evidence();
});
test('3d furniture · change', async ({ plan }) => {
  await open(plan, 'decor');
  await plan.select([110, 510]);
  await plan.properties({ x: 470, y: 490, w: 160, h: 80, angle: 90, furniture_height: 60, furniture_elevation: 40 });
  await plan.look3d();
  expect(await heightOf(plan.host, 'models', SOFA), 'the old place').toBeNull();
  await footprint(plan, 'models', [430, 410, 510, 570], 18);
  const top = Math.max(...await Promise.all([435, 442, 470, 498, 505].map(async (x) => await heightOf(plan.host, 'models', [x, 460]) ?? 0)));
  expect(Math.abs(top - 100), 'the top: 60 cm of furniture at 40 cm').toBeLessThan(8);
  await plan.evidence();
});
test('3d furniture · delete', async ({ plan }) => {
  await open(plan, 'decor');
  await plan.select([110, 510]);
  await plan.key('Delete');
  await plan.look3d();
  expect(await heightOf(plan.host, 'models', SOFA)).toBeNull();
  expect(await heightOf(plan.host, 'models', [310, 510]), 'the model beside it stays').toBe(50);
  await plan.evidence();
});

test('3d model · shown', async ({ plan }) => {
  await open(plan);
  await footprint(plan, 'models', [260, 470, 360, 550]);
  expect(await heightOf(plan.host, 'models', [310, 510])).toBe(50);
  await plan.evidence();
});
test('3d model · change', async ({ plan }) => {
  await open(plan, 'decor');
  await plan.select([310, 510]);
  await plan.properties({ x: 460, y: 490, angle: 90, model_height: 70, model_elevation: 30 });
  await plan.look3d();
  expect(await heightOf(plan.host, 'models', [310, 510]), 'the old place').toBeNull();
  await footprint(plan, 'models', [420, 440, 500, 540]);
  expect(await heightOf(plan.host, 'models', [460, 490]), '70 cm at 30 cm').toBe(100);
  await plan.evidence();
});
test('3d model · delete', async ({ plan }) => {
  await open(plan, 'decor');
  await plan.select([310, 510]);
  await plan.key('Delete');
  await plan.look3d();
  expect(await heightOf(plan.host, 'models', [310, 510])).toBeNull();
  expect(await heightOf(plan.host, 'models', SOFA), 'the sofa beside it stays').toBeGreaterThan(25);
  await plan.evidence();
});

test('3d device · click', async ({ plan }) => {
  await open(plan);
  const marker = plan.host.locator(plan.selector.hook('device', { id: 'lamp' })).first();
  const box = await marker.boundingBox();
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const floor = await onScreen(plan.host, [280, 120]);
  expect(Math.abs(at.x - floor.x), 'the lamp stands above its point').toBeLessThan(25);
  await plan.rest(at);
  await plan.page.mouse.down();
  await plan.page.mouse.up();
  await expect(plan.dialog('info')).toBeVisible();
  await expect(plan.dialog('info')).toContainText('Lamp');
  await plan.evidence();
});
test('3d room · click', async ({ plan }) => {
  await open(plan);
  const width = async () => { const [a, b] = [await onScreen(plan.host, [400, 0]), await onScreen(plan.host, [700, 300])]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const before = await width();
  await plan.host.locator(plan.selector.hook('room-label', { id: 'bedroom' })).first().click();
  await expect.poll(width, { message: 'the bedroom fills the screen' }).toBeGreaterThan(before * 1.2);
  await painted(plan.host);
  await plan.evidence();
});
test('3d stairs · click', async ({ plan }) => {
  await open(plan, null, { stairsTo: BACKDROP });
  const at = await onScreen(plan.host, [500, 210, 100]);
  await plan.rest(at);
  await plan.page.mouse.down();
  await plan.page.mouse.up();
  await expect.poll(() => currentSpace(plan.host), { message: 'the stairs lead to the other space' }).toBe(BACKDROP);
  await painted(plan.host);
  await plan.evidence();
});

test('3d view · rotate and zoom', async ({ plan }) => {
  await open(plan);
  const before = await plan.read();
  const corners = async () => Promise.all([[0, 0], [700, 300]].map((at) => onScreen(plan.host, at)));
  const width = ([a, b]) => Math.hypot(a.x - b.x, a.y - b.y);
  const start = await corners();
  await plan.dragPixels({ x: 420, y: 700 }, { x: 620, y: 700 });
  await painted(plan.host);
  const turned = await corners();
  expect(Math.abs(turned[0].x - start[0].x), 'the house turned').toBeGreaterThan(30);
  await plan.rest({ x: 760, y: 420 });
  await plan.page.mouse.wheel(0, -400);
  await painted(plan.host);
  expect(width(await corners()), 'the house is closer').toBeGreaterThan(width(turned) * 1.1);
  await plan.evidence();
  expect(await plan.read(), 'looking changes nothing').toEqual(before);
});
test('3d view · on and off', async ({ plan }) => {
  await plan.open(null, { area: null });
  await plan.page.setViewportSize({ width: 1280, height: 800 });
  const button = plan.host.locator(plan.selector.hook('view-3d')).first();
  await plan.does(async () => { await button.click(); await painted(plan.host); }, { other: { 'config.settings.volumetric_view': true } }, { reload: false });
  await button.click();
  await expect(plan.host.locator('canvas[data-hp-plan-3d]')).toHaveCount(0);
  await expect(plan.host.locator(plan.selector.hook('opening', { id: 'door' })).first()).toBeVisible();
});
