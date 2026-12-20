// Opening drag rulers (owner 2026-08-03): while a door/window/gate is dragged along
// a wall, a measure badge sits on EACH shoulder (wall end -> opening edge,
// along the wall), and when the opening's center hits the wall's center a
// perpendicular dashed tick appears and the center magnet-snaps (Shift cannot
// opt out). The wall is ONE room's edge (owner: "only the wall of one room") —
// r2's collinear top edge never merges into r1's, so the ruler runs 40..550
// (center 295), not the old merged 40..960. Real pointer events; the numbers
// are checked against the geometry: cell = 5 cm, grid pitch = 1000/240, so
// cm = units * 1.2 and r1's top wall (510 u) is 6.12 m.
import { launch, check, finish } from './serve.mjs';
import { currentGraphFixture } from './helpers/graph-fixture.mjs';
const { page, browser } = await launch(undefined,1,[],{},undefined,undefined,'/demo.html?large-coordinate-fixture');
await page.exposeFunction('__openingMeasureFixture', (config, spaceId, opening) => {
  // Independent authored setup between ruler scenarios, not a runtime writer.
  config.model_version = 10;
  for (const space of config.spaces) delete space.plan_graph;
  config.spaces.find(space => space.id === spaceId).openings = [{
    ...opening, x: opening.x * 5, y: opening.y * 5, length: opening.length * 5,
  }];
  return currentGraphFixture(config);
});

await page.evaluate(async () => {
  const c = window.__card;
  window.__physicalizeOpeningFixture = (sp) => {
    // Exercise the real pre-v9 -> v9 edit barrier instead of fabricating a
    // catalogue: partially shared room edges must be atomised before IDs are
    // assigned, which a naive edge-by-edge fixture cannot reproduce.
    c._serverCfg.model_version = 7;
    // These are explicitly authored legacy room projections. A previous
    // phase may already have migrated every floor; never retain those graphs
    // under a forged older root version.
    for (const floor of c._serverCfg.spaces) delete floor.plan_graph;
    delete sp.open_spans;
    delete sp.walls;
    delete sp.wall_segments;
    for (const room of sp.rooms || []) delete room.wall_ids;
    c._modelCache = null; c._frame = null;
    for (const room of [...(sp.rooms || [])]) {
      const rendered = c._spaceModel()?.rooms?.find((item) => item.id === room.id);
      if (!rendered?.poly?.length) continue;
      c._wallDialog = {
        a: rendered.poly[0], b: rendered.poly[1], value: '15', roomId: room.id,
        source: { kind: 'room' }, sx: 0, sy: 0,
      };
      c._wallThickApply(true);
    }
    c._geometryHistory.clear();
    return c._curSpaceCfg; // migration atomically replaces the selected space
  };
  let sp = c._serverCfg.spaces.find((s) => s.id === 'f1');
  sp = window.__physicalizeOpeningFixture(sp);
  // 80-unit door on r1's top wall (y = 0.14), off-center
  // Finish the real migration writer before publishing the next authored seed.
  await window.__hpTest.waitForWrites();
  await window.__hpTest.setServerConfig(await window.__openingMeasureFixture(structuredClone(c._serverCfg), sp.id,
    { id: 'op1', type: 'door', x: 0.2, y: 0.14, angle: 0, length: 0.08 }));
  await window.__hpTest.setMode('plan');
  c._activateOpeningPlacement('door');
  c._cfgEpoch++; c.requestUpdate();
  c._fitAll();
  return c.updateComplete && true;
});
const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
await page.waitForFunction(() => {
  const c = window.__card;
  return !!c._editorRuntime && c._tool === 'opening' && !c._modeTransitionBusy && !c._cameraTransition?.active
    && !c._cameraTransition.target && !c._screenFitRequest;
});
await settle();

const screenPt = (x, y) => page.evaluate(([x, y]) => {
  const c = window.__card;
  const svg = c.renderRoot.querySelector('.stage svg.plan-svg');
  const p = new DOMPoint(x * 5, y * 5).matrixTransform(svg.getScreenCTM());
  return [p.x, p.y];
}, [x, y]);
const badges = () => page.evaluate(() =>
  [...window.__card.renderRoot.querySelectorAll('[data-role="opening-gap"] text')].map((el) => el.textContent.trim()).sort());
