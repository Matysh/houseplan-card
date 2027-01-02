import assert from 'node:assert/strict';
import test from 'node:test';
import { lampEmissionHeight } from '../test-build/marker-height.js';
import { GRID_PITCH } from '../test-build/canvas-constants.js';
import { renderLengthFromCm } from '../test-build/physical-coordinates.js';
import { Plan3dLightMotion } from '../test-build/plan-3d-light-motion.js';
import { reducedPointShadowIds, relativeLightPower, lightMaskTileSize, LIGHT_MASK_MAX_EDGE, LIGHT_MASK_PAD } from '../test-build/plan-3d-light-quality.js';
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Texture } from 'three';
import { LED_SHADOW_REDUCED_PROBES_PER_STRIP, Plan3dPhysicalShadows } from '../test-build/plan-3d-physical-shadows.js';

test('a physically identical room gets the same light detail on centimetre, imperial and coarse grids', () => {
  const tiles = [1, 2.54, 5, 10, 1000].map(cell => {
    const unit = 5 / cell;
    return lightMaskTileSize([420 * unit, 310 * unit], unit, 1);
  });
  assert.equal(new Set(tiles).size, 1);
  assert.ok(420 / (tiles[0] - LIGHT_MASK_PAD * 2) <= 1,
    'a normal room preserves sub-centimetre mask detail instead of a fixed 128-pixel image');
});

test('a large source radius cannot allocate an unbounded mask atlas', () => {
  for (const count of [1, 4, 17, 64, 200, 1024, 4096]) {
    const tile = lightMaskTileSize([1e7, 1e7], 1, count);
    const edge = Math.ceil(Math.sqrt(count)) * tile;
    assert.ok(edge <= LIGHT_MASK_MAX_EDGE, `${count} sources: ${edge}`);
    assert.ok(tile > 2 * LIGHT_MASK_PAD, 'each bounded tile retains a receiving area');
  }
});

test('mask quality follows physical coverage with stable power-of-two allocations', () => {
  const small = lightMaskTileSize([100, 80], 1, 1);
  const large = lightMaskTileSize([420, 310], 1, 1);
  assert.ok(large > small);
  assert.equal(lightMaskTileSize([421, 311], 1, 1), large, 'small geometric changes do not churn textures');
});

test('#1790 prioritizes the brightest lamp in each room before giving a room a second shadow', () => {
  const lamps = [
    { ...point, id: 'a', intensity: 1, points: [[0, 0]] },
    { ...point, id: 'b', intensity: .9, points: [[0, 1]] },
    { ...point, id: 'c', intensity: .8, points: [[0, 2]] },
    { ...point, id: 'd', intensity: .5, points: [[1, 0]] },
    { ...point, id: 'e', intensity: .4, points: [[2, 0]] },
    { ...point, id: 'f', intensity: .5, points: [[3, 0]] },
    { ...point, id: 'off', intensity: 0, points: [[4, 0]] },
    { ...point, id: 'strip', ribbon: true, points: [[5, 0]] },
    { ...point, id: 'sun', sun: {}, points: [[6, 0]] },
  ];
  const rooms = [0, 1, 2, 3].map(x => [[x - .4, -1], [x + .4, -1], [x + .4, 3], [x - .4, 3]]);
  assert.deepEqual(reducedPointShadowIds(lamps, rooms), ['a', 'd', 'f', 'e', 'b']);
  assert.deepEqual(reducedPointShadowIds([...lamps].reverse(), rooms), ['a', 'd', 'f', 'e', 'b']);
  assert.deepEqual(reducedPointShadowIds(lamps.filter(lamp => lamp.id !== 'a'), rooms), ['b', 'd', 'f', 'e', 'c']);
  assert.deepEqual(reducedPointShadowIds(lamps.slice(0, 2), []), ['a', 'b']);
});

