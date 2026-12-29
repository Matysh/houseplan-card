import assert from 'node:assert/strict';
import { startIsoPaintScene, settleIsoPaint } from './helpers/iso-paint-scene.mjs';
import { reportPageErrors } from './serve.mjs';

const assetId = '3'.repeat(64);
const url = '/api/houseplan/content/assets/_/' + assetId + '.png';
// The sample chart is authored on a 5 cm legacy grid. WebGL now receives
// canonical physical coordinates, so the 12 m texture spans 5000 scene units.
const sceneScale = process.env.HP_DECOR_DETAIL_REFERENCE ? 1 : 5;
const openScene = (width, height) => startIsoPaintScene({ width, height,
  referenceRoot: process.env.HP_DECOR_DETAIL_REFERENCE,
  initScript: () => {
    const asset = document.createElement('canvas');
    asset.width = asset.height = 1024;
    const cx = asset.getContext('2d');
    // Diagonal edges, transparent margins and fine (4 texel) contrasting bars.
    cx.fillStyle = '#2f2'; cx.beginPath();
    cx.moveTo(72, 224); cx.lineTo(224, 72); cx.lineTo(528, 72); cx.lineTo(528, 224); cx.closePath(); cx.fill();
    for (let x = 128; x < 896; x += 4) {
      cx.fillStyle = x % 8 ? '#e040f0' : '#00e030';
      cx.fillRect(x, 320, 4, 384);
    }
    window.__isoPaintAssetUrls = { ['/api/houseplan/content/assets/_/' + '3'.repeat(64) + '.png']: asset.toDataURL() };
  },
  configureFixture(fixture) {
    const space = fixture.config.spaces[0];
    Object.assign(space, { view_box: [0, 0, 1, 1], cell_cm: 5,
      rooms: [{ id: 'image-room', name: 'Image room', poly: [[.08,.08],[.92,.08],[.92,.92],[.08,.92]] }],
      openings: [], partitions: [], led_strips: [],
      settings: { ...space.settings, show_names: false, glow_enabled: false, sun_rays: false },
      decor: [
        { id: 'fine-image', kind: 'image', asset_id: assetId, x: .41, y: .41, w: .18, h: .18, opacity: .82, angle: 27 },
        { id: 'overlap', kind: 'rect', x: .44, y: .415, w: .05, h: .085, fill: true,
          color: '#ed211b', fill_color: '#ed211b', fill_opacity: 1, opacity: 1, width_cm: 1 },
      ] });
    fixture.decorAssets = [{ asset_id: assetId, name: 'fine.png', mime: 'image/png', width: 1024, height: 1024, bytes: 1, url }];
    fixture.devices = {}; fixture.entities = {}; fixture.states = {};
    fixture.config.markers = []; fixture.layout = {};
  },
});

const zoom = async (page, scale) => {
  await page.evaluate(async ({scale,sceneScale}) => {
    const card = window.__isoPaint, host=card._plan3dHost;
    const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    window.__releaseDetailCamera?.();
    window.__releaseDetailCamera=undefined;
    card._applyView(scale);
    card.requestUpdate(); await card.updateComplete; await frame();
    if (scale===1) return;
    // Preset rotation is real. Pin the renderer's observation crop to this
    // chart independently of the card's fit/clamp heuristics, so that both
    // baseline and refinement sample the same authored image coordinates.
    const {camera}=host.viewport.painted;
    const vector = camera.position.clone().set(500*sceneScale, 0, 500*sceneScale).project(camera);
    const view = host.crop;
    const pinnedCrop={...view,x:view.x+vector.x*view.w/2,y:view.y-vector.y*view.h/2};
    const present=host.present,paintCamera=host.paintCamera;
    host.present=function(presentation,crop,...rest) {
      return present.call(this,presentation,pinnedCrop,...rest);
    };
    host.paintCamera=function() { return paintCamera.call(this,pinnedCrop); };
    window.__releaseDetailCamera=()=>{host.present=present;host.paintCamera=paintCamera;};
    host.paintCamera();
    host.draw(true);
    await frame();
    const painted=host.viewport.painted.camera;
    const pinned=painted.position.clone().set(500*sceneScale, 0, 500*sceneScale).project(painted);
    if (Math.max(Math.abs(pinned.x),Math.abs(pinned.y))>.035)
      throw Error('Native texture crop did not centre its chart: '+JSON.stringify(pinned.toArray()));
  }, {scale,sceneScale});
  await settleIsoPaint(page);
};
const inspect = page => page.evaluate(sceneScale => {
  const card = window.__isoPaint, host = card._plan3dHost, { world, canvas } = host;
  const { camera } = host.viewport.painted;
  const context = canvas.getContext('2d');
  const turn = 27 * Math.PI / 180, cs = Math.cos(turn), sn = Math.sin(turn);
  function pixel(x, z) {
    const screen = camera.position.clone().set(x*sceneScale, 0, z*sceneScale).project(camera);
    return Array.from(context.getImageData(Math.floor((screen.x + 1) * canvas.width / 2),
      Math.floor((1 - screen.y) * canvas.height / 2), 1, 1).data);
  }
  function chart(x, y) {
    const dx = (x / 1024 - .5) * 180, dz = (y / 1024 - .5) * 180;
    return pixel(500 + dx * cs - dz * sn, 500 + dx * sn + dz * cs);
  }
  let contrast = 0, samples = 0;
  // The diagonal projection shifts the stripes against the pixel grid by row.
  for (const row of [416, 448, 480, 512, 544, 576, 608]) {
    for (let x = 320; x <= 704; x += 8) {
      const green = chart(x + 2, row), purple = chart(x + 6, row);
      contrast += green[1] - purple[1]; samples++;
    }
  }
  return { contrast: contrast / samples, overlap: pixel(463, 463), corner: chart(500, 289),
    base: world.floorInkTexture?.uuid, detail: world.floorDetail?.texture.uuid, area: world.floorDetail?.area,
    cameraKey: [...camera.projectionMatrix.elements,...camera.matrixWorldInverse.elements].join('|'),
    planes: world.floorInk.children.length, rotation: card._rotation, zoom: card._zoom };
}, sceneScale);

