// Браузерная половина геометрического корпуса #560.
//
// Числовые оракулы корпуса живут в test/geometry-corpus.test.mjs и карточку не
// поднимают. Здесь проверяется ровно то, что без карточки проверить нельзя:
//
//   1. штатный writer ресайза — перенос ЗАПИСЕЙ ТОЛЩИНЫ вслед за сдвинутым
//      ребром делает хост (`project()` в ResizeController), а не resize.ts;
//   2. хвост цепочки «→ View»: план корпуса действительно рисуется, и важные
//      участки (комнаты, проём, штриховка стен) присутствуют при DPR 1 и 2.
//
// Рендер здесь НЕ эталон: сравниваются не пиксели, а присутствие и число узлов
// плюс сохранность модели после жеста. Приёмка #560 прямо запрещает принимать
// текущий рендер за единственный источник истины.
import { readFileSync } from 'node:fs';
import { launch, check, finish } from './serve.mjs';
import { currentGraphFixture } from './helpers/graph-fixture.mjs';
import { currentCoordinateFixture } from './golden/coordinate-fixture.mjs';
import { prepareDesktopControls } from './helpers/desktop-controls.mjs';

const corpus = (name) => JSON.parse(readFileSync(
  new URL(`../test/fixtures/560-corpus/${name}.json`, import.meta.url), 'utf8',
));

const { page, browser } = await launch({ width: 1600, height: 900 });
await prepareDesktopControls(page);

/** Adopt one complete graph authority; never overlay projections on a previous corpus graph. */
const loadCorpus = async (config) => {
  const { config: current } = await currentCoordinateFixture({ config: currentGraphFixture(config) });
  await page.evaluate(async (incoming) => {
    const card = window.__card;
    await window.__hpTest.setServerConfig(incoming);
    await window.__hpTest.switchSpace(incoming.spaces[0].id);
    card._geometryHistory.clear();
    card._resize.reset();
    card._cfgEpoch++;
    card.requestUpdate();
    return card.updateComplete;
  }, current);
  await page.locator('houseplan-card [data-hp="zoom-fit"]').click();
  await page.evaluate(() => window.__hpTest.settled());
};

const enter = async (tool) => {
  await page.evaluate(async (next) => {
    const card = window.__card;
    await window.__hpTest.setMode('plan');
    await window.__hpTest.setTool(next === 'resize' ? 'resize' : 'select');
    card._resize.reset();
    card.requestUpdate();
    return card.updateComplete;
  }, tool);
  await page.evaluate(() => window.__hpTest.settled());
};

const settle = () => page.evaluate(() => new Promise((resolve) =>
  requestAnimationFrame(() => requestAnimationFrame(resolve))));

const rendered = () => page.evaluate(() => {
  const card = window.__card;
  const root = card.renderRoot;
  const svg = root.querySelector('svg.plan-svg[data-hp="stage"]');
  const rooms = [...root.querySelectorAll('[data-hp="room"]')];
  const box = svg?.viewBox?.baseVal;
  // Каждая комната обязана попадать в кадр: уехавшая за viewBox геометрия
  // «нарисована» и невидима одновременно — ровно тот случай, когда скриншот
  // зелёный, а пользователь видит пустой план.
  const inside = rooms.every((node) => {
    const bbox = node.getBBox();
    return box ? bbox.x + bbox.width > box.x - 1 && bbox.x < box.x + box.width + 1
      && bbox.y + bbox.height > box.y - 1 && bbox.y < box.y + box.height + 1 : false;
  });
  return {
    rooms: rooms.length,
    roomsInsideViewBox: inside,
    openings: root.querySelectorAll('[data-hp="opening"],[data-hp="opening-tunnel"]').length,
    wallFills: root.querySelectorAll('.wallfill,.wallhatch,[data-hp="wall"]').length,
    strokeWidths: [...new Set(rooms.map((node) => getComputedStyle(node).strokeWidth))].length,
  };
});

const thicknessMultiset = () => page.evaluate(() => {
  const card = window.__card;
  const space = card._serverCfg.spaces.find((candidate) => candidate.id === card._space);
  return (space.walls || []).map((wall) => wall.cm).sort((a, b) => a - b).join(',');
});

const roomPolys = () => page.evaluate(() => {
  const card = window.__card;
  const space = card._serverCfg.spaces.find((candidate) => candidate.id === card._space);
  return JSON.stringify(space.rooms.map((room) => [room.id, room.poly]));
});

const pointer = (type, planX, planY, { cx, cy, pointerId = 91 } = {}) =>
  page.evaluate((args) => {
    const card = window.__card;
    const stage = card.renderRoot.querySelector('.stage');
    const svg = stage.querySelector('svg.plan-svg[data-hp="stage"]');
    const point = new DOMPoint(args.planX, args.planY).matrixTransform(svg.getScreenCTM());
    const handles = [...card.renderRoot.querySelectorAll('.rszhandle')];
    const target = args.cx == null
      ? handles.find((handle) => handle.getAttribute('aria-disabled') === 'false')
      : handles.find((handle) => Math.abs(Number(handle.getAttribute('cx')) - args.cx) < 1
        && Math.abs(Number(handle.getAttribute('cy')) - args.cy) < 1);
    target?.dispatchEvent(new PointerEvent(args.type, {
      bubbles: true, cancelable: true, pointerId: args.pointerId,
      clientX: point.x, clientY: point.y, pointerType: 'mouse',
      buttons: args.type === 'pointerup' ? 0 : 1,
    }));
    return { sent: !!target, handle: target ? [Number(target.getAttribute('cx')), Number(target.getAttribute('cy'))] : null };
  }, { type, planX, planY, cx, cy, pointerId });

