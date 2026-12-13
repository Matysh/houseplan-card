import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { bundledGlbPath } from './helpers/bundled-glb-module.mjs';
import { startIsoPaintScene } from './helpers/iso-paint-scene.mjs';
import { blendGlbFixture, modelGlbFloorContactFixture, modelGlbFixture } from './helpers/model-glb-fixture.mjs';
import { makeLargeHouseFixture } from './fixtures/large-house.mjs';
import { reportPageErrors } from './serve.mjs';

const source = [modelGlbFixture(), blendGlbFixture(), modelGlbFloorContactFixture()];
const evidence = source.map(({ row, bytes }) => ({ row, bytes: [...bytes] }));
const file = bundledGlbPath();

const { page, browser } = await startIsoPaintScene({
  width: 900, height: 720, browserArgs: ['--enable-unsafe-swiftshader'],
  initScript: () => {
    const contexts = new Set();
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      const context = getContext.call(this, kind, ...args);
      if (kind === 'webgl2' && context) contexts.add(context);
      return context;
    };
    window.__1747Contexts = contexts;
  },
  configureFixture(fixture) {
    // Only the two live 3D scenes and the preview context participate in
    // this check. Do not start the 74-device lighting benchmark while the
    // GLB is loading on a shared software renderer.
    Object.assign(fixture, makeLargeHouseFixture({ floors:1, roomsPerFloor:8, devices:0,
      openings:15, partitions:0, columns:0, decor:0, stairs:0 }));
    Object.assign(fixture.config.settings, { volumetric_view:true, filter_seeded:true,
      known_devices:[], new_device_ids:[], marker_area_snapshot:{} });
    const space = fixture.config.spaces[0];
    fixture.decorAssets = [source[1].row];
    space.decor = [{ id:'textured-user-glb', kind:'model3d', asset_id:source[1].row.asset_id,
      x:.31,y:.31,w:.24,h:.19,height_cm:100,elevation_cm:0 }];
  },
  beforeFixture: page => page.route('**' + source[1].row.url, route =>
    route.fulfill({ contentType: source[1].row.mime, body: source[1].bytes })),
});

