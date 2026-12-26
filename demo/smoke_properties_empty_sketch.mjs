// #1947: the empty Properties panel shows a decorative sketch of the active editor.
import { launch, check, finish } from './serve.mjs';
import { mkdirSync } from 'node:fs';
import { currentGraphFixture } from './helpers/graph-fixture.mjs';

const shots = process.env.HP_EMPTY_SKETCH_DIR;
if (shots) mkdirSync(shots, { recursive: true });
const { page, browser } = await launch({ width: 1440, height: 900 }, shots ? 2 : 1);
const card = page.locator('houseplan-card');
const panel = card.locator('[data-hp="properties-panel"]');
const sketch = panel.locator('.hp-prop-sketch');
page.setDefaultTimeout(8000);
await page.addStyleTag({ content: '#host{width:100%;padding:0;margin:0}' });

const setMode = async mode => {
  await page.evaluate(value => window.__hpTest.setMode(value), mode);
  await page.evaluate(() => window.__hpTest.settled());
};
const facts = () => panel.evaluate(root => {
  const node = root.querySelector('.hp-prop-sketch');
  if (!node) return null;
  const drawing = node.querySelector('svg'), scroll = root.querySelector('.hp-prop-scroll');
  const box = drawing.getBoundingClientRect(), space = scroll.getBoundingClientRect();
  const text = root.querySelector('.hp-prop-scroll > .hp-prop-group').getBoundingClientRect();
  const matrix = drawing.getScreenCTM();
  const under = root.getRootNode().elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  return {
    editor: node.dataset.editor, hidden: node.getAttribute('aria-hidden'), opacity: getComputedStyle(node).opacity,
    belowText: box.top >= text.bottom - .5, inside: box.bottom <= space.bottom + .5 && box.left >= space.left && box.right <= space.right,
    scrolls: scroll.scrollHeight > scroll.clientHeight + 1, visible: box.height > 0,
    undistorted: Math.abs(matrix.a - matrix.d) < .001, capped: box.height <= 285.5,
    pointerFree: !under || !node.contains(under),
    focusable: node.querySelectorAll('a,button,input,select,textarea,[tabindex]').length,
  };
});
const expected = (editor, opacity) => ({
  editor, hidden: 'true', opacity, belowText: true, inside: true, scrolls: false, visible: true,
  undistorted: true, capped: true, pointerFree: true, focusable: 0,
});
const theme = dark => page.evaluate(async value => {
  const c = window.__card, root = document.documentElement.style;
  const colors = value ? ['#23242b', '#e4e6ea', '#ff9800'] : ['#ffffff', '#111111', '#03a9f4'];
  ['--card-background-color', '--primary-text-color', '--primary-color'].forEach((name, i) => root.setProperty(name, colors[i]));
  c.hass = { ...c.hass, themes: { ...c.hass.themes, darkMode: value } };
  await c.updateComplete;
}, dark);

try {
  await page.evaluate(async fixture => {
    const c = window.__card;
    await window.__hpTest.waitForWrites();
    c.setConfig({ ...c._config, language: 'ru' });
    await window.__hpTest.setServerConfig(() => fixture);
    c._commitSpace('sketch');
  }, currentGraphFixture({
    spaces: [{ id: 'sketch', title: 'Первый этаж', view_box: [0, 0, 5, 5], coordinate_version: 1, cell_cm: 1, rooms: [], wall_segments: [],
      partitions: [{ id: 'wall', a: [1, 1.75], b: [2.5, 1.75], cm: 12 }],
      decor: [{ id: 'rect', kind: 'rect', x: .75, y: 2.5, w: 1.25, h: .625, color: '#718B82', opacity: 1, fill: true, fill_color: '#C4D5CF', fill_opacity: .65, width_cm: 2 }] }],
    markers: [{ id: 'lamp', binding: 'virtual', space: 'sketch', name: 'Лампа', icon: 'mdi:lightbulb' }], settings: {},
  }));

  for (const dark of [false, true]) {
    await theme(dark);
    for (const mode of ['plan', 'devices', 'decor']) {
      await setMode(mode);
      await panel.waitFor({ state: 'visible' });
      const name = `sketch.${dark ? 'dark' : 'light'}_${mode}`;
      check(name, await facts(), expected(mode, dark ? '0.21' : '0.24'));
      if (shots) await panel.screenshot({ path: `${shots}/${dark ? 'dark' : 'light'}-${mode}.png` });
    }
  }

  // Selecting an object replaces the sketch; clearing the selection returns it.
  await setMode('plan');
  await card.locator('[data-hp="partition"][data-id="wall"]').click();
  await panel.locator('[data-property="cm"]').waitFor();
  check('sketch.hidden_while_selected', await sketch.count(), 0);
  await page.keyboard.press('Escape');
  await sketch.waitFor();
  check('sketch.back_after_deselect', (await facts())?.editor, 'plan');

  // The sketch gives way to the text in a short panel and never adds scrolling.
  for (const [width, height] of [[1024, 480], [1024, 700], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.__hpTest.settled());
    check(`sketch.fits_${width}x${height}`, await facts(), expected('plan', '0.21'));
    if (shots) await panel.screenshot({ path: `${shots}/size-${width}x${height}.png` });
  }
} finally { await finish(browser); }
