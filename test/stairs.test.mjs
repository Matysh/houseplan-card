import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { intersection } from 'polyclip-ts';
import { Plan3dLocalPolygons, ringBounds } from '../test-build/plan-3d-local-polygons.js';

import { optimizePlans } from '../test-build/plan-optimizer.js';
import {
  cachedStairMarkup,
  cachedStairRenderGeometry,
  floorAreaMinusStairs,
  geometryAreaMinusStairs,
  geometryMinusStairsSteps,
  isStair,
  stairFootprintGeometry,
  stairFootprintsTouching,
  stairIntervalCount,
  stairRailPlan,
  stairRenderGeometry,
  STAIR_STROKE_CM,
  stairStrokePrintMm,
  stairStrokeUnits,
  stairStyleVars,
  stairTreadPath,
  stairVisualFields,
  stairVisualStyle,
} from '../test-build/stairs.js';
import { geometryArea } from '../test-build/physical-geometry.js';
import { difference } from 'polyclip-ts';
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { planFaceMesh } from '../test-build/plan-3d-mesh.js';
import { Plan3dWorld } from '../test-build/plan-3d-world.js';
import { plan3dWallInk } from '../test-build/plan-3d-wall-shell.js';
import {
  convertStairKind,
  defaultStair,
  snapStairToStairs,
  stairPhysicalSizeCm,
  stairTargetState,
} from '../test-build/stairs-editor-model.js';
import { isoDisplayWallHeight } from '../test-build/iso-projection.js';
import { StairViewRuntime } from '../test-build/stairs-view.js';
import { physicalStairVolume, straightStairInk } from '../test-build/stairs-volume.js';
import { stairRail } from '../test-build/stair-rail.js';
import { patchPropertiesTarget } from '../test-build/editors/properties/patch.js';

const straight = (extra = {}) => ({
  id: 'straight', kind: 'straight', x: 0.5, y: 0.5, angle: 0,
  direction: 'forward', length: 0.24, width: 0.1,
  target_space_id: 'upper', ...extra,
});

const spiral = (extra = {}) => ({
  id: 'spiral', kind: 'spiral', x: 0.5, y: 0.5, angle: 0,
  direction: 'clockwise', radius: 0.1,
  target_space_id: 'upper', ...extra,
});

test('straight stair ink follows step edges, not triangulation of the concave flanks (#1576)', () => {
  for (const angle of [0, 29, 90, 147]) for (const undercut of [false, true]) {
    const volume = physicalStairVolume(straight({ angle, undercut }));
    assert.equal(volume.kind, 'straight');
    const ink = straightStairInk(volume.faces);
    const outline = new Set();
    const pointKey = point => point.map(value => Math.round(value * 1e6)).join(',');
    const sideKey = (a, b) => [pointKey(a), pointKey(b)].sort().join('|');
    for (let i = 0; i < ink.length; i += 6) {
      const [x, z, y, xx, zz, yy] = ink.slice(i, i + 6);
      const key = sideKey([x, y, z], [xx, yy, zz]);
      assert.ok(!outline.has(key), 'shared physical edges are emitted once');
      outline.add(key);
      assert.ok(Math.abs(z - zz) < 1e-8 || Math.hypot(x - xx, y - yy) < 1e-8,
        'a step edge is horizontal or vertical, never diagonal');
    }
    for (const { vertices } of volume.faces) for (let i = 0; i < vertices.length; i++) {
      assert.ok(outline.has(sideKey(vertices[i], vertices[(i + 1) % vertices.length])),
        'keep the tread, riser and outer profile boundaries');
    }
  }
  assert.equal(physicalStairVolume(spiral()).kind, 'spiral');
});

test('#1644 stair cut and explicit height change the volume without moving the footprint', () => {
  for (const create of [straight, spiral]) {
    const stair = create();
    const reference = physicalStairVolume(stair);
    const lowered = physicalStairVolume(stair, 5 * isoDisplayWallHeight() / 2);
    assert.ok(lowered.height < reference.height, 'cached automatic volume follows a changed wall cut');
    const custom = create({ height_cm: 280 });
    const first = physicalStairVolume(custom);
    assert.ok(Math.abs(first.height - reference.height * 2) < 1e-9);
    assert.equal(physicalStairVolume(custom, 5 * isoDisplayWallHeight() / 2), first);
    assert.deepEqual(first.footprint, reference.footprint);
    assert.ok(Math.abs(Math.max(...first.faces.flatMap(face => face.vertices.map(point => point[2]))) - first.height) < 1e-9);
  }
  const down = physicalStairVolume(straight({ direction: 'backward', height_cm: 280 }));
  assert.ok(Math.abs(Math.min(...down.faces.flatMap(face => face.vertices.map(p => p[2]))) + down.height) < 1e-9);
});

test('#1787 the opening follows the 2D arrow and the unlinked flight descends below the rim', () => {
  const stair = straight({ direction: 'backward', target_space_id: null });
  for (const angle of [0, 29, 90, 177]) {
    Object.assign(stair, { angle, x: stair.x + .03, length: stair.length + .01, width: stair.width + .02 });
    const volume = physicalStairVolume(stair);
    assert.ok(volume.descending);
    assert.deepEqual(volume.footprint, stairRenderGeometry(stair).outline);
    const caps = volume.faces.filter(face => face.cap);
    const mesh = new Mesh(planFaceMesh(volume.faces.map(face => [face.vertices])), new MeshBasicMaterial());
    assert.equal(caps.length, volume.steps);
    for (const [i, cap] of caps.entries()) {
      const center = axis => cap.vertices.reduce((sum, p) => sum + p[axis], 0) / 4;
      const ray = new Raycaster(new Vector3(center(0), 1, center(1)), new Vector3(0, -1, 0));
      const hit = ray.intersectObject(mesh)[0];
      assert.ok(Math.abs(hit.point.y + (i + 1) * volume.height / volume.steps) < 1e-4);
    }
    for (const face of volume.faces.filter(f => f.name.endsWith('flank') || f.name === 'well-end')) {
      assert.equal(Math.max(...face.vertices.map(p => p[2])), 0);
      assert.ok(Math.abs(Math.min(...face.vertices.map(p => p[2])) + volume.height) < 1e-6);
    }
    stair.direction = 'forward';
    assert.ok(!physicalStairVolume(stair).descending);
    stair.direction = 'backward';
  }
});

test('#1787 properties edit or clear depth on either descending flight without moving the opening', () => {
  for (const stair of [straight({direction:'backward'}), spiral({descending:true})]) {
    const space = {stairs:[stair]};
    const setDepth = value => patchPropertiesTarget(space, {kind:'stair',value:space.stairs[0]},
      'stair_height', value, {cellCm:5});
    const volume = () => physicalStairVolume(space.stairs[0]);
    const auto = volume();
    assert.equal(setDepth(0), false);
    assert.equal(setDepth(10001), false);
    assert.equal(setDepth(280), true);
    assert.equal(volume().descending, true);
    assert.ok(Math.abs(volume().height - 2 * auto.height) < 1e-8);
    assert.deepEqual(volume().opening ?? volume().footprint, auto.opening ?? auto.footprint);
    assert.equal(setDepth(undefined), true);
    assert.deepEqual(space.stairs[0], stair);
    assert.equal(volume().height, auto.height);
  }
});