try {
  await page.waitForFunction(() => {
    const card = window.__isoPaint;
    const failure = card.renderRoot.querySelector('[data-model-failure]');
    if (failure) throw Error('Preview fixture GLB omitted: ' + failure.dataset.modelFailure);
    return card._plan3dHost.world.labModels.group.children.length === 1;
  });
  const hashes = await page.evaluate(async ({ file, evidence }) => {
    const module = await import(file);
    const runtime = Object.values(module).find(entry => typeof entry?.decodeModelAsset === 'function');
    window.__1747Decode = runtime.decodeModelAsset;
    const load = (index, thumb = false) => {
      const { row, bytes } = evidence[index];
      return runtime.decodeModelAsset(row, Uint8Array.from(bytes).buffer, thumb);
    };
    const takeScene = () => {
      const { frame, canvas, viewport } = window.__isoPaint._plan3dHost;
      viewport.present({ ...frame }, true);
      return canvas.toDataURL();
    };
    const sceneBefore = takeScene();
    const all = [];
    for (const index of [0, 1, 2, 1]) {
      const asset = await load(index);
      const { preview, topView, shadowMask, contactMask } = asset;
      all.push([preview, topView, shadowMask?.toDataURL(), contactMask?.toDataURL()]);
    }
    return { all, sceneBefore, sceneAfter: takeScene(), contexts: window.__1747Contexts.size };
  }, {file, evidence});
  const digest = s => createHash('sha256').update(s).digest('hex');
  for (const result of hashes.all) assert.ok(result.every(v => typeof v === 'string'), 'all four surfaces');
  assert.equal(hashes.sceneAfter, hashes.sceneBefore, 'already visible textured model unchanged');
  assert.deepEqual(hashes.all.at(-1), hashes.all[1], 'repeat after different dimensions');
  console.log(JSON.stringify({ previews: hashes.all.map(row => row.map(digest)), scene:digest(hashes.sceneBefore),
    contexts:hashes.contexts }));
  {
    const fixtures = Array.from({ length: 51 }, (_, n) => modelGlbFixture({ materials: [{
      pbrMetallicRoughness: { baseColorFactor: [.15 + n / 200,.38,.72,1], metallicFactor:0, roughnessFactor:1 },
    }] })).map(({ row, bytes }) => ({ row, bytes:[...bytes] }));
    assert.equal(new Set(fixtures.map(x => x.row.asset_id)).size, 51);
    await page.clock.install();
    const series = await page.evaluate(async fixtures => {
      const { viewport } = window.__isoPaint._plan3dHost;
      const main = viewport.output.renderer.getContext();
      const ready = [];
      for (const { row, bytes } of fixtures) {
        const asset = await window.__1747Decode(row, Uint8Array.from(bytes).buffer, true);
        ready.push(!!asset.preview);
      }
      const preview = [...window.__1747Contexts].findLast(context => context !== main);
      window.__1747Primary = main;
      window.__1747Preview = preview;
      return {ready:ready.filter(Boolean).length, contexts:window.__1747Contexts.size, alive:!preview.isContextLost()};
    }, fixtures);
    assert.deepEqual(series, {ready:51, contexts:2, alive:true});
    await page.clock.fastForward(30_100);
    await page.waitForFunction(() => window.__1747Preview.isContextLost());
    const recovery = await page.evaluate(async ({row,bytes}) => {
      const load = () => window.__1747Decode(row, Uint8Array.from(bytes).buffer);
      const proto = HTMLCanvasElement.prototype;
      const getContext = proto.getContext;
      let failedRequests = 0, assetWithoutPreview;
      proto.getContext = function(kind,...args) {
        if (kind === 'webgl2') { failedRequests++; return null; }
        return getContext.call(this,kind,...args);
      };
      try {
        const result = await load();
        let meshes = 0;
        result.scene.traverse(node => { if (node.isMesh) meshes++; });
        assetWithoutPreview = meshes > 0 && !result.preview && !result.topView && !result.shadowMask && !result.contactMask;
      } finally { proto.getContext = getContext; }
      const next = await load();
      const current = [...window.__1747Contexts].at(-1);
      current.getExtension('WEBGL_lose_context').loseContext();
      const recovered = await load();
      return { active3d:!window.__1747Primary.isContextLost(), contexts:window.__1747Contexts.size,
        failedRequests, assetWithoutPreview,
        first:next.preview, second:recovered.preview, top:recovered.topView };
    }, evidence[0]);
    assert.ok(recovery.failedRequests > 0);
    assert.equal(recovery.assetWithoutPreview,true,'renderer creation failure does not invalidate the decoded model');
    assert.equal(recovery.active3d, true);
    assert.equal(recovery.contexts, 4, 'each idle release or real context loss creates just one replacement');
    assert.equal(recovery.first, hashes.all[0][0]);
    assert.equal(recovery.second, hashes.all[0][0]);
    assert.equal(recovery.top, hashes.all[0][1]);
    await page.evaluate(() => {
      const first = window.__isoPaint;
      const other = document.createElement('houseplan-card');
      other.setConfig({type:'custom:houseplan-card',icon_size:2.5,default_floor:first._space,view:'iso'});
      const mount = document.createElement('div');
      Object.assign(mount.style,{position:'fixed',top:'0',left:'0',width:'520px',height:'500px'});
      document.body.append(mount);
      mount.append(other);
      other.hass = first.hass;
      window.__1747Second = other;
    });
    await page.waitForFunction(() => window.__1747Second._plan3dHost?.viewport.painted?.complete &&
      window.__1747Second._plan3dHost.world.labModels.group.children.length === 1);
    const shared = await page.evaluate(async ({row,bytes}) => {
      const first = window.__isoPaint._plan3dHost.viewport.output.renderer.getContext();
      const second = window.__1747Second._plan3dHost.viewport.output.renderer.getContext();
      const before = window.__1747Contexts.size;
      const result = await window.__1747Decode(row, Uint8Array.from(bytes).buffer);
      const active = [...window.__1747Contexts].filter(context => !context.isContextLost());
      return { sharedSceneRenderer: first === second && active.includes(first),
        differentScenes:window.__isoPaint._plan3dHost.frame.scene !== window.__1747Second._plan3dHost.frame.scene,
        liveContexts:active.length, newContexts:window.__1747Contexts.size-before, preview:result.preview };
    },evidence[0]);
    assert.equal(digest(shared.preview),digest(hashes.all[0][0]),'same pixels when two cards are mounted');
    const {preview:_preview,...contextCounts} = shared;
    assert.deepEqual(contextCounts,{sharedSceneRenderer:true,differentScenes:true,liveContexts:2,newContexts:0},
      'both real 3D scenes share the main renderer and exactly one unrelated preview context');
  }
  assert.equal(await reportPageErrors(), false);
} finally {
  await browser.close();
}
