/** #2041: on a plan turned 180° the editor, the View and the static card place a value badge identically. */
import { launch, checkAll, finish } from './serve.mjs';

const { page, browser } = await launch({ width: 1500, height: 900 });
const checks = {};
const settle = () => page.evaluate(async () => {
  await window.__hpTest.settled();
  for (let i = 0; i < 3; i++) await new Promise(done => requestAnimationFrame(done));
});
const ids = ['wall-left', 'wall-right', 'column', 'round'];
const setup = async () => {
  await page.evaluate(async ids => {
    const c = window.__card;
    c.setConfig({ ...c._config, icon_size: 4, plan_rotation: 180 });
    const { config } = await c.hass.callWS({ type: 'houseplan/config/get' });
    config.spaces = [{ id: 'f1', title: 'Half-turn', view_box: [0, 0, 5, 5], coordinate_version: 1, cell_cm: 1,
      partitions: [['a', .5, .5, 3.5, .5], ['b', 3.5, .5, 3.5, 3.5], ['c', 3.5, 3.5, .5, 3.5], ['d', .5, 3.5, .5, .5]]
        .map(([id, x1, y1, x2, y2]) => ({ id, a: [x1, y1], b: [x2, y2], cm: 12 })),
      rooms: [{ id: 'room', name: '', poly: [[.5, .5], [3.5, .5], [3.5, 3.5], [.5, 3.5]] }],
      settings: { show_names: false, show_borders: true } }];
    config.markers = ids.map(id => ({ id, binding: 'virtual', name: id, icon: 'mdi:power-socket-eu', space: 'f1',
      area: null, tap_action: 'info', display: id === 'round' ? 'static_icon' : 'icon',
      ...(id === 'round' ? {} : { value_badge: { enabled: true, position: 'right',
        source: { kind: 'entity_state', entity_id: 'sensor.living_temp' } } }) }));
    config.settings = { ...config.settings, bg_mode: 'static', volumetric_view: false };
    window.__pushServerConfig(config);
    await window.__hpTest.setLayout({ 'wall-left': { s: 'f1', x: 2.8, y: 1 }, 'wall-right': { s: 'f1', x: 1.4, y: 1 },
      column: { s: 'f1', x: 2.2, y: 1.8 }, round: { s: 'f1', x: 1.4, y: 2.6 } });
  }, ids);
  await page.waitForFunction(count => window.__card._deviceContacts?.scene?.shapes.size === count, ids.length);
};
/** Icon centres and faces as painted, in plan units measured from the room's left edge on screen. */
const read = () => page.evaluate(ids => {
  const card = window.__card, root = card.renderRoot, scene = card._deviceContacts.scene;
  const rect = (id, selector) => root.querySelector(`.dev[data-id="${id}"] ${selector}`).getBoundingClientRect();
  const { width } = rect('round', '.device-core');
  const unit = width / scene.shapes.get('round').marker.diameter;
  const at = id => { const r = rect(id, '.device-core'); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const turned = card._rotation === 180, own = scene.shapes.get('round').marker, [x, y] = at('round');
  const wall = value => x + (turned ? own.x - value : value - own.x) * unit;
  const left = Math.min(wall(525), wall(3475)), right = Math.max(wall(525), wall(3475));
  return { unit, left, right, y, markers: Object.fromEntries(ids.map(id => {
    const [cx, cy] = at(id), badge = id === 'round' ? null : rect(id, '.value-badge');
    return [id, { cx, cy, fromLeft: (cx - left) / unit, dy: (cy - at('column')[1]) / unit,
      badgeGap: badge && (right - badge.right) / unit, badgeRight: !badge || badge.left > cx,
      walls: Object.values(scene.shapes.get(id).walls).length, joined: scene.component(id).length }];
  })) };
}, ids);
const show = async (mode, rotation) => {
  await page.evaluate(({ mode, rotation }) => {
    const c = window.__card;
    if (c._config.plan_rotation !== rotation) c.setConfig({ ...c._config, plan_rotation: rotation });
    return window.__hpTest.setMode(mode);
  }, { mode, rotation });
  await settle();
  await page.evaluate(() => window.__card._fitAll());
  await page.waitForFunction(rotation => window.__card._rotation === rotation, rotation);
  await settle();
  return read();
};
const drag = async (id, target) => {
  const now = await read(), { cx, cy } = now.markers[id], [x, y] = target(now);
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(cx + (x - cx) * i / 8, cy + (y - cy) * i / 8);
  await settle();
  const held = await read();
  await page.mouse.up();
  await page.waitForFunction(id => !window.__card._devicePositionBusy && window.__card._layout[id]?.contact_basis, id);
  await settle();
  return held;
};
const near = (a, b) => Math.abs(a - b) < 1.5;
const same = (a, b) => ids.every(id => near(a.markers[id].fromLeft, b.markers[id].fromLeft)
  && near(a.markers[id].dy, b.markers[id].dy));

try {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  await setup();
  await show('devices', 180);
  // A marker dropped beside a neighbour saved at 180° has no basis until its own
  // save, and the card repaints in between. Hold the save back to observe that.
  await page.evaluate(() => {
    const runtime = window.__card._editorRuntimeOrThrow(), run = runtime._visualCommand.bind(runtime);
    runtime._visualCommand = command => run(async () => {
      for (let i = 0; i < 3; i++) await new Promise(done => requestAnimationFrame(done));
      return command();
    });
  });
  // The saved neighbour's badge showed a shorter value when it was placed.
  const seed = async (id, x, narrower) => {
    await page.evaluate(async ({ id, x, narrower }) => {
      const c = window.__card;
      window.__placed ??= structuredClone(c._layout);
      const at = { x: x ?? window.__placed[id].x, y: window.__placed[id].y, s: 'f1' };
      const { diameter, box } = c._deviceContacts.scene.shapes.get(id).marker;
      await window.__hpTest.setLayout({ ...window.__placed, [id]: { ...at, contact_basis: { v: 1, at, diameter: diameter / 1000,
        box: [box.left + narrower, box.top, box.right, box.bottom].map(v => v / 1000), turned: true } } });
    }, { id, x, narrower });
    await settle();
  };
  await seed('column', null, 60);
  const roundHeld = await drag('round', now => [now.markers.column.cx + 2, now.markers.column.cy + 222 * now.unit]);
  const roundDrop = await read();
  checks.dropStaysUnderSavedBadge = roundDrop.markers.column.joined === 2 && same(roundHeld, roundDrop)
    && near(roundDrop.markers.column.fromLeft, roundDrop.markers.round.fromLeft);
  checks.viewMatchesDropUnderSavedBadge = same(roundDrop, await show('view', 180));
  await show('devices', 180);
  await seed('round', null, 0);
  await drag('round', now => [now.left + 118 * now.unit, now.markers.round.cy]);
  const badgeHeld = await drag('column', now => [now.markers.round.cx + 2, now.markers.round.cy + 222 * now.unit]);
  const badgeDrop = await read();
  checks.badgeStaysUnderSavedRoundAtWall = badgeDrop.markers.column.joined === 2 && same(badgeHeld, badgeDrop)
    && badgeDrop.markers.column.walls === 1 && near(badgeDrop.markers.column.fromLeft, badgeDrop.markers.round.fromLeft);
  await page.evaluate(() => window.__hpTest.setLayout(window.__placed));
  await settle();

  // The magnet must take the side of the face that is on screen: the core at the
  // left wall and the badge at the right one.
  await drag('wall-left', now => [now.left + 118 * now.unit, now.markers['wall-left'].cy]);
  await drag('wall-right', now => [now.right - 408 * now.unit, now.markers['wall-right'].cy]);
  const held = await drag('round', now => [now.markers.column.cx + 2, now.markers.column.cy + 222 * now.unit]);
  const editor = await read();
  checks.dragPreviewIsWhereTheMarkerLands = same(held, editor);
  checks.iconTouchesLeftWall = editor.markers['wall-left'].walls === 1 && editor.markers['wall-left'].fromLeft < 130;
  checks.badgeTouchesRightWallWithoutCrossing = editor.markers['wall-right'].walls === 1
    && editor.markers['wall-right'].badgeGap >= 0 && editor.markers['wall-right'].badgeGap < 40;
  checks.columnJoined = editor.markers.column.joined === 2 && near(editor.markers.column.fromLeft, editor.markers.round.fromLeft);
  checks.orientationSaved = await page.evaluate(() => Object.values(window.__card._layout)
    .filter(p => p.contact_basis).every(p => p.contact_basis.turned === true));

  const view = await show('view', 180);
  checks.viewMatchesEditor = same(editor, view);
  const staticGap = await page.evaluate(async () => {
    const c = window.__card, card = document.createElement('houseplan-space-card');
    card.setConfig({ type: 'custom:houseplan-space-card', space: 'f1', show_button: false, icon_size: 4, rotation: 180 });
    card.hass = c.hass; card.style.cssText = 'display:block;width:700px';
    document.getElementById('host').append(card);
    for (let i = 0; i < 200 && card._deviceContacts?.scene?.shapes.size !== 4; i++) await new Promise(done => setTimeout(done, 20));
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const full = c._deviceContacts.scene.shapes, small = card._deviceContacts.scene.shapes;
    const gap = Math.max(...[...full].map(([id, s]) => Math.hypot(s.marker.x - small.get(id).marker.x, s.marker.y - small.get(id).marker.y)));
    card.remove();
    return gap;
  });
  checks.staticCardMatchesView = staticGap < 1.5;

  const uprightView = await show('view', 0), uprightEditor = await show('devices', 0);
  checks.uprightViewMatchesEditor = same(uprightView, uprightEditor);
  checks.contactsSurviveUpright = ['wall-left', 'wall-right'].every(id => uprightView.markers[id].walls === 1)
    && uprightView.markers.column.joined === 2 && near(uprightView.markers.column.fromLeft, uprightView.markers.round.fromLeft)
    && Object.values(uprightView.markers).every(m => m.badgeRight);
  checks.halfTurnRestoresPlaces = same(editor, await show('devices', 180));

  // Positions placed upright, including those saved before this fix, must also agree.
  // Dropped below 'wall-right', which stands at that wall while the plan is upright.
  await show('devices', 0);
  await drag('wall-left', now => [now.left + 118 * now.unit, now.markers['wall-left'].cy + 1900 * now.unit]);
  const oldView = await show('view', 180);
  checks.uprightPlacementMatchesAtHalfTurn = same(oldView, await show('devices', 180))
    && oldView.markers['wall-left'].badgeGap >= 0 && oldView.markers['wall-left'].walls === 1;
  checkAll(checks);
  if (Object.values(checks).includes(false)) console.log(JSON.stringify({ editor, view, uprightView, roundHeld, roundDrop, badgeHeld, badgeDrop, oldView, staticGap }));
  await finish(browser, checks);
} catch (error) {
  await browser.close();
  throw error;
}
