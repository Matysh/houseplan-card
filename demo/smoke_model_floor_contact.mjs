
/** A real 3D frame must keep a model's floor-contact surface visible as the camera turns. */
import assert from 'node:assert/strict';
import { modelGlbFloorContactFixture } from './helpers/model-glb-fixture.mjs';
import { settleIsoPaint, startIsoPaintScene } from './helpers/iso-paint-scene.mjs';
import { reportPageErrors } from './serve.mjs';

const { bytes, row } = modelGlbFloorContactFixture();
const placement = {
  id: 'floor-contact', kind: 'model3d', asset_id: row.asset_id, name: row.name,
  x: .36, y: .36, w: .26, h: .26, height_cm: 16, elevation_cm: 0,
};
const { page, browser } = await startIsoPaintScene({
  width: 900, height: 720, browserArgs: ['--enable-unsafe-swiftshader'],
  configureFixture(fixture) {
    fixture.decorAssets = [row];
    fixture.layout = {};
    fixture.devices = {};
    fixture.entities = {};
    fixture.areas = {};
    fixture.states = {};
    fixture.config.markers = [];
    const space = fixture.config.spaces[0];
    fixture.config.spaces = [{
      id: space.id, title: 'Floor contact', cell_cm: 5, view_box: [0,0,1,1],
      rooms: [{id:'room', name:'Room', poly:[[.04,.04],[.96,.04],[.96,.96],[.04,.96]]}],
      decor: [placement], settings: { show_names: false, hide_decor: false },
    }];
  },
  beforeFixture: page => page.route('**' + row.url, route =>
    route.fulfill({ contentType: row.mime, body: bytes })),
});

try {
  await page.waitForFunction(() => window.__isoPaint._plan3dHost?.viewport.painted?.complete
    && window.__isoPaint._plan3dHost.world.labModels.group.children.length === 1);
  const rotate = page.locator('houseplan-card').locator('[data-hp="rotate-right"]');
  const results = [];
  for (const angle of [0,45,90,135,180,225,270,315]) {
    await settleIsoPaint(page);
    const pixels = await page.evaluate(async () => {
      const card = window.__isoPaint, { world, viewport, canvas, presentation } = card._plan3dHost;
      const frame = viewport.painted, { camera } = frame;
      const model = world.labModels.group.children[0];
      const { decorWidth, decorHeight, modelShapes: [shape] } = presentation.world;
      const floor = world.structure.children[0];
      let modelBottom = Infinity;
      const point = camera.position.clone();
      model.traverse(object => {
        if (!object.isMesh) return;
        const vertices = object.geometry.attributes.position;
        for (let i=0; i<vertices.count; i++) {
          point.fromBufferAttribute(vertices,i).applyMatrix4(object.matrixWorld);
          modelBottom = Math.min(modelBottom, point.y);
        }
      });
      const floorPosition = floor.geometry.attributes.position;
      let floorDeviation = 0;
      for (let i=0; i<floorPosition.count; i++) floorDeviation = Math.max(floorDeviation, Math.abs(floorPosition.getY(i)));
      const context = canvas.getContext('2d');
      const read = () => context.getImageData(0,0,canvas.width,canvas.height).data;
      const normal = read();
      function pixelAt(x, z) {
        point.set(x, 0, z).project(camera);
        const px = Math.floor((point.x+1)*canvas.width/2);
        const py = Math.floor((1-point.y)*canvas.height/2);
        if (px<0 || px>=canvas.width || py<0 || py>=canvas.height) throw Error('Sample outside visible frame');
        return (py*canvas.width+px)*4;
      }
      const sampleDelta = (a, b, at) => Math.max(...[0,1,2].map(channel => Math.abs(a[at+channel]-b[at+channel])));
      // Compare bare floor outside the model with the ground shadow disabled.
      // Its below-floor plane must not tint any of these samples.
      const shadow = world.ground, shadowVisible = shadow.visible;
      let shadowLeak = 0;
      try {
        shadow.visible = false;
        viewport.present({...frame}, true);
        const withoutShadow = read();
        for (const [x, z] of [[.23,.23],[.23,.77],[.77,.23],[.77,.77]]) {
          const at = pixelAt(x*decorWidth, z*decorHeight);
          shadowLeak = Math.max(shadowLeak, sampleDelta(normal, withoutShadow, at));
        }
      } finally {
        shadow.visible = shadowVisible;
        viewport.present({...frame}, true);
      }
      // The reference lowers only the receiver by a fraction of a plan unit.
      // Compare interior sample points where this cannot shift a visible edge.
      const offset = floor.position.y;
      let reference;
      try {
        floor.position.y = offset - .15;
        viewport.present({...frame}, true);
        reference = read();
      } finally {
        floor.position.y = offset;
        viewport.present({...frame}, true);
      }
      const crop = (x, y) => pixelAt((shape.x + shape.w*x)*decorWidth, (shape.y + shape.h*y)*decorHeight);
      let visible = 0, blocked = 0, distance = 0;
      const coordinates = new Set();
      for (let i=2; i<=8; i++) for (let j=2; j<=8; j++) {
        const at = crop(i/10,j/10);
        coordinates.add(at);
        if (reference[at]-reference[at+1]>60) visible++;
        if (normal[at]-normal[at+1]<=60) blocked++;
        const delta = sampleDelta(normal, reference, at);
        distance = Math.max(distance,delta);
      }
      return {angle:card._rotation, modelBottom, floorDeviation, floorOrigin:floor.position.y,
        coordinates:coordinates.size, visible, blocked, distance, shadowLeak};
    });
    assert.equal(pixels.angle, angle);
    assert.ok(pixels.coordinates >= 45, 'sample grid spans the interior of the tray');
    assert.equal(pixels.visible, 49, 'reference samples show the translucent tray');
    assert.ok(Math.abs(pixels.modelBottom) < 1e-8 && pixels.floorDeviation === 0 && pixels.floorOrigin === 0,
      'model and floor geometry still meet at height zero');
    results.push(pixels);
    if (angle < 315) await rotate.click();
  }
  assert.ok(results.every(({blocked,distance}) => blocked === 0 && distance <= 4),
    'floor contact remains visible at every angle: ' + JSON.stringify(results));
  assert.ok(results.every(({shadowLeak}) => shadowLeak <= 2),
    'ground shadow stays below the bare floor: ' + JSON.stringify(results));
  assert.equal(await reportPageErrors(), false);
  console.log('OK: floor contact remains intact across all eight 3D rotation presets');
} finally { await browser.close(); }
