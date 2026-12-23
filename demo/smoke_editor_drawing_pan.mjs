// The same physical mouse drag must move the plan, never the active chain.
// Exercise the ordinary right-click operation menu immediately after release.
import assert from 'node:assert/strict';
import { launch, finish } from './serve.mjs';
import { currentGraphFixture } from './helpers/graph-fixture.mjs';
import { currentCoordinateFixture } from './golden/coordinate-fixture.mjs';

const {page, browser} = await launch({width: 1300, height: 800}, 1, [], {reducedMotion:'reduce'});
try {
  const {config} = await currentCoordinateFixture({config: currentGraphFixture({
    spaces: [{id:'draw', title:'Drawing', cell_cm:5, view_box:[0,0,1,.7],
      rooms:[], wall_segments:[], partitions:[]}], markers:[],
  })});
  await page.evaluate(async config => {
    await window.__hpTest.setServerConfig(old => ({...old, ...config, settings:old.settings}));
    await window.__hpTest.setLayout({});
    await window.__hpTest.switchSpace('draw');
  }, config);
  const state = () => page.evaluate(async () => {
    const c = window.__card, root = c.renderRoot;
    await c.updateComplete;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const matrix = root.querySelector('[data-hp="stage"]').getScreenCTM();
    return {
      x:matrix.e, y:matrix.f, zoom:c._zoom,
      points:c._mode === 'plan' ? c._path : c._ledEditor.chain.points,
      config:JSON.stringify(c._serverCfg), pointers:c._pointers.size,
      menu:root.querySelector('.hpf-context-menu:not([inert])')?.getAttribute('data-id'),
    };
  });
  const drag = async (x,y) => {
    await page.mouse.move(x,y);
    const before = await state();
    await page.mouse.down({button:'right'});
    await page.mouse.move(x+72,y+31,{steps:6});
    const held = await state();
    await page.mouse.up({button:'right'});
    const after = await state();
    for (const sample of [held,after]) {
      assert.ok(Math.abs(sample.x-before.x-72)<1 && Math.abs(sample.y-before.y-31)<1);
      assert.equal(sample.zoom,before.zoom);
      assert.deepEqual(sample.points,before.points);
      assert.equal(sample.config,before.config);
      assert.equal(sample.menu,undefined);
    }
    assert.equal(after.pointers,0);
  };
  for (const mode of ['devices','plan']) {
    await page.evaluate(async mode => {
      await window.__hpTest.setMode(mode);
      await window.__hpTest.setTool(mode === 'plan' ? 'draw' : 'led-strip');
    },mode);
    if (mode === 'devices') await page.locator('[data-hp-led-capture]').waitFor();
    const rect = await page.locator('houseplan-card .stage').boundingBox();
    const x = Math.round(rect.x+rect.width*.3), y = Math.round(rect.y+rect.height*.42);
    await drag(x,y);
    await page.mouse.click(x,y);
    assert.equal((await state()).points.length,1);
    await drag(x+86,y+30);
    await page.mouse.click(x+175,y+31);
    assert.equal((await state()).points.length,2);
    await drag(x+170,y+45);
    await page.mouse.click(x+150,y+100,{button:'right'});
    await page.locator('[data-hp="editor-target-menu"][data-id="operation"]').waitFor({timeout:3000});
    assert.equal((await state()).points.length,2);
    console.log(mode, 'right pan before and during drawing, continuation and context menu OK');
    if (mode === 'devices') {
      await page.locator('[data-action="editor-context-led-cancel"]').click();
      await page.evaluate(() => window.__hpTest.settled());
    }
  }
} finally { await finish(browser); }