test('#1790 a nested room gets its own shadow candidate in either room order', () => {
  const outer = [[0, 0], [10, 0], [10, 10], [0, 10]];
  const inner = [[4, 4], [6, 4], [6, 6], [4, 6]];
  const lamps = Array.from({ length: 5 }, (_, i) => ({
    ...point, id: `outer-${i}`, intensity: 1 - i * .1, points: [[i + 1, 1]],
  }));
  lamps.push({ ...point, id: 'inner', intensity: .5, points: [[5, 5]] });
  const expected = ['outer-0', 'inner', 'outer-1', 'outer-2', 'outer-3'];
  assert.deepEqual(reducedPointShadowIds(lamps, [outer, inner]), expected);
  assert.deepEqual(reducedPointShadowIds(lamps, [inner, outer]), expected);
});

test('#1790 the renderer light power, including Glow radius, decides a room shadow', () => {
  const rooms = Array.from({ length: 5 }, (_, x) => [
    [x - .4, -1], [x + .4, -1], [x + .4, 1], [x - .4, 1],
  ]);
  const wide = renderLengthFromCm(300);
  const lamps = [
    { ...point, id: 'night-light', intensity: 1, radius: renderLengthFromCm(30) },
    { ...point, id: 'chandelier', intensity: .9, radius: wide, points: [[0, .5]] },
    ...[1, 2, 3, 4].map(x => ({
      ...point, id: `room-${x}`, intensity: .6, radius: wide, points: [[x, 0]],
    })),
  ];
  assert.deepEqual(reducedPointShadowIds(lamps, rooms), ['chandelier', 'room-1', 'room-2', 'room-3', 'room-4']);
});

test('#1790 limits point shadow slots without changing light indices or removing solar shadows', () => {
  const { shadows, group, renderer } = shadowFixture();
  group.add(shadowTriangle());
  shadows.setGeometry([group]);
  const lights = [
    { ...point, id: 'a' },
    { ...point, id: 'strip', ribbon: true },
    { ...point, id: 'sun', points: [[0, 0], [1, 0]],
      sun: { inward: [0, 1], direction: [.5, .7, .5], bottom: 0, top: 1 } },
    { ...point, id: 'b', points: [[1, 2]] },
    { ...point, id: 'c', points: [[2, 4]] },
  ];
  const counts = ids => {
    shadows.setSources(lights, ids);
    shadows.prepare(renderer);
    const data = shadows.uniforms.uHpShadowData.value.image.data;
    return lights.map((_, index) => data[index * 4 + 1]);
  };
  assert.deepEqual(counts(['a', 'c']), [6, 0, 1, 0, 6]);
  assert.deepEqual(counts(['b', 'c']), [0, 0, 1, 6, 6]);
  assert.deepEqual(counts(), [6, 0, 1, 6, 6]);
  shadows.dispose();
});

test('#1663 LED-only scenes skip caster preparation and atlas allocation', () => {
  const { shadows, group, renderer, passes } = shadowFixture();
  let visits = 0;
  const traverse = group.traverseVisible.bind(group);
  group.traverseVisible = visit => { visits++; traverse(visit); };
  group.add(shadowTriangle());
  shadows.setGeometry([group]);
  shadows.prepare(renderer);
  shadows.setSources([{ ...point, ribbon: true }]);
  shadows.prepare(renderer);
  assert.equal(visits, 0);
  assert.equal(passes.length, 0);
  assert.equal(shadows.active, false);
  assert.equal(shadows.uniforms.uHpShadowAtlas.value, null);

  shadows.setSources([point, { ...point, ribbon: true }]);
  shadows.prepare(renderer);
  assert.equal(visits, 1);
  assert.equal(passes.length, 6);
  assert.equal(shadows.uniforms.uHpShadowsReady.value, true);

  shadows.setSources([{ ...point, ribbon: true }]);
  shadows.prepare(renderer);
  assert.equal(visits, 1);
  assert.equal(shadows.uniforms.uHpShadowAtlas.value, null);
  shadows.dispose();
});