const nums = async () => (await badges()).map((t) => parseFloat(t));
const tick = () => page.evaluate(() => window.__card.renderRoot.querySelectorAll('.opcentertick').length);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
// #1097: the saved opening is immutable while held. Preserve the original
// magnet numbers/tolerances, but read the actual visible symbol that follows
// the pointer; a hidden settled copy or a draft-only state cannot satisfy it.
const paintedCoordinate = async (axis, label) => {
  const result = await page.evaluate((axis) => {
    const visible = (element) => {
      for (let node = element; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) === 0) return false;
      }
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    const symbols = [...window.__card.renderRoot.querySelectorAll('[data-hp="opening"][data-id="op1"]')]
      .filter(element => element.querySelector('.op-leaf') && visible(element));
    const match = symbols.length === 1 && /translate\(\s*([-+\d.eE]+)[ ,]+([-+\d.eE]+)\s*\)/.exec(symbols[0].getAttribute('transform') || '');
    return { count: symbols.length, value: match ? Number(match[axis === 'x' ? 1 : 2]) / 5000 : null };
  }, axis);
  check(`${label}_one_visible_symbol`, result.count, 1);
  return result.value ?? Number.NaN;
};


// ---------- drag to an off-center spot: two live badges, no tick ----------
const [sx, sy] = await screenPt(200, 140);
const [t1x] = await screenPt(460, 140);
check('existing_opening_under_native_pointer', await page.evaluate(([x,y]) =>
  window.__card.renderRoot.elementFromPoint(x,y)
    ?.closest('[data-hp="opening"][data-id="op1"]') != null, [sx,sy]));
await page.mouse.move(sx, sy);
await page.mouse.down();
await page.mouse.move(t1x, sy, { steps: 5 });
await settle();
// center 460 -> edges 420/500; shoulders measured on r1's OWN edge 40..550:
// 420-40=380 u (4.56 m) and 550-500=50 u (0.60 m) — the old merged build
// showed 960-500=460 u (5.52 m) on the right
{
  const [a] = await nums();
  check('one_frozen_physical_gap', (await badges()).length, 1);
  check('gap_from_original_left_inner_face', near(a, 4.485, 0.04));
}
check('no_tick_off_center', await tick(), 0);
check('existing_drag_has_no_new_dimension_lines', await page.evaluate(() =>
  window.__card.renderRoot.querySelectorAll('.opening-dimension').length), 0);

// ---------- live update on the way ----------
const [t2x] = await screenPt(360, 140);
await page.mouse.move(t2x, sy, { steps: 3 });
await settle();
// center 360 -> shoulders 320-40=280 u (3.36 m) and 550-400=150 u (1.80 m)
{
  const [a] = await nums();
  check('same_left_reference_updates', near(a, 3.285, 0.04));
}

// ---------- near the OWN edge center (40+550)/2 = 295: tick + magnet ----------
const [t3x] = await screenPt(294.75, 140);
await page.mouse.move(t3x, sy, { steps: 3 });
await settle();
check('tick_at_center', await tick(), 1);
check('magnet_snaps_center', near(await paintedCoordinate('x', 'magnet_center'), 0.295, 1e-6));
// both shoulders equal after the snap: (510 - 80) / 2 = 215 u -> 2.58 m
check('physical_gap_at_center', await badges(), ['2.505 m']);
// the tick is perpendicular to the wall (horizontal wall -> a vertical dash)
const geom = await page.evaluate(async () => {
  const el = window.__card.renderRoot.querySelector('.opcentertick');
  if (!el) return null;
  const dashed = getComputedStyle(el).strokeDasharray;
  return { x1: +el.getAttribute('x1'), x2: +el.getAttribute('x2'),
    y1: +el.getAttribute('y1'), y2: +el.getAttribute('y2'),
    dashed: dashed !== 'none' && dashed !== '' };
});
check('tick_perpendicular_at_wall_center', !!geom
  && near(geom.x1, 1475, 1e-6) && near(geom.x2, 1475, 1e-6) && near(geom.y2 - geom.y1, 150, 1e-6));
check('tick_dashed', !!geom && geom.dashed);

// ---------- release: everything disappears, the snapped x is committed ----------
await page.mouse.up();
await settle();
check('badges_gone_after_drop', (await badges()).length, 0);
check('tick_gone_after_drop', await tick(), 0);
check('committed_x_center', near(await page.evaluate(() =>
  window.__card._serverCfg.spaces.find((s) => s.id === 'f1').openings[0].x / 5), 0.295, 1e-6));

// ---------- Shift cannot disable the magnet (badges stay) ----
// park the opening off-center first: a drag that returns to within 3 px of its
// own starting point is filtered by the tap threshold, so the Shift approach
// must start away from the center
const [cx0] = await screenPt(295, 140);
await page.mouse.move(cx0, sy);
await page.mouse.down();
await page.mouse.move(t2x, sy, { steps: 3 });
await page.mouse.up();
await settle();
await page.keyboard.down('Shift');
await page.mouse.down();
await page.mouse.move(t3x, sy, { steps: 3 });
await settle();
check('tick_with_shift', await tick(), 1);
const freeX = await paintedCoordinate('x', 'magnet_shift');
check('magnet_with_shift', near(freeX, 0.295, 1e-6));
check('badges_still_there_with_shift', (await badges()).length, 1);
await page.mouse.up();
await page.keyboard.up('Shift');
await settle();
check('badges_gone_final', (await badges()).length, 0);

