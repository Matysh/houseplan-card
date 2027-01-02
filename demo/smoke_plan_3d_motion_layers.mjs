// #2165, #2170: a moving 3D plan keeps its icons and captions as sharp as at
// rest, changes its raster once in a gesture and glides to a short stop.
import { launch, checkAll, finish } from './serve.mjs';
import { commitWallSegmentModel } from '../test-build/wall-segment-model.js';
import { editGraphFixture } from './helpers/graph-fixture.mjs';

const { page, browser } = await launch({ width: 900, height: 640 });
const out = {};
const config = commitWallSegmentModel(await page.evaluate(() => structuredClone(window.__card._serverCfg))).config;
editGraphFixture(config, 'f1', { kind: 'thickness', rooms: config.spaces.find(space => space.id === 'f1').rooms.map(room => room.id), cm: 15 },
  draft => { for (const wall of draft.wall_segments) wall.cm = 15; });
for (const space of config.spaces) space.settings = { ...space.settings, show_borders: true };
await page.evaluate(async config => {
  await window.__hpTest.setServerConfig(() => config);
  await window.__hpTest.setVolumetricView(true); await window.__hpTest.settled();
}, config);
const rest = () => page.waitForFunction(() => {
  const view = window.__card._plan3dHost?.viewport;
  return view?.settledForPreparation && !window.__card._cameraTransition.active;
}, undefined, { timeout: 60_000 });
await rest();

