import { RENDER_UNITS_PER_CM, renderLengthToCm } from '../test-build/physical-coordinates.js';
import { floorCacheKeys } from '../test-build/floor-cache-key.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeSunRays, rayRimEdges } from '../test-build/sun.js';
import { maskProvenWindowPassages, opticalOpeningPosition } from '../test-build/opening-optics.js';
import { openingTransmissionIntervals } from '../test-build/opening-features.js';
import { pointInPolygon } from '../test-build/logic.js';
import { wallKey } from '../test-build/wall-thickness.js';
import { buildLightBarrierScene, resolveLightBarrierRevision } from '../test-build/glow-scene.js';
import { visibilityPolygon } from '../test-build/light-visibility.js';
import { buildIsoOpeningBasis, isoOpeningSectionApertures } from '../test-build/iso-openings.js';
import { computeIsoSunLights } from '../test-build/iso-sun.js';

const opening = { id: 'glass', type: 'window', x: 0, y: .5, angle: 90, length: .1,
  rx: 0, ry: 200, rlen: 100 };
const rooms = [{ id: 'room', poly: [[0, 0], [400, 0], [400, 400], [0, 400]] }];
const window = { id: 'glass', x: 0, y: 200, angle: 90, length: 100 };
const inner = { room: [[10, 10], [390, 10], [390, 390], [10, 390]] };

const sections = { version: 2, side: 'negative', leaves: [
  { id: 'door', hinge: 'start', width_cm: 60, door: true, opaque: true, contact: 'binary_sensor.door' },
  { id: 'fixed', hinge: 'fixed', shade: { enabled: true, contact: 'cover.shade' } },
  { id: 'window', hinge: 'end' },
] };

test('#1669 the Sun follows exact section intervals and the door remains lit below the window sill', () => {
  const opening = { x: 0, y: 200, id: 'glass', length: 100, angle: 90, type: 'window',
    topShift: 20 * 100 / 140, sill_height_cm: 50, height_cm: 75,
    flipH: false, flipV: false, face: { ox: -5, oy: 0, cm: 10, side: 1 }, opening_features: sections };
  const read = (door, shade) => id => ({ state: id === 'binary_sensor.door' ? door : shade });
  const inspect = (opening, readState, wallHeight = 140) => {
    const basis = buildIsoOpeningBasis(opening, wallHeight);
    const mask = openingTransmissionIntervals(opening, readState, 140);
    return computeIsoSunLights({ rooms, windows: [{ ...window, mask }], azimuth: 270, elevation: 30,
      northDeg: 0, wallHeight, wallDepthByOpening: { glass: 10 },
      // When the cut is below the sill this fallback has no aperture; only
      // the actual door geometry can make a solar receiver in that test.
      sillHeightByOpening: { glass: basis.windowProfile.frameBottom },
      topHeightByOpening: { glass: basis.apertureTop },
      aperturesByOpening: { glass: isoOpeningSectionApertures(basis) } });
  };
  const near = (seen, expected) => assert.ok(Math.abs(seen - expected) < 1e-8);
  const all = inspect(opening, read('on', 'open'));
  assert.equal(all.length, 3);
  near(all[0].a[1], 150);
  near(all[0].b[1], 150 + 60 / 140 * 100);
  assert.equal(all[0].bottom, 0);
  assert.equal(all[1].bottom, all[2].bottom);
  assert.ok(all[1].bottom > 0);
  assert.ok(all.every(light => light.top === all[0].top));
  const onlyLast = inspect(opening, read('off', 'closed'));
  assert.equal(onlyLast.length, 1);
  near(onlyLast[0].a[1], 150 + 100 / 140 * 100);
  near(onlyLast[0].b[1], 250);
  assert.deepEqual(inspect(opening, read('unavailable', 'closed')), onlyLast);
  const low = inspect(opening, read('on', 'open'), 30);
  assert.equal(low.length, 1);
  assert.equal(low[0].bottom, 0);
  assert.equal(low[0].top, 30);
  assert.deepEqual(inspect(opening, read('off', 'open'), 30), []);
  const translucent = { ...opening, opening_features: { ...sections, leaves: [
    { id: 'door', hinge: 'start', width_cm: 60, door: true, contact: 'binary_sensor.door' }, ...sections.leaves.slice(1),
  ] } };
  assert.deepEqual(inspect(translucent, read('off', 'open')), all);
});