test('#1787 straight rails stay on the saved climbing side in plan and volume', () => {
  for (const direction of ['forward', 'backward']) for (const railing of ['left', 'right']) {
    for (const angle of [0, 37, 90, 180, 270]) {
      const flight = straight({ angle, direction, railing });
      const radians = angle * Math.PI / 180;
      const side = ([x, y]) => Math.sign((y - 500) * Math.cos(radians) - (x - 500) * Math.sin(radians));
      const expected = (railing === 'left' ? -1 : 1) * (direction === 'backward' ? -1 : 1);
      const paths = stairRailPlan(flight);
      assert.equal(paths.length, 1);
      const plan = paths[0].slice(2).split(' L ').map(pair => pair.split(' ').map(Number));
      const [posts, beam] = stairRail(physicalStairVolume(flight), .4);
      assert.ok(posts.length && beam.length);
      for (const point of [...plan, ...posts.flat(), ...beam.flat()]) {
        assert.equal(side(point), expected, [direction, railing, angle].join(' '));
      }
    }
  }
});

test('#1787 spiral travel and winding are independent and preserve navigation', () => {
  const space = { stairs: [spiral({ target_space_id:'lower', railing:'both' })] };
  const change = (field, value) => assert.equal(patchPropertiesTarget(space,
    {kind:'stair',value:space.stairs[0]}, field, value, {cellCm:5}), true);
  for (const rotation of ['clockwise','counterclockwise']) {
    change('direction', rotation);
    for (const travel of ['up','down','up']) {
      change('stair_travel', travel);
      const current = space.stairs[0];
      assert.equal(current.direction, rotation);
      assert.equal(current.target_space_id, 'lower');
      const volume = physicalStairVolume(current);
      assert.equal(!!volume.descending, travel === 'down');
      assert.equal(volume.helix.sign, rotation === 'clockwise' ? 1 : -1);
      const levels = volume.faces.filter(f => f.cap && f.name.startsWith('tread-')).map(f => f.vertices[0][2]);
      assert.equal(levels.at(-1) < levels[0], travel === 'down');
      assert.equal(volume.faces.some(f => f.name === 'well-side'), travel === 'down');
      assert.equal(convertStairKind(current, 'straight').direction, travel === 'down' ? 'backward' : 'forward');
    }
  }
});

test('#1787 the spiral landing reaches the first step from the floor for either winding', () => {
  for (const direction of ['clockwise', 'counterclockwise']) for (const angle of [0, 37, 143, 270]) {
    const volume = physicalStairVolume(spiral({direction, angle, descending:true}));
    const {cx, cy, radius, sign, angle: start} = volume.helix;
    const point = delta => [cx + .65 * radius * Math.cos(start + sign * delta),
      cy + .65 * radius * Math.sin(start + sign * delta)];
    const cut = [volume.opening];
    const inOpening = ([x,y]) => !difference([[[x-1,y-1],[x+1,y-1],[x+1,y+1],[x-1,y+1]]],cut).length;
    assert.equal(inOpening(point(-.1)), false);
    assert.equal(inOpening(point(.1)), true);
    const first = volume.faces.find(face => face.name === 'tread-1' && face.cap);
    const level = first.vertices[0][2];
    assert.ok(level < 0);
    const post = volume.faces.find(face => face.name === 'centre-post' && face.cap);
    assert.ok(post.vertices.every(p => p[2] > 0));
    const entry = volume.faces.find(face => face.name === 'well-landing' && face.vertices.some(([x,y]) =>
      first.vertices.some(([tx,ty]) => Math.hypot(x-tx,y-ty) < 1e-6)));
    assert.ok(entry && entry.vertices.some(p => p[2] <= level));
  }
});

test('#1787 neither lining nor outer depth mask reaches the floor under a spiral landing', () => {
  const world = new Plan3dWorld({ createElement: () => ({ getContext() { return { canvas: this }; } }) }, 0);
  for (const direction of ['clockwise', 'counterclockwise']) for (const angle of [0, 37, 143, 270]) {
    const volume = physicalStairVolume(spiral({direction, angle, descending:true}));
    const {cx, cy, radius, sign, angle: start} = volume.helix;
    const lip = -volume.faces.find(f => f.name === 'well-landing').vertices[2][2];
    const input = [{id:'spiral',volume,color:'#666666',catalog:true}];
    const revision = world.light.reflections.revision;
    world.updateStairs(input,1,[],{color:'#eeeeee'},{color:'#666666'});
    assert.equal(world.light.reflections.revision,revision+1);
    world.updateStairs(input,1,[],{color:'#eeeeee'},{color:'#666666'});
    assert.equal(world.light.reflections.revision,revision+1);
    const lining = world.stairs.children.find(mesh => mesh.material.colorWrite);
    assert.ok(lining.material.polygonOffset && lining.material.polygonOffsetFactor >= .5);
    const hit = (delta, depth, outside) => {
      const a = start + sign * delta;
      const axis = new Vector3(Math.cos(a),0,Math.sin(a));
      const origin = new Vector3(cx,-depth,cy).addScaledVector(axis,radius*(outside ? 1.1 : .9));
      const ray = new Raycaster(origin,axis.multiplyScalar(outside ? -1 : 1),0,radius*.2);
      return ray.intersectObjects(world.stairs.children,false)[0]?.object.material.colorWrite;
    };
    for (const outside of [true,false]) {
      assert.equal(hit(-.73, lip/2, outside), undefined);
      assert.equal(hit(-.73, lip*2, outside), !outside);
      assert.equal(hit(.73, lip/2, outside), !outside);
    }
  }
  world.dispose();
});

test('#1787 a wall continues down the well without a seam, preserving corners and exposed base', () => {
  const bands = [{low:0,high:200,polygons:[[[[0,430],[1000,430],[1000,450],[0,450]]]]}];
  const outline = physicalStairVolume(straight({direction:'backward'})).footprint;
  const full = plan3dWallInk(bands);
  const joined = plan3dWallInk(bands, false, [outline]);
  assert.deepEqual(joined.cap, full.cap);
  assert.deepEqual(joined.vertical, full.vertical);
  assert.deepEqual(joined.base, [
    0,0,430,1000,0,430, 1000,0,430,1000,0,450,
    1000,0,450,620,0,450, 380,0,450,0,0,450, 0,0,450,0,0,430,
  ]);
  const move = dy => outline.map(([x,y]) => [x,y+dy]);
  assert.deepEqual(plan3dWallInk(bands, false, [move(0.0000002)]), joined);
  assert.deepEqual(plan3dWallInk(bands, false, [move(0.000008)]), joined,
    'camera-cut rounding must not restore the seam');
  assert.deepEqual(plan3dWallInk(bands, false, [move(-.5)]), joined,
    'the portion of the wall line inside the opening also loses its ink');
  assert.deepEqual(plan3dWallInk(bands, false, [move(1)]), full);
});

test('#1913 a partial corner contact removes only the wall spans inside the well', () => {
  const bands = [{low:0,high:200,polygons:[[
    [[-10,-10],[310,-10],[310,310],[-10,310]],
    [[0,0],[0,300],[300,300],[300,0]],
  ]]}];
  const full = plan3dWallInk(bands);
  const well = [[-1,-1],[83,-1],[123,119],[-1,119]];
  const corner = plan3dWallInk(bands,false,[well]);
  assert.deepEqual(corner.cap,full.cap);
  assert.deepEqual(corner.vertical,full.vertical);
  assert.deepEqual(corner.base.slice(0,24),full.base.slice(0,24),'exterior outline is untouched');
  assert.deepEqual(corner.base.slice(24).map(v=>+v.toFixed(8)),[
    0,0,119,0,0,300, 0,0,300,300,0,300, 300,0,300,300,0,0, 300,0,0,83.33333333,0,0,
  ]);
  const touchingVertex = [[0,135],[30,115],[50,155]];
  assert.deepEqual(plan3dWallInk(bands,false,[touchingVertex]),full,'tangency does not leave a notch');
  assert.deepEqual(plan3dWallInk(bands,false,[well.map(([x,y])=>[x+20,y+20])]),full,'freestanding cut keeps all wall ink');
});

