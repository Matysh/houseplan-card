import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { Mesh, MeshBasicMaterial, Plane, Raycaster, Vector2, Vector3 } from 'three';
import { markerHeightGeometry, markerHeightLimitCm, markerHeightFields, markerHeightDraftText } from '../test-build/marker-height.js';
import { gridVisualUnits } from '../test-build/grid-scale.js';
import { plan3dCamera, plan3dPointAtHeight, planWorldPoint } from '../test-build/plan-3d-camera.js';
import { planPrismMesh } from '../test-build/plan-3d-mesh.js';
import { ISO_VIEW_PROFILE, ISO_LAB_CAMERA, isoLabYaw, isoLabCamera, isoLabOpeningAmount, isoLabOpeningPreview } from '../test-build/iso-lab-camera.js';
import {
  ISO_CAMERA, ISO_OVERLAY_VISUAL_OFFSET, ISO_RAISED_OVERLAY_HEIGHT,
  ISO_WALL_HEIGHT, applyIsoMatrix, clientToScenePoint, isoFloorMatrix,
  isoOverlayVisualHeight, isoPlaneMatrix, isoPlaneMatrixCss, projectPlanPoint,
  projectedFrame, unprojectFloorPoint, isoFloorLinearCss, isoTileDepthStyles, isoCameraFor, isoDisplayWallHeight, isoCameraDepth, isoPerspectiveCamera, isoLocalPlaneCss,
} from '../test-build/iso-projection.js';

