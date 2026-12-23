// The camera in the middle of an edit (houseplan-card#1953). Every test starts
// something with a tool, looks around, and finishes the edit where the picture
// now shows it: the stored centimetres say whether the plan, the pointer and
// the edit still agree.
import { BACKDROP, MODEL } from '../lib/actions-flat.mjs';
import { expect, near, test } from '../lib/actions.mjs';
import { Camera, known } from '../lib/camera.mjs';
import { HP, hp } from '../lib/hooks.mjs';
import { field } from '../lib/plan.mjs';

/** An editor with a tool on a plan turned by quarters. */
async function start(plan, editor, tools = [], quarters = 0) {
  await plan.open(editor, { area: null });
  const camera = new Camera(plan);
  await camera.turn(quarters);
  await camera.showAll();
  if (tools.length) await plan.tool(...tools);
  return camera;
}
const panel = (plan) => plan.host.locator(hp('properties-panel')).first();
const selected = (plan) => expect(panel(plan).locator(HP.action('properties-delete')).first()).toBeVisible();

/** Tools that place something with a click or a drag: nothing is started, the plan is moved, then the tool works. */
const PLACING = {
  'plan · column': { editor: 'plan', tools: ['column'], quarters: 1, act: (c) => c.click([200, 100]), expected: { added: [{ shape: 'square', center: [near(200), near(100)] }] } },
  'plan · skylight': { editor: 'plan', tools: ['opening', 'skylight'], act: (c) => c.click([570, 220]), expected: { added: [{ room_id: 'bedroom', x: near(570), y: near(220) }] } },
  'plan · door': { editor: 'plan', tools: ['opening', 'door'], quarters: 3,
    act: async (c, plan) => { await c.click([200, 0]); await plan.confirm('opening'); }, expected: { added: [{ type: 'door', x: near(200), y: 0, host: 'living-top' }] } },
  'plan · straight stairs': { editor: 'plan', tools: ['stairs', 'straight'], pan: false, act: (c) => c.drag([460, 340], [460, 540]), expected: { added: [{ kind: 'straight' }] } },
  'plan · spiral stairs': { editor: 'plan', tools: ['stairs', 'spiral'], pan: false, act: (c) => c.drag([500, 480], [560, 480]), expected: { added: [{ kind: 'spiral' }] } },
  'decor · rectangle': { editor: 'decor', tools: ['shapes', 'rect'], pan: false, act: (c) => c.drag([420, 460], [500, 520]), expected: { added: [{ kind: 'rect', x: near(420), y: near(460), w: near(80), h: near(60) }] } },
  'decor · oval': { editor: 'decor', tools: ['shapes', 'ellipse'], quarters: 2, pan: false, act: (c) => c.drag([420, 460], [500, 520]), expected: { added: [{ kind: 'ellipse', x: near(420), y: near(460), w: near(80), h: near(60) }] } },
  'decor · eraser': { editor: 'decor', tools: ['erase'], quarters: 1, act: async (c, plan) => { await c.click([110, 510]); await plan.confirm('confirm'); }, expected: { removed: ['sofa'] } },
  'decor · text': { editor: 'decor', tools: ['text'], pan: false,
    act: async (c, plan) => { await c.click([440, 480]); await field(plan.dialog('decor'), 'decor-text').fill('Here'); await plan.confirm('decor'); }, expected: { added: [{ kind: 'text', text: 'Here', x: near(440), y: near(480) }] } },
};
for (const [name, { editor, tools, quarters = 0, pan = true, act, expected }] of Object.entries(PLACING)) {
  test(`camera ${name}`, async ({ plan }) => {
    const camera = await start(plan, editor, tools, quarters);
    await camera.around({ pan });
    const before = await plan.read();
    await act(camera, plan);
    await plan.differs(before, expected);
  });
}

test('camera plan · a wall begun', async ({ plan }) => {
  const camera = await start(plan, 'plan', ['draw'], 1);
  await camera.click([240, 200]);
  await camera.around();
  await camera.pan({ dx: -70, dy: 40 }, { button: 'right', at: await camera.pixel([450, 500]) });
  const before = await plan.read();
  await camera.click([240, 260]);
  await plan.key('Escape');
  await plan.differs(before, { added: [{ a: [near(240), near(200)], b: [near(240), near(260)], cm: 15 }, { at: [near(240), near(200)] }, { at: [near(240), near(260)] }] });
});
test('camera plan · a room picked to merge', async ({ plan }) => {
  await plan.prepare({ without: ['door'] });
  const camera = await start(plan, 'plan', ['rooms', 'merge']);
  await camera.around();
  await camera.click([300, 250]);
  await camera.around();
  await camera.click([600, 250]);
  await plan.confirm('room');
  await expect.poll(async () => (await plan.read()).config.spaces[0].rooms.length, { message: 'the two rooms are one' }).toBe(1);
});
test('camera plan · nothing selected', async ({ plan }) => {
  const camera = await start(plan, 'plan', ['select'], 2);
  await camera.around();
  await camera.click([660, 40]);
  await selected(plan);
  await expect(field(panel(plan), 'properties-cm')).toHaveValue('20'); // the column under the pointer, not a neighbour
});

