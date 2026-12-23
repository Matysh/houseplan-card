// The Background editor: shapes, lines, text, images, furniture, own 3D models
// and the backdrop (houseplan-card#1922).
import { BACKDROP, FLAT, IMAGE, MODEL } from '../lib/actions-flat.mjs';
import { expect, near, test } from '../lib/actions.mjs';

/** Every object: where to take it, its stored place, and one change of its own. */
const DECOR = {
  shape: { id: 'rect', at: [60, 400], place: { x: 20, y: 380 }, change: { w: 120, h: 60 }, stored: { x: 0, y: 370, w: 120, h: 60 } },
  line: { id: 'line', at: [310, 400], place: { x1: 260, y1: 400, x2: 360, y2: 400 }, change: { length: 140 }, stored: { x1: 240, x2: 380 } },
  text: { id: 'text', at: [440, 400], place: { x: 440, y: 400 }, change: { size_cm: 30, text: 'Orchard' }, stored: { size_cm: 30, text: 'Orchard' } },
  image: { id: 'image', at: [610, 400], place: { x: 550, y: 360 }, change: { w: 150 }, stored: { x: 535, y: 350, w: 150, h: 100 } },
  furniture: { id: 'sofa', at: [110, 510], place: { x: 20, y: 465 }, change: { w: 200, h: 100, angle: 90 }, stored: { x: 10, y: 460, w: 200, h: 100, angle: 90 } },
  model: { id: 'model', at: [310, 510], place: { x: 260, y: 470 }, change: { angle: 30, model_height: 70, model_elevation: 40 }, stored: { angle: 30, height_cm: 70, elevation_cm: 40 } },
};
const BY = [30, -15];

for (const [name, { id, at, place, change, stored }] of Object.entries(DECOR)) {
  const to = [at[0] + BY[0], at[1] + BY[1]];
  const moved = Object.fromEntries(Object.entries(place).map(([key, value]) => [key, near(value + BY[key.startsWith('x') ? 0 : 1])]));

  test(`${name} · move`, async ({ plan }) => {
    await plan.open('decor');
    await plan.does(() => plan.drag(at, to), { changed: { [id]: moved } }, { shows: [id] });
  });
  test(`${name} · change`, async ({ plan }) => {
    await plan.open('decor');
    await plan.select(at);
    await plan.does(() => plan.properties(change), { changed: { [id]: stored } }, { shows: [id] });
  });
  test(`${name} · delete`, async ({ plan }) => {
    await plan.open('decor');
    await plan.select(at);
    await plan.does(() => plan.key('Delete'), { removed: [id] }, { hides: [id] });
  });
  test(`${name} · undo and redo`, async ({ plan }) => {
    await plan.open('decor');
    await plan.undoesAndRepeats(() => plan.drag(at, to));
  });
}

test('model · create', async ({ plan }) => {
  await plan.open('decor');
  await plan.does(async () => {
    await plan.tool('model3d');
    const dialog = plan.dialog('model');
    await dialog.locator('input[type="file"]').setInputFiles(MODEL);
    await dialog.getByRole('button', { name: 'Place', exact: true }).click();
    await expect(dialog).toBeHidden();
    await plan.click([460, 500]);
  }, { added: [{ kind: 'model3d', name: 'e2e-box.glb', x: near(410), y: near(460), w: 100, h: 80, height_cm: 50, elevation_cm: 0 }] });
});

const backdrop = async (plan) => { await plan.open('decor', { space: BACKDROP, area: null }); await plan.tool('backdrop'); };
const middle = async (plan) => {
  const box = await plan.host.locator(plan.selector.hook('backdrop')).first().boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width, height: box.height };
};
test('backdrop · create', async ({ plan }) => {
  await plan.open(null, { area: null });
  await plan.does(async () => {
    await plan.host.locator(plan.selector.hook('space-settings', { id: FLAT })).first().click();
    await plan.field('space-plan-source').selectOption({ label: 'Use a floor-plan image' });
    await plan.dialog('space').locator(plan.selector.hook('image-upload', { kind: 'backdrop' })).setInputFiles(IMAGE);
    await plan.confirm('space');
  }, { other: { 'space.plan_url': expect.stringContaining('/plans/'), 'space.plan_aspect': 1.5 } });
  await expect(plan.host.locator(plan.selector.hook('backdrop')).first()).toBeVisible();
});
test('backdrop · change', async ({ plan }) => {
  await backdrop(plan);
  await plan.does(() => plan.properties({ w: 300, h: 200, x: 150, y: 100, opacity: 50 }), {
    other: { 'space.plan_opacity': 0.5, 'space.plan_scale_x': 1.25, 'space.plan_scale_y': 1.25, 'space.plan_x': 0, 'space.plan_y': expect.closeTo(-40 / 240, 6) },
  });
});
test('backdrop · delete', async ({ plan }) => {
  // the picture is the floor's own: it is removed in the settings of the space
  await plan.open(null, { space: BACKDROP, area: null });
  await plan.does(async () => {
    await plan.host.locator(plan.selector.hook('space-settings', { id: BACKDROP })).first().click();
    await plan.field('space-plan-source').selectOption({ label: 'Draw it myself' });
    await plan.confirm('space');
  }, { other: { 'space.plan_url': null, 'space.plan_aspect': null } });
  await expect(plan.host.locator(plan.selector.hook('backdrop'))).toHaveCount(0);
});
test('backdrop · undo and redo', async ({ plan }) => {
  await backdrop(plan);
  const from = await middle(plan);
  await plan.undoesAndRepeats(() => plan.dragPixels(from, { x: from.x + 90, y: from.y + 60 }));
});