const close = (actual, expected, epsilon = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} != ${expected}`);

test('room hover rays recover plan coordinates at both section heights and in a cropped view', () => {
  const bounds = { x: 50, y: 100, w: 800, h: 600 };
  const crop = { x: 250, y: 180, w: 410, h: 300 };
  for (const preset of [ISO_CAMERA, isoCameraFor(45), isoCameraFor(135)]) {
    for (const height of [140, 260]) {
      const camera = plan3dCamera(preset, bounds, bounds, height, crop);
      const projected = planWorldPoint(515, 410, height).project(camera);
      const x = (projected.x + 1) / 2, y = (1 - projected.y) / 2;
      const point = plan3dPointAtHeight(camera, x, y, height);
      close(point[0], 515, 1e-6);
      close(point[1], 410, 1e-6);
      assert.notDeepEqual(plan3dPointAtHeight(camera, x, y, 0), point);
    }
  }
});

test('#1608 explicit heights hold independent of horizontal size and physical scale', () => {
  const max = markerHeightLimitCm(false), maxLed = markerHeightLimitCm(true);
  close(max, 133.52);
  close(maxLed, 137.975);
  for (const cell of [2.54, 5, 20]) {
    const wall = gridVisualUnits(isoDisplayWallHeight(), cell);
    for (const [isLed, limit, automaticRatio] of [[false, max, .24], [true, maxLed, .075]]) {
      for (const diameter of [20, 40]) {
        const zero = markerHeightGeometry(0, 1000 / (240 * cell), wall, diameter, isLed);
        const fitted = markerHeightGeometry(limit, 1000 / (240 * cell), wall, diameter, isLed);
        close(zero.top - zero.thickness, 0);
        close(fitted.top, wall);
        close(fitted.thickness, zero.thickness);
        const automatic = markerHeightGeometry(undefined, 1000 / (240 * cell), wall, diameter, isLed);
        close(automatic.top, wall);
        close(automatic.thickness, diameter * automaticRatio);
      }
    }
  }
  const originalHeightCm = 60.1234567;
  assert.equal(markerHeightDraftText({}, false), '');
  assert.equal(markerHeightDraftText({ originalHeightCm }, true), String(originalHeightCm / 2.54));
  assert.deepEqual(markerHeightFields({ originalHeightCm }, true, max), { height_cm: originalHeightCm });
  assert.deepEqual(markerHeightFields({ originalHeightCm, heightTouched: true, heightText: '' }, true, max), {});
  assert.deepEqual(markerHeightFields({ heightTouched: true, heightText: '0' }, true, max), { height_cm: 0 });
});

test('#1514 the 3D presets match reference framing and floor hits at all eight turns', () => {
  const lens = { x: 840, y: -520, w: 650, h: 960 };
  const content = { x: -1000, y: -700, w: 3050, h: 1400 };
  const inPlan = [[840, -520], [1490, -520], [1490, 440], [840, 440], [950, -300], [-950, 600]];
  const floor = new Plane(new Vector3(0, 1, 0), 0);
  const views = [{ x: 150, y: 320, w: 1240, h: 730 }, { x: 550, y: -170, w: 499, h: 264 }];
  for (const rotation of [0, 45, 90, 135, 180, 225, 270, 315]) {
    const preset = isoCameraFor(rotation);
    const reference = isoPerspectiveCamera(preset, lens, content, 140);
    let position;
    for (const view of views) {
      const camera = plan3dCamera(preset, lens, content, 140, view);
      if (position) assert.deepEqual(camera.position.toArray(), position);
      position = camera.position.toArray();
      const raycaster = new Raycaster();
      for (const [x, y] of inPlan) {
        for (const height of [-10, 0, 52, 140]) {
          const ndc = planWorldPoint(x, y, height).project(camera);
          const actual = [view.x + (ndc.x + 1) * view.w / 2, view.y + (1 - ndc.y) * view.h / 2];
          const expected = projectPlanPoint([x, y], height, reference);
          close(actual[0], expected[0], 1e-8);
          close(actual[1], expected[1], 1e-8);
          assert.ok(ndc.z >= -1 && ndc.z <= 1, 'point is between GPU clip planes');
          if (height === 0) {
            raycaster.setFromCamera(new Vector2(ndc.x, ndc.y), camera);
            const hit = raycaster.ray.intersectPlane(floor, new Vector3());
            assert.ok(hit);
            close(hit.x, x, 1e-6);
            close(hit.z, y, 1e-6);
          }
        }
      }
    }
  }
});

test('#1514 cutouts remain open in physical meshes and share the camera depth', () => {
  const walls = [[
    [[200, 200], [800, 200], [800, 800], [200, 800], [200, 200]],
    [[390, 390], [610, 390], [610, 610], [390, 610], [390, 390]],
  ]];
  const wallMesh = planPrismMesh(walls, 0, 140);
  const materials = [new MeshBasicMaterial(), new MeshBasicMaterial(), new MeshBasicMaterial()];
  const model = new Mesh(wallMesh, materials);
  const hitFrom = (origin, direction) => new Raycaster(origin, direction).intersectObject(model)[0];
  try {
    assert.equal(hitFrom(planWorldPoint(500, 500, 180), new Vector3(0, -1, 0)), undefined);
    const top = hitFrom(planWorldPoint(300, 500, 180), new Vector3(0, -1, 0));
    assert.equal(top.point.y, 140);
    assert.equal(top.face.materialIndex, 0);
    close(top.face.normal.y, 1);

    const reveal = hitFrom(planWorldPoint(500, 500, 70), new Vector3(1, 0, 0));
    assert.equal(reveal.point.x, 610);
    assert.equal(reveal.face.materialIndex, 1);
    close(reveal.face.normal.x, -1);

    const bounds = { x: 200, y: 200, w: 600, h: 600 };
    const camera = plan3dCamera(isoCameraFor(45), bounds, bounds, 140, bounds);
    camera.position.set(620, 420, 995);
    camera.lookAt(planWorldPoint(500, 720, 140));
    camera.updateProjectionMatrix(); // Free camera uses its ordinary, centred lens.
    camera.updateMatrixWorld(true);
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(0, 0), camera);
    const freeHit = ray.intersectObject(model)[0];
    close(freeHit.point.x, 500, 1e-6);
    close(freeHit.point.y, 140, 1e-6);
    close(freeHit.point.z, 720, 1e-6);
  } finally {
    wallMesh.dispose();
    materials.forEach(material => material.dispose());
  }
});

test('#1608 the tilted lens foreshortens the floor and raised caps at every turn', () => {
  const rect = {x:1800,y:-270,w:560,h:560};
  const corners = [[1800,-270],[2360,-270],[2360,290],[1800,290]];
  for (const rotation of [0,45,90,135,180,225,270,315]) {
    const base = isoCameraFor(rotation);
    const camera = isoPerspectiveCamera(base,rect);
    assert.ok(camera.perspective);
    const [a,b,c,d] = isoFloorMatrix(base);
    const sorted = corners.map(p => applyIsoMatrix(p,[a,b,c,d,0,0])).sort((p,q) => p[1]-q[1]);
    const depth = sorted.at(-1)[1] - sorted[0][1];
    const rate = camera.perspective.rate;
    close((1 + rate * depth / 2) / (1 - rate * depth / 2),1.25);
    for (const point of [...corners,[-80_000,90_000]]) {
      const floor = projectPlanPoint(point,0,camera);
      const recovered = unprojectFloorPoint(floor,camera);
      close(recovered[0],point[0],1e-8);
      close(recovered[1],point[1],1e-8);
    }
    const width = height => {
      const left = projectPlanPoint([2050,20],height,camera), right = projectPlanPoint([2050 + a * 10,20 + c * 10],height,camera);
      return Math.hypot(right[0]-left[0],right[1]-left[1]);
    };
    assert.ok(width(140) > width(0), 'elevation changes the onscreen scale');
    for (const height of [0, 60, 140]) {
      const origin = [2010,80], to = projectPlanPoint(origin,height,camera);
      const css = isoLocalPlaneCss(origin,height,camera).slice(7,-1).split(',').map(Number);
      const inv = isoLocalPlaneCss(origin,height,camera,true).slice(7,-1).split(',').map(Number);
      const displacement = [0.00001,-0.00002];
      const dot = projectPlanPoint([origin[0]+displacement[0],origin[1]+displacement[1]],height,camera);
      const result = applyIsoMatrix(displacement,css);
      close(result[0],dot[0]-to[0],1e-9); close(result[1],dot[1]-to[1],1e-9);
      applyIsoMatrix(result,inv).forEach((component,index) => close(component,displacement[index]));
    }
  }
});

test('#1526 keeps the whole floor in front of a direct camera with a distant object', () => {
  const square = {x:450,y:450,w:100,h:100};
  const content = {x:450,y:450,w:100,h:4100};
  const base = isoCameraFor(315);
  const camera = isoPerspectiveCamera(base,square,content);
  assert.ok(camera.perspective.rate < isoPerspectiveCamera(base,square).perspective.rate);
  const point = [525,4500];
  const pixel = projectPlanPoint(point,0,camera);
  assert.ok(pixel[1] > projectPlanPoint([525,550],0,camera)[1]);
  const back = unprojectFloorPoint(pixel,camera);
  close(back[0],point[0],1e-8); close(back[1],point[1],1e-8);
});

test('#1451 former lab preview cannot override live opening amounts or unknown state',()=>{
  const visual={mechanism:'swing',direction:'end',side:'negative',unsupported:false,
    leaves:[{id:'a',hinge:'start',amount:.3,unknown:false,sensorDriven:true},
      {id:'b',hinge:'end',amount:0,unknown:true,sensorDriven:false}]};
  const before=structuredClone(visual);
  for(const mode of ['closed','half','open','saved','junk']) for (const enabled of [false,true]) {
    assert.equal(isoLabOpeningAmount(enabled,'?sashes1451='+mode),null);
    assert.equal(isoLabOpeningPreview(visual,.5),visual);
    assert.deepEqual(visual,before);
  }
  assert.equal(isoLabOpeningPreview(visual,null),visual);
});

test('#1451 solid tile edge remains vertically down through camera turns', () => {
  for (const turn of [0,90,180,270]) {
    const camera={...ISO_CAMERA,rotDeg:35+turn,tiltDeg:55,floorScaleY:Math.sin(35*Math.PI/180)};
    const [a,b,c,d]=isoFloorMatrix(camera),styles=isoTileDepthStyles(camera);
    const dx=Number(styles['--hp-iso-edge-unit-x']),dy=Number(styles['--hp-iso-edge-unit-y']);
    close(a*dx+c*dy,0); close(b*dx+d*dy,.22);
  }
});

test('#1504 each badge side switches paint layer only when it crosses behind the core', () => {
  const sides = ['right', 'bottom', 'left', 'top'];
  const front = [['right', 'bottom'], ['right', 'top'], ['left', 'top'], ['left', 'bottom']];
  for (const [i, turn] of [0, 90, 180, 270].entries()) {
    const styles = isoTileDepthStyles(isoCameraFor(turn));
    for (const side of sides) {
      assert.equal(styles[`--hp-iso-badge-${side}-layer`], front[i].includes(side) ? '2' : '0', `${turn}°/${side}`);
    }
  }
  const edgeOn = isoTileDepthStyles({ ...ISO_CAMERA, rotDeg: 90 });
  assert.equal(edgeOn['--hp-iso-badge-top-layer'], '2', 'a depth tie keeps the old paint order');
  assert.equal(edgeOn['--hp-iso-badge-bottom-layer'], '2');
});

test('#1451 marker-local corners follow the floor and inverse preserves the screen hit target', () => {
  for (const turn of [0,90,180,270]) {
    const camera = {...ISO_CAMERA,rotDeg:35+turn,tiltDeg:55,floorScaleY:Math.sin(35*Math.PI/180)};
    const parse = css => css.slice(7,-1).split(',').map(Number);
    const linear = parse(isoFloorLinearCss(camera));
    const inverse = parse(isoFloorLinearCss(camera,true));
    const anchor = [180,720], projected = projectPlanPoint(anchor,0,camera);
    for(const offset of [[-22,-22],[22,-22],[22,22],[-22,22]]) {
      const relative = applyIsoMatrix(offset,linear);
      const floorCorner = projectPlanPoint([anchor[0]+offset[0],anchor[1]+offset[1]],0,camera);
      close(projected[0]+relative[0],floorCorner[0]);
      close(projected[1]+relative[1],floorCorner[1]);
      const hit = applyIsoMatrix(applyIsoMatrix(offset,inverse),linear);
      close(hit[0],offset[0]); close(hit[1],offset[1]);
    }
  }
});

test('#1451 accepted product camera is fixed and ignores former laboratory controls', () => {
  const expected = { yaw:35, floorScaleY:Math.sin(40*Math.PI/180), tiltDeg:50 };
  assert.deepEqual(ISO_LAB_CAMERA,expected);
  assert.equal(ISO_VIEW_PROFILE.sectionHeightCm,140);
  assert.ok(Object.isFrozen(ISO_VIEW_PROFILE));
  for (const enabled of [false,true]) for (const search of ['', '?view1451=dev',
    '?view1451=angle&angle1451=25', '?angle1451=45&elevation1451=30&openings1451=base&furniture1451=flat']) {
    assert.equal(isoLabYaw(enabled,search),35);
    assert.deepEqual(isoLabCamera(enabled,search),expected);
  }
  for (const rotation of [0,90,180,270]) {
    assert.equal(isoCameraFor(rotation).rotDeg,35+rotation);
    assert.equal(isoCameraFor(rotation),isoCameraFor(rotation));
  }
  assert.deepEqual([45,135,225,315].map(rotation => isoCameraFor(rotation).rotDeg),[90,180,270,0]);
  for (const rotation of [35,125,-90,360,NaN]) assert.throws(()=>isoCameraFor(rotation));
  close(isoDisplayWallHeight(),140*(1000/240)/5);
});

test('#1451 product profile loads identically in worker and browser contexts without reading globals', () => {
  const url = new URL('../test-build/iso-lab-camera.js',import.meta.url).href;
  const code = `Object.defineProperty(globalThis,'document',{get(){throw Error('unexpected DOM read')}});
    Object.defineProperty(globalThis,'location',{get(){throw Error('unexpected URL read')}});
    const {ISO_LAB_CAMERA}=await import(${JSON.stringify(url)});
    console.log(JSON.stringify(ISO_LAB_CAMERA));`;
  const result = spawnSync(process.execPath,['--input-type=module','-e',code],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  assert.deepEqual(JSON.parse(result.stdout),ISO_LAB_CAMERA);
});

test('#1451 depth ordering follows the same orthographic ray as point projection', () => {
  for (const rotation of [0,45,90,135,180,225,270,315]) for (const [xyScale,zScale] of [[1,1],[2,.75]]) {
    const camera = {...isoCameraFor(rotation),xyScale,zScale};
    const angle = camera.rotDeg*Math.PI/180;
    const dy = 17*zScale*Math.sin(camera.tiltDeg*Math.PI/180)/(xyScale*camera.floorScaleY);
    const rear = [219,737], front = [rear[0]+dy*Math.sin(angle),rear[1]+dy*Math.cos(angle)];
    const a = projectPlanPoint(rear,23,camera), b = projectPlanPoint(front,40,camera);
    close(a[0],b[0]); close(a[1],b[1]);
    assert.ok(isoCameraDepth(front,40,camera)>isoCameraDepth(rear,23,camera));
  }
});

test('#1451 projection compresses floor depth and raises height with one orthographic elevation', () => {
  for (const elevation of [30,35,40]) for (const yaw of [25,35,45]) for (const turn of [0,90,180,270]) {
    const profile = {yaw,floorScaleY:Math.sin(elevation*Math.PI/180),tiltDeg:90-elevation};
    const camera = { ...ISO_CAMERA, ...profile, rotDeg: profile.yaw+turn };
    const sin = Math.sin(elevation*Math.PI/180), cos = Math.cos(elevation*Math.PI/180);
    close(profile.floorScaleY,sin);
    for (const p of [[0,0],[1000,1000],[-5000,3000],[219,739]]) {
      const projected = projectPlanPoint(p,0,camera), plain = projectPlanPoint(p,0,{...camera,floorScaleY:1});
      close(projected[0],plain[0]); close(projected[1]-500,(plain[1]-500)*sin);
      assert.deepEqual(applyIsoMatrix(p,isoFloorMatrix(camera)),projected);
      const back = unprojectFloorPoint(projected,camera);
      close(back[0],p[0]); close(back[1],p[1]);
      close(projectPlanPoint(p,84,camera)[1],projected[1]-84*cos);
    }
  }
  for (const floorScaleY of [0,-1,NaN,Infinity]) {
    assert.throws(()=>isoFloorMatrix({...ISO_CAMERA,floorScaleY}));
    assert.throws(()=>unprojectFloorPoint([500,500],{...ISO_CAMERA,floorScaleY}));
  }
});

test('#1451 angled floor, anchors and pointer inverse share one projection on every side', () => {
  for (const yaw of [25, 35, 45]) for (const turn of [0, 90, 180, 270]) {
    const camera = { ...ISO_CAMERA, rotDeg: yaw + turn };
    const matrix = isoFloorMatrix(camera);
    const stage = { left: 29, top: 117, width: 1280, height: 760 };
    const rect = { x: -200, y: -100, w: 1600, h: 1300 };
    const view = projectedFrame({ rect, wallHeight: ISO_WALL_HEIGHT }, camera);
    for (const point of [[-200, -100], [1400, 1200], [500, 500], [107, 803]]) {
      const floor = projectPlanPoint(point, 0, camera);
      assert.deepEqual(applyIsoMatrix(point, matrix), floor);
      const client = [stage.left + (floor[0] - view.x) / view.w * stage.width,
        stage.top + (floor[1] - view.y) / view.h * stage.height];
      const hit = unprojectFloorPoint(clientToScenePoint(client, stage, view), camera);
      close(hit[0], point[0]); close(hit[1], point[1]);
      const raised = projectPlanPoint(point, 4, camera);
      close(raised[0], floor[0]); close(raised[1], floor[1] - 4 * Math.sin(camera.tiltDeg * Math.PI / 180));
      for (const z of [0, ISO_WALL_HEIGHT]) {
        const p = projectPlanPoint(point, z, camera);
        assert.ok(p[0] >= view.x - 1e-8 && p[0] <= view.x + view.w + 1e-8);
        assert.ok(p[1] >= view.y - 1e-8 && p[1] <= view.y + view.h + 1e-8);
      }
    }
    for (const end of [[600, 500], [500, 600]]) {
      assert.ok(Math.abs(projectPlanPoint(end, 0, camera)[0] - 500) > 40,
        'both wall directions have a visible face instead of collapsing to a line');
    }
  }
});

test('#1451 default camera is the accepted 35° yaw and 40° elevation profile', () => {
  assert.equal(ISO_CAMERA.rotDeg, 35);
  assert.equal(ISO_CAMERA.tiltDeg, 50);
  close(ISO_CAMERA.floorScaleY,Math.sin(40*Math.PI/180));
  const origin = projectPlanPoint([500, 500], 0);
  assert.deepEqual(origin, [500, 500]);
  assert.equal(ISO_WALL_HEIGHT, 84);
  assert.equal(ISO_OVERLAY_VISUAL_OFFSET, 4);
  assert.equal(ISO_RAISED_OVERLAY_HEIGHT, 4);
});

test('#1451 default orthographic floor is invertible and height rises straight up', () => {
  const s = Math.cos(40 * Math.PI / 180);
  const [a,b,c,d] = isoPlaneMatrix(0);
  close(a*d-b*c,Math.sin(40*Math.PI/180));
  for (const point of [[0, 0], [250, 750], [-3000, 4000], [1000, 1000]]) {
    const floor = projectPlanPoint(point,0);
    const restored = unprojectFloorPoint(floor);
    close(restored[0],point[0]); close(restored[1],point[1]);
    for (const z of [ISO_WALL_HEIGHT, 7, 168]) {
      const lifted = projectPlanPoint(point, z);
      close(lifted[0], floor[0]);
      close(lifted[1], floor[1] - z * s);
    }
  }
  const wall = [300, 400];
  close(projectPlanPoint(wall, 0)[1] - projectPlanPoint(wall, ISO_WALL_HEIGHT)[1],
    ISO_WALL_HEIGHT * s, 1e-12);
});

test('floor projection round-trips across the infinite canvas contract', () => {
  for (const point of [[-5000, -5000], [0, 0], [500, 500], [5000, 5000], [-1234.5, 4321.25]]) {
    const roundTrip = unprojectFloorPoint(projectPlanPoint(point, 0));
    close(roundTrip[0], point[0]);
    close(roundTrip[1], point[1]);
  }
});

test('floor matrix is identical to point projection', () => {
  const [a, b, c, d, e, f] = isoFloorMatrix();
  for (const point of [[0, 0], [250, 750], [-3000, 4000]]) {
    const projected = projectPlanPoint(point, 0);
    close(a * point[0] + c * point[1] + e, projected[0]);
    close(b * point[0] + d * point[1] + f, projected[1]);
  }
});

test('one canonical affine helper projects floor and raised planes', () => {
  for (const z of [0, ISO_WALL_HEIGHT, ISO_RAISED_OVERLAY_HEIGHT]) {
    const matrix = isoPlaneMatrix(z);
    for (const point of [[0, 0], [250, 750], [-3000, 4000]]) {
      const projected = projectPlanPoint(point, z);
      const affine = applyIsoMatrix(point, matrix);
      close(affine[0], projected[0]);
      close(affine[1], projected[1]);
    }
    assert.match(isoPlaneMatrixCss(z), /^matrix\([-0-9.e ]+\)$/);
  }
  assert.deepEqual(isoPlaneMatrix(0), isoFloorMatrix());
  assert.equal(isoOverlayVisualHeight(4), 4);
});

test('projected frame includes raised wall tops and is view-state independent', () => {
  const rect = { x: 100, y: 200, w: 400, h: 300 };
  const frame = projectedFrame({ rect, wallHeight: ISO_WALL_HEIGHT });
  const floorOnly = projectedFrame({ rect, wallHeight: 0 });
  assert.ok(frame.y < floorOnly.y);
  assert.ok(frame.h > floorOnly.h);
  assert.deepEqual(projectedFrame({ rect, wallHeight: ISO_WALL_HEIGHT }), frame);
});

test('Stage 2 frame includes opening tops and the structural floor edge, not blur', () => {
  const rect = { x: 100, y: 200, w: 400, h: 300 };
  const stage1 = projectedFrame({ rect, wallHeight: ISO_WALL_HEIGHT });
  const stage2 = projectedFrame({
    rect, wallHeight: ISO_WALL_HEIGHT, openingHeight: ISO_WALL_HEIGHT + 5, floorDepth: 10,
  });
  assert.ok(stage2.y < stage1.y);
  assert.ok(stage2.h > stage1.h);
  assert.deepEqual(Object.keys(stage2).sort(), ['h', 'w', 'x', 'y']);
});

test('Stage 4 frame already contains the low overlay plane at zero yaw', () => {
  const rect = { x: 100, y: 200, w: 400, h: 300 };
  const wallFrame = projectedFrame({ rect, wallHeight: ISO_WALL_HEIGHT });
  const raisedFrame = projectedFrame({
    rect,
    wallHeight: ISO_WALL_HEIGHT,
    raisedHeight: ISO_RAISED_OVERLAY_HEIGHT,
  });
  assert.deepEqual(raisedFrame, wallFrame, 'the wall top encloses the low overlay plane');
  const projectedFloor = [
    [rect.x, rect.y], [rect.x + rect.w, rect.y],
    [rect.x + rect.w, rect.y + rect.h], [rect.x, rect.y + rect.h],
  ].map((point) => projectPlanPoint(point, 0));
  const projectedWidth = Math.max(...projectedFloor.map((point) => point[0]))
    - Math.min(...projectedFloor.map((point) => point[0]));
  close(projectedWidth, Math.abs(Math.cos(35*Math.PI/180))*rect.w
    + Math.abs(Math.sin(35*Math.PI/180))*rect.h);
});

test('client coordinates map through the current scene view', () => {
  const scene = clientToScenePoint([250, 175], { left: 50, top: 25, width: 400, height: 300 },
    { x: 100, y: 200, w: 800, h: 600 });
  assert.deepEqual(scene, [500, 500]);
});

test('degenerate cameras and frames throw instead of mixing projections', () => {
  assert.throws(() => projectPlanPoint([0, 0], 0, { ...ISO_CAMERA, xyScale: 0 }));
  assert.throws(() => unprojectFloorPoint([0, 0], { ...ISO_CAMERA, xyScale: 0 }));
  assert.throws(() => unprojectFloorPoint([Number.NaN, 0]));
  assert.throws(() => clientToScenePoint([0, 0], { left: 0, top: 0, width: 0, height: 1 },
    { x: 0, y: 0, w: 1, h: 1 }));
  assert.throws(() => isoOverlayVisualHeight(-1));
  assert.throws(() => projectedFrame({
    rect: { x: 0, y: 0, w: 1, h: 1 }, wallHeight: 64, raisedHeight: -1,
  }));
});
