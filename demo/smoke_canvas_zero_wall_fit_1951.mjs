import { readFileSync } from 'node:fs';
import { launchColdView, checkAll, finish } from './serve.mjs';
import { installHpTestOnPage } from './helpers/hp-test.mjs';

// Furniture-only copy: the source room does not survive copying, but its
// outline is rendered as independent walls with no masonry bodies.
const corners = [[.8,.6], [4.8,.6], [4.8,3.8], [.8,3.8]];
const partitions = corners.map((a, i) => ({ id: 'zero-' + i, a, b: corners[(i + 1) % corners.length], cm: 0 }));
const config = {
  spaces: [{
    id:'f1', title:'Copied floor', coordinate_version:1, view_box:[0,0,1,1],
    rooms:[], partitions, decor:[{ id:'sofa-1951', kind:'furniture', symbol:'sofa', x:2.4, y:1.75, w:.86, h:.42 }],
  }, {
    id:'regular', title:'Regular room', coordinate_version:1, view_box:[0,0,1,1],
    rooms:[{ id:'regular-room', name:'Regular room', poly:corners }],
    partitions:[{ id:'regular-wall', a:[1.2,1.2], b:[2.2,1.2], cm:20 }],
  }],
  markers:[], settings:{ filter_seeded:true },
};
const source = readFileSync(new URL('./srv/demo.html', import.meta.url), 'utf8');
const anchor = 'const server=createFixtureStore(config,layout,';
if (source.split(anchor).length !== 2) throw Error('demo fixture store anchor changed');
const fixture = source.replace(anchor, 'const server=createFixtureStore(' + JSON.stringify(config) + ',{},')
  .replace('#host{width:780px', '#host{width:1280px');
const { page, browser } = await launchColdView({ width: 1360, height: 900 });
const stage = page.locator('houseplan-card .stage.mode-view');
const out = {};
try {
  await page.route('**/demo.html', route => route.fulfill({ contentType:'text/html', body:fixture, status:200 }));
  await page.evaluate(() => localStorage.clear());
  const ready = async () => {
    await stage.locator('.zero-walls line.zero-wall').first().waitFor({ state:'attached' });
    await installHpTestOnPage(page);
    await page.evaluate(() => window.__hpTest.settled());
    await page.waitForFunction(() => window.__card._space === 'f1' && !window.__card._booting
      && !window.__card._cameraTransition.active && !window.__card._floorPassive);
  };
  const measure = () => stage.evaluate(node => {
    const stage = node.getBoundingClientRect();
    const lines = [...node.querySelectorAll('.zero-walls line.zero-wall')];
    const points = lines.flatMap(line => {
      const screen = line.getScreenCTM();
      return ['1','2'].map(end => new DOMPoint(Number(line.getAttribute('x'+end)),
        Number(line.getAttribute('y'+end))).matrixTransform(screen));
    });
    const sofa = node.querySelector('[data-id="sofa-1951"]');
    const coverage = points.length ? (Math.max(...points.map(p=>p.x)) - Math.min(...points.map(p=>p.x))) / stage.width : 0;
    return {
      lines: lines.length, sofa: (sofa?.getBoundingClientRect().width || 0) > 0, coverage,
      contained: points.length > 0 && points.every(p => p.x >= stage.left - 1 && p.x <= stage.right + 1
        && p.y >= stage.top - 1 && p.y <= stage.bottom + 1),
    };
  });
  const valid = value => value.lines === 4 && value.sofa && value.contained && value.coverage > .4;
  // Two real document loads: initially without a cache, then from the same
  // origin with the browser's persisted preferences and preview available.
  await page.reload();
  await ready();
  const first = await measure();
  out.copiedFurnitureFloorOpensWithAllFourWalls = valid(first);
  await page.reload();
  await ready();
  const reloaded = await measure();
  out.copiedFurnitureFloorSurvivesReloadFitted = valid(reloaded);

  const zoomIn = page.locator('houseplan-card [data-hp="zoom-in"]');
  for (let i = 0; i < 4; i++) await zoomIn.click();
  await page.waitForFunction(() => window.__card._zoom > 1.5 && !window.__card._cameraTransition.active);
  out.zoomActuallyClipsTheOutline = !(await measure()).contained;
  await page.locator('houseplan-card [data-hp="zoom-fit"]').click();
  await page.waitForFunction(() => window.__card._zoom === 1 && !window.__card._cameraTransition.active);
  const fitted = await measure();
  out.fitAllRestoresTheEntireOutline = valid(fitted);

  await page.evaluate(() => window.__hpTest.switchSpace('regular'));
  const control = await page.evaluate(() => window.__card._baseVb().map(Math.round));
  out.ordinaryRoomFrameUnchanged = JSON.stringify(control) === JSON.stringify([600,400,4400,3600]);
  console.log(JSON.stringify({first,reloaded,fitted,control}));
  checkAll(out);
  await finish(browser,out);
} catch (error) {
  await browser.close();
  throw error;
}
