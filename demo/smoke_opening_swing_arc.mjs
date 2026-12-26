// #2020: inspect the real 2D symbols and rasterize their actual computed arc
// paint in isolation, so a nearby wall or the closed leaf cannot mask a dot.
import assert from 'node:assert/strict';
import { webkit } from 'playwright';
import { launch, finish, watchPage } from './serve.mjs';
import { assertFreshDemoBundle } from './bundle-freshness.mjs';
import { launchHaDialogFixture } from './helpers/ha-dialog-fixture.mjs';
import { installHpTestOnPage } from './helpers/hp-test.mjs';
import { makeStaticWallOpeningsFixture } from './fixtures/static-wall-openings.mjs';

const fixture = makeStaticWallOpeningsFixture({ currentFrame: true });
const space = fixture.spaces[0];
const byId = id => space.openings.find(opening => opening.id === id);
byId('wall-door').contact = 'cover.arc_door';
byId('shared-window').opening_features = { version: 1, side: 'positive',
  leaves: [{ id: 'sash', hinge: 'start', contact: 'cover.arc_window' }] };
byId('legacy-window').opening_features = { version: 1, side: 'positive',
  leaves: [{ id: 'tilt', hinge: 'top', manual: 'closed' }] };

const viewport = { width: 1200, height: 900 }, reducedMotion = 'reduce';
const webkitLab = process.argv.includes('--webkit')
  ? await launchHaDialogFixture({ browserType: webkit, viewport, reducedMotion, authentic: false }) : null;
const { page, browser } = webkitLab ?? await launch(viewport, 1, [], { reducedMotion });
try {
  if (webkitLab) {
    watchPage(page);
    await page.goto(webkitLab.url + '/product.html');
    await page.waitForFunction(() => window.__card?._model?.length && !window.__card._booting);
    await assertFreshDemoBundle(page);
    await installHpTestOnPage(page);
  }
  const setPosition = (percent, waitForArc = false) => page.evaluate(async ({ percent, waitForArc }) => {
    const card = window.__card, states = { ...card.hass.states };
    const arcs = () => [...card.renderRoot.querySelectorAll(
      ':is([data-id="wall-door"],[data-id="shared-window"]) path.op-arc')];
    for (const id of ['cover.arc_door', 'cover.arc_window'])
      states[id] = { entity_id: id, state: percent ? 'open' : 'closed', attributes: { current_position: percent } };
    card.hass = { ...card.hass, states };
    if (!waitForArc) return window.__hpTest.settled();
    await card.updateComplete;
    return Promise.all(arcs().map(async arc => {
      const start = getComputedStyle(arc).opacity;
      const animations = arc.getAnimations();
      await Promise.all(animations.map(animation => animation.finished));
      return { start, end: getComputedStyle(arc).opacity,
        dashAnimated: animations.some(animation => animation.transitionProperty === 'stroke-dashoffset') };
    }));
  }, { percent, waitForArc });
  const samples = () => page.evaluate(async () => {
    const root = window.__card.renderRoot;
    const opening = id => root.querySelector(`[data-hp="opening"][data-id="${id}"]`);
    const read = async id => {
      const symbol = opening(id);
      const arc = symbol.querySelector('path.op-arc');
      const style = getComputedStyle(arc);
      const strokeWidth = parseFloat(style.strokeWidth);
      const { x, y, width, height } = arc.getBBox();
      const bounds = [x - strokeWidth, y - strokeWidth, width + 2 * strokeWidth, height + 2 * strokeWidth];
      const end = arc.getPointAtLength(arc.getTotalLength());
      const detached = arc.cloneNode();
      detached.setAttribute('stroke', 'black');
      for (const name of ['stroke-width', 'stroke-linecap', 'stroke-dasharray', 'stroke-dashoffset', 'opacity'])
        detached.setAttribute(name, style.getPropertyValue(name).replaceAll('px', ''));
      const raster = async (size, box) => {
        const img = new Image();
        img.src = 'data:image/svg+xml,' + encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${box.join(' ')}">${detached.outerHTML}</svg>`);
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const rgba = ctx.getImageData(0, 0, size, size).data;
        let ink = 0;
        for (let i = 3; i < rgba.length; i += 4) if (rgba[i]) ink++;
        return ink;
      };
      const ink = await raster(300, bounds);
      const endpointInk = await raster(40, [end.x - 20, end.y - 20, 40, 40]);
      return { ink, endpointInk, arcLength: arc.getTotalLength(), dash: parseFloat(style.strokeDasharray),
        offset: parseFloat(style.strokeDashoffset), opacity: Number(style.opacity),
        leafExists: !!symbol.querySelector('.op-leaf rect'),
        leafTransform: symbol.querySelector('.op-leaf')?.style.transform };
    };
    const tilt = opening('legacy-window');
    const tiltBaseline = tilt.querySelector('.op-top-closed-position');
    return {
      door: await read('wall-door'), window: await read('shared-window'),
      tilt: { baseline: getComputedStyle(tiltBaseline).opacity,
        connectors: tilt.querySelectorAll('.op-top-connector').length,
        leafExists: !!tilt.querySelector('.op-leaf rect') },
    };
  });
  const results = [];
  for (const width of [90, 102]) {
    byId('wall-door').length = byId('shared-window').length = width / 200;
    await setPosition(0);
    await page.evaluate(async fixture => {
      await window.__hpTest.setServerConfig(fixture);
      await window.__hpTest.switchSpace('f1');
    }, fixture);
    const coldClosed = await samples();
    await setPosition(50);
    const partial = await samples();
    await setPosition(100);
    const open = await samples();
    await setPosition(0);
    const closedAgain = await samples();
    results.push({ width, coldClosed, partial, open, closedAgain });
  }
  console.log(JSON.stringify(results));
  for (const { width, coldClosed, partial, open, closedAgain } of results) {
    for (const type of ['door', 'window']) {
      const label = `${type} ${width} cm`;
      for (const step of [coldClosed, closedAgain]) {
        assert.equal(step[type].ink + step[type].endpointInk, 0, label + ': fully closed arc leaves no pixels');
        assert.equal(step[type].opacity, 0, label + ': do not rely on the browser rounding the last dash away');
      }
      assert.ok(partial[type].ink > 0 && open[type].ink > partial[type].ink, label + ': partial and full arcs still paint');
      assert.ok(Math.abs(partial[type].dash / 2 - partial[type].offset) < .01, label + ': partial dash is unchanged');
      assert.equal(open[type].offset, 0, label + ': fully open dash is unchanged');
      for (const step of [coldClosed, partial, open, closedAgain]) assert.ok(step[type].leafExists);
      assert.equal(coldClosed[type].leafTransform, 'rotate(0deg)');
      assert.equal(partial[type].leafTransform, 'rotate(-45deg)');
      assert.equal(open[type].leafTransform, 'rotate(-90deg)');
    }
    assert.deepEqual(coldClosed.tilt, { baseline: '1', connectors: 2, leafExists: true });
    assert.deepEqual(closedAgain.tilt, coldClosed.tilt);
  }
  // A rendered arc remains visible while the normal CSS closing transition
  // shrinks it, then becomes fully transparent instead of leaving a dot.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await setPosition(100, true);
  assert.deepEqual(await setPosition(0, true),
    Array.from({ length: 2 }, () => ({ start: '1', end: '0', dashAnimated: true })));
} finally {
  try { await finish(browser); }
  finally { await webkitLab?.close(); }
}
