import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// The Node build has no installed media. Give every scan a local address.
registerHooks({
  load(url, context, next) {
    if (!url.endsWith('/test-build/finishes/media.js')) return next(url, context);
    return { format:'module', shortCircuit:true,
      source:"export const finishPreviewOrder = []; export const finishMedia = file => 'data:,' + file;" };
  },
});

test('#2146 two colors loading together compose one relief, even if the first is gone', async () => {
  const { applySample, pendingScans } = await import('../test-build/finishes/library.js');
  const { reliefs } = await import('../test-build/finishes/relief.js');
  const { physicalFinish } = await import('../test-build/finishes/physical.js');
  const { MeshStandardMaterial, Texture } = await import('three');
  const side = 128, decoding = [];
  const document = { createElement: kind => kind === 'img'
    ? { ownerDocument:document, decode: () => new Promise(resolve => decoding.push(resolve)) } : canvas() };
  const canvas = () => {
    const surface = { ownerDocument:document, width:side, height:side };
    const pixels = width => Uint8ClampedArray.from({ length:width*width*4 }, (_, i) => 90 + i * 7 % 120);
    const context = { canvas:surface, translate() {}, rotate() {}, drawImage() {}, putImageData() {},
      getImageData: (_x, _y, width) => ({ data:pixels(width) }) };
    surface.getContext = () => context;
    return surface;
  };
  let marks = 0, repaints = 0;
  const light = { reflections:{ mark() { marks++; } }, finishReady() { repaints++; },
    material:options => new MeshStandardMaterial(options), physicalMaterial:source => source.clone() };
  const sample = { file:'rough_concrete', cm:100, contrast:1, bump:1 };
  const add = color => {
    const finish = { material:'concrete', variant:'smooth', color, gloss:'matte' }, image = canvas();
    applySample(image.getContext(), finish, sample);
    const map = new Texture(image);
    return { map, image, material:physicalFinish(light, finish, { map }) };
  };
  const red = add('#aa4040'), blue = add('#4040aa');
  const relief = reliefs.get(red.image);
  assert.equal(relief, reliefs.get(blue.image));
  const { normalMap, roughnessMap } = blue.material;
  const versions = [normalMap.version, roughnessMap.version];
  red.map.dispose();
  marks = repaints = 0;
  decoding.forEach(resolve => resolve());
  await Promise.all([red, blue].map(({ image }) => pendingScans.get(image)));
  await Promise.resolve();
  assert.equal(relief.scanned, true);
  assert.deepEqual([normalMap.version, roughnessMap.version], versions.map(version => version + 1));
  assert.deepEqual([marks, repaints], [1, 1], 'only the color still in use repaints');
  const composed = relief.normals.slice();
  const green = add('#40aa40');
  await pendingScans.get(green.image);
  await Promise.resolve();
  assert.deepEqual(relief.normals, composed, 'a later color adds no second bump');
  assert.equal(normalMap.version, versions[0] + 1, 'nor another upload');
});
