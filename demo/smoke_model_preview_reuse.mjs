import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { bundledGlbPath } from './helpers/bundled-glb-module.mjs';
import { startIsoPaintScene } from './helpers/iso-paint-scene.mjs';
import { blendGlbFixture, modelGlbFloorContactFixture, modelGlbFixture } from './helpers/model-glb-fixture.mjs';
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
    const space = fixture.config.spaces[0];
    fixture.decorAssets = [source[1].row];
    space.decor = [{ id:'textured-user-glb', kind:'model3d', asset_id:source[1].row.asset_id,
      x:.31,y:.31,w:.24,h:.19,height_cm:100,elevation_cm:0 }];
  },
  beforeFixture: page => page.route('**' + source[1].row.url, route =>
    route.fulfill({ contentType: source[1].row.mime, body: source[1].bytes })),
});

try {
  await page.waitForFunction(() => window.__isoPaint._plan3dHost.world.labModels.group.children.length === 1);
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
      const next = await window.__1747Decode(row, Uint8Array.from(bytes).buffer);
      const current = [...window.__1747Contexts].at(-1);
      current.getExtension('WEBGL_lose_context').loseContext();
      const recovered = await window.__1747Decode(row, Uint8Array.from(bytes).buffer);
      return { active3d:!window.__1747Primary.isContextLost(), contexts:window.__1747Contexts.size,
        first:next.preview, second:recovered.preview, top:recovered.topView };
    }, evidence[0]);
    assert.equal(recovery.active3d, true);
    assert.equal(recovery.contexts, 4, 'each idle release or real context loss creates just one replacement');
    assert.equal(recovery.first, hashes.all[0][0]);
    assert.equal(recovery.second, hashes.all[0][0]);
    assert.equal(recovery.top, hashes.all[0][1]);
  }
  assert.equal(await reportPageErrors(), false);
} finally {
  await browser.close();
}
