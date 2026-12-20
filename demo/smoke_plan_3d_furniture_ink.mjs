import assert from 'node:assert/strict';
import { startIsoPaintScene } from './helpers/iso-paint-scene.mjs';
import { reportPageErrors } from './serve.mjs';

let releaseCatalogue;
const catalogueGate = new Promise(resolve => { releaseCatalogue = resolve; });
let sawCatalogue = false;
let readyBeforeCatalogue = false;
const scene = startIsoPaintScene({
  width: 1080, height: 800,
  referenceRoot: process.env.HP_FURNITURE_INK_REFERENCE,
  async beforeFixture(page) {
    await page.route(/\/furniture-volume\.generated[^/]*\.js(?:\?|$)/, async route => {
      sawCatalogue = true;
      await catalogueGate;
      await route.fallback();
    });
    // Keep the production import pending through the first native copy,
    // then verify that the late catalogue replaces temporary floor ink.
    const gate = (async () => {
      try {
        await page.waitForFunction(() => {
          const card = window.__isoPaint, host = card?._plan3dHost;
          return host?.canvas.hasAttribute('data-hp-plan-3d-ready')
            && host.world.floorInkTexture?.image?.naturalWidth > 0
            && !host.world.furniture.children.some(mesh => mesh.name.startsWith('furniture:ink-sofa:'));
        }, null, { timeout: 10_000 });
        readyBeforeCatalogue = true;
      } finally {
        releaseCatalogue();
      }
    })();
    void gate.catch(() => {});
  },
  configureFixture(fixture) {
    const space = fixture.config.spaces[0];
    Object.assign(space, {
      view_box: [0, 0, 5, 5], coordinate_version: 1, cell_cm: 1,
      rooms: [{ id: 'ink-room', name: 'Ink room', poly: [[.4,.4],[4.6,.4],[4.6,4.6],[.4,4.6]] }],
      openings: [], partitions: [], led_strips: [],
      settings: { ...space.settings, show_names: false, glow_enabled: false, sun_rays: false },
      decor: [
        { id: 'ink-sofa', kind: 'furniture', symbol: 'sofa', x: 3.4, y: 3.3, w: .9, h: .65,
          color: '#ff0033', opacity: 1, width_cm: 2 },
        { id: 'ink-line', kind: 'line', x: .9, y: 1.7, x2: 2.5, y2: 1.7,
          color: '#ff0033', opacity: 1, width_cm: 2 },
      ],
    });
    fixture.devices = {}; fixture.entities = {}; fixture.states = {};
    fixture.config.markers = []; fixture.layout = {};
  },
});

const { browser, page } = await scene;
try {
  assert.ok(sawCatalogue, 'the WebGL furniture catalogue must be loaded during this fixture');
  await page.waitForFunction(() => {
    const host = window.__isoPaint?._plan3dHost, world = host?.world;
    return host?.viewport.painted && !world?.floorInkLoading && world?.floorInkTexture?.image?.naturalWidth > 0
      && world.furniture.children.some(mesh => mesh.name.startsWith('furniture:ink-sofa:'));
  }, null, { timeout: 10000 });
  assert.equal(readyBeforeCatalogue, true, 'a pending furniture catalogue does not block the first 3D frame');
  const evidence = await page.evaluate(() => {
    const host = window.__isoPaint._plan3dHost, { world } = host;
    const { image } = world.floorInkTexture, { bounds } = host.presentation.world.floorInk;
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let sofaInk = 0, otherInk = 0, sofaSamples = 0;
    for (let y = 0, offset = 0; y < canvas.height; y++) {
      const planY = bounds.y + y * bounds.h / canvas.height;
      for (let x = 0; x < canvas.width; x++, offset += 4) {
        const planX = bounds.x + x * bounds.w / canvas.width;
        const sofaZone = planX > 2850 && planX < 4425 && planY > 2875 && planY < 4050;
        if (sofaZone) sofaSamples++;
        if (data[offset] < 180 || data[offset + 1] > 70 || data[offset + 2] > 110 || data[offset + 3] < 128) continue;
        if (sofaZone) sofaInk++;
        else otherInk++;
      }
    }
    return { sofaInk, otherInk, sofaSamples, meshCount: world.furniture.children.filter(mesh =>
      mesh.name.startsWith('furniture:ink-sofa:')).length };
  });
  console.log('Cold WebGL furniture and floor texture:', JSON.stringify(evidence));
  assert.ok(evidence.meshCount > 1 && evidence.otherInk > 50, 'actual sofa geometry and independent floor strokes must survive');
  assert.ok(evidence.sofaSamples > 1000, 'floor texture must cover the authored furniture footprint');
  assert.equal(evidence.sofaInk, 0, 'the sofa must not also be baked into the floor texture');
  assert.deepEqual(await page.evaluate(() => window.__isoPaintWrites), []);
  assert.equal(await reportPageErrors(), false);
} finally {
  releaseCatalogue();
  await browser.close();
}