async function compareAtZoom(page, scale, minimumContrastGain) {
  // Compare the same zoom and camera against the full-floor fallback; delaying
  // the optional refinement is the real behaviour during a camera gesture.
  const initial = await page.evaluate(() => {
    const world = window.__isoPaint._plan3dHost.world;
    const source = world.floorDetailSource;
    window.__scheduleDetail = world.scheduleFloorDetail;
    world.cancelFloorDetail();
    world.floorDetailSource = source;
    world.floorDetail?.texture.dispose();
    world.floorDetail = undefined;
    world.renderFloorInk(source.bounds);
    world.scheduleFloorDetail = () => {};
    return world.floorInkTexture.uuid;
  });
  await zoom(page, scale);
  const loose = await inspect(page);
  await page.evaluate(() => {
    const card = window.__isoPaint;
    card._plan3dHost.world.scheduleFloorDetail = window.__scheduleDetail ?? (() => {});
    card._plan3dHost.draw(true);
  });
  await page.waitForFunction(() => !!window.__isoPaint._plan3dHost.world.floorDetail,
    null, { timeout: 5000 }).catch(async error => {
    const state=await page.evaluate(sceneScale => {
      const card=window.__isoPaint,host=card._plan3dHost, camera=host.viewport.painted.camera;
      return {zoom:card._zoom, rotation:card._rotation, crop:host.crop, free:host.freeCamera,
        chart:camera.position.clone().set(500*sceneScale,0,500*sceneScale).project(camera).toArray(),
        diagnostic:host.world.floorInkDiagnostic,images:host.world.floorDetailSource?.imageBounds};
    }, sceneScale);
    throw new Error('No sharpened floor tile: '+JSON.stringify(state),{cause:error});
  });
  await settleIsoPaint(page);
  const crisp = await inspect(page);
  assert.ok(crisp.detail && crisp.planes > 1, JSON.stringify({ loose, crisp }));
  assert.ok(crisp.area.width <= 2048 && crisp.area.height <= 2048);
  assert.equal(loose.base, initial);
  assert.equal(crisp.base, initial, 'sharpening must not replace or hide the complete floor');
  assert.ok(crisp.contrast > 23 && crisp.contrast > loose.contrast + minimumContrastGain, JSON.stringify({ loose, crisp }));
  assert.ok(crisp.overlap[0] > crisp.overlap[1] + 30, JSON.stringify(crisp.overlap));
  assert.ok(loose.corner[3] > 0 && crisp.corner.every((channel, index) => Math.abs(channel - loose.corner[index]) <= 2),
    'transparent margins must not receive a second layer of paint: ' + JSON.stringify({ loose, crisp }));
  await page.evaluate(() => window.__isoPaint._plan3dHost.draw(true));
  await settleIsoPaint(page);
  const repainted=await inspect(page);
  assert.equal(repainted.cameraKey, crisp.cameraKey, 'repeat paint must observe the same committed camera');
  assert.equal(repainted.detail, crisp.detail, 'an unchanged camera must reuse the same detail texture');
  return { loose, crisp };
}

async function waitForFloorInk(page) {
  await page.waitForFunction(() => window.__isoPaint._plan3dHost?.world.floorInkTexture?.image?.naturalWidth > 0);
  await settleIsoPaint(page);
}

const { page, browser } = await openScene(1050, 800);
try {
  await waitForFloorInk(page);
  const first = await compareAtZoom(page, 8, 16);
  await zoom(page, 1);
  await page.waitForFunction(() => !window.__isoPaint._plan3dHost.world.floorDetail);
  const previous = first.crisp.rotation;
  await page.locator('houseplan-card [data-hp="rotate-right"]').click();
  await page.waitForFunction(angle => {
    const c=window.__isoPaint;
    return c._rotation !== angle && !c._cameraTransition.target
      && !c._rotationTransition?.active && !c._screenFitRequest;
  }, previous);
  await settleIsoPaint(page);
  const second = await compareAtZoom(page, 8, 16);
  assert.equal(Math.abs(first.crisp.rotation - second.crisp.rotation) % 90, 45);
  assert.deepEqual(await page.evaluate(() => window.__isoPaintWrites), []);
  assert.equal(await reportPageErrors(), false);
  console.log('3D decor real pixels:', JSON.stringify({ first, second }));
} finally {
  await browser.close();
}

const wide = await openScene(3200, 1600);
try {
  await waitForFloorInk(wide.page);
  // Use an intermediate zoom where the raster resolves the four-texel bars
  // after filtering, while the detail tile still fits its viewport budget.
  const medium = await compareAtZoom(wide.page, 3.5, 6);
  assert.ok(medium.crisp.area.w / sceneScale < 300 && medium.crisp.area.h / sceneScale < 300,
    'intermediate zoom must spend the texture budget around the visible image');
  await zoom(wide.page, 1);
  await wide.page.waitForFunction(() => !window.__isoPaint._plan3dHost.world.floorDetail);
  assert.deepEqual(await wide.page.evaluate(() => window.__isoPaintWrites), []);
  assert.equal(await reportPageErrors(), false);
  console.log('3D decor real pixels, intermediate zoom:', JSON.stringify(medium));
} finally {
  await wide.browser.close();
}
