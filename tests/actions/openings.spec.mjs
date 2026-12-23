// Doors, windows, open passages and gates (houseplan-card#1922).
import { OPENINGS } from '../lib/actions-flat.mjs';
import { near, test } from '../lib/actions.mjs';
import { pixel } from '../lib/house-journey.mjs';
import { centreOf } from '../lib/plan.mjs';

for (const [kind, { x, y, length, angle }] of Object.entries(OPENINGS)) {
  const vertical = angle !== 0;
  const from = [x, y];
  const to = vertical ? [x, y + 30] : [x + 30, y];
  const open = async (plan) => { await plan.open('plan'); await plan.tool('select'); };

  test(`${kind} · create`, async ({ plan }) => {
    await plan.open('plan');
    await plan.does(async () => {
      await plan.tool('opening', kind);
      await plan.click([200, 0]);
      await plan.dialog('opening').locator(plan.selector.field('opening-length')).fill('110');
      await plan.confirm('opening');
    }, { added: [{ type: kind, x: 200, y: 0, length: 110, angle: 0, host: 'living-top' }] });
  });

  test(`${kind} · move`, async ({ plan }) => {
    await open(plan);
    await plan.does(() => plan.drag(from, to), { changed: { [kind]: vertical ? { y: near(to[1]) } : { x: near(to[0]) } } }, { shows: [kind] });
  });

  test(`${kind} · change`, async ({ plan }) => {
    await open(plan);
    await plan.select(from);
    await plan.does(() => plan.properties({ length: length + 20 }), { changed: { [kind]: { length: length + 20 } } }, { shows: [kind] });
  });

  test(`${kind} · delete`, async ({ plan }) => {
    await open(plan);
    await plan.select(from);
    await plan.does(() => plan.action('properties-delete').click(), { removed: [kind] }, { hides: [kind] });
  });

  test(`${kind} · undo and redo`, async ({ plan }) => {
    await open(plan);
    await plan.undoesAndRepeats(() => plan.drag(from, to));
  });
}

test('skylight · create', async ({ plan }) => {
  await plan.open('plan');
  await plan.does(async () => {
    await plan.tool('opening', 'skylight');
    await plan.click([570, 220]);
  }, { added: [{ room_id: 'bedroom', x: near(570), y: near(220), angle: 0 }] });
});
test('skylight · move', async ({ plan }) => {
  await open(plan);
  await plan.does(() => plan.drag([60, 80], [100, 90]), { changed: { skylight: { x: near(100), y: near(90) } } }, { shows: ['skylight'] });
});
test('skylight · change', async ({ plan }) => {
  await open(plan);
  await plan.click([60, 80]);
  const corner = await centreOf(plan.host.locator(plan.selector.hook('roof-resize')).nth(2)); // the lower right one
  // the corner under the pointer sets both sizes; the middle stays
  await plan.does(async () => plan.dragPixels(corner, await pixel(plan.host, [90, 125])),
    { changed: { skylight: { width: near(60), height: near(90) } } }, { shows: ['skylight'] });
});
test('skylight · delete', async ({ plan }) => {
  await open(plan);
  await plan.click([60, 80]);
  await plan.does(() => plan.key('Delete'), { removed: ['skylight'] }, { hides: ['skylight'] });
});
test('skylight · undo and redo', async ({ plan }) => {
  await open(plan);
  await plan.undoesAndRepeats(() => plan.drag([60, 80], [100, 90]));
});
async function open(plan) { await plan.open('plan'); await plan.tool('select'); }
