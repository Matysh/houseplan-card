import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startIsoPaintScene, settleIsoPaint } from './helpers/iso-paint-scene.mjs';
import { finish } from './serve.mjs';

const capture = process.env.HP_2119_CAPTURE;
const output = process.env.HP_2119_OUTPUT;
const { page, browser } = await startIsoPaintScene({ width: 1440, height: 980, dpr: 2,
  configureFixture: fixture => {
    const floor = fixture.config.spaces[0];
    floor.rooms[2].name = 'Living room';
    floor.decor = floor.decor.filter(item => item.id !== 'iso-perf-furniture-2' && item.id !== 'iso-perf-furniture-10');
  },
});

async function frame() {
  return page.evaluate(() => {
    const card = window.__isoPaint, host = card._plan3dHost;
    const label = card.renderRoot.querySelector('.roomlabel[data-id="perf-room-0-2"]');
    const stage = host.canvas.closest('.stage'), viewport = host.viewport;
    const camera = viewport.painted.camera;
    const room = host.captions.measured.get(label).find(caption => caption.planar);
    const origin = camera.position.clone().fromArray(room.anchor).project(camera);
    return { position:camera.position.toArray(), view:camera.matrixWorldInverse.toArray(),
      projection:camera.projectionMatrix.toArray(), pixels:viewport.pixelSize(), layout:viewport.layoutSize(),
      atlas:JSON.parse(stage.dataset.hpCaptionCache), name:label.querySelector('.rlname').textContent.trim(),
      metrics:label.querySelector('.rlmetrics')?.textContent.trim(),
      origin:origin.toArray(), bounds:room.bounds, unit:host.captions.measuredUnit };
  });
}

async function pose(screenWidth) {
  await page.evaluate(screenWidth => {
    const card = window.__isoPaint, host = card._plan3dHost;
    const label = card.renderRoot.querySelector('.roomlabel[data-id="perf-room-0-2"]');
    const caption = host.captions.measured.get(label).find(caption => caption.planar);
    const [x,y,z] = caption.anchor;
    const yaw = -Math.PI * .16, elevation = Math.PI * .315;
    const previous = host.startFree().state();
    const lens = [...previous.lens];
    lens[8] = lens[9] = 0;
    const { height } = host.viewport.layoutSize();
    const distance = caption.bounds.w / host.captions.measuredUnit * height * lens[5] / (2 * screenWidth);
    const horizontal = Math.cos(elevation) * distance;
    host.restoreFreeCameraPose({ ...previous, yaw, elevation, lens,
      position:[x + Math.sin(yaw) * horizontal,y + Math.sin(elevation) * distance,z + Math.cos(yaw) * horizontal],
      focus:[x,y,z] });
  }, screenWidth);
  await settleIsoPaint(page);
}

try {
  const canvas = page.locator('houseplan-card canvas[data-hp-plan-3d-ready]');
  await canvas.waitFor();
  await page.mouse.move(3,3);
  const frames = {};
  for (const [view, scale] of [['normal', 160], ['close', 1130]]) {
    await pose(scale);
    const measured = await frame();
    assert.equal(measured.name, 'Living room');
    assert.match(measured.metrics, /\d|On|Off/, 'the scene must paint live room indicators');
    assert.ok(measured.pixels.width > 1000 && Math.hypot(measured.origin[0],measured.origin[1]) < .02);
    frames[view] = measured;
    if (output && capture) {
      await mkdir(output,{ recursive:true });
      await canvas.screenshot({path:join(output,view + '-' + capture + '.png'),animations:'disabled'});
    }
  }
  if (output && capture) await writeFile(join(output,'camera-' + capture + '.json'),JSON.stringify(frames,null,2)+'\n');
  const { normal, close } = frames;
  assert.equal(normal.atlas.detailTiles, 0, 'ordinary room captions keep their original atlas density');
  assert.equal(close.atlas.detailTiles, 1, 'only the enlarged visible caption gets a high-resolution tile');
  assert.equal(close.atlas.captions,normal.atlas.captions);
  assert.ok(close.atlas.sideTriangles > normal.atlas.sideTriangles, 'the close-up also refines the extruded outline');
  assert.equal(close.atlas.builds, normal.atlas.builds + 1);
  await page.evaluate(() => {
    const host = window.__isoPaint._plan3dHost;
    host.navigate('dolly',.08);
    host.draw(true,true);
  });
  assert.equal((await frame()).atlas.builds,close.atlas.builds, 'in-flight camera frames reuse caption paint');
  await pose(1120);
  assert.equal((await frame()).atlas.builds,close.atlas.builds, 'neighbouring settled poses reuse the same detail tier');
  await pose(160);
  const returned = await frame();
  assert.equal(returned.atlas.detailTiles,0,'zooming back releases the detailed raster');
  assert.equal(returned.atlas.sideTriangles,normal.atlas.sideTriangles);
  assert.ok(returned.position.every((value,index) => Math.abs(value - normal.position[index]) < 1e-8));
  assert.deepEqual(await page.evaluate(()=>window.__isoPaintWrites),[]);
  console.log('Room captions refine visible close-ups, retain paint during motion and return to the ordinary atlas.');
} finally { await finish(browser); }
