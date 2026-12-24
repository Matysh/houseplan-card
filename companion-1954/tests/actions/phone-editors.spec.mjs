// The editors on a phone, by fingers alone (houseplan-card#1954). They are made
// for a computer, and by touch they work as far as they can (docs/TOUCH-SUPPORT.md
// of the product). Kept here: the common edits that do work, and what is promised
// on any device — looking around changes nothing in the plan.
import { expect, near } from '../lib/actions.mjs';
import { known, stageBox } from '../lib/camera.mjs';
import { restorePlan } from '../lib/ha-ws.mjs';
import { HP, hp } from '../lib/hooks.mjs';
import { field } from '../lib/plan.mjs';
import { fits, PHONE, SIZES, test } from '../lib/phone.mjs';

const GARDEN = [400, 390, 700, 560];
const DOOR = [330, 90, 540, 300];
const SOFA = [0, 440, 240, 580];
const LAMP = [180, 40, 380, 200];

test.use(PHONE);
test.describe.configure({ timeout: 150_000 }); // a test machine is slower than a phone
for (const size of Object.keys(SIZES)) test.describe(() => {
  test.use({ size });

  test(`phone · draw a room · ${size}`, async ({ plan }) => {
    await plan.open('plan', { show: GARDEN });
    await plan.tool('draw');
    await plan.does(async () => {
      for (const at of [[460, 480], [640, 480], [640, 545], [460, 545], [460, 480]]) await plan.click(at);
      const dialog = plan.dialog('room');
      await field(dialog, 'room-name').fill('Shed');
      await fits(dialog);
      await dialog.locator(HP.dialogConfirm).filter({ hasText: /save room/i }).first().tap();
      await expect(dialog).toBeHidden();
    }, { added: [
      { name: 'Shed' },
      // a point drawn by a finger falls on the grid
      ...[[460, 480], [640, 480], [640, 545], [460, 545]].flatMap((at, i, all) => [{ at }, { a: at, b: all[(i + 1) % 4], cm: 15 }]),
    ] });
  });

  test(`phone · put a door · ${size}`, async ({ plan }) => {
    await plan.open('plan', { show: [100, -60, 300, 120] });
    await plan.does(async () => {
      await plan.tool('opening', 'door');
      await plan.click([200, 0]);
      const dialog = plan.dialog('opening');
      await field(dialog, 'opening-length').fill('110');
      await fits(dialog);
      await plan.confirm('opening');
    }, { added: [{ type: 'door', x: near(200), y: 0, length: 110, host: 'living-top' }] });
  });
  test(`phone · move a door · ${size}`, async ({ plan }) => {
    await plan.open('plan', { show: DOOR });
    await plan.tool('select');
    await plan.does(() => plan.drag([400, 200], [400, 170]), { changed: { door: { y: near(170) } } }, { shows: ['door'] });
  });
  test(`phone · delete a door · ${size}`, async ({ plan }) => {
    await plan.open('plan', { show: DOOR });
    await plan.tool('select');
    await plan.click([400, 200]);
    await plan.does(() => plan.command('Delete'), { removed: ['door'] }, { hides: ['door'] });
  });

  test(`phone · put furniture · ${size}`, async ({ plan }) => {
    await plan.open('decor', { show: [360, 300, 760, 640] });
    await plan.tool('furniture');
    await plan.host.locator(hp('furniture-category', { id: 'sofa' })).first().tap();
    await plan.host.locator(hp('furniture-item', { id: 'sofa' })).first().tap();
    const at = [560, 600];
    expect(await plan.uncovered(at), 'the library leaves a part of the plan free').toBe(true);
    await plan.does(() => plan.click(at), { added: [{ kind: 'furniture', symbol: 'sofa', x: expect.closeTo(470, -0.8), y: expect.closeTo(555, -0.8), w: 180, h: 90 }] });
  });
  test(`phone · move furniture · ${size}`, async ({ plan }) => {
    await plan.open('decor', { show: SOFA });
    await plan.does(() => plan.drag([110, 510], [140, 500]), { changed: { sofa: { x: near(50), y: near(455) } } }, { shows: ['sofa'] });
  });
  test(`phone · change a number · ${size}`, async ({ plan }) => {
    await plan.open('decor', { show: SOFA });
    const panel = await plan.numbers([110, 510]);
    const width = field(panel, 'properties-w');
    await width.tap();
    await expect(width).toBeFocused();
    expect(await width.getAttribute('inputmode') ?? await width.getAttribute('type'), 'the keyboard of the phone shows digits').toMatch(/decimal|numeric|number/);
    // the keyboard takes the lower part of the screen away
    const { width: across, height } = SIZES[size];
    await plan.page.setViewportSize({ width: across, height: size === 'upright' ? height - 300 : 220 });
    await plan.page.waitForTimeout(400);
    await expect(width, 'the field stays in the hand').toBeFocused();
    await width.fill('200');
    await expect(width, 'the field is seen above the keyboard').toBeInViewport({ ratio: 0.6 });
    await plan.page.setViewportSize({ width: across, height });
    await plan.page.waitForTimeout(400);
    await expect(width).toHaveValue('200');
    await plan.does(() => plan.save(), { changed: { sofa: { x: 10, w: 200 } } }, { shows: ['sofa'] });
  });

  test(`phone · add a device · ${size}`, async ({ plan }) => {
    await plan.open('devices', { show: LAMP });
    await plan.does(async () => {
      await plan.tool('add-device');
      const dialog = plan.dialog('marker');
      await field(dialog, 'marker-name').fill('Fan');
      await dialog.locator('hp-settings-select').filter({ has: plan.page.locator(HP.field('marker-room')) }).locator(hp('select-trigger')).tap();
      await plan.page.locator(hp('select-option', { id: 'flat#@living' })).filter({ visible: true }).tap();
      await fits(dialog);
      await plan.confirm('marker');
    }, { added: [{ name: 'Fan', binding: 'virtual', room_id: 'living' }] });
  });
  test(`phone · move a device · ${size}`, async ({ plan }) => {
    await plan.open('devices', { show: LAMP });
    await plan.does(() => plan.drag([280, 120], [250, 90]), { changed: { lamp: { x: near(250), y: near(90), contact_basis: expect.anything() } } }, { shows: ['lamp'] });
  });

  test(`phone · look around with a tool · ${size}`, async ({ plan }) => {
    await plan.open('plan', { show: GARDEN });
    await plan.tool('draw');
    await plan.click([460, 480]);
    await plan.click([640, 480]);
    await expect.poll(async () => (await plan.read()).config.spaces[0].partitions.length, { message: 'the first wall is stored' }).toBe(2);
    await plan.camera.around({ pan: [560, 540], at: [550, 530] });
    const before = await plan.read();
    expect(await plan.uncovered([640, 540])).toBe(true);
    await plan.click([640, 540]);
    await plan.differs(before, { added: [{ a: [640, 480], b: [640, 540] }, { at: [640, 540] }] });
  });
  test(`phone · look around with a selection · ${size}`, async ({ plan }) => {
    await plan.open('decor', { show: [-140, 440, 240, 580] });
    await plan.click([110, 510]);
    await expect(plan.quick).toBeVisible();
    await plan.camera.around({ pan: [-75, 560], at: [-75, 510] });
    await known({ issue: 'houseplan-card#1955', until: 'v2.2.0-beta.7' }, async () => { await expect(plan.quick, 'the sofa is still selected').toBeVisible({ timeout: 3_000 }); });
    if (!await plan.quick.isVisible()) await plan.click([110, 510]);
    await plan.does(() => plan.command('Delete'), { removed: ['sofa'] }, { hides: ['sofa'] });
  });

  test(`phone · a pinch that begins on an object · ${size}`, async ({ plan }) => {
    const objects = { plan: { stairs: [560, 75], passage: [550, 300], column: [660, 40] }, decor: { sofa: [110, 510], rect: [60, 400] }, devices: { lamp: [280, 120] } };
    await known({ issue: 'houseplan-card#1962', until: 'v2.2.0-beta.7' }, async () => {
      for (const [editor, list] of Object.entries(objects)) for (const [name, at] of Object.entries(list)) {
        await plan.prepare();
        await plan.open(editor);
        const before = await plan.read(), look = await plan.camera.still();
        const p = await plan.camera.pixel(at), q = { x: p.x + (p.x > 200 ? -80 : 80), y: p.y };
        await plan.fingers.down(p, q);
        await plan.fingers.move([p, q], [{ x: p.x + (p.x > q.x ? 25 : -25), y: p.y }, { x: q.x + (p.x > q.x ? -25 : 25), y: q.y }]);
        await plan.fingers.up();
        const now = await plan.camera.still();
        await plan.page.waitForTimeout(700);
        expect(await plan.read(), `two fingers on ${name} change nothing in the plan`).toEqual(before);
        expect(now.scale, `two fingers on ${name} bring the plan closer`).toBeGreaterThan(look.scale * 1.2);
      }
    });
  });

  test(`phone · a tap only selects · ${size}`, async ({ plan }) => {
    // on an object that fills the screen the buttons appear under the finger:
    // the tap that calls «Delete» must not press it
    const wide = structuredClone(await plan.read()), [space] = wide.config.spaces;
    const rect = space.decor.find((d) => d.id === 'rect');
    Object.assign(rect, { x: -300 / 240, y: -500 / 240, w: 1300 / 240, h: 1500 / 240 });
    space.decor = [rect];
    await restorePlan(wide);
    await plan.open('decor', { show: [200, 150, 500, 350] });
    await plan.click([300, 250]);
    const box = await plan.quick.getByRole('button', { name: 'Delete' }).boundingBox();
    await plan.open('decor', { show: [200, 150, 500, 350] });
    const before = await plan.read();
    await plan.tapAt({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
    await known({ issue: 'houseplan-card#1965', until: 'v2.2.0-beta.8' }, async () => {
      await expect(plan.quick, 'the object is selected').toBeVisible({ timeout: 5_000 });
      await plan.page.waitForTimeout(700);
      expect(await plan.read(), 'the tap changes nothing in the plan').toEqual(before);
    });
  });
  test(`phone · quick actions · ${size}`, async ({ plan }) => {
    // `free` is a place without objects: the plan is pulled by it
    const objects = { plan: { at: [400, 200], show: DOOR, free: [440, 120] }, decor: { at: [110, 510], show: SOFA, free: [230, 445] }, devices: { at: [280, 120], show: LAMP, free: [220, 90] } };
    const select = async (editor, { at, show, free }, low) => {
      await plan.open(editor, { show });
      if (editor === 'plan') await plan.tool('select');
      if (low) {
        const box = await stageBox(plan.host), [p, hand] = [await plan.camera.pixel(at), await plan.camera.pixel(free)];
        await plan.camera.pan({ dx: 0, dy: box.y + box.height - 35 - p.y }, { at: hand });
      }
      await plan.click(at);
      await expect(plan.quick).toBeVisible();
      const [bar, p] = [await plan.quick.boundingBox(), await plan.camera.pixel(at)];
      return p.x > bar.x - 4 && p.x < bar.x + bar.width + 4 && p.y > bar.y - 4 && p.y < bar.y + bar.height + 4;
    };
    const screen = plan.page.viewportSize();
    for (const [editor, object] of Object.entries(objects)) {
      expect(await select(editor, object), `${editor}: the object in the middle of the screen is seen`).toBe(false);
      const buttons = await plan.quick.getByRole('button').all();
      expect(buttons.length).toBeGreaterThan(3);
      for (const button of buttons) {
        const box = await button.boundingBox(), name = await button.getAttribute('aria-label');
        expect(box.x >= 0 && box.x + box.width <= screen.width && box.y >= 0 && box.y + box.height <= screen.height, `«${name}» is on the screen`).toBe(true);
        expect(Math.min(box.width, box.height), `«${name}» is large enough for a finger`).toBeGreaterThanOrEqual(39);
      }
    }
    await known({ issue: 'houseplan-card#1963', until: 'v2.2.0-beta.7' }, async () => {
      for (const [editor, object] of Object.entries(objects)) expect(await select(editor, object, true), `${editor}: the actions lie over an object low on the screen`).toBe(false);
    });
  });
});

test('phone · an edit survives a turn of the phone', async ({ plan }) => {
  await plan.open('decor', { show: SOFA });
  const panel = await plan.numbers([110, 510]);
  await field(panel, 'properties-w').fill('210');
  for (const size of ['sideways', 'upright', 'sideways']) {
    await plan.turnPhone(size);
    await expect(field(panel, 'properties-w'), `the typed number, ${size}`).toHaveValue('210');
    await expect(plan.host.locator(HP.action('properties-save')).first()).toBeInViewport({ ratio: 1 });
  }
  await plan.does(() => plan.save(), { changed: { sofa: { x: 5, w: 210 } } }, { shows: ['sofa'] });
});