test('#1663 depth reuses at rest and batches only compatible surfaces', () => {
  const { shadows, group, renderer, passes } = shadowFixture();
  const ordinary = shadowTriangle();
  const translucentInView = shadowTriangle(new MeshBasicMaterial({ opacity: .4, transparent: true }));
  const shifted = shadowTriangle();
  shifted.position.x = 2;
  const cutout = shadowTriangle(new MeshBasicMaterial({ map: new Texture(), alphaTest: .5 }));
  const transparentModel = shadowTriangle();
  transparentModel.userData.hpLightTransparent = true;
  group.add(ordinary, translucentInView, shifted, cutout, transparentModel);
  shadows.setGeometry([group]);
  const led = { ...point, ribbon: true, height: 75 };
  shadows.setSources([point, led]);
  shadows.prepare(renderer);
  assert.equal(passes.length, 6);
  assert.equal(passes[0].length, 3, 'two ordinary depth surfaces share one draw; transforms and cutouts keep individual draws');
  const combined = passes[0].find(mesh => mesh.geometry.getAttribute('position').count === 6);
  assert.ok(combined);
  const original = ordinary.geometry.getAttribute('position').array;
  assert.deepEqual(combined.geometry.getAttribute('position').array, new Float32Array([...original, ...original]));
  assert.equal(passes[0].find(mesh => mesh.geometry === cutout.geometry).material.map, cutout.material.map);

  const atlas = shadows.uniforms.uHpShadowAtlas.value;
  for (const intensity of [.4, .0001, 0, 1]) {
    shadows.setSources([{ ...point, radius: 300, intensity, color: '#ff00aa' }, { ...led, height: 150 }]);
    shadows.prepare(renderer);
    assert.equal(passes.length, 6, 'dimming and power reuse all six depth tiles');
  }
  shadows.setGeometry([group]);
  shadows.prepare(renderer);
  assert.equal(shadows.uniforms.uHpShadowAtlas.value, atlas);
  assert.equal(passes.length, 6);
  shifted.position.x = 3;
  shadows.setGeometry([group]);
  shadows.prepare(renderer);
  assert.equal(passes.length, 12, 'a changed transform invalidates the existing map');
  shadows.invalidate();
  shadows.prepare(renderer);
  assert.equal(passes.length, 18, 'context restoration renders a new atlas before exposing it');
  shadows.dispose();
});

test('#1663 an incomplete shadow framebuffer never marks the atlas ready', () => {
  const { shadows, group, renderer, passes } = shadowFixture();
  const gl = renderer.getContext();
  gl.checkFramebufferStatus = () => gl.FRAMEBUFFER_INCOMPLETE_ATTACHMENT;
  group.add(shadowTriangle());
  shadows.setGeometry([group]);
  shadows.setSources([point]);
  assert.throws(() => shadows.prepare(renderer), error => error.phase === 'resource');
  assert.equal(passes.length, 0);
  assert.equal(shadows.uniforms.uHpShadowsReady.value, false);
  shadows.dispose();
});

test('#1686 stable shadow format renders only the introduced or moved point faces', () => {
  const { shadows, group, renderer, passes } = shadowFixture();
  group.add(shadowTriangle());
  shadows.setGeometry([group]);
  const lights = Array.from({ length: 6 }, (_, index) => ({ ...point, points: [[index + 1, index]] }));
  const render = sources => {
    passes.length = 0;
    shadows.setSources(sources);
    shadows.prepare(renderer);
    return passes.length;
  };
  const original = lights.filter((_, index) => index !== 2);
  assert.equal(render(original), 30);
  const atlas = shadows.uniforms.uHpShadowAtlas.value;
  assert.equal(render(lights), 6, 'middle insertion keeps other point faces in their physical slots');
  assert.equal(render([...lights].reverse()), 0, 'metadata follows source order independently of its slots');
  assert.equal(render(original), 0, 'removal inside the current format has no depth work');
  assert.equal(shadows.uniforms.uHpShadowAtlas.value, atlas);
  assert.equal(render([original[0], { ...original[1], height: 28 }, ...original.slice(2)]), 6);
  shadows.dispose();
});

