// #1946: wall drawing and wall selection use the centred bar at the bottom of the plan.
import { launch, check, finish } from './serve.mjs';
import { mkdirSync } from 'node:fs';
import { currentGraphFixture } from './helpers/graph-fixture.mjs';

const shots = process.env.HP_WALL_BAR_DIR;
if (shots) mkdirSync(shots, { recursive: true });
const { page, browser } = await launch({ width: 1440, height: 900 }, shots ? 2 : 1);
const card = page.locator('houseplan-card');
const bar = card.locator('.editor-secondary-host.open .editor-secondary');
const field = bar.locator('[data-field="wall-thickness"]');
page.setDefaultTimeout(8000);
await page.addStyleTag({ content: '#host{width:100%;padding:0;margin:0}' });

const settle = () => page.evaluate(async () => {
  await window.__hpTest.settled();
  // A new context fades its content in with a small shift; measure where it lands.
  const content = window.__card.renderRoot.querySelector('.editor-secondary-content');
  await Promise.all((content?.getAnimations() ?? []).map(motion => motion.finished.catch(() => undefined)));
});
const shot = (name, target = page) => shots ? target.screenshot({ path: `${shots}/${name}.png` }) : undefined;
const resize = async (width, height = 800) => {
  await page.setViewportSize({ width, height });
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  await settle();
};
const language = async value => {
  await page.evaluate(async lang => {
    const c = window.__card;
    c.setConfig({ ...c._config, language: lang });
    await c.updateComplete;
  }, value);
  await settle();
};
const theme = dark => page.evaluate(async value => {
  const c = window.__card, root = document.documentElement.style;
  const colors = value ? ['#23242b', '#e4e6ea', '#ff9800', '#a5a8b0', '#3a3b44', '#1b1c22']
    : ['#ffffff', '#111111', '#03a9f4', '#5f6368', '#dadce0', '#f1f3f4'];
  ['--card-background-color', '--primary-text-color', '--primary-color', '--secondary-text-color', '--divider-color',
    '--secondary-background-color'].forEach((name, i) => root.setProperty(name, colors[i]));
  c.hass = { ...c.hass, themes: { ...c.hass.themes, darkMode: value } };
  await c.updateComplete;
}, dark);
const click = async (x, y) => {
  const point = await card.evaluate((node, [px, py]) => {
    const svg = node.renderRoot.querySelector('svg.plan-svg');
    const p = new DOMPoint(px, py).matrixTransform(svg.getScreenCTM());
    return { x: p.x, y: p.y };
  }, [x, y]);
  await page.mouse.click(point.x, point.y);
  await settle();
};
/** Where the bar sits, and what it touches. */
const place = () => card.evaluate(node => {
  const root = node.renderRoot, stage = root.querySelector('.stage').getBoundingClientRect();
  const trays = [...root.querySelectorAll('.editor-secondary-host.open .editor-secondary')];
  if (trays.length !== 1) return { trays: trays.length };
  const tray = trays[0], box = tray.getBoundingClientRect();
  const visible = [...tray.querySelectorAll('*')].filter(el => el.getClientRects().length);
  return {
    trays: 1,
    centred: Math.abs((box.left + box.right) / 2 - (stage.left + stage.right) / 2) <= 1,
    atBottom: stage.bottom - box.bottom >= 8 && stage.bottom - box.bottom <= 12,
    inside: box.left >= stage.left && box.right <= stage.right,
    fits: visible.every(el => { const r = el.getBoundingClientRect(); return r.left >= box.left - .5 && r.right <= box.right + .5; }),
    pageScrolls: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  };
});
const placed = { trays: 1, centred: true, atBottom: true, inside: true, fits: true, pageScrolls: false };
const input = () => field.evaluate(node => {
  const root = node.getRootNode(), hint = node.closest('.wall-drawing').querySelector('.hint');
  const box = node.closest('.hpf-unit').getBoundingClientRect();
  const shown = [...hint.children].filter(el => getComputedStyle(el).visibility === 'visible').map(el => el.textContent.trim());
  const describedBy = node.getAttribute('aria-describedby');
  return {
    at: [box.left, box.top, box.width, box.height].map(Math.round), focused: root.activeElement === node, shown,
    invalid: node.getAttribute('aria-invalid'), describes: describedBy ? root.getElementById(describedBy)?.textContent.trim() : null,
  };
});
const camera = () => card.evaluate(node => {
  const m = node.renderRoot.querySelector('svg.plan-svg').getScreenCTM();
  return [m.a, m.e, m.f].map(v => Math.round(v * 100) / 100);
});
const chain = () => page.evaluate(() => window.__card._path.length);
const tool = async name => { await page.evaluate(value => window.__hpTest.setTool(value), name); await settle(); };
const pick = async (kind, id) => {
  await page.evaluate(([k, i]) => window.__card._editorRuntime.selectEditorTarget({ kind: k, id: i, label: i }), [kind, id]);
  await settle();
};
const picked = () => page.evaluate(() => window.__card._editorRuntime.properties.identity?.objectId ?? null);
const commands = () => bar.locator('[data-action],[data-field]').evaluateAll(nodes =>
  nodes.filter(n => n.getClientRects().length).map(n => n.dataset.action ?? n.dataset.field));