for (const [name, { editor, quarters, at, typed }] of Object.entries({
  'decor · nothing selected': { editor: 'decor', quarters: 3, at: [110, 510], typed: ['w', '180'] },
  'devices · nothing selected': { editor: 'devices', quarters: 1, at: [280, 120], typed: ['x', '280'] },
})) {
  test(`camera ${name}`, async ({ plan }) => {
    const camera = await start(plan, editor, [], quarters);
    await camera.around();
    await camera.click(at);
    await expect(field(panel(plan), `properties-${typed[0]}`), 'the object under the pointer').toHaveValue(typed[1]);
  });
}
test('camera plan · buttons', async ({ plan }) => {
  await plan.page.setViewportSize({ width: 2560, height: 1100 }); // the first width that keeps the buttons in an editor
  const camera = await start(plan, 'plan', ['select']);
  await camera.click([660, 40]);
  await selected(plan);
  const held = await camera.held(), before = await camera.still();
  await camera.press('zoom-in');
  await camera.press('zoom-out');
  await camera.same(before, 'a step there and a step back');
  expect(await camera.held(), 'the column is still selected').toEqual(held);
});

/** An object that is selected before the camera moves and dragged after it. */
const SELECTED = {
  'plan · a column selected': { editor: 'plan', tools: ['select'], quarters: 3, from: [660, 40], to: [640, 80], expected: { changed: { column: { center: [near(640), near(80)] } } } },
  'plan · a door selected': { editor: 'plan', tools: ['select'], quarters: 1, from: [400, 200], to: [400, 230], expected: { changed: { door: { y: near(230) } } } },
  'plan · stairs selected': { editor: 'plan', tools: ['select'], from: [560, 75], to: [540, 90], expected: { changed: { stairs: { x: near(510), y: near(75) } } } },
  'decor · furniture selected': { editor: 'decor', pan: false, quarters: 1, from: [110, 510], to: [140, 495], expected: { changed: { sofa: { x: near(50), y: near(450) } } }, frame: 'sofa' },
  'decor · a picture selected': { editor: 'decor', pan: false, quarters: 2, from: [610, 400], to: [580, 415], expected: { changed: { image: { x: near(520), y: near(375) } } }, frame: 'image' },
  'decor · a line selected': { editor: 'decor', pan: false, from: [310, 400], to: [330, 430], expected: { changed: { line: { x1: near(280), y1: near(430), x2: near(380), y2: near(430) } } } },
  'devices · a device selected': { editor: 'devices', quarters: 3, from: [280, 120], to: [240, 220], expected: { changed: { lamp: { x: near(240), y: near(220), contact_basis: expect.anything() } } } },
};
for (const [name, { editor, tools, quarters = 0, pan = true, from, to, expected, frame }] of Object.entries(SELECTED)) {
  test(`camera ${name}`, async ({ plan }) => {
    const camera = await start(plan, editor, tools, quarters);
    await camera.click(from);
    await expect(panel(plan).locator(hp('field')).first()).toBeVisible();
    await camera.around({ pan });
    if (frame) await expect.poll(async () => {
      const [outline, object] = await Promise.all([plan.host.locator('.dtframe').last().boundingBox(), plan.drawn(frame).first().boundingBox()]);
      return Math.hypot(outline.x + outline.width / 2 - object.x - object.width / 2, outline.y + outline.height / 2 - object.y - object.height / 2);
    }, { message: 'the selection frame is around the object' }).toBeLessThan(30);
    const before = await plan.read();
    await camera.drag(from, to);
    await plan.differs(before, expected);
  });
}

for (const [name, { editor, at, typed, expected }] of Object.entries({
  'plan · a number typed': { editor: 'plan', at: [660, 40], typed: { cm: 40 }, expected: { changed: { column: { cm: 40 } } } },
  'decor · a number typed': { editor: 'decor', at: [110, 510], typed: { w: 200 }, expected: { changed: { sofa: { x: near(10), w: 200 } } } },
})) {
  test(`camera ${name}`, async ({ plan }) => {
    const camera = await start(plan, editor, editor === 'plan' ? ['select'] : []);
    await camera.click(at);
    const [[key, value]] = Object.entries(typed);
    const input = field(panel(plan), `properties-${key}`);
    await input.fill(String(value)); // not saved, the cursor is still in the field
    await camera.around();
    await expect(input).toHaveValue(String(value));
    const before = await plan.read();
    await plan.properties(typed);
    await plan.differs(before, expected);
  });
}