test('#1669 artificial light crosses the independent mixed-window segments on an actual shared wall', () => {
  const project = value => value * (RENDER_UNITS_PER_CM / .5);
  const point = coords => coords.map(project);
  const space = { id: 's', rooms: [
    { id: 'left', poly: [[0, 0], [100, 0], [100, 100], [0, 100]] },
    { id: 'right', poly: [[100, 0], [200, 0], [200, 100], [100, 100]] },
  ].map(room => ({ ...room, poly: room.poly.map(point) })), partitions: [], wall_columns: [], room_drafts: [] };
  const walls = [...new Map(space.rooms.flatMap(room => room.poly.map((a, i) => {
    const b = room.poly[(i + 1) % 4], key = wallKey(a, b, 1);
    return [key, { a, b, key, cm: 10 }];
  }))).values()];
  const glass = { id: 'glow', type: 'window', x: project(100), y: project(50), length: project(70),
    rx: project(100), ry: project(50), rlen: project(70),
    angle: 90, opening_features: sections };
  const raw = { ...space, walls, openings: [glass] };
  for (const closedDoorPlacement of ['flat', 'iso-volume']) {
    const visible = (door, shade) => {
      const readState = id => ({ state: id === 'binary_sensor.door' ? door : shade });
      const revision = resolveLightBarrierRevision({ rawSpaceConfig: raw, space, openings: [glass],
        closedDoorPlacement, openingAmount: () => 0,
        openingIntervals: o => openingTransmissionIntervals(o, readState, renderLengthToCm(o.rlen)) });
      const scene = buildLightBarrierScene({ space, walls, revision, zeroWalls: { contour: [], barriers: [], transmissive: [] },
        wallKeyPitch: 1, coordScale: 1, physicalBodies: () => [] });
      const polygon = visibilityPolygon(point([50, 50]), project(200), scene.occluders, 96);
      return [[150, 21], [150, 56], [150, 94]].map(coords => pointInPolygon(point(coords), polygon));
    };
    assert.deepEqual(visible('on', 'open'), [true, true, true]);
    assert.deepEqual(visible('off', 'open'), [false, true, true]);
    assert.deepEqual(visible('on', 'closed'), [true, false, true]);
    assert.deepEqual(visible('unknown', 'closed'), [false, false, true]);
  }
});

for (const origin of ['inner', 'outer']) {
  test(`#1024 ${origin}: masking retains parent reach/depth and no new neighbour seams`, () => {
    const [full] = computeSunRays(rooms, [window], 270, 30, 0, inner, { glass: 20 }, origin);
    assert.ok(full);
    const rays = computeSunRays(rooms, [{ ...window, mask: [[0, .25], [.5, 1]] }],
      270, 30, 0, inner, { glass: 20 }, origin);
    assert.equal(rays.length, 2);
    for (const ray of rays) {
      assert.equal(ray.openingId, full.openingId);
      assert.equal(ray.len, full.len);
      assert.equal(ray.depth, full.depth);
      assert.deepEqual(ray.normal, full.normal);
      assert.ok(rayRimEdges(ray).length >= 2);
    }
    assert.deepEqual(computeSunRays(rooms, [{ ...window, mask: [[0, 1]] }],
      270, 30, 0, inner, { glass: 20 }, origin), [full]);
    assert.deepEqual(computeSunRays(rooms, [{ ...window, mask: [] }],
      270, 30, 0, inner, { glass: 20 }, origin), []);
    const explicit = { ...opening, opening_features: { version: 1, side: 'negative', leaves: [0, 1, 2, 3]
      .map(i => ({ id: String(i), hinge: 'top', shade: { enabled: true, manual: 'open' } })) } };
    assert.deepEqual(openingTransmissionIntervals(explicit, () => null), [[0, 1]]);
    const allowed = computeSunRays(rooms, [{...window,mask:[[0,.25]]}],270,30,0,inner,{glass:20},origin);
    const lit = point => allowed.some(ray => ray.polys.some(poly=>pointInPolygon(point,poly)));
    assert.equal(lit([30,160]),true,'an open share lights a real floor control point');
    assert.equal(lit([30,200]),false,'a closed share leaves its floor control point dark');
  });
}

test('#1024 Glow intersects allowed fractions with the already proven floor-to-floor interval', () => {
  const parent = { ...opening, angle: 0, rx: 200, ry: 0 };
  const proven = [{ ...parent, rx: 212.5, rlen: 75 }]; // -25..50 relative to parent
  const masked = maskProvenWindowPassages(parent, proven, [[0, .5]]);
  assert.equal(masked.length, 1);
  assert.equal(masked[0].rx, 187.5);
  assert.equal(masked[0].rlen, 25);
  assert.deepEqual(maskProvenWindowPassages(parent, [], [[0, 1]]), []);
  assert.deepEqual(maskProvenWindowPassages(parent, proven, []), []);
});

test('#1024 slide aperture starts opposite the translated panel; swing remains centred', () => {
  const door = { ...opening, type: 'door', angle: 0, rx: 200, ry: 0,
    opening_features: { version: 1, mechanism: 'slide', slide_direction: 'end' } };
  assert.equal(opticalOpeningPosition(door, .5).rx, 175);
  assert.equal(opticalOpeningPosition({ ...door, opening_features: {
    ...door.opening_features, slide_direction: 'start' } }, .5).rx, 225);
  assert.equal(opticalOpeningPosition(door, 1).rx, 200);
  const swing = { ...door, opening_features: { version: 1, mechanism: 'swing' } };
  assert.equal(opticalOpeningPosition(swing, .5), swing);
});

