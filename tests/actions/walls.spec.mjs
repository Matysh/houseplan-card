// Rooms, their walls and nodes, partitions and columns (houseplan-card#1922).
import { near, test } from '../lib/actions.mjs';
import { HP, hp } from '../lib/hooks.mjs';

const open = async (plan, ...tools) => { await plan.open('plan'); await plan.tool(...tools); };

test('room · merge', async ({ plan }) => {
  // no door in the shared wall: what happens to one is an open question (tests/actions/README.md)
  await plan.prepare({ without: ['door'] });
  await open(plan, 'rooms', 'merge');
  await plan.does(async () => {
    await plan.click([300, 250]);
    await plan.click([600, 250]);
    await plan.confirm('room');
  }, {
    // two rooms are one, and what is left of the outline is four straight walls
    changed: {
      living: { poly: [[0, 0], [700, 0], [700, 300], [0, 300]] },
      'bedroom-top': { a: [0, 0] }, 'bedroom-bottom': { b: [0, 300] }, 'living-left-low': { b: [0, 0] }, gate: { host: 'bedroom-bottom' },
    },
    removed: ['bedroom', 'divider', 'living-top', 'living-bottom', 'living-left-up', 'mid', 'n', 's'],
  }, { hides: ['bedroom'] });
});

test('room · delete with walls', async ({ plan }) => {
  await open(plan, 'rooms', 'delete-room');
  await plan.does(async () => {
    await plan.click([640, 250]);
    await plan.host.locator(HP.dialog('confirm')).locator(HP.dialogConfirm).filter({ hasText: /and walls/i }).first().click();
  }, {
    removed: ['bedroom', 'bedroom-top', 'bedroom-right', 'bedroom-bottom', 'ne', 'se', 'window', 'passage'],
  }, { hides: ['bedroom', 'window', 'passage'], shows: ['living', 'door'] });
});

test('room · undo and redo', async ({ plan }) => {
  await open(plan, 'rooms', 'merge');
  await plan.undoesAndRepeats(async () => {
    await plan.click([300, 250]);
    await plan.click([600, 250]);
    await plan.confirm('room');
  });
});

test('wall · change', async ({ plan }) => {
  await open(plan, 'select');
  await plan.select([300, 0]);
  await plan.does(() => plan.properties({ cm: 40 }), { changed: { 'living-top': { cm: 40 } } });
});
test('wall · undo and redo', async ({ plan }) => {
  await open(plan, 'select');
  await plan.select([300, 0]);
  await plan.undoesAndRepeats(() => plan.properties({ cm: 40 }));
});

test('node · delete', async ({ plan }) => {
  await open(plan, 'select');
  await plan.does(async () => {
    await plan.click([0, 150], { button: 'right' });
    await plan.host.locator(hp('node-context-menu')).locator('[data-action="node-delete"]').click();
  }, {
    // two walls in one line become one; the room keeps its shape
    changed: { living: { poly: [[0, 0], [400, 0], [400, 300], [0, 300]] }, 'living-left-low': { b: [0, 0] } },
    removed: ['living-left-up', 'mid'],
  });
});

test('partition · create', async ({ plan }) => {
  await open(plan, 'draw');
  await plan.does(async () => {
    await plan.click([240, 200]);
    await plan.click([240, 260]);
    await plan.key('Escape');
  }, { added: [{ a: [240, 200], b: [240, 260], cm: 15 }, { at: [240, 200] }, { at: [240, 260] }] });
});
test('partition · move', async ({ plan }) => {
  await open(plan, 'select');
  await plan.does(() => plan.drag([100, 200], [130, 230]), {
    changed: { partition: { a: [near(70), near(230)], b: [near(190), near(230)] }, 'free-a': { at: [near(70), near(230)] }, 'free-b': { at: [near(190), near(230)] } },
  });
});
test('partition · change', async ({ plan }) => {
  await open(plan, 'select');
  await plan.select([100, 200]);
  await plan.does(() => plan.properties({ cm: 30 }), { changed: { partition: { cm: 30 } } });
});
test('partition · delete', async ({ plan }) => {
  await open(plan, 'select');
  await plan.select([100, 200]);
  await plan.does(() => plan.action('properties-delete').click(), { removed: ['partition', 'free-a', 'free-b'] });
});
test('partition · undo and redo', async ({ plan }) => {
  await open(plan, 'select');
  await plan.undoesAndRepeats(() => plan.drag([100, 200], [130, 230]));
});

test('column · create', async ({ plan }) => {
  await open(plan, 'column');
  await plan.does(() => plan.click([200, 100]), { added: [{ shape: 'square', center: [200, 100], angle: 0 }] });
});
test('column · move', async ({ plan }) => {
  await open(plan, 'select');
  await plan.does(() => plan.drag([660, 40], [640, 80]), { changed: { column: { center: [near(640), near(80)] } } });
});
test('column · change', async ({ plan }) => {
  await open(plan, 'select');
  await plan.select([660, 40]);
  await plan.does(() => plan.properties({ cm: 40, angle: 45 }), { changed: { column: { cm: 40, angle: 45 } } });
});
test('column · delete', async ({ plan }) => {
  await open(plan, 'select');
  await plan.select([660, 40]);
  await plan.does(() => plan.key('Delete'), { removed: ['column'] });
});
test('column · undo and redo', async ({ plan }) => {
  await open(plan, 'select');
  await plan.undoesAndRepeats(() => plan.drag([660, 40], [640, 80]));
});