test('camera decor · a line begun', async ({ plan }) => {
  const camera = await start(plan, 'decor', ['shapes', 'line'], 3);
  await camera.click([420, 460]);
  await camera.around({ pan: false });
  const before = await plan.read();
  await camera.click([500, 520]);
  await plan.differs(before, { added: [{ kind: 'line', x1: near(420), y1: near(460), x2: near(500), y2: near(520) }] });
});
test('camera decor · a picture in the hand', async ({ plan }) => {
  const camera = await start(plan, 'decor', ['image']);
  await plan.host.locator(HP.action('image-palette-select')).first().click();
  await camera.around({ pan: false }); // the press itself puts the picture down
  const before = await plan.read();
  await camera.click([470, 500]);
  await plan.differs(before, { added: [{ kind: 'image' }] });
  const [picture] = (await plan.read()).config.spaces[0].decor.slice(-1);
  expect([(picture.x + picture.w / 2) * 240, (picture.y + picture.h / 2) * 240], 'where it was put').toEqual([near(470), near(500)]);
});
test('camera decor · furniture in the hand', async ({ plan }) => {
  const camera = await start(plan, 'decor', ['furniture']);
  await plan.host.locator(hp('furniture-category', { id: 'sofa' })).first().click();
  await plan.host.locator(hp('furniture-item', { id: 'sofa' })).first().click();
  await camera.around(); // the drag moves the plan and puts nothing down
  const before = await plan.read();
  await camera.click([470, 500]);
  await plan.differs(before, { added: [{ kind: 'furniture', symbol: 'sofa' }] });
  const [sofa] = (await plan.read()).config.spaces[0].decor.slice(-1);
  expect([(sofa.x + sofa.w / 2) * 240, (sofa.y + sofa.h / 2) * 240], 'where it was put').toEqual([near(470), near(500)]);
});
test('camera decor · a model in the hand', async ({ plan }) => {
  const camera = await start(plan, 'decor', ['model3d'], 1);
  const dialog = plan.dialog('model');
  await dialog.locator('input[type="file"]').setInputFiles(MODEL);
  await dialog.getByRole('button', { name: 'Place', exact: true }).click();
  await expect(dialog).toBeHidden();
  await camera.around();
  const before = await plan.read();
  await camera.click([460, 500]);
  await plan.differs(before, { added: [{ kind: 'model3d', x: near(410), y: near(460), w: 100, h: 80 }] });
});
test('camera devices · a strip begun', async ({ plan }) => {
  const camera = await start(plan, 'devices', ['led-strip'], 2);
  await camera.click([440, 160]);
  await camera.around();
  await camera.pan({ dx: 60, dy: 40 }, { button: 'right', at: await camera.pixel([450, 500]) });
  const before = await plan.read();
  await camera.click([440, 270]);
  await plan.key('Escape');
  await plan.action('led-later').click();
  await plan.differs(before, { added: [{ points: [[near(440), near(160)], [near(440), near(270)]], marker: null }] });
});
test('camera decor · pan with a selection', async ({ plan }) => {
  const camera = await start(plan, 'decor');
  await camera.click([110, 510]);
  await expect(field(panel(plan), 'properties-w')).toHaveValue('180');
  await known({ issue: 'houseplan-card#1955', until: 'v2.2.0-beta.7' }, async () => {
    await camera.pan({ dx: 90, dy: -60 }, { at: await camera.pixel([450, 500]) });
    await expect(field(panel(plan), 'properties-w')).toHaveValue('180', { timeout: 2_000 });
  });
  await camera.click([450, 500]);
  await expect(field(panel(plan), 'properties-w'), 'a click on empty space still clears it').toHaveCount(0);
});
test('camera decor · the backdrop', async ({ plan }) => {
  await plan.open('decor', { space: BACKDROP, area: null });
  await plan.tool('backdrop');
  const picture = plan.host.locator(hp('backdrop')).first();
  const box = () => picture.boundingBox();
  const start = await box();
  const at = { x: start.x + start.width / 2, y: start.y + start.height / 2 };
  await plan.page.mouse.move(at.x, at.y);
  for (let i = 0; i < 3; i++) await plan.page.mouse.wheel(0, 100);
  await expect.poll(async () => (await box()).width).toBeLessThan(start.width * 0.8);
  await plan.page.waitForTimeout(400);
  const small = await box();
  const stored = await plan.read();
  // beside the picture the hand takes the plan, on the picture the picture
  await plan.dragPixels({ x: small.x + small.width + 60, y: small.y + small.height / 2 }, { x: small.x + small.width + 20, y: small.y + small.height / 2 + 50 });
  const moved = await box();
  expect([moved.x - small.x, moved.y - small.y].map(Math.round), 'the plan followed the hand').toEqual([-40, 50]);
  expect(await plan.read(), 'looking stores nothing').toEqual(stored);
  const middle = { x: moved.x + moved.width / 2, y: moved.y + moved.height / 2 };
  await plan.dragPixels(middle, { x: middle.x + 60, y: middle.y - 40 });
  await expect.poll(async () => { const now = await box(); return [now.x - moved.x, now.y - moved.y].map(Math.round); }, { message: 'the picture followed the hand' }).toEqual([near(60), near(-40)]);
  await expect.poll(async () => (await plan.read()).config.spaces[1].plan_x, { message: 'its place is stored' }).not.toBe(stored.config.spaces[1].plan_x);
});