try {
  const poly = [[.5, .5], [3.5, .5], [3.5, 2.7], [.5, 2.7]];
  await page.evaluate(async fixture => {
    const c = window.__card;
    await window.__hpTest.waitForWrites();
    c.setConfig({ ...c._config, language: 'ru' });
    await window.__hpTest.setServerConfig(() => fixture);
    c._commitSpace('bar');
    await window.__hpTest.setMode('plan');
  }, currentGraphFixture({
    spaces: [{ id: 'bar', title: 'Первый этаж', view_box: [0, 0, 4, 3.2], coordinate_version: 1, cell_cm: 1,
      rooms: [{ id: 'room', name: 'Гостиная', poly }],
      wall_segments: poly.map((a, i) => ({ id: `wall-${i}`, a, b: poly[(i + 1) % 4], cm: 15 })),
      partitions: [{ id: 'low', a: [1.2, 2.4], b: [2.6, 2.4], cm: 12 }] }],
    markers: [], settings: {},
  }));
  await settle();
  const start = 'кликните на план, чтобы начать цепочку', range = 'Допустимо: 0–100 см';

  // Drawing: the bar neither moves the plan nor sits under the Properties panel.
  const still = await camera();
  await tool('draw');
  await field.waitFor();
  check('draw.camera', await camera(), still);
  check('draw.place', await place(), placed);
  check('draw.default', await field.inputValue(), '15');
  check('draw.panel_open', await card.locator('[data-hp="properties-panel"]').isVisible());
  await shot('draw-wide');

  const valid = async (name, hint, value) => {
    await field.fill(value);
    await settle();
    const now = await input();
    check(name, now, { at: base.at, focused: true, shown: [hint], invalid: null, describes: null });
  };
  const refused = async (name, value) => {
    await field.fill(value);
    await settle();
    check(name, await input(), { at: base.at, focused: true, shown: [range], invalid: 'true', describes: range });
  };
  await field.focus();
  let base = await input();
  for (const value of ['0', '15', '100']) await valid(`draw.valid_${value}`, start, value);
  for (const value of ['-1', '101']) await refused(`draw.refused_${value}`, value);
  await shot('draw-invalid', bar);
  await valid('draw.corrected', start, '20');

  // The explanation belongs to the label, never to the field being typed in.
  check('draw.field_tooltip', await field.getAttribute('data-hp-tooltip'), null);
  check('draw.label_tooltip', await bar.locator('.drawwall [data-hp-tooltip]').innerText(), 'Толщина');

  // Inside a chain an input error keeps every point and the Reset button.
  await click(700, 900);
  await click(1300, 900);
  check('chain.points', await chain(), 2);
  check('chain.place', await place(), placed);
  check('chain.camera', await camera(), still);
  const saved = await page.evaluate(() => window.__card._curSpaceCfg.partitions.map(p => p.cm).sort());
  check('chain.thickness', saved, [12, 20]);
  await field.focus();
  base = await input();
  check('chain.hint', base.shown[0].startsWith('точек: 2 · Shift'));
  await shot('chain-wide', bar);
  await refused('chain.refused', '101');
  check('chain.kept', await chain(), 2);
  await valid('chain.corrected', base.shown[0], '15');
  await page.evaluate(() => window.__card.renderRoot.activeElement?.blur());
  await page.keyboard.press('Control+z');
  await settle();
  check('chain.undo', await chain(), 1);
  await bar.locator('[data-action="wall-chain-reset"]').click();
  await settle();
  check('chain.reset', await chain(), 0);

  // Narrow stages: the text wraps below the field and nothing covers the bar.
  for (const dark of [false, true]) {
    await theme(dark);
    for (const width of [320, 390, 580, 700, 800]) {
      await resize(width);
      for (const lang of width === 320 ? ['ru', 'en', 'de', 'fr', 'es', 'nl', 'tr'] : ['ru']) {
        if (dark && lang !== 'ru') continue;
        await language(lang);
        await tool('draw');
        for (const step of ['start', 'chain']) {
          if (step === 'chain') await click(1500, 900);
          const name = `narrow.${dark ? 'dark' : 'light'}_${width}_${lang}_${step}`;
          await page.evaluate(() => {
            const c = window.__card;
            c._showToast('Notice', 'smoke.notice');
            c._zoomAt(c._stageEl.clientWidth / 2, c._stageEl.clientHeight / 2, 1.45);
          });
          await settle();
          check(name, await place(), placed);
          check(`${name}_clear`, await card.evaluate(node => {
            const root = node.renderRoot, box = root.querySelector('.editor-secondary-host.open .editor-secondary').getBoundingClientRect();
            const badge = root.querySelector('.zoombadge');
            const inline = root.querySelector('.editor-secondary .editor-zoom[aria-hidden=false]');
            const toast = root.querySelector('[data-hp="toast"]');
            return Promise.all(toast.getAnimations().map(motion => motion.finished.catch(() => undefined))).then(() => [
              badge.getBoundingClientRect().width === 0, inline?.textContent,
              toast.getBoundingClientRect().bottom <= box.top + 1,
            ]);
          }), [true, '145%', true]);
          if (lang === 'ru') await shot(name);
        }
        await field.focus();
        await field.fill('101');
        await settle();
        const now = await input();
        check(`narrow.${dark}_${width}_${lang}_error`, [now.focused, now.invalid, now.shown.length, now.shown[0] === now.describes], [true, 'true', 1, true]);
        if (lang === 'ru') await shot(`narrow.${dark ? 'dark' : 'light'}_${width}_error`);
        await field.fill('15');
        await page.evaluate(() => window.__card.renderRoot.activeElement?.blur());
        await bar.locator('[data-action="wall-chain-reset"]').click();
        await settle();
      }
    }
  }
  await language('ru');
  await theme(false);

  // With Properties open the plan is much narrower than the card.
  await resize(1024);
  await tool('draw');
  await click(1500, 900);
  await page.evaluate(() => {
    const c = window.__card;
    c._zoomAt(c._stageEl.clientWidth / 2, c._stageEl.clientHeight / 2, 1.45);
  });
  check('panel.place', await place(), placed);
  check('panel.zoom_merged', await card.evaluate(node => [
    node.renderRoot.querySelector('.zoombadge').getBoundingClientRect().width,
    node.renderRoot.querySelector('.editor-secondary .editor-zoom[aria-hidden=false]')?.textContent,
  ]), [0, '145%']);
  await shot('panel-1024-chain');
  await bar.locator('[data-action="wall-chain-reset"]').click();

  // Selection: Properties owns the commands while it is visible, otherwise one bar at the bottom.
  await resize(1024);
  await tool('select');
  await page.evaluate(() => window.__card._fitAll());
  await settle();
  const partition = ['physical-properties', 'selection-wall-thickness', 'selection-wall-apply', 'physical-delete'];
  const contour = ['contour-properties', 'selection-wall-thickness', 'wall-entire-room', 'selection-wall-apply'];
  for (const [kind, id, expected] of [['partition', 'low', partition], ['contour', 'wall-2', contour]]) {
    await resize(1024);
    await pick(kind, id);
    check(`${kind}.wide`, await place(), { trays: 0 });
    check(`${kind}.wide_panel`, await card.locator('[data-hp="properties-panel"] [data-property="cm"]').isVisible());
    await resize(1023);
    check(`${kind}.narrow`, [await picked(), await commands(), await place()], [id, expected, placed]);
    const before = await camera();
    await shot(`${kind}-1023`);
    // The wall is near the bottom edge: the bar still must not jump to the top.
    await page.evaluate(() => { window.__card.requestUpdate(); });
    await settle();
    check(`${kind}.stays_low`, [await place(), await camera()], [placed, before]);
    await bar.locator(`[data-action="${expected[0]}"]`).click();
    await settle();
    check(`${kind}.form`, [await place(), await picked()], [{ trays: 0 }, id]);
    await card.locator('[data-action="properties-close"]').click();
    await settle();
    check(`${kind}.form_closed`, [await place(), await camera()], [placed, before]);
    await resize(1024);
    check(`${kind}.wide_again`, [await picked(), await place()], [id, { trays: 0 }]);
    for (const dark of [false, true]) {
      await theme(dark);
      for (const width of [320, 390]) {
        await resize(width);
        check(`${kind}.${dark ? 'dark' : 'light'}_${width}`, [await commands(), await place()], [expected, placed]);
        await shot(`${kind}-${dark ? 'dark' : 'light'}-${width}`);
      }
    }
    await theme(false);
  }

  // The same invalid draft survives the switch from the inline control to
  // a wide inspector, then to the full compact sheet in landscape.
  await resize(1023);
  await pick('partition', 'low');
  await bar.locator('[data-field="selection-wall-thickness"]').fill('101');
  await resize(1024);
  const thickness = card.locator('[data-property="cm"] input');
  check('partition.handoff_wide', [await thickness.inputValue(), await thickness.getAttribute('aria-invalid')], ['101', 'true']);
  await resize(390, 320);
  check('partition.handoff_compact', [await thickness.inputValue(), await picked(), await place()], ['101', 'low', { trays: 0 }]);
  await card.locator('[data-action="properties-cancel"]').click();
  await settle();
  await card.locator('[data-action="properties-close"]').click();
  await settle();

  // Applying a thickness from the bar.
  await resize(1023);
  await pick('partition', 'low');
  await bar.locator('[data-field="selection-wall-thickness"]').fill('24');
  await bar.locator('[data-action="selection-wall-apply"]').click();
  await settle();
  check('partition.applied', await page.evaluate(() => window.__card._curSpaceCfg.partitions.find(p => p.id === 'low').cm), 24);
} finally { await finish(browser); }