test('#2167 switching one light draws its own depth in one atlas', () => {
  const { shadows, group, renderer, passes } = shadowFixture();
  group.add(shadowTriangle());
  shadows.setGeometry([group]);
  const lights = Array.from({ length: 13 }, (_, index) => ({ ...point, radius: 50 + index, points: [[index + 1, index]] }));
  const render = sources => {
    passes.length = 0;
    shadows.setSources(sources);
    shadows.prepare(renderer);
    return passes.length;
  };
  assert.equal(render(lights.slice(0, 1)), 6);
  const atlas = shadows.uniforms.uHpShadowAtlas.value;
  assert.equal(atlas.image.width, 2048);
  for (let count = 2; count <= lights.length; count++) {
    const drawn = render(lights.slice(0, count));
    // The new light, and at most one light that gave way to it.
    assert.ok(drawn === 6 || drawn === 12, `${count} lights: ${drawn}`);
    assert.equal(render(lights.slice(0, count).map(light => ({ ...light, intensity: .5 }))), 0);
  }
  assert.equal(render(lights.slice(1)), 0, 'switching off draws nothing');
  assert.equal(render(lights), 0, 'a light that was just on still has its depth');
  render(lights.slice(0, 2));
  let frames = 0;
  while (shadows.refining) {
    passes.length = 0;
    shadows.prepare(renderer);
    assert.ok(passes.length <= 6, 'remaining lights regain detail one per frame');
    assert.ok(++frames < 10);
  }
  const data = shadows.uniforms.uHpShadowData.value.image.data;
  for (let light = 0; light < 2; light++) {
    const first = data[light * 4];
    assert.equal(data[(first + 4) * 4 + 2], 512 / 2048, 'one or two lights have full detail');
  }
  assert.equal(shadows.uniforms.uHpShadowAtlas.value, atlas);
  group.children[0].position.x = 1;
  shadows.setGeometry([group]);
  passes.length = 0;
  shadows.prepare(renderer);
  assert.equal(passes.length, 12, 'a moved object redraws current lights only');
  assert.equal(render(lights.slice(0, 3)), 6, 'depth of an unlit light did not survive the move');
  shadows.dispose();
});

const point = { points: [[0, 0]], height: 20, color: '#ffffff', radius: 50, intensity: 1 };

function shadowTriangle(material = new MeshBasicMaterial()) {
  const geometry = new BufferGeometry().setAttribute('position',
    new Float32BufferAttribute([0, 0, 0, .1, 0, 0, 0, .1, 0], 3));
  return new Mesh(geometry, material);
}

test('#1836 read depth precision on atlas creation, never on a camera refresh', () => {
  for (const bits of [16,24,32]) {
    const {shadows,group,renderer} = shadowFixture();
    const gl = renderer.getContext();
    let queries = 0;
    gl.getParameter = key => { assert.equal(key,gl.DEPTH_BITS); queries++; return bits; };
    group.add(shadowTriangle());
    shadows.setGeometry([group]);
    shadows.setSources([point]);
    shadows.prepare(renderer);
    shadows.prepare(renderer);
    assert.equal(queries,1);
    const bias = shadows.uniforms.uHpPointDepthBias.value;
    if (bits === 16) assert.ok(bias > .5/65535 && bias < 1/65535);
    else assert.equal(bias,.000004);
    shadows.dispose();
  }
});