// --- 1. T-узел с тремя толщинами: рисуется и переживает штатный ресайз -------
await loadCorpus(corpus('c2-t-junction-thicknesses'));
await enter('plan');
await settle();
const c2view = await rendered();
check('corpus.c2.rooms_rendered', c2view.rooms, 3);
check('corpus.c2.rooms_inside_viewbox', c2view.roomsInsideViewBox, true);
check('corpus.c2.wall_fills_present', c2view.wallFills > 0, true);
const c2thickness = await thicknessMultiset();
// Ожидание берётся из самой фикстуры, а не вписывается числом: вписанное число
// разошлось бы с корпусом молча, и проверка стала бы декорацией.
const c2fixture = corpus('c2-t-junction-thicknesses').spaces[0].walls
  .map((wall) => wall.cm).sort((a, b) => a - b).join(',');
check('corpus.c2.thickness_multiset', c2thickness, c2fixture);
check('corpus.c2.thickness_variety', new Set(c2fixture.split(',')).size >= 3, true);

await page.locator('select[data-field="snap-step"]').selectOption('5');
await enter('resize');
await settle();
const handles = await page.evaluate(() => [...window.__card.renderRoot.querySelectorAll('.rszhandle')]
  .filter((handle) => handle.getAttribute('aria-disabled') === 'false').length);
check('corpus.c2.enabled_handles', handles > 0, true);
const target = await page.evaluate(() => {
  const handle = [...window.__card.renderRoot.querySelectorAll('.rszhandle')]
    .find((candidate) => candidate.getAttribute('aria-disabled') === 'false');
  if (!handle) return null;
  const card = window.__card, id = handle.dataset.room, edge = Number(handle.dataset.edge);
  const room = card._serverCfg.spaces.find(s => s.id === card._space).rooms.find(r => r.id === id);
  const a = room.poly[edge], b = room.poly[(edge + 1) % room.poly.length];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return {x:Number(handle.getAttribute('cx')), y:Number(handle.getAttribute('cy')), id, edge,
    normal:[(a[1]-b[1])/length,(b[0]-a[0])/length]};
});
if (!target) throw new Error('No enabled resize handle in corpus fixture');
const beforeResize = JSON.parse(await roomPolys());
const down = await pointer('pointerdown', target.x, target.y, { cx: target.x, cy: target.y });
check('corpus.c2.resize_down_sent', down.sent, true);
check('corpus.c2.resize_dragging', await page.evaluate(() => window.__card._resize.dragging), true);
const step = 5 * 1000 / 240;                   // 5 см шага исходной фикстуры
const destination = [target.x + step*target.normal[0],target.y + step*target.normal[1]];
await pointer('pointermove', ...destination, { cx: target.x, cy: target.y });
await settle();
await pointer('pointerup', ...destination, { cx: target.x, cy: target.y });
await settle();
await page.evaluate(() => window.__hpTest.waitForWrites());
const afterResize = JSON.parse(await roomPolys());
const oldCorner = beforeResize.find(([id]) => id === target.id)[1][target.edge];
const newCorner = afterResize.find(([id]) => id === target.id)[1][target.edge];
const movement = 240 * target.normal.reduce((cm,dir,axis) => cm + dir*(newCorner[axis]-oldCorner[axis]),0);
check('corpus.c2.resize_saved_exactly_5cm',Math.abs(movement-5)<1e-6,true);
const c2after = await thicknessMultiset();
// Главный оракул браузерной половины: набор толщин после штатного ресайза тот
// же. Именно эту сохранность контроллер ресайза проверяет сам
// (checkWallRecordsPreserved с exactMultiplicity) и откатывает жест иначе.
check('corpus.c2.thickness_survives_resize', c2after, c2thickness);
const c2rendered = await rendered();
check('corpus.c2.rooms_after_resize', c2rendered.rooms, 3);
check('corpus.c2.inside_viewbox_after_resize', c2rendered.roomsInsideViewBox, true);

// --- 2. Проём у вершины: рисуется и переживает перечитывание -----------------
await loadCorpus(corpus('c4-opening-at-vertex'));
await enter('plan');
await settle();
const c4view = await rendered();
check('corpus.c4.rooms_rendered', c4view.rooms, 2);
check('corpus.c4.opening_rendered', c4view.openings > 0, true);
check('corpus.c4.rooms_inside_viewbox', c4view.roomsInsideViewBox, true);
const c4before = await roomPolys();

// save → reload: тот же конфиг приходит заново, как после перезагрузки вкладки.
await page.evaluate(() => {
  const card = window.__card;
  card._serverCfg = structuredClone(card._serverCfg);
  card._cfgEpoch++;
  card.requestUpdate();
  return card.updateComplete;
});
await settle();
check('corpus.c4.geometry_survives_reload', await roomPolys(), c4before);
const c4reloaded = await rendered();
check('corpus.c4.rooms_after_reload', c4reloaded.rooms, 2);
check('corpus.c4.opening_after_reload', c4reloaded.openings > 0, true);

await finish(browser, { c2view, c2thickness, c2after, c4view, c4reloaded });