test('#2032 local clipping drops distant contours without changing a stair rim intersection', () => {
  const box = (x, y, w, h) => [[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
  const outer = box(-50,-50,600,600);
  const voidAtRim = box(25,2,18,14).reverse();
  const farVoids = Array.from({length:50}, (_, i) => box(80 + i % 10 * 20, 200 + Math.floor(i / 10) * 20, 8, 8).reverse());
  const island = [box(800,800,400,400)];
  const shape = [[outer, voidAtRim, ...farVoids], island];
  const local = new Plan3dLocalPolygons(shape);
  const rim = [[[0,0],[30,-5],[50,22],[2,38]], box(10,8,7,8).reverse()];
  const candidates = local.near(ringBounds(rim[0]));
  assert.deepEqual(candidates, [[outer, voidAtRim]], 'only the connected shell and the nearby void reach the exact sweep');
  assert.deepEqual(intersection(candidates, [rim]), intersection(shape, [rim]));
  assert.deepEqual(local.near(ringBounds(box(27,4,8,6))), [[outer,voidAtRim]], 'a query inside a void keeps that enclosing boundary');
  assert.deepEqual(local.near(ringBounds(box(550,0,10,10))), [[outer]], 'touching bounds are conservative');
  assert.deepEqual(local.near(ringBounds(box(600,600,10,10))), []);
  assert.deepEqual(local.near(ringBounds(box(900,900,10,10))), [island]);
});

test('#1915 straight rim backing stays local, belongs to its surfaces, and never writes depth or picks', () => {
  const world = new Plan3dWorld({ createElement: () => ({ getContext() { return { canvas: this }; } }) }, 0);
  const rect = (x,y,w,h) => [[[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]]];
  const volume=physicalStairVolume(straight({direction:'backward'}));
  const flight={id:'flight',volume,color:'#666666'};
  const floor=rect(0,0,1000,1000);
  const walls=rect(0,0,1000,450);
  const rooms=[{id:'room',geometry:rect(500,445,500,555),color:'#334455',opacity:1}];
  const paper={color:'#fafafa',opacity:1};
  const masonry={color:'#282929',opacity:1};
  world.updateStairRimBacking([flight],floor,walls,paper,masonry,rooms);
  const [baseBacking,floorBacking,wallBacking]=world.stairRimBacking.children;
  assert.equal(world.stairRimBacking.children.length,3);
  assert.equal(baseBacking.material.color.getHexString(),'fafafa');
  assert.equal(floorBacking.material.color.getHexString(),'334455');
  assert.equal(wallBacking.material.color.getHexString(),'282929');
  const hit = (mesh,x,z) => new Raycaster(new Vector3(x,10,z),new Vector3(0,-1,0)).intersectObject(mesh).length>0;
  for(const mesh of [baseBacking,floorBacking,wallBacking]){
    assert.equal(mesh.material.depthWrite,false);
    assert.equal(mesh.userData.plan3dPick.occludes,false);
    assert.equal(hit(mesh,500,500),false,'the middle of the opening has no backing');
    assert.equal(hit(mesh,500,425),false,'the backing stays next to the rim');
  }
  assert.ok(hit(baseBacking,480,451) && hit(baseBacking,520,449));
  assert.ok(hit(floorBacking,520,451));
  assert.equal(hit(floorBacking,480,451),false,'unpainted floor keeps the paper backing');
  assert.equal(hit(floorBacking,520,449),false,'room pigment stops at the actual masonry');
  assert.ok(hit(wallBacking,500,449) && !hit(wallBacking,500,451));
  assert.equal(hit(wallBacking,500,550),false,'the free rim is not painted with the masonry colour');
  world.updateStairRimBacking([flight],floor,walls,paper,masonry,rooms);
  assert.equal(world.stairRimBacking.children[0],baseBacking,'unchanged frame reuses the backing');
  world.updateStairRimBacking([flight],floor,walls,paper,{...masonry,opacity:.4},rooms);
  assert.equal(world.stairRimBacking.children.length,2,'no opaque masonry paint under translucent walls');
  assert.ok(hit(world.stairRimBacking.children[0],520,449),'the translucent wall sits over paper');
  assert.equal(hit(world.stairRimBacking.children[1],520,449),false);
  world.updateStairRimBacking([],floor,walls,paper,masonry,rooms);
  assert.equal(world.stairRimBacking.children.length,0);
  world.dispose();
});

test('#1787 the floor, room and rotated image share one opening and recover after edits', () => {
  const world = new Plan3dWorld({ createElement: () => ({ getContext() { return { canvas: this }; } }) }, 0);
  world.groundShadow = () => {}; // No canvas rasterizer needed for ray tests.
  const floor = [[[[0,0],[1500,0],[1500,1500],[0,1500]]]];
  const settings = { cellCm: 5, display: {color:'#445555',opacity:1,wallFill:{c:'#ababab',a:1}},
    physical: {floor,walls:[],openings:[],openingSurfaces:[]}, paper:'#fafafa',
    rooms: [{id:'a',geometry:[[[[0,0],[795,0],[795,1500],[0,1500]]]],opacity:1,color:'#557788'},
      {id:'b',geometry:[[[[795,0],[1500,0],[1500,1500],[795,1500]]]],opacity:1,color:'#ab7531'}], visualScale:1,
    decorWidth:1500, decorHeight:1500, lights:[], panels:[], furniture:[] };
  const stair = straight({direction:'backward'});
  const show = s => {
    world.present({...settings, stairs:s ? [{id:s.id, volume:physicalStairVolume(s),color:'#666666'}] : []});
    world.scene.updateMatrixWorld(true);
  };
  const check = (x, y, solid) => {
    const ray = new Raycaster(new Vector3(x,500,y), new Vector3(0,-1,0));
    const image = world.planarInk(null, {x:0,y:0,w:1500,h:1500}, 31, 1, 1);
    assert.equal(ray.intersectObjects(world.rooms.children, false).length > 0, solid);
    for (const layer of [world.structure.children[0], image])
      assert.equal(ray.intersectObject(layer, false).length > 0, solid);
    image.geometry.dispose();
    image.material.dispose();
    if (!solid) {
      const step = ray.intersectObjects(world.stairs.children.filter(c => c.isMesh),false)[0];
      assert.equal(step.object.userData.plan3dPick.id, 'stair:straight');
      assert.ok(step.point.y < 0);
    }
  };
  const paints = () => world.stairs.children.filter(c => c.isMesh && c.userData.plan3dPick)
    .map(c => c.material.color.getHexString());
  show(stair);
  assert.deepEqual(paints(), ['557788','88949b','ababab']);
  settings.display.wallFill.c = '#123456';
  settings.rooms[0].color = '#284a68';
  show(stair);
  assert.deepEqual(paints(), ['284a68','88949b','123456']);
  settings.rooms[0].opacity = .5;
  show(stair);
  assert.equal(paints()[0], '91a2b1');
  check(500,500,false);
  check(700,500,true);
  for (const [x,y] of [[0,500],[500,0],[1000,500],[500,1000]]) {
    const origin = new Vector3(x,30,y);
    const ray = new Raycaster(origin, new Vector3(500,-250,500).sub(origin).normalize());
    const hit = ray.intersectObjects(world.stairs.children.filter(c => c.isMesh),false)[0];
    assert.equal(hit.object.material.colorWrite, false, 'no exposed steps outside the building');
  }
  Object.assign(stair, {x:.9,y:.8,length:.39,width:.16,angle:36});
  show(stair); check(500,500,true); check(900,800,false);
  assert.deepEqual(paints(), ['ab7531','88949b','123456']);
  stair.direction = 'forward';
  show(stair); check(900,800,true);
  stair.direction = 'backward';
  show(stair); check(900,800,false);
  show(null); check(900,800,true);
  world.dispose();
});

test('#1653 the shared WebGL mesh leaves real clearance under straight stairs', () => {
  const stair = straight({ length: 1.2, height_cm: 250 });
  const symbol = cachedStairRenderGeometry(stair);
  const solid = physicalStairVolume(stair);
  assert.deepEqual(physicalStairVolume({ ...stair, undercut: false }), solid);
  stair.undercut = true;
  const open = physicalStairVolume(stair);
  assert.notEqual(open, solid, 'the physical cache sees an in-place style change');
  assert.equal(physicalStairVolume(stair), open);
  assert.equal(cachedStairRenderGeometry(stair), symbol);
  assert.deepEqual(open.footprint, solid.footprint);
  assert.equal(open.height, solid.height);
  assert.deepEqual(open.faces.filter(face => face.cap), solid.faces.filter(face => face.cap));
  assert.equal(open.faces.some(({ vertices }) => vertices.every(point => point[2] === 0)), false,
    'there is no face coincident with the floor at the first stair');
  const underside = open.faces.filter(({ name }) => /^underside-\d/.test(name));
  assert.ok(underside.length >= 2);
  assert.ok(underside.every(({ vertices }, index) => vertices[0][2] > 0
    && vertices.every(point => point[2] === vertices[0][2])
    && (index === 0 || vertices[0][2] > underside[index - 1].vertices[0][2])));
  const lastBottom = underside.at(-1).vertices[0][2];
  const lastTread = open.faces.find(({ name }) => name === `tread-${open.steps}`).vertices;
  const x = (lastTread[0][0] + lastTread[1][0]) / 2;
  const outsideY = lastTread[0][1] - 100;
  const material = new MeshBasicMaterial({ side: DoubleSide });
  const mesh = volume => new Mesh(planFaceMesh(volume.faces.map(face => [face.vertices])), material);
  const openMesh = mesh(open), solidMesh = mesh(solid);
  const below = new Raycaster(new Vector3(x, lastBottom / 2, outsideY), new Vector3(0, 0, 1));
  assert.ok(below.intersectObject(solidMesh).length > 0, 'the original solid would block this light or sightline');
  assert.equal(below.intersectObject(openMesh).length, 0, 'the cutout lets light and sightlines pass below the last tread');
  const y = (lastTread[0][1] + lastTread[2][1]) / 2;
  const above = new Raycaster(new Vector3(x, open.height + 30, y), new Vector3(0, -1, 0));
  assert.ok(above.intersectObject(openMesh).length >= 2, 'the upper tread and its underside both still exist');
  assert.ok(!physicalStairVolume({ ...stair, direction: 'backward' }).faces.some(f => f.name.startsWith('underside')));
  const curved = convertStairKind(stair, 'spiral');
  assert.equal('undercut' in curved, false);
  assert.equal(physicalStairVolume(curved).kind, 'spiral');
});

test('#688 all stair linework shares one physical 3.6 cm contract', () => {
  assert.equal(STAIR_STROKE_CM, 3.6);
  assert.ok(Math.abs(stairStrokeUnits() - 15) < 1e-12,
    '3.6 cm uses 15 units on the canonical plane');
  assert.equal(stairStrokePrintMm(50), 0.72);
  assert.equal(stairStrokePrintMm(100), 0.36);

  const vars = stairStyleVars(
    straight(), { color: '#112233', opacity: 0.6 },
  );
  assert.match(vars, /--hp-stair-stroke:15(?:\.0+\d+)?(?:;|$)/);
  assert.match(vars, /--hp-stair-line:#112233/);
  assert.equal(Object.hasOwn(straight(), 'width_cm'), false,
    'the fixed physical weight never becomes persisted stair data');
});

test('#688 base stair CSS uses the physical variable while UI accents remain screen-space', () => {
  const styles = readFileSync(new URL('../src/styles/plan.styles.ts', import.meta.url), 'utf8');
  const block = styles.slice(styles.indexOf('.hp-stair-outline'), styles.indexOf('.alignmsg'));
  assert.match(block, /stroke-width: var\(--hp-stair-stroke, 3\)/);
  assert.doesNotMatch(block, /calc\((?:2|2\.5)px \/ var\(--hp-plan-screen-scale/);
  assert.doesNotMatch(block, /\.hp-stair-arrow\s*\{\s*stroke-width/,
    'the arrow has no independent line weight');
  assert.match(block, /\.hp-stair\.selected \.hp-stair-outline[\s\S]*vector-effect: non-scaling-stroke/,
    'selection remains a separate screen-space affordance');
});

test('#663 validates the discriminated stair model and preserves future fields', () => {
  assert.equal(isStair({ ...straight(), future: { keep: true } }), true);
  assert.equal(isStair({ ...straight(), direction: 'clockwise' }), false);
  assert.equal(isStair({ ...straight(), width: 0 }), false);
  assert.equal(isStair({ ...spiral(), direction: 'backward' }), false);
  assert.equal(isStair({ ...spiral(), radius: Number.NaN }), false);
  assert.equal(isStair({ ...spiral(), radius: 5_000_001 }), false);
  assert.equal(isStair({ ...straight(), angle: 361 }), false);
});

test('#663 default physical sizes and type conversion are predictable', () => {
  const first = defaultStair('straight', 500, 400, 'a', {
    color: '#123456', opacity: 0.75, fillColor: '#abcdef', fillOpacity: 0.2,
  });
  assert.equal(first.kind, 'straight');
  assert.deepEqual(stairPhysicalSizeCm(first).map(Math.round), [240, 100]);
  first.target_space_id = 'upper';
  const round = convertStairKind(first, 'spiral');
  assert.equal(round.kind, 'spiral');
  assert.equal(Math.round(stairPhysicalSizeCm(round)[0]), 120);
  const restored = convertStairKind(round, 'straight');
  assert.equal(restored.kind, 'straight');
  assert.deepEqual(stairPhysicalSizeCm(restored).map(Math.round), [240, 240]);
  assert.equal(restored.target_space_id, 'upper');
  assert.deepEqual(
    { color: restored.color, opacity: restored.opacity,
      fill_color: restored.fill_color, fill_opacity: restored.fill_opacity },
    { color: '#123456', opacity: 0.75, fill_color: '#abcdef', fill_opacity: 0.2 },
    'kind conversion preserves the independent visual style',
  );
});

test('#683 legacy stairs resolve style without mutation and new fields stay optional', () => {
  const legacy = straight();
  const before = structuredClone(legacy);
  assert.deepEqual(stairVisualStyle(legacy, { color: '#112233', opacity: 0.6 }), {
    color: '#112233', opacity: 0.6, fillColor: '#112233', fillOpacity: 0,
  });
  assert.deepEqual(legacy, before, 'render fallback never materializes fields');
  assert.deepEqual(stairVisualStyle({
    ...legacy, color: 'red', opacity: 3, fill_color: '#aabbcc', fill_opacity: -1,
  }, { color: '#112233', opacity: 0.6 }), {
    color: '#112233', opacity: 1, fillColor: '#aabbcc', fillOpacity: 0,
  });
  assert.equal(isStair({ ...legacy, color: '#abcdef', opacity: 0.4 }), true);
  assert.deepEqual(stairVisualFields({
    color: '#123456', opacity: 0.7, fillColor: '#abcdef', fillOpacity: 0.25,
  }), {
    color: '#123456', opacity: 0.7, fill_color: '#abcdef', fill_opacity: 0.25,
  }, 'an explicit Save can materialize the complete visual quartet');
});

test('#683 active target cursor is pointer-only', () => {
  const styles = readFileSync(new URL('../src/styles/plan.styles.ts', import.meta.url), 'utf8');
  assert.match(styles, /\.hp-stair\.navigable \{ cursor: pointer; \}/,
    'only the active-link class advertises navigation');
  assert.doesNotMatch(styles, /\.hp-stair(?:\.input-enabled)? \{ cursor: pointer; \}/,
    'ordinary and broken stairs stay visually inert');
});

test('#683 interval count minimizes distance from 30 cm and resolves ties upward', () => {
  assert.equal(stairIntervalCount(288), 10);
  assert.equal(stairIntervalCount(40), 2, '20 cm and 40 cm are tied; more intervals win');
  assert.equal(stairIntervalCount(0), 1);
});

test('#683 straight stair divides the trapezoid into equal near-30 cm intervals', () => {
  const flight = straight({ x: 2.5, y: 2.5, length: 1.2, width: .5 });
  const geometry = stairRenderGeometry(flight, 200);
  assert.equal(geometry.treads.length, 9);
  assert.equal(geometry.trapezoid.length, 3, 'the shared 100% base is not drawn twice');
  for (let index = 1; index < geometry.treads.length; index++) {
    assert.equal(geometry.treads[index].a[0] - geometry.treads[index - 1].a[0], 24);
  }
  assert.equal(geometry.treads[0].a[0], 404);
  assert.equal(geometry.treads.at(-1).a[0], 596);
  assert.deepEqual(
    geometry.treads.map((line) => line.b[1] - line.a[1]),
    [82, 84, 86, 88, 90, 92, 94, 96, 98],
    'treads stop at the sloped trapezoid sides',
  );
  const zoomed = stairRenderGeometry(flight, 100);
  assert.equal(zoomed.treads.length, geometry.treads.length,
    'zoom changes only pixels, never the physical tread count');
  assert.equal(zoomed.treads[1].a[0] - zoomed.treads[0].a[0], 12,
    'the same equal interval scales with the symbol, not with viewport zoom');

  const backward = stairRenderGeometry({ ...flight, direction: 'backward' }, 200);
  assert.equal(backward.treads.length, geometry.treads.length);
  for (let index = 1; index < backward.treads.length; index++) {
    assert.equal(backward.treads[index].a[0] - backward.treads[index - 1].a[0], 24);
  }
  assert.deepEqual(
    backward.treads.map((line) => line.b[1] - line.a[1]),
    [98, 96, 94, 92, 90, 88, 86, 84, 82],
    'Down flips only the trapezoid taper',
  );
  assert.equal(backward.arrowPath, geometry.arrowPath,
    'direction never flips the canonical arrow');
});

test('#683 spiral stair divides the full turn into equal near-30 cm sectors', () => {
  const geometry = stairRenderGeometry(spiral({ angle: 30, radius: .5 }));
  assert.equal(geometry.treads.length, 17);
  assert.deepEqual(geometry.trapezoid, []);
  const center = geometry.center;
  const angles = geometry.treads.map((line) => Math.atan2(
    line.b[1] - center[1], line.b[0] - center[0],
  ));
  const unwrapped = angles.reduce((result, angle) => {
    let value = angle;
    while (result.length && value <= result.at(-1)) value += Math.PI * 2;
    result.push(value);
    return result;
  }, []);
  const expected = Math.PI * 2 / 17;
  for (let index = 1; index < unwrapped.length; index++) {
    assert.ok(Math.abs((unwrapped[index] - unwrapped[index - 1]) - expected) < 1e-10);
  }
  const reverse = stairRenderGeometry(spiral({ direction: 'counterclockwise', radius: .5 }));
  assert.ok(reverse.treads[1].b[1] < reverse.treads[0].b[1]);
});

test('#663 cached render geometry survives live repaints and invalidates only on geometry', () => {
  const item = straight();
  const first = cachedStairRenderGeometry(item);
  const second = cachedStairRenderGeometry(item);
  assert.equal(second, first, 'unchanged stair reuses the dense render geometry');
  item.color = '#123456';
  item.opacity = 0.4;
  item.fill_color = '#abcdef';
  item.fill_opacity = 0.25;
  assert.equal(cachedStairRenderGeometry(item), first,
    'visual-only edits do not invalidate the geometry cache');
  item.angle = 45;
  const changed = cachedStairRenderGeometry(item);
  assert.notEqual(changed, first, 'in-place edits cannot leave a stale cache entry');
});

test('#740 AC1 all treads of a stair are one path with the separate lines\' numbers', () => {
  const joined = (treads) => treads
    .map((line) => `M ${line.a[0]} ${line.a[1]} L ${line.b[0]} ${line.b[1]}`).join(' ');
  const cases = [
    ['straight forward', straight({ angle: 17, length: 1.2 })],
    ['straight backward', straight({ direction: 'backward', angle: -33, length: 1.2 })],
    ['spiral clockwise', spiral({ angle: 30, radius: .5 })],
    ['spiral counterclockwise', spiral({ direction: 'counterclockwise', radius: .5 })],
  ];
  for (const [label, stair] of cases) {
    const geometry = stairRenderGeometry(stair);
    assert.ok(geometry.treads.length > 1, `${label}: the fixture has treads`);
    assert.equal(stairTreadPath(geometry.treads), joined(geometry.treads), label);
    const markup = cachedStairMarkup(geometry);
    assert.equal(markup.treads, joined(geometry.treads), `${label}: treads in geometry order`);
    assert.equal(markup.treads.match(/M /g).length, geometry.treads.length,
      `${label}: one subpath per tread`);
    assert.equal(markup.treads.match(/L /g).length, geometry.treads.length, label);
    assert.equal(markup.outline, geometry.outline.map((point) => point.join(',')).join(' '),
      `${label}: the outline points are the polygon's former string`);
  }
  const short = stairRenderGeometry(straight({ length: 35 / 240 }));
  assert.equal(short.treads.length, 0, 'a straight stair shorter than 40 cm has one interval');
  assert.equal(stairTreadPath(short.treads), '');
  assert.equal(cachedStairMarkup(short).treads, '', 'no treads, no path data');
});

test('#740 AC1 tread and outline strings are built once per geometry object', () => {
  const item = straight();
  const geometry = cachedStairRenderGeometry(item);
  const first = cachedStairMarkup(geometry);
  assert.equal(cachedStairMarkup(geometry), first, 'the same geometry reuses the built strings');
  assert.equal(cachedStairMarkup(cachedStairRenderGeometry(item)), first,
    'a repaint of an unchanged stair reuses them through the geometry cache');
  item.angle = 45;
  const moved = cachedStairMarkup(cachedStairRenderGeometry(item));
  assert.notEqual(moved, first, 'a geometry change builds new strings');
  assert.notEqual(moved.treads, first.treads);
  const copy = stairRenderGeometry(item);
  assert.notEqual(cachedStairMarkup(copy), moved, 'the cache key is the geometry object');
  assert.deepEqual(cachedStairMarkup(copy), moved, 'equal geometry yields equal strings');
});

test('#663 stair magnet covers rectangle/rectangle, rectangle/circle and circle/circle footprints', () => {
  const rect = straight({ id: 'rect', x: 0.5, y: 0.5, length: 0.2, width: 0.1 });
  const circle = spiral({ id: 'circle', x: 0.5, y: 0.5, radius: 0.08 });
  const movingRect = straight({ id: 'moving-rect', length: 0.2, width: 0.1 });
  const movingCircle = spiral({ id: 'moving-circle', radius: 0.08 });

  assert.deepEqual(snapStairToStairs(movingRect, [704, 500], [rect], 10), [700, 500]);
  assert.deepEqual(snapStairToStairs(movingCircle, [686, 500], [rect], 10), [680, 500]);
  assert.deepEqual(snapStairToStairs(movingRect, [686, 500], [circle], 10), [680, 500]);
  assert.deepEqual(snapStairToStairs(movingCircle, [664, 500], [circle], 10), [660, 500]);
  assert.deepEqual(snapStairToStairs(movingCircle, [700, 500], [circle], 10), [700, 500]);
  assert.deepEqual(circle, spiral({ id: 'circle', x: 0.5, y: 0.5, radius: 0.08 }));
});

test('#663 area removes only stair overlap and never becomes negative', () => {
  const floor = [[0, 0], [1000, 0], [1000, 1000], [0, 1000]];
  assert.equal(floorAreaMinusStairs(floor, [straight()]), 976_000);
  assert.equal(floorAreaMinusStairs(floor, [straight({ x: 0.95, length: 0.2, width: 0.2 })]), 970_000);
  const circular = floorAreaMinusStairs(floor, [spiral()]);
  assert.ok(Math.abs(circular - (1_000_000 - Math.PI * 10_000)) < 60,
    '64-segment circle remains physically accurate');
  const source = [[[[0, 0], [100, 0], [100, 100], [0, 100], [0, 0]]]];
  assert.equal(geometryAreaMinusStairs(source, [straight({ length: 2, width: 2 })]), 0);
});

test('#663 dense stair subtraction yields between bounded polygon batches', () => {
  const source = [[[[0, 0], [1000, 0], [1000, 1000], [0, 1000], [0, 0]]]];
  const stairs = Array.from({ length: 5 }, (_, index) => straight({
    id: `stair-${index}`, x: 0.15 + index * 0.16, length: 0.1, width: 0.1,
  }));
  const steps = geometryMinusStairsSteps(source, stairs, 1000, 2);
  assert.equal(steps.next().done, false);
  assert.equal(steps.next().done, false);
  assert.equal(steps.next().done, false);
  const finished = steps.next();
  assert.equal(finished.done, true);
  assert.equal(geometryAreaMinusStairs(finished.value, []), 950_000);

  const denseSteps = geometryMinusStairsSteps(source, Array.from({ length: 49 }, (_, index) => (
    straight({ id: `dense-${index}` })
  )));
  let slices = 0;
  let denseStep = denseSteps.next();
  while (!denseStep.done) {
    slices += 1;
    denseStep = denseSteps.next();
  }
  assert.equal(slices, 3, 'the default keeps a 49-stair calculation out of one main-thread task');
});

test('#663 target states distinguish active, missing, self, deleted and fixed', () => {
  const spaces = new Set(['ground', 'upper']);
  assert.equal(stairTargetState(straight(), 'ground', spaces, false), 'active');
  assert.equal(stairTargetState(straight({ target_space_id: null }), 'ground', spaces, false), 'missing');
  assert.equal(stairTargetState(straight({ target_space_id: 'ground' }), 'ground', spaces, false), 'self');
  assert.equal(stairTargetState(straight({ target_space_id: 'gone' }), 'ground', spaces, false), 'deleted');
  assert.equal(stairTargetState(straight(), 'ground', spaces, true), 'fixed');
});

test('#663 Optimize preserves continuous authored stair transforms exactly', () => {
  const authored = straight({
    x: 0.123456789, y: -0.287654321, angle: 17.123456789,
    length: 0.234567891, width: 0.087654319,
  });
  const config = {
    model_version: 10,
    spaces: [{
      id: 'ground', title: 'Ground', cell_cm: 5, view_box: [0, 0, 1, 1],
      rooms: [], wall_segments: [], stairs: [authored],
    }, {
      id: 'upper', title: 'Upper', cell_cm: 5, view_box: [0, 0, 1, 1],
      rooms: [], wall_segments: [],
    }],
    markers: [], settings: {},
  };
  const result = optimizePlans(config, {});
  assert.deepEqual(result.config.spaces[0].stairs[0], authored);
});

test('#663 legacy-no-stairs-config never materializes an empty stair collection', () => {
  const legacy = {
    model_version: 10,
    spaces: [{
      id: 'legacy', title: 'Legacy', cell_cm: 5, view_box: [0, 0, 1, 1],
      rooms: [], wall_segments: [],
    }],
    markers: [], settings: {},
  };
  const before = structuredClone(legacy);
  const result = optimizePlans(legacy, {});
  assert.equal(Object.hasOwn(result.config.spaces[0], 'stairs'), false);
  assert.deepEqual(legacy, before, 'Optimize remains immutable for the caller');
});

// #669 AC2: the bounds filter must not change the subtraction it shortens.
const unfilteredArea = (source, stairs) => {
  const footprints = stairs.map((stair) => stairFootprintGeometry(stair));
  return Math.max(0, geometryArea(footprints.length ? difference(source, ...footprints) : source));
};

test('#669 AC2 stair area with the bounds filter equals the unfiltered subtraction', () => {
  const room = [[[[200, 200], [600, 200], [600, 600], [200, 600], [200, 200]]]];
  const stairs = [
    straight({ id: 'inside', x: 0.3, y: 0.3, length: 0.1, width: 0.05 }),
    straight({ id: 'rotated', x: 0.45, y: 0.45, angle: 45, length: 0.12, width: 0.04 }),
    straight({ id: 'edge', x: 0.6, y: 0.4, angle: 90, length: 0.1, width: 0.05 }),
    straight({ id: 'corner', x: 0.2, y: 0.2, angle: 135, length: 0.08, width: 0.05 }),
    spiral({ id: 'spiral-inside', x: 0.5, y: 0.3, radius: 0.04 }),
    spiral({ id: 'spiral-edge', x: 0.4, y: 0.6, radius: 0.05 }),
    straight({ id: 'overlap-a', x: 0.35, y: 0.5, length: 0.1, width: 0.06 }),
    straight({ id: 'overlap-b', x: 0.36, y: 0.52, angle: 90, length: 0.1, width: 0.06 }),
    straight({ id: 'far-a', x: 0.9, y: 0.9, length: 0.1, width: 0.05 }),
    spiral({ id: 'far-b', x: 0.05, y: 0.9, radius: 0.03 }),
  ];
  const expected = unfilteredArea(room, stairs);
  const actual = geometryAreaMinusStairs(room, stairs);
  assert.ok(Math.abs(actual - expected) <= expected * 1e-9, `${actual} vs ${expected}`);
  assert.ok(actual < 160_000, 'the touching stairs are subtracted');
});

test('#669 AC2 stairs whose bounds miss the room never reach polyclip', () => {
  const room = [[[[200, 200], [600, 200], [600, 600], [200, 600], [200, 200]]]];
  const stairs = [
    straight({ id: 'inside', x: 0.3, y: 0.3, length: 0.1, width: 0.05 }),
    spiral({ id: 'edge', x: 0.4, y: 0.6, radius: 0.05 }),
    straight({ id: 'far-a', x: 0.9, y: 0.9, length: 0.1, width: 0.05 }),
    spiral({ id: 'far-b', x: 0.05, y: 0.9, radius: 0.03 }),
  ];
  const touching = stairFootprintsTouching(room, stairs);
  assert.equal(touching.length, 2, 'only the inside and the edge stair are passed on');
  assert.deepEqual(stairFootprintsTouching([], stairs), [], 'an empty subject touches nothing');
});

test('#669 AC2 a maximum stair collection keeps the room area and passes a bounded subset', () => {
  const stairs = Array.from({ length: 250 }, (_, index) => {
    const common = { id: `grid-${index}`, x: 0.025 + (index % 25) * 0.039, y: 0.03 + Math.floor(index / 25) * 0.1,
      angle: (index % 8) * 45 };
    return index % 2 ? spiral({ ...common, radius: 0.05 }) : straight({ ...common, length: 0.12, width: 0.045 });
  });
  const room = [[[[100, 100], [300, 100], [300, 300], [100, 300], [100, 100]]]];
  const touching = stairFootprintsTouching(room, stairs);
  assert.ok(touching.length > 0 && touching.length < 50, `${touching.length} of 250 touch the room bounds`);
  const expected = unfilteredArea(room, stairs);
  const actual = geometryAreaMinusStairs(room, stairs);
  assert.ok(Math.abs(actual - expected) <= Math.max(expected, 1) * 1e-9, `${actual} vs ${expected}`);
});

// #693: в View над лестницей был курсор `move` — редакторское правило для
// `.hp-stair-hit` задевало и слой View, который ставит `input-enabled` только
// ради попадания. Браузерное доказательство — demo/smoke_stairs.mjs; здесь
// каскад закреплён без Chromium.
test('#693 курсор move над телом лестницы — только в редакторе плана', async () => {
  const { planStyles } = await import('../test-build/styles.js');
  const css = planStyles.cssText.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map(([, selectors, body]) => [selectors.trim().split(/\s*,\s*/), body]);
  const cursorOf = (body) => /(?:^|;)\s*cursor\s*:\s*([^;]+)/.exec(body)?.[1].trim() ?? null;
  // Селектор вида «<составной селектор группы> .hp-stair-hit»; иная форма —
  // повод расширить тест, а не молча её пропустить.
  const matchesGroup = (compound, classes) => {
    const parts = compound.match(/:not\(\.[\w-]+\)|\.[\w-]+|[^.:]+|:[\w-]+/g) ?? [];
    return parts.every((part) => {
      if (part.startsWith(':not(.')) return !classes.includes(part.slice(6, -1));
      if (part.startsWith('.')) return classes.includes(part.slice(1));
      throw new Error(`#693: неразобранная часть селектора «${part}» в «${compound}»`);
    });
  };
  const hitCursor = (classes) => rules
    .flatMap(([selectors, body]) => selectors
      .filter((selector) => /\s\.hp-stair-hit$/.test(selector) && cursorOf(body))
      .map((selector) => [selector.replace(/\s+\.hp-stair-hit$/, '').trim(), cursorOf(body)]))
    .filter(([compound]) => {
      assert.ok(!/\s/.test(compound), `#693: предок с потомком в «${compound}» — расширить тест`);
      return matchesGroup(compound, classes);
    })
    .map(([, cursor]) => cursor);
  assert.deepEqual(hitCursor(['hp-stair', 'input-enabled']), ['move'], 'редактор плана тащит лестницу за тело');
  assert.deepEqual(hitCursor(['hp-stair', 'hp-stair-view', 'navigable', 'input-enabled']), [],
    'в View у области попадания своего курсора нет — виден pointer ссылки');
  assert.deepEqual(hitCursor(['hp-stair', 'hp-stair-view', 'input-enabled']), [],
    'лестница без цели в View — курсор сцены, не move');
  assert.ok(rules.some(([selectors, body]) => selectors.includes('.hp-stair.navigable') && cursorOf(body) === 'pointer'),
    'ссылка несёт pointer на группе');
  const view = readFileSync(new URL('../src/stairs-view.ts', import.meta.url), 'utf8');
  assert.match(view, /classes:\s*'hp-stair-view '/, 'слой View помечает свои лестницы');
});

// #694: a View-layer host whose `_model` getter counts its reads, as the card's
// getter fingerprints the whole config on each one.
const FLOORS = [
  { id: 'ground', title: 'Ground floor' },
  { id: 'upper', title: 'Upper floor' },
  { id: 'attic', title: 'Attic' },
];
const stairViewHost = (stairs, { mode = 'view', fixedFloor = false } = {}) => ({
  reads: 0,
  tips: [],
  get _model() { this.reads += 1; return FLOORS; },
  _mode: mode,
  _curSpaceCfg: { stairs },
  _space: 'ground',
  _hasFixedFloor: fixedFloor,
  _suppressClick: false,
  _cellCm: 5,
  _gridPitch: 1,
  _decorStyle: { color: '#607d8b', opacity: 1 },
  _tabClick() {},
  _t: (key, vars) => (vars ? `${key}:${vars.title}` : key),
  _showTip(event, title, meta) { this.tips.push([title, meta]); },
  _clearPointerHover() {},
});
/** The value bound right after `attribute=` in a lit template. */
const boundValue = (template, attribute) => {
  const index = template.strings.findIndex((part) => part.trimEnd().endsWith(`${attribute}=`));
  assert.ok(index >= 0, `the stair template binds ${attribute}`);
  return template.values[index];
};

test('#694 AC2 the View stair layer reads the card model once per render at any stair count', () => {
  const targets = ['upper', 'attic', 'ground', null, 'gone'];
  const titles = { upper: 'Upper floor', attic: 'Attic' };
  for (const count of [0, 1, 2, 7, 40]) {
    const stairs = Array.from({ length: count }, (_, index) => straight({
      id: `stair-${index}`, x: 0.1 + index * 0.02, target_space_id: targets[index % targets.length],
    }));
    const host = stairViewHost(stairs);
    const layer = new StairViewRuntime(host).renderLayer();
    assert.equal(host.reads, 1, `${count} stairs: one read of _model per render`);
    const items = layer.values[0];
    assert.equal(items.length, count);
    for (const item of items) boundValue(item, '@pointerenter')({});
    assert.deepEqual(host.tips, stairs.flatMap((stair) => (
      titles[stair.target_space_id] ? [[`stairs.tooltip_navigate:${titles[stair.target_space_id]}`, '']] : []
    )), `${count} stairs: each link still names its target floor, the rest name none`);
    assert.deepEqual(items.map((item) => boundValue(item, 'data-target-state')),
      stairs.map((stair) => ({ upper: 'active', attic: 'active', ground: 'self', gone: 'deleted' })[
        stair.target_space_id] ?? 'missing'));
  }
  for (const options of [{ fixedFloor: true }, { mode: 'plan' }]) {
    const host = stairViewHost([straight({ id: 'a' }), straight({ id: 'b', target_space_id: 'attic' })], options);
    const layer = new StairViewRuntime(host).renderLayer();
    for (const item of layer.values[0]) boundValue(item, '@pointerenter')({});
    assert.equal(host.reads, 1, `${JSON.stringify(options)}: one read`);
    assert.deepEqual(host.tips, [], `${JSON.stringify(options)}: no stair is a link, none announces a floor`);
  }
});

test('#1714 handrails follow the climb without changing the stair volume', () => {
  for (const make of [straight, spiral]) {
    const original = physicalStairVolume(make());
    const left = physicalStairVolume(make({ railing: 'left' }));
    const right = physicalStairVolume(make({ railing: 'right' }));
    const both = physicalStairVolume(make({ railing: 'both' }));
    assert.deepEqual(stairRail(original, .4), [[], []]);
    const [leftPosts, leftRail] = stairRail(left, .4);
    const [rightPosts, rightRail] = stairRail(right, .4);
    assert.ok(leftPosts.length && rightPosts.length && leftRail.length && rightRail.length);
    assert.notDeepEqual(leftRail, rightRail);
    assert.deepEqual(stairRail(both, .4), [[...leftPosts, ...rightPosts], [...leftRail, ...rightRail]]);
    for (const volume of [left, right, both]) {
      assert.deepEqual(volume.faces, original.faces);
      assert.equal(volume.height, original.height);
      assert.deepEqual(volume.footprint, original.footprint);
    }
  }
  const clockwise = physicalStairVolume(spiral({ railing: 'left' }));
  const counterclockwise = physicalStairVolume(spiral({ railing: 'right', direction: 'counterclockwise' }));
  const start = ([x, y]) => Math.hypot(x - 500, y - 500);
  assert.ok(Math.abs(start(stairRail(clockwise, .4)[1][0][0]) - start(stairRail(counterclockwise, .4)[1][0][0])) < 1e-8);
});

test('#1839 a 300 cm cut keeps the 360 cm flight and exposes ten of twelve treads', async () => {
  const { stairCut } = await import('../test-build/stairs.js');
  const { physicalStairVolume, visibleStairFaces, visibleStairTreadEdges } = await import('../test-build/stairs-volume.js');
  const { planLengthFromCm, renderLengthToCm } = await import('../test-build/physical-coordinates.js');
  const { convertStairKind } = await import('../test-build/stairs-editor-model.js');
  const shape = { id:'s', kind:'straight', direction:'backward', x:0, y:0, angle:90,
    length:planLengthFromCm(360), width:planLengthFromCm(130), height_cm:210, opening_cm:300 };
  const physical = physicalStairVolume(shape);
  assert.equal(physical.steps, 12);
  assert.equal(physical.faces.filter(f => f.cap).length, 12);
  assert.equal(visibleStairTreadEdges(physical).length, 10);
  assert.equal(visibleStairFaces(physical).filter(f => f.cap).length, 10);
  assert.ok(Math.abs(renderLengthToCm(Math.hypot(
    physical.opening[1][0]-physical.opening[0][0],physical.opening[1][1]-physical.opening[0][1]))-300)<1e-8);
  assert.ok(Math.abs(renderLengthToCm(physical.height)-210)<1e-8);
  assert.equal(stairCut({...shape,opening_cm:1}).length,30);
  assert.equal(stairCut({...shape,opening_cm:999}).ratio,1);
  assert.equal(stairCut({...shape,opening_cm:undefined}).ratio,1);
  assert.equal(physicalStairVolume({...shape,opening_cm:undefined}).opening,undefined);
  assert.equal(stairCut({...shape,direction:'forward'}).ratio,1);
  assert.equal(convertStairKind(convertStairKind(shape,'spiral'),'straight').opening_cm,300);
  shape.opening_cm=150;
  assert.notStrictEqual(physicalStairVolume(shape),physical,'a same-object write invalidates the opening cache');
});

test('#1839 short and long cuts clip all rails across both sides and rotated flights', async () => {
  const { physicalStairVolume } = await import('../test-build/stairs-volume.js');
  const { planLengthFromCm, renderLengthFromCm, renderLengthToCm } = await import('../test-build/physical-coordinates.js');
  const { stairRail } = await import('../test-build/stair-rail.js');
  for (const cut of [60,300]) for (const angle of [0,90,183,270]) {
    const shape = { id:'s', kind:'straight', direction:'backward', railing:'both', x:.42, y:.55, angle,
      length:planLengthFromCm(360), width:planLengthFromCm(130), height_cm:210, opening_cm:cut };
    const volume=physicalStairVolume(shape), [p,q]=volume.opening, dir=[q[0]-p[0],q[1]-p[1]];
    const parts=stairRail(volume,renderLengthFromCm(1)).flat(2);
    assert.ok(parts.some(v=>v[2]>0));
    for (const v of parts) {
      const length=((v[0]-p[0])*dir[0]+(v[1]-p[1])*dir[1])/Math.hypot(...dir);
      assert.ok(renderLengthToCm(length)<=cut+1e-8);
    }
  }
});

test('#1839 the section across the void meets the lip and last exposed tread from the inside', async () => {
  const { physicalStairVolume, visibleStairFaces } = await import('../test-build/stairs-volume.js');
  const { planLengthFromCm, renderLengthFromCm } = await import('../test-build/physical-coordinates.js');
  const { planFaceMesh } = await import('../test-build/plan-3d-mesh.js');
  const { Mesh, MeshBasicMaterial, Raycaster, Vector3 } = await import('three');
  const ideal=renderLengthFromCm;
  for (const cut of [60,183.3,300]) {
    const shape = { id:'s', kind:'straight', direction:'backward', railing:'both', x:0, y:0, angle:0,
      length:planLengthFromCm(360), width:planLengthFromCm(130), height_cm:210, opening_cm:cut };
    const volume=physicalStairVolume(shape), visible=visibleStairFaces(volume);
    const section=visible.find(face=>face.name==='well-section');
    const lip=visible.find(face=>face.name==='well-landing');
    const treads=visible.filter(face=>face.cap);
    assert.ok(section && lip);
    assert.equal(section.vertices[0][2],lip.vertices[2][2]);
    assert.equal(section.vertices[2][2],treads[treads.length-1].vertices[0][2]);
    assert.ok(!volume.faces.includes(section),'visual section is not a real wall for physical light');
    const mesh=new Mesh(planFaceMesh([ [lip.vertices], [section.vertices] ]),new MeshBasicMaterial());
    // Rays from the viewer side cannot escape through a partly covered
    // flight, including the middle of the opening below the thin lip.
    const x=ideal(cut-180);
    for (const height of [lip.vertices[2][2]/2,(section.vertices[0][2]+section.vertices[2][2])/2]) {
      const rays=new Raycaster(new Vector3(x-ideal(20),height,0),new Vector3(1,0,0));
      const [hit]=rays.intersectObject(mesh);
      assert.ok(hit && Math.abs(hit.point.x-x)<1e-4);
    }
    mesh.geometry.dispose(); mesh.material.dispose();
  }
});