// ---------- opening on a SHARED wall of two rooms: the own room's edge ----------
// staggered fragments on the boundary x=550: r1's right edge 140..460 (its
// room is made the short one), r2's left edge 140..580. The snap resolves to
// r1's edge (nearest, first in roomEdges order on the tie), so the shoulders
// and the center come from 140..460 — the old build measured the merged
// 140..580 union
await page.evaluate(async () => {
  const c = window.__card;
  let sp = c._serverCfg.spaces.find((s) => s.id === 'f1');
  sp.rooms = [
    { id: 'r1', name: 'Living room', poly: [[0.04, 0.14], [0.55, 0.14], [0.55, 0.46], [0.04, 0.46]] },
    { id: 'r2', name: 'Kitchen', poly: [[0.55, 0.14], [0.96, 0.14], [0.96, 0.58], [0.55, 0.58]] },
  ].map(room => ({ ...room, poly: room.poly.map(p => p.map(v => v * 5)) }));
  sp.openings = [];
  sp = window.__physicalizeOpeningFixture(sp);
  // Finish the real migration writer before publishing the next authored seed.
  await window.__hpTest.waitForWrites();
  await window.__hpTest.setServerConfig(await window.__openingMeasureFixture(structuredClone(c._serverCfg), sp.id,
    { id: 'op1', type: 'door', x: 0.55, y: 0.3, angle: 90, length: 0.08 }));
  c._cfgEpoch++; c.requestUpdate();
  return c.updateComplete && true;
});
await settle();
const [vx0, vy0] = await screenPt(550, 300);
const [, vy1] = await screenPt(550, 360);
await page.mouse.move(vx0, vy0);
await page.mouse.down();
await page.mouse.move(vx0, vy1, { steps: 3 });
await settle();
// center 360 -> edges 320/400; r1's edge 140..460: 320-140=180 u (2.16 m) and
// 460-400=60 u (0.72 m); the merged build showed 580-400=180 u (2.16 m) below
{
  const [a] = await nums();
  check('shared_wall_one_frozen_gap', (await badges()).length, 1);
  check('shared_wall_top_physical_gap', near(a, 2.085, 0.04));
}
check('shared_wall_no_tick_off_center', await tick(), 0);
await page.mouse.up();
await settle();
// approach the OWN edge center (140+460)/2 = 300 — NOT the merged 360
const [, vy2] = await screenPt(550, 300.25);
await page.mouse.move(vx0, vy1);
await page.mouse.down();
await page.mouse.move(vx0, vy2, { steps: 3 });
await settle();
check('shared_wall_tick_at_own_center', await tick(), 1);
check('shared_wall_magnet_y_0_3', near(await paintedCoordinate('y', 'shared_wall_magnet'), 0.3, 1e-6));
// equal shoulders on the own edge: (320 - 80) / 2 = 120 u -> 1.44 m
check('shared_wall_gap_at_center', await badges(), ['1.365 m']);
await page.mouse.up();
await settle();

// ---------- PLACING a new opening: the same rulers (owner 2026-08-03) -------
// Moving along a wall with the Opening tool must show exactly what dragging an
// existing opening shows: a badge on each shoulder of the WOULD-BE opening, a
// perpendicular tick + magnet at the wall centre, Shift opting out — and the
// whole lot vanishing the moment the opening is placed. Default length is
// 90 cm = 75 units, so the shoulders are measured from the edges c +- 37.5.
await page.evaluate(async () => {
  const c = window.__card;
  let sp = c._serverCfg.spaces.find((s) => s.id === 'f1');
  sp.rooms = [
    { id: 'r1', name: 'Living room', poly: [[0.04, 0.14], [0.55, 0.14], [0.55, 0.58], [0.04, 0.58]] },
    { id: 'r2', name: 'Kitchen', poly: [[0.55, 0.14], [0.96, 0.14], [0.96, 0.46], [0.55, 0.46]] },
  ].map(room => ({ ...room, poly: room.poly.map(p => p.map(v => v * 5)) }));
  sp.openings = [];
  sp = window.__physicalizeOpeningFixture(sp);
  c._setMode('plan'); c._activateOpeningPlacement('door');
  c._cfgEpoch++; c.requestUpdate();
  return c.updateComplete && true;
});
await settle();
const previews = () => page.evaluate(() =>
  window.__card.renderRoot.querySelectorAll('.opening-preview').length);