function shadowFixture() {
  const group = new Group();
  const passes = [];
  const noop = () => {};
  const gl = {
    DEPTH_BITS: 0x0d56, getParameter: () => 24,
    OUT_OF_MEMORY: 0x0505, INVALID_FRAMEBUFFER_OPERATION: 0x0506,
    FRAMEBUFFER: 0x8d40, FRAMEBUFFER_COMPLETE: 0x8cd5, FRAMEBUFFER_INCOMPLETE_ATTACHMENT: 0x8cd6,
    isContextLost: () => false, getError: () => 0, checkFramebufferStatus: () => 0x8cd5,
  };
  const renderer = { capabilities: { maxTextureSize: 4096 }, getContext: () => gl, getRenderTarget: () => null,
    getViewport: value => value, getScissor: value => value, getScissorTest: () => false,
    getClearColor: value => value, getClearAlpha: () => 1,
    setRenderTarget: noop, setViewport: noop, setScissor: noop, setScissorTest: noop, setClearColor: noop, clear: noop,
    render: scene => passes.push([...scene.children]) };
  return { shadows: new Plan3dPhysicalShadows(), group, renderer, passes };
}

test('#1808 lamp emission follows the physical cut and an explicit height on any grid', () => {
  for (const cell of [1, 2.54, 5, 10, 1000]) {
    const unit = GRID_PITCH / cell;
    const cut = 140 * unit;
    for (const value of [undefined, null, NaN, -1, 140, 180]) {
      assert.equal(lampEmissionHeight(value, unit, cut), cut);
    }
    for (const height of [0, 60, 120.5]) {
      assert.ok(Math.abs(lampEmissionHeight(height, unit, cut) - height * unit) < 1e-8);
    }
    assert.ok(Math.abs(lampEmissionHeight(180, unit, 200 * unit) - 180 * unit) < 1e-8);
  }
});

test('#1814: light power is relative to the 3 m default and increases without runaway highlights', () => {
  for (const [radius, expected] of [[30, 2/11], [100, .5], [300, 1], [600, 4/3], [10000, 200/103]]) {
    assert.ok(Math.abs(relativeLightPower(radius) - expected) < 1e-10);
  }
});

test('#1814: changing power fades continuously, including retarget and removal', () => {
  const motion = new Plan3dLightMotion();
  const lamp = { ...point, id: 'legacy', visible: ['M-100 -100H100V100H-100Z'], radius: 100 };
  const bright = { ...lamp, radius: 300 };
  motion.set([lamp], 'room', 0, true);
  motion.set([bright], 'room', 100, true);
  motion.set([bright], 'room', 300, true);
  assert.equal(motion.frame(350).sources[0].radius, 200, 'a repeated HA tick does not restart the fade');
  motion.set([{ ...lamp, intensity: .5 }], 'room', 350, true);
  assert.equal(motion.frame(350).sources[0].radius, 200);
  assert.equal(motion.frame(600).sources[0].radius, 150);
  assert.equal(motion.frame(600).sources[0].intensity, .75);
  motion.set([], 'room', 600, true);
  assert.equal(motion.frame(850).sources[0].intensity, .375);
  assert.deepEqual(motion.frame(1100), { sources: [], active: false });
});

test('#1838 an unlit LED retains its axis and crossfades to and from a light footprint', () => {
  const motion = new Plan3dLightMotion();
  const rest = { id:'strip', ribbon:true, height:50, points:[[0,0],[50,0]], levels:[50,60], radius:20,
    color:'#000000', visible:[], intensity:0, shadowOnly:true };
  const lit = { ...rest, color:'#ffffff', visible:['M 0 0 H 50 V 50 Z'], intensity:1, shadowOnly:undefined };
  motion.set([rest], 'same-floor', 0, true);
  motion.set([lit], 'same-floor', 100, true);
  const halfwayIn = motion.frame(350).sources[0];
  assert.equal(halfwayIn.intensity,.5);
  assert.deepEqual(halfwayIn.visible,lit.visible);
  motion.set([rest], 'same-floor', 350, true);
  const halfwayOut = motion.frame(600).sources[0];
  assert.equal(halfwayOut.intensity,.25);
  assert.deepEqual(halfwayOut.visible,lit.visible);
  assert.deepEqual(halfwayOut.levels,rest.levels);
  assert.deepEqual(motion.frame(850).sources,[rest]);
});

