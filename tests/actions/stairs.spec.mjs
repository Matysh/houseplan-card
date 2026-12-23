// Straight and spiral stairs (houseplan-card#1922).
import { near, test } from '../lib/actions.mjs';

const STAIRS = {
  stairs: { from: [560, 75], by: [-20, 15], x: 530, y: 60, change: { length: 200, w: 90 }, stored: { length: 200, width: 90 } },
  spiral: { from: [500, 210], by: [40, -10], x: 500, y: 210, change: { radius: 70 }, stored: { radius: 70 } },
};
for (const [id, { from, by, x, y, change, stored }] of Object.entries(STAIRS)) {
  const to = [from[0] + by[0], from[1] + by[1]];
  const open = async (plan) => { await plan.open('plan'); await plan.tool('select'); };

  test(`${id} · move`, async ({ plan }) => {
    await open(plan);
    await plan.does(() => plan.drag(from, to), { changed: { [id]: { x: near(x + by[0]), y: near(y + by[1]) } } }, { shows: [id] });
  });
  test(`${id} · change`, async ({ plan }) => {
    await open(plan);
    await plan.select(from);
    await plan.does(() => plan.properties(change), { changed: { [id]: stored } }, { shows: [id] });
  });
  test(`${id} · delete`, async ({ plan }) => {
    await open(plan);
    await plan.select(from);
    await plan.does(() => plan.action('properties-delete').click(), { removed: [id] }, { hides: [id] });
  });
  test(`${id} · undo and redo`, async ({ plan }) => {
    await open(plan);
    await plan.undoesAndRepeats(() => plan.drag(from, to));
  });
}
