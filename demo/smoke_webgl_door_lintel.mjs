import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
import { launch, reportPageErrors } from './serve.mjs';
import { prepareGoldenScenario } from './golden/harness.mjs';
import { GOLDEN_SCENARIOS } from './golden/matrix.mjs';
import { fixtureWallKey } from './fixtures/wall-key.mjs';
import { currentGraphFixture } from './helpers/graph-fixture.mjs';

const root = resolve(process.argv[2] ?? '.');
const output = resolve(process.argv[3] ?? 'artifacts/process-next/webgl-light-edge');
mkdirSync(output, { recursive: true });
const viewport = { width: 1000, height: 900 };
const base = GOLDEN_SCENARIOS.find(scene => scene.id === 'lighting-opaque-glow-two-doorways-dark');
const { page, browser } = await launch(viewport, 1, ['--force-color-profile=srgb'],
  { reducedMotion: 'reduce', colorScheme: 'dark', locale: 'en-US' }, resolve(root, 'demo/srv'), root);
try {
  const samplePair = async (name, door, led = false, back = false, { fineGrid = false, glossy = false } = {}) => {
    const planScale = 5;
    const images = [];
    for (const active of [false, true]) {
      const initial = door == null;
      await prepareGoldenScenario(page, { ...base, panelHost: true, projection: 'iso',
        extraOpenings: [], warmPixelRegion: undefined, showNames: false,
        zoom: fineGrid ? 1 : initial ? 3.5 : 1.4,
        // The harness projects the camera from the fixture's source units.
        // Only the fine-grid fixture already expresses its input in centimetres.
        zoomCenter: [(initial && !fineGrid ? 320 : 505) * (fineGrid ? planScale : 1), 482 * (fineGrid ? planScale : 1)],
        ...(back ? { rotation: 180, decorOverride: [{ id: 'rotation-witness',
          kind: 'line', x1: .13, y1: .19, x2: .26, y2: .19, width_cm: 1,
          color: '#71808c', opacity: .5 }] } : {}),
        layoutOverrides: { 'golden-light-three': { s: 'golden-lighting',
          // At the cut a centred ray hits the leaf even when fully open.
          // An oblique source still exposes a clear gap at half travel.
          x: initial ? .60 : .68, y: initial ? .54 : .69 } },
        stateOverrides: {
          'light.golden_light_three': { state: active ? 'on' : 'off',
            attributes: { rgb_color: [255,196,112], brightness: 255, color_mode: 'rgb', supported_color_modes: ['rgb'] } },
          ...(!initial ? { 'cover.golden_door_half': { state: door ? 'open' : 'closed',
            attributes: { current_position: door } } } : {}),
        },
      }, (fixture, scenario) => {
        const space = fixture.config.spaces.find(space => space.id === scenario.space);
        // Keep 8-bit lamp-on/off comparisons independent of the ambient sky.
        // This scenario isolates occlusion and local light falloff.
        Object.assign(space.settings, {time_lighting_3d:false,constant_light_3d:'day'});
        if (fineGrid) {
          // Preserve the physical floor width and light placement at a 1 cm cell.
          const scalePoint = point => point.map(value => value * planScale);
          const scaleWall = wall => ({...wall, a: scalePoint(wall.a), b: scalePoint(wall.b)});
          space.cell_cm = 1;
          space.coordinate_version = 1;
          space.view_box = scalePoint(space.view_box);
          space.settings.wall_section_height_cm = 240;
          for (const room of space.rooms) room.poly = room.poly.map(scalePoint);
          space.walls = space.walls.map(row => {
            const wall = scaleWall(row);
            return {...wall, key: fixtureWallKey(wall.a, wall.b)};
          });
          space.partitions = space.partitions.map(scaleWall);
          for (const column of space.wall_columns) column.center = scalePoint(column.center);
          for (const opening of space.openings) {
            opening.x *= planScale; opening.y *= planScale; opening.length *= planScale;
          }
          for (const marker of Object.values(fixture.layout)) {
            if (marker.s !== space.id) continue;
            marker.x *= planScale; marker.y *= planScale;
          }
        }
        // #1814: use a full-strength lamp and a dark receiving wall so a
        // distant ray remains distinguishable from shadow in 8-bit pixels.
        // Keep the doorway, both grids, probe positions and contrast checks.
        fixture.config.settings.fill_colors.glow_light.a = 1;
        if (glossy) {
          const finish = { material:'stone', variant:'marble', color:'#e8e5df', gloss:'gloss' };
          const axisX = space.openings.find(opening => opening.id === 'light-door').x;
          space.wall_segments = space.walls.map(({ key, a, b, cm }) => ({ id:key, a, b, cm,
            ...(a[0] === axisX && b[0] === axisX && { finish:{ left:finish, right:finish } }) }));
          fixture.config = currentGraphFixture(fixture.config);
        }
        if (initial) return;
        fixture.config.settings.fill_colors.wall_fill = { c: '#272d37', a: 1 };
        space.wall_columns = [];
        space.partitions = [{ id: 'far-wall-receiver', a: [.32,.37], b: [.32,.78], cm: 18 }];
        space.openings.find(opening => opening.id === 'light-door').contact = 'cover.golden_door_half';
        fixture.config.settings.glow_radius_cm = 1000;
        if (led) {
          space.led_strips = [{ id: 'wall-wash', marker: 'golden-light-three', points: [[.53,.65],[.53,.75]] }];
          fixture.config.markers.push({ id: 'golden-light-three', binding: 'device:golden-light-three', space: space.id });
        }
      });
    await page.waitForFunction(({active,glossy}) => {
      const card = window.__goldenCard;
      // An off LED can reserve depth samples without emitting any light.
      // Wait for illumination, not the length of the geometry reservation list.
      const lights = card._plan3dPresentation?.world.lights ?? [];
      const lit = lights.filter(source => source.intensity > 0);
      const host = card._plan3dHost;
      let marble = !glossy;
      if (glossy) host?.world.scene.traverseVisible(({ material }) => {
        // #2145 uses a scanned marble finish with a separate clearcoat.
        if (material?.isMeshPhysicalMaterial && material.userData.hpFinish === 'stone'
          && material.map?.name === 'Marble012' && material.clearcoat > 0
          && material.normalMap && material.roughnessMap) marble = true;
      });
      return marble && !!host?.viewport.painted && (lit.length > 0) === active
        && (!lit.some(source=>source.ribbon) || card._plan3dHost.world.light.ledShadows.uniforms.uHpShadowsReady.value);
    }, {active,glossy});
    const result = await page.evaluate(async ({back, planScale}) => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const card = window.__goldenCard, h = card._plan3dHost, { canvas } = h;
      const { camera } = h.viewport.painted;
      const dep = h.presentation.world.physical.openings.find(o => o.id === 'light-door');
      const { axis: { center, tangent, normal, start, end }, face, apertureTop, wallHeight } = dep;
      const project = (matrix, [x,y,z,w]) => [0,1,2,3].map(i =>
        matrix[i]*x + matrix[i+4]*y + matrix[i+8]*z + matrix[i+12]*w);
      const pixel = (x, y, z) => {
        const eye = project(camera.matrixWorldInverse.elements, [x, z, y, 1]);
        const [sx,sy,,w] = project(camera.projectionMatrix.elements, eye);
        return [Math.round((sx/w+1)*canvas.width/2), Math.round((1-sy/w)*canvas.height/2)];
      };
      const ctx = canvas.getContext('2d');
      const sample = (...p) => {
        const coords = pixel(...p);
        return { p, coords, rgb: [...ctx.getImageData(...coords,1,1).data].slice(0,3) };
      };
      const span = Math.hypot(end[0] - start[0], end[1] - start[1]) / 2;
      const side = Math.sign(face.offset[0] * normal[0] + face.offset[1] * normal[1]) * (back ? -1 : 1);
      const receiver = (offset, height) => sample(
        center[0] + tangent[0] * offset + side * face.depth / 2 * normal[0],
        center[1] + tangent[1] * offset + side * face.depth / 2 * normal[1], height);
      const z = (wallHeight + apertureTop) / 2;
      const jamb = [-16, -12, -7, -4, 1, 20].map(step => -span + step * planScale);
      return { center, start, end, tangent, face: face.offset, wallHeight, camera: camera.position.toArray(),
        lights: h.presentation.world.lights.filter(source=>source.intensity > 0).map(({ id, points, height, ribbon }) => ({ id, points, height, ribbon })),
        lintel: [...jamb, -28 * planScale, 0, 28 * planScale, ...jamb.slice().reverse().map(offset => -offset)]
          .map(offset => receiver(offset, z)),
        floor: [[520,540],[480,540],[458,564],[390,615],[390,653],[380,699]]
          .map(([x,y]) => sample(x*planScale,y*planScale,0)),
        // The separate far wall has its face 9 cm from its 320-unit axis.
        opposite: [sample(327.5*planScale,495*planScale,12*planScale),
          sample(327.5*planScale,495*planScale,wallHeight-5*planScale),
          sample(327.5*planScale,511*planScale,12*planScale), sample(327.5*planScale,439*planScale,12*planScale)],
        wallWash: [145,160,175].map(offset => receiver(offset*planScale,wallHeight-6*planScale)),
        nearFloor: [145,160,175].map(offset => receiver(offset*planScale,10*planScale)),
      };
      }, {back, planScale});
      images.push(result);
      await page.screenshot({path: resolve(output, `${name}-${active ? 'on' : 'off'}.png`)});
    }
    const [off, on] = images;
    assert.equal(await reportPageErrors(), false, 'no uncaught errors while rendering the lintel');
    assert.equal(on.lights.length, 1, 'exactly one warm source faces the wall');
    assert.equal(on.lights[0].ribbon, led, 'the expected kind of source reached the shader');
    const cast = ({ rgb: [r, , b] }) => r - b;
    const delta = key => on[key].map((sample, i) => cast(sample) - cast(off[key][i]));
    const result = { name, lintel: delta('lintel'), floor: delta('floor'),
      opposite: delta('opposite'), wallWash: delta('wallWash'), nearFloor: delta('nearFloor') };
    console.log(JSON.stringify(result));
    return result;
  };
  const initial = await samplePair('lintel', null);
  const fine = await samplePair('lintel-fine-grid', null, false, false, {fineGrid:true});
  const glossy = await samplePair('lintel-glossy', null, false, false, {fineGrid:true,glossy:true});
  assert.ok(glossy.lintel[7] > 15, `light reaches the gloss-finished lintel: ${glossy.lintel}`);
  assert.ok(Math.abs(glossy.lintel[3] - glossy.lintel[4]) <= 3 && Math.abs(glossy.lintel[10] - glossy.lintel[11]) <= 3,
    `gloss-finished wall and lintel receive continuous light across the jambs: ${glossy.lintel}`);
  const open = await samplePair('open', 100), partial = await samplePair('partial', 50), closed = await samplePair('closed', 0);
  const led = await samplePair('led-front', 0, true), ledBack = await samplePair('led-back', 0, true, true);
  const { floor } = initial;
  for (const {name, lintel: samples} of [initial, fine]) {
    assert.ok(samples[7] > 24, `${name}: the light is still visible on the masonry: ${samples}`);
    assert.ok(Math.abs(samples[3] - samples[4]) <= 2 && Math.abs(samples[10] - samples[11]) <= 2,
      `${name}: sharp glow boundary at the jamb projected onto the lintel: ${samples}`);
  }
  assert.ok(floor[0] > 70 && floor[1] > 70 && floor.at(-1) <= 6,
    `keep the bright passage and dark side behind masonry: ${floor}`);
  assert.ok(open.opposite[0] > 8 && open.opposite[1] <= 4 && open.opposite[2] > 6 && open.opposite[3] > 8,
    `fully open: light must reach the far wall below the head, not through it: ${open.opposite}`);
  // The leaf now covers both lower probes. The ray to y=439 still clears
  // its tip and the top of the gap remains bounded by the lintel.
  assert.ok(partial.opposite[0] <= 4 && partial.opposite[1] <= 4 && partial.opposite[2] <= 4
    && partial.opposite[3] > 8, `half open: light reaches the gap outside the leaf shadow: ${partial.opposite}`);
  assert.ok(closed.opposite.every(value => value <= 4), `closed leaf must stop the light: ${closed.opposite}`);
  assert.ok(led.nearFloor.every((value, i) => value > 0 && value < led.wallWash[i] * .25),
    `Auto strip fades towards the base of its own wall: ${led.wallWash} / ${led.nearFloor}`);
  assert.ok(ledBack.nearFloor.every(value => Math.abs(value) <= 4), 'no LED light behind the wall at its base');
  assert.ok(led.wallWash.every(value => value > 12) && ledBack.wallWash.every(value => value <= 4),
    `adjacent LED washes its own face, not the back: ${led.wallWash} / ${ledBack.wallWash}`);
} finally { await browser.close(); }
import assert from 'node:assert/strict';