test('LED shader metadata addresses each rendered face of every probe', () => {
  const { group, renderer } = shadowFixture();
  const shadows = new Plan3dPhysicalShadows(true);
  const views = [];
  let tile;
  renderer.setViewport = (x, y, w, h) => { tile = [x, y, w, h]; };
  renderer.render = (_scene, camera) => {
    views.push({ tile, origin: camera.position.toArray(), near: camera.near, far: camera.far });
  };
  group.add(shadowTriangle());
  shadows.setGeometry([group]);
  const strip = { ...point, ribbon: true, points: [[0, 0], [300, 400]], levels: [50, -30] };
  shadows.setSources([point, strip]);
  while (shadows.pending) shadows.prepare(renderer);

  const data = shadows.uniforms.uHpShadowData.value.image.data;
  assert.equal(data[3], 0, 'ordinary lights have no LED probes');
  assert.equal(data[7], 8);
  assert.equal(views.length, 48);
  for (let probe = 0; probe < data[7]; probe++) {
    const row = (data[6] + probe * 7) * 4;
    const { origin, near, far } = views[probe * 6];
    const A = far / (far - near), B = near * A;
    assert.deepEqual([...data.slice(row, row + 4)], [...origin, A].map(Math.fround));
    for (let face = 0; face < 6; face++) {
      const [x, y, side, height] = views[probe * 6 + face].tile;
      assert.equal(height, side);
      assert.deepEqual([...data.slice(row + 4 + face * 4, row + 8 + face * 4)], [x, y, Math.fround(B), side]);
    }
  }
  shadows.dispose();
});

test('#1838 an edit exposes completed depth per strip without reading pending tiles', () => {
  const { group, renderer, passes } = shadowFixture();
  const shadows = new Plan3dPhysicalShadows(true);
  const strip = (id, z, intensity) => ({...point,id,intensity,ribbon:true,points:[[0,z],[500,z]],levels:[50,60]});
  const a = strip('a',100,0), b = strip('b',200,0);
  group.add(shadowTriangle());
  shadows.setGeometry([group]);
  shadows.setSources([a,b]);
  shadows.prepare(renderer);
  assert.equal(passes.length,0,'a cold scene with no emitting LED never allocates depth');
  shadows.setSources([{...a,intensity:1},b]);
  while (shadows.pending) {
    shadows.prepare(renderer);
    assert.ok(shadows.lastFaceCount<=16);
  }
  const depth = shadows.uniforms.uHpShadowAtlas.value;
  assert.equal(passes.length,96,'both geometries are reserved after the first real light');
  const counts = () => {
    const data=shadows.uniforms.uHpShadowData.value.image.data;
    return [data[3],data[7]];
  };
  assert.deepEqual(counts(),[8,8]);
  shadows.setSources([a,{...b,intensity:.2}]);
  shadows.prepare(renderer);
  assert.equal(shadows.lastFaceCount,0,'brightness and on/off changes do not replace depth');
  shadows.setSources([{...a,levels:[70,80],intensity:1},b]);
  shadows.prepare(renderer);
  assert.equal(shadows.uniforms.uHpShadowAtlas.value,depth);
  assert.equal(shadows.pending,true);
  assert.deepEqual(counts(),[0,8],'only the edited strip is temporarily on the fallback');
  while (shadows.pending) shadows.prepare(renderer);
  assert.deepEqual(counts(),[8,8]);
  const updated = [{...a,levels:[70,80],intensity:1},b];
  shadows.setSources(updated, undefined, LED_SHADOW_REDUCED_PROBES_PER_STRIP);
  while (shadows.pending) shadows.prepare(renderer);
  assert.deepEqual(counts(),[4,4]);
  shadows.setSources(updated);
  while (shadows.pending) shadows.prepare(renderer);
  assert.deepEqual(counts(),[8,8]);
  shadows.dispose();
});