const compare = (smooth = true) => page.evaluate(smooth => {
  const host = window.__card._plan3dHost, view = host.viewport, { canvas } = host, { world } = host;
  const motionLayers = view.output.layers, { smoothPixels } = motionLayers;
  if (!smooth) motionLayers.smoothPixels = 0;
  const quality = view.motionResolution, sizes = {}, { width, height } = canvas;
  const pixels = () => canvas.getContext('2d').getImageData(0, 0, width, height).data;
  const paint = scale => {
    world.cameraMoving = scale < 1;
    quality.active = false; quality.minimum = quality.next = scale;
    view.present({ ...view.painted, motion: scale < 1, moving: scale < 1 }, true);
    sizes[scale] = [view.sceneSize.width / canvas.width, canvas.width];
    return pixels();
  };
  const gap = (a, b, i) => Math.max(...[0, 1, 2, 3].map(channel => Math.abs(a[i + channel] - b[i + channel])));
  // Where the icons and captions are: paint the same raster without them.
  const ink = [host.captions.group, world.markers.group];
  const show = visible => { for (const group of ink) group.visible = visible; };
  const mask = scale => {
    const all = paint(scale); show(false); const bare = paint(scale); show(true);
    return { all, bare, ink: Uint8Array.from({ length: width * height }, (_, i) => Math.min(255, gap(all, bare, i * 4))) };
  };
  const rest = mask(1);
  // The same ink with nothing in front of it shows how much is covered.
  const others = [], own = new Set();
  for (const group of ink) group.traverse(object => own.add(object));
  view.painted.scene.traverse(object => {
    if (object.isMesh && !own.has(object) && object.layers.mask) { others.push([object, object.layers.mask]); object.layers.mask = 0; }
  });
  const free = mask(1).ink;
  for (const [object, value] of others) object.layers.mask = value;
  // A pixel is wrong when the other picture has no ink within two pixels: the
  // edge of a covering wall is that wide in the stretched half-size raster.
  const near = (map, i, limit) => {
    const x = i % width, y = (i - x) / width;
    for (let v = Math.max(0, y - 2); v <= Math.min(height - 1, y + 2); v++)
      for (let u = Math.max(0, x - 2); u <= Math.min(width - 1, x + 2); u++) if (map[v * width + u] >= limit) return true;
    return false;
  };
  const cut = new Uint8Array(width * height), facts = { covered: 0, behind: 0, scales: {} };
  for (let i = 0; i < rest.ink.length; i++) {
    if (rest.ink[i] >= 48) facts.covered++;
    if (free[i] >= 48 && !near(rest.ink, i, 12)) facts.behind++;
    cut[i] = free[i] >= 48 && rest.ink[i] < 12 ? 255 : 0;
  }
  for (const scale of [.7, .5]) {
    const moving = mask(scale), fact = facts.scales[scale] = { missing: 0, extra: 0, edge: 0, blurred: 0 };
    for (let i = 0; i < rest.ink.length; i++) {
      const a = rest.ink[i], b = moving.ink[i];
      if (a >= 48 && b < 12) near(moving.ink, i, 12) ? fact.edge++ : fact.missing++;
      if (b >= 48 && a < 12) near(rest.ink, i, 12) ? fact.edge++ : fact.extra++;
      // On an unchanged background, away from a covering edge, the ink itself
      // has to be the same.
      if (a >= 48 && !near(cut, i, 255) && gap(rest.bare, moving.bare, i * 4) <= 8 && gap(rest.all, moving.all, i * 4) > 24) fact.blurred++;
    }
  }
  const half = paint(.5), again = paint(1);
  // The whole scene shows that the smaller raster is really used.
  facts.softer = 0;
  for (let i = 0; i < half.length; i += 4) if (gap(half, rest.all, i) > 24) facts.softer++;
  Object.assign(quality, { minimum: .7, active: false }); quality.forget();
  motionLayers.smoothPixels = smoothPixels;
  return { ...facts, sizes, same: again.every((value, i) => value === rest.all[i]) };
}, smooth);
const views = { preset: await compare() };
await page.evaluate(() => {
  const host = window.__card._plan3dHost;
  host.navigate('orbit', 140, -75); host.releaseOrbit(performance.now()); host.settleGesture();
});
await page.waitForFunction(() => !window.__card._plan3dHost.goal); await rest();
views.low = await compare();
// A very large picture does not smooth the rims of the icons in motion.
views.large = await compare(false);
// A tall body in the furniture group: it has only the stretched depth, without
// the exact one that walls write for the icons.
await page.evaluate(() => {
  const { world } = window.__card._plan3dHost, [wall] = world.structure.children.filter(mesh => mesh.geometry.boundingBox?.max.y > 1);
  const body = window.__body = wall.clone(), { min, max } = wall.geometry.boundingBox;
  body.scale.set(.25, 1.3, .25);
  body.position.set((min.x + max.x) * .375, 0, (min.z + max.z) * .375);
  world.furniture.add(body);
});
views.furniture = await compare();
await page.evaluate(() => window.__body.removeFromParent());
// Translucent walls tint what is behind them in motion as they do at rest.
await page.evaluate(async () => {
  await window.__hpTest.setServerConfig(config => {
    for (const space of config.spaces) space.settings = { ...space.settings, transparent_walls_3d: true, wall_transparency_3d: 50 };
  });
  await window.__hpTest.settled();
});
await rest();
views.glass = await compare();
for (const [name, view] of Object.entries(views)) {
  console.log(name, JSON.stringify(view));
  const scales = Object.values(view.scales), stepped = name === 'large';
  out[`${name}: the scene uses the smaller raster and the canvas does not change`] = Math.abs(view.sizes[.5][0] - .5) < .01
    && Math.abs(view.sizes[.7][0] - .7) < .01 && new Set(Object.values(view.sizes).map(([, width]) => width)).size === 1 && view.softer > 200;
  out[`${name}: no icon or caption disappears in motion`] = view.covered > 300 && scales.every(fact => fact.missing <= (stepped ? view.covered * .005 : 0));
  out[`${name}: none shows through what covers it at rest`] = scales.every(fact => fact.extra <= view.covered * .002);
  out[`${name}: they stay as sharp as at rest`] = scales.every(fact => fact.blurred < view.covered * (stepped ? .1 : .01));
  out[`${name}: the settled picture returns exactly`] = view.same;
}
out['each view has icons and captions behind walls or furniture'] = [views.preset, views.low, views.furniture].every(view => view.behind > 300)
  && views.furniture.behind > views.low.behind + 300;