test('#1024 live shade mask changes Glow control points, not the structural fingerprint', () => {
  const space={id:'s',rooms:[
    {id:'left',poly:[[0,0],[100,0],[100,100],[0,100]]},
    {id:'right',poly:[[100,0],[200,0],[200,100],[100,100]]},
  ],partitions:[],wall_columns:[],room_drafts:[]};
  const walls=[...new Map(space.rooms.flatMap(room=>room.poly.map((a,i)=>{
    const b=room.poly[(i+1)%4],key=wallKey(a,b,1);return[key,{a,b,key,cm:10}];
  }))).values()];
  const glass={id:'w',type:'window',x:100,y:50,rx:100,ry:50,length:40,rlen:40,angle:90,
    opening_features:{version:1,side:'negative',leaves:[{id:'a',hinge:'start'},
      {id:'b',hinge:'end',shade:{enabled:true,manual:'open',contact:'cover.shade'}}]}};
  const raw={...space,walls,openings:[glass]};
  const revision=state=>resolveLightBarrierRevision({rawSpaceConfig:raw,space,openings:[glass],
    cellCm:5,gridPitch:5,openingAmount:()=>0,
    openingIntervals:o=>openingTransmissionIntervals(o,()=>({state}))});
  const open=revision('open'),closed=revision('closed');
  assert.equal(open.geometryFingerprint,closed.geometryFingerprint);
  assert.notEqual(open.fingerprint,closed.fingerprint);
  assert.equal(revision('unavailable').fingerprint,open.fingerprint,'unknown does not create a speculative blocker');
  glass.opening_features.leaves[0].hinge='top';
  glass.opening_features.leaves[0].manual='open';
  assert.equal(revision('open').fingerprint,open.fingerprint,'glass pose is not an optical invalidation');
  const lit=revision=>{
    const scene=buildLightBarrierScene({space,revision,walls,zeroWalls:{contour:[],barriers:[],transmissive:[]},
      wallKeyPitch:1,cellCm:5,gridPitch:5,coordScale:1,physicalBodies:()=>[]});
    return visibilityPolygon([50,50],200,scene.occluders,96);
  };
  const unmasked=lit(open),masked=lit(closed);
  const contains=(poly,point)=>pointInPolygon(point,poly);
  assert.equal(contains(unmasked,[150,30]),true);
  assert.equal(contains(unmasked,[150,70]),true);
  assert.equal(contains(masked,[150,30]),true,'the first leaf still passes artificial light');
  assert.equal(contains(masked,[150,70]),false,'the closed second leaf blocks artificial light');
});

test('#1475 a visual edit invalidates the 2.5D leaf while preserving the closed-door barrier and both optical keys', () => {
  const room = { id: 'hall', poly: [[0,0],[200,0],[200,100],[0,100]] };
  const space = { id: 's', rooms: [room], partitions: [], wall_columns: [] };
  const walls = [{ a: [0,0], b: [200,0], key: wallKey([0,0],[200,0],1), cm: 30 }];
  const door = { id: 'd', type: 'door', rx: 100, ry: 0, rlen: 36, x: 100, y: 0, length: 36, angle: 0,
    contact: 'binary_sensor.door', invert: true };
  for (const closedDoorPlacement of ['flat','iso-volume']) {
    const inspect = (opening) => {
      const raw = { ...space, walls, openings: [opening] };
      const revision = resolveLightBarrierRevision({ rawSpaceConfig: raw, space, openings: [opening],
        closedDoorPlacement, cellCm: 5, gridPitch: 5, openingAmount: () => 0 });
      const scene = buildLightBarrierScene({ space, revision, walls,
        zeroWalls: { contour: [], barriers: [], transmissive: [] }, wallKeyPitch: 1,
        cellCm: 5, gridPitch: 5, coordScale: 1, physicalBodies: () => [] });
      return { revision, scene, keys: floorCacheKeys(raw, raw) };
    };
    const auto = inspect(door);
    assert.equal(auto.revision.passageStates[0].closedDoor, true);
    for (const swing_position of ['auto','negative','positive','center']) {
      const manual = inspect({ ...door, swing_position });
      assert.equal(manual.revision.geometryFingerprint, auto.revision.geometryFingerprint);
      assert.equal(manual.revision.fingerprint, auto.revision.fingerprint);
      assert.deepEqual(manual.scene, auto.scene);
      assert.equal(manual.keys.geometry, auto.keys.geometry);
      assert.equal(manual.keys.iso === auto.keys.iso, swing_position === 'auto');
    }
  }
});