// hover off-centre on r1's top wall (own edge 40..550, y = 140)
{
  const [hx, hy] = await screenPt(460, 141);
  await page.mouse.move(hx, hy, { steps: 3 });
  await settle();
  check('place_preview_shown', await previews(), 1);
  check('place_two_badges', (await badges()).length, 2);
  // The ruler terminates at the inner faces of the 15 cm end walls: subtract
  // 6.25 u from each centreline shoulder -> 4.52 m left / 0.56 m right.
  const [a, b] = await nums();
  check('place_badge_right_0_56', near(a, 0.56, 0.05));
  check('place_badge_left_4_52', near(b, 4.52, 0.05));
  check('place_no_tick_off_center', await tick(), 0);
}

// live update on the way — the badges follow the cursor
{
  const [hx, hy] = await screenPt(200, 141);
  await page.mouse.move(hx, hy, { steps: 3 });
  await settle();
  // Physical-face shoulders are 116.25 / 306.25 u -> 1.40 / 3.68 m.
  const [a, b] = await nums();
  check('place_badge_updates_1_40', near(a, 1.40, 0.05));
  check('place_badge_updates_3_68', near(b, 3.68, 0.05));
}

// near the wall centre (40+550)/2 = 295: tick appears and the magnet bites
{
  const [hx, hy] = await screenPt(294.75, 141);
  await page.mouse.move(hx, hy, { steps: 3 });
  await settle();
  check('place_tick_at_center', await tick(), 1);
  // Equal physical-face shoulders: 217.5 - 6.25 = 211.25 u -> 2.53 m.
  check('place_badges_equal_at_center', await badges(), ['2.535 m', '2.535 m']);
  const g = await page.evaluate(async () => {
    const el = window.__card.renderRoot.querySelector('.opcentertick');
    return el && { x1: +el.getAttribute('x1'), x2: +el.getAttribute('x2'),
      y1: +el.getAttribute('y1'), y2: +el.getAttribute('y2') };
  });
  check('place_tick_perpendicular', !!g && near(g.x1, 1475, 1e-6) && near(g.x2, 1475, 1e-6)
    && near(g.y2 - g.y1, 150, 1e-6));
  // the architectural preview itself already sits on the magnetised centre
  const gh = await page.evaluate(async () => {
    const el = window.__card.renderRoot.querySelector('.opening-preview');
    const match = /translate\(\s*([-+\d.eE]+)/.exec(el?.getAttribute('transform') || '');
    return match ? Number(match[1]) : null;
  });
  check('place_preview_magnetised', near(gh, 1475, 1e-6));
}

// Shift cannot opt out of the magnet, the badges stay
{
  await page.keyboard.down('Shift');
  const [hx, hy] = await screenPt(294.75, 141);
  await page.mouse.move(hx, hy, { steps: 3 });
  await settle();
  check('place_tick_with_shift', await tick(), 1);
  check('place_badges_with_shift', (await badges()).length, 2);
  const gh = await page.evaluate(async () => {
    const el = window.__card.renderRoot.querySelector('.opening-preview');
    const match = /translate\(\s*([-+\d.eE]+)/.exec(el?.getAttribute('transform') || '');
    return match ? Number(match[1]) : null;
  });
  check('place_preview_magnetised_with_shift', near(gh, 1475, 1e-6));
  await page.keyboard.up('Shift');
}

// The click's rounded client pixel must land inside the current 0.5 cm
// centre capture band. Use a closer view just for this input witness.
{
  await page.evaluate(() => window.__card._applyView(4,1475,700));
  await settle();
  const [hx, hy] = await screenPt(295, 140);
  await page.mouse.move(hx, hy, { steps: 3 });
  await settle();
  await page.mouse.click(hx, hy);
  await settle();
  check('place_dialog_opened', await page.evaluate(() => !!window.__card._openingDialog), true);
  check('place_dialog_x_magnetised', near(await page.evaluate(() => window.__card._openingDialog?.x ?? Number.NaN), 1475, 1e-6));
  check('place_badges_gone', (await badges()).length, 0);
  check('place_tick_gone', await tick(), 0);
  check('place_preview_gone', await previews(), 0);
  // …and confirming the dialog writes the opening at the magnetised point
  await page.evaluate(async () => { const c = window.__card; c._saveOpening(); return c.updateComplete && true; });
  await settle();
  check('place_committed_x_center', near(await page.evaluate(() =>
    (window.__card._serverCfg.spaces.find((s) => s.id === 'f1').openings[0]?.x ?? Number.NaN) / 5), 0.295, 1e-6));
}

await finish(browser, { done: true });