await page.evaluate(() => {
  const view = window.__card._plan3dHost.viewport, paint = view.paint.bind(view);
  window.__frames = [];
  view.paint = () => {
    const before = view.painted; paint();
    if (view.painted === before) return;
    const { camera, motion, moving } = view.painted;
    window.__frames.push({ at: performance.now(), width: view.sceneSize.width, motion: !!motion, moving: !!moving,
      eye: camera.position.toArray(), turn: Math.atan2(camera.matrixWorld.elements[8], camera.matrixWorld.elements[10]) });
  };
  // Cadence of a slow GPU, whatever runs this check.
  const quality = view.motionResolution, painted = quality.painted.bind(quality);
  let tick = 0;
  quality.painted = () => painted(tick += 1000 / 30 / (1 / quality.scale ** 2));
});
const box = await page.evaluate(() => { const r = window.__card._stageEl.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const from = [box.x + box.w * .12, box.y + box.h * .88];
const frames = async () => { await rest(); return page.evaluate(() => window.__frames.splice(0)); };
const moves = list => list.filter(frame => frame.moving);
const changes = list => list.filter((frame, i) => i && frame.width !== list[i - 1].width).length;

await page.evaluate(() => { window.__frames.length = 0; });
await page.mouse.move(...from); await page.mouse.down();
for (let i = 1; i <= 24; i++) { await page.mouse.move(from[0] + i * 8, from[1]); await page.waitForTimeout(16); }
await page.mouse.up();
const orbit = await frames(), turning = moves(orbit);
console.log(JSON.stringify({ orbit: orbit.map(frame => frame.width) }));
out['one orbit changes the raster at most once'] = turning.length > 8 && changes(turning) === 1;
out['it ends with one full picture at rest'] = !orbit.at(-1).moving && orbit.at(-1).width === orbit[0].width;
const turns = turning.map(frame => frame.turn).map((turn, i, all) => i ? Math.atan2(Math.sin(turn - all[i - 1]), Math.cos(turn - all[i - 1])) : 0);
out['the turn never steps back'] = turns.every(step => step * Math.sign(turns.find(Boolean)) >= -1e-9);

// A new press takes the camera where it is.
await page.mouse.move(...from); await page.mouse.down();
for (let i = 1; i <= 5; i++) await page.mouse.move(from[0] + i * 30, from[1]);
await page.mouse.up();
await page.waitForFunction(() => window.__card._plan3dHost.goal);
await page.mouse.move(from[0] + 20, from[1]); await page.mouse.down();
const held = await page.evaluate(() => {
  const host = window.__card._plan3dHost, [x] = host.free.state().position;
  return { stopped: !host.goal && !host.coasting, x };
});
await page.waitForTimeout(200);
out['a press stops the glide at once'] = held.stopped && held.x === await page.evaluate(() => window.__card._plan3dHost.free.state().position[0]);
await page.mouse.up(); await frames();

// The floor point under the wheel stays put in every painted frame.
const [wx, wy] = [box.x + box.w * .4, box.y + box.h * .6].map(Math.round);
await page.mouse.move(wx, wy);
await page.evaluate(([x, y]) => {
  const host = window.__card._plan3dHost, view = host.viewport, paint = view.paint.bind(view), rect = host.canvas.getBoundingClientRect();
  window.__anchor = [];
  view.paint = () => {
    paint();
    const { camera } = view.painted, u = 2 * (x - rect.left) / rect.width - 1, v = 1 - 2 * (y - rect.top) / rect.height;
    const point = camera.position.clone().set(u, v, -1).unproject(camera), far = camera.position.clone().set(u, v, 1).unproject(camera);
    point.lerp(far, point.y / (point.y - far.y)); window.__anchor.push([point.x, point.z]);
  };
}, [wx, wy]);
for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, -100); await page.waitForTimeout(60); }
const zoom = await frames();
const slip = await page.evaluate(() => { const [first] = window.__anchor; return Math.max(...window.__anchor.map(at => Math.hypot(at[0] - first[0], at[1] - first[1]))); });
console.log(JSON.stringify({ slip, zoom: zoom.map(frame => frame.width) }));
out['a zoom keeps the point under the wheel'] = slip < .05;
out['one zoom keeps one raster'] = changes(moves(zoom)) <= 1;
out['a zoom takes several frames'] = new Set(zoom.map(frame => frame.eye[1].toFixed(4))).size > 3;

await page.emulateMedia({ reducedMotion: 'reduce' });
await page.mouse.wheel(0, 100);
await page.waitForTimeout(50);
const reduced = await frames();
out['reduced motion moves at once'] = new Set(reduced.map(frame => frame.eye[1].toFixed(4))).size <= 2
  && await page.evaluate(() => !window.__card._plan3dHost.goal);

checkAll(out);
await finish(browser);
