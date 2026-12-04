import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIsoOpeningBasis, isoOpeningMasonry, isoOpeningMasonryBands, isoOpeningSectionApertures,
  projectIsoOpeningStructure, projectIsoOpening } from '../test-build/iso-openings.js';
import { openingLightPortalLimits } from '../test-build/plan-3d-light-field.js';
import { projectPlanPoint, isoDisplayWallHeight } from '../test-build/iso-projection.js';
import { GRID_PITCH } from '../test-build/canvas-constants.js';
import { gridVisualUnits } from '../test-build/grid-scale.js';
import { isoMarkerBehindWall } from '../test-build/iso-marker-context.js';
import { planFaceMesh } from '../test-build/plan-3d-mesh.js';
import { plan3dCladWallSides, plan3dOpeningSurfaces, plan3dWallInk, plan3dWallShell, plan3dWallSideFaces } from '../test-build/plan-3d-wall-shell.js';

// This reference fixture represents 20 cm as 12 plan units at the 140 cm wall cut.
const opening = (patch={}) => ({id:'one',sourceIndex:0,type:'window',x:100,y:80,angle:0,length:120,
  flipH:false,flipV:false,topShift:12,face:{ox:0,oy:5,cm:20,side:1},...patch});
const camera = yaw => ({rotDeg:yaw,tiltDeg:50,xyScale:1,zScale:1,origin:[0,0],floorScaleY:Math.sin(40*Math.PI/180)});

test('#1669 closed neighbouring fixed sashes and opaque doors do not share coincident frame faces', () => {
  for (const leaf of [{ hinge: 'fixed' }, { hinge: 'start', door: true, opaque: true }]) {
    const basis = buildIsoOpeningBasis(opening({ opening_features: { version: 2, side: 'negative',
      leaves: [{ id: 'one', ...leaf }, { id: 'two', ...leaf }] } }));
    const [left, right] = projectIsoOpening(basis, 0, camera(0), true);
    const frame = panel => panel.surfaces.filter(value => !value.kind.includes('handle') && !value.kind.includes('hinge')).map(
      surface => surface.points.map(({ point, z }) => [...point, z].map(value => value.toFixed(7)).join(',')).sort().join('|'),
    );
    const first = new Set(frame(left));
    assert.ok(first.size > 0);
    assert.ok(frame(right).every(face => !first.has(face)));
    assert.ok(right.surfaces.every(surface => surface.kind !== 'gate-rail'));
  }
});

test('#1669 one door owns the floor cut, adjacent windows share one sill, and all sections share a single lintel', () => {
  const leaves = [{ id: 'door', hinge: 'start', door: true, width_cm: 60 },
    { id: 'fixed', hinge: 'fixed' }, { id: 'window', hinge: 'end' }];
  for (const cellCm of [1, 2.54, 5]) {
    const unit = GRID_PITCH / cellCm;
    const input = opening({ x: 70 * unit, y: 0, topShift: 20 * unit, length: 140 * unit,
      sill_height_cm: 50, height_cm: 40, face: { ox: 0, oy: 5 * unit, cm: 10, side: 1 },
      opening_features: { version: 2, side: 'negative', leaves } });
    const basis = buildIsoOpeningBasis(input, 140 * unit);
    const almost = (seen, expected) => assert.ok(Math.abs(seen - expected) < 1e-8, `${seen} != ${expected}`);
    const apertures = isoOpeningSectionApertures(basis);
    assert.equal(apertures.length, 3);
    for (const [i, section] of basis.sections.entries()) {
      const { start, end, bottom, top } = apertures[i];
      almost(section.axis.start[0] / unit, start * 140);
      almost(section.axis.end[0] / unit, end * 140);
      almost((end - start) * 140, [60, 40, 40][i]);
      almost(top / unit, 90);
      almost(bottom / unit, i ? 50 : 0);
    }
    const [apron, head] = isoOpeningMasonryBands(basis);
    assert.equal(isoOpeningMasonryBands(basis).length, 2);
    almost(apron.ring[0][0] / unit, 60);
    almost(apron.ring[1][0] / unit, 140);
    assert.deepEqual(apron.exposedJambs, [true, false]);
    almost(head.ring[0][0] / unit, 0);
    almost(head.ring[1][0] / unit, 140);
    for (const yaw of [0, 35, 125, 215, 305]) {
      const surfaces = projectIsoOpeningStructure(basis, camera(yaw), true);
      assert.equal(surfaces.filter(value => value.kind === 'window-sill').length, 1);
      assert.equal(surfaces.filter(value => value.kind === 'opening-lintel-underside').length, 1);
      assert.equal(surfaces.filter(value => value.kind === 'jamb-reveal').length, 2);
      const returns = surfaces.filter(surface => surface.kind === 'window-apron-side' &&
        surface.masonrySide !== 'join' && surface.points.every(({ point }) => Math.abs(point[0] - 60 * unit) < 1e-8));
      assert.equal(returns.length, 1, 'one fallback face closes the apron at the adjoining door');
      assert.ok(surfaces.every(surface => surface.kind !== 'window-apron-side'
        || surface.points.some(({ point }) => Math.abs(point[0] - 100 * unit) >= 1e-8)),
      'adjacent window sills never emit a dividing wall');
      const live = projectIsoOpening(basis, [1, 1, 0], camera(yaw), true);
      const [door, fixed] = live;
      assert.ok(door.surfaces.some(s => s.kind === 'window-glass'));
      assert.ok(fixed.surfaces.every(s => s.kind !== 'window-handle'));
      assert.deepEqual(fixed, projectIsoOpening(basis, 0, camera(yaw), true)[1]);
    }
    const bounds = openingLightPortalLimits([basis]).map(portal => portal.data.slice(6));
    for (const [index, [hi, lo]] of bounds.entries()) {
      almost(hi / unit, 90);
      almost(lo / unit, index ? 50 : 0);
    }
    const cut = buildIsoOpeningBasis(input, 30 * unit);
    const [clearDoor] = isoOpeningSectionApertures(cut);
    assert.equal(isoOpeningSectionApertures(cut).length, 1);
    almost(clearDoor.top / unit, 30);
    assert.equal(clearDoor.bottom, 0);
    assert.deepEqual(projectIsoOpening(cut, 0, camera(0), true).map(panel => panel.leaf), [0]);
    const lowWall = isoOpeningMasonryBands(cut);
    assert.equal(lowWall.length, 1);
    almost(lowWall[0].top / unit, 30);
    almost(lowWall[0].ring[0][0] / unit, 60);
    const single = buildIsoOpeningBasis({ ...input, length: 60 * unit,
      opening_features: { ...input.opening_features, leaves: [leaves[0]] } }, 30 * unit);
    assert.deepEqual(single.sections[0].interval, [0, 1]);
    assert.deepEqual(isoOpeningMasonryBands(single), []);
  }
});

test('windows at the wall cut have no rounding-induced lintel, while lower windows retain one', () => {
  for (const cellCm of [5, 10, 2.54, 1, 1000]) {
    const wallHeight = gridVisualUnits(isoDisplayWallHeight(), cellCm);
    const topShift = 20 / cellCm * GRID_PITCH;
    for (const dimensions of [{}, { sill_height_cm: 53.2, height_cm: 86.8 },
      { sill_height_cm: 53.2, height_cm: 86.9 }]) {
      const basis = buildIsoOpeningBasis(opening({ topShift, ...dimensions }), wallHeight);
      assert.equal(basis.apertureTop, wallHeight, `window meets the cut at cell size ${cellCm}`);
      assert.equal(isoOpeningMasonryBands(basis).length, 1, 'only masonry below the sill');
      assert.ok(!projectIsoOpeningStructure(basis, camera(35), true)
        .some(surface => surface.kind.startsWith('opening-lintel')));
    }
    const lower = buildIsoOpeningBasis(opening({ topShift, sill_height_cm: 53.2, height_cm: 86.7 }), wallHeight);
    const bands = isoOpeningMasonryBands(lower);
    assert.equal(bands.length, 2, 'a real height difference creates a lintel');
    assert.equal(bands[1].bottom, lower.actualTop);
    assert.equal(bands[1].top, wallHeight);
    const surfaces = projectIsoOpeningStructure(lower, camera(35), true);
    for (const kind of ['opening-lintel-side', 'opening-lintel-top', 'opening-lintel-underside'])
      assert.ok(surfaces.some(surface => surface.kind === kind), `solid lintel includes ${kind}`);
  }
});

test('a taller section preserves opening dimensions, plan anchors, poses and profile thickness', () => {
  const cases = [
    {type:'door'}, {type:'window'},
    {type:'gate', height_cm:120}, {type:'passage', height_cm:120},
    {type:'gate', height_cm:120, opening_features:{version:1, mechanism:'slide', slide_direction:'end'}},
    {type:'window', opening_features:{version:1, side:'positive', leaves:[{hinge:'top'}, {hinge:'end'}]}},
  ];
  for (const features of cases) {
    const input = opening(features);
    const current = buildIsoOpeningBasis(input, 84);
    const tall = buildIsoOpeningBasis(input, 105, undefined, 84);
    assert.deepEqual(tall.axis, current.axis);
    assert.equal(tall.leafThickness, current.leafThickness);
    assert.equal(tall.frameThickness, current.frameThickness);
    assert.equal(tall.apertureTop, current.apertureTop);
    assert.equal(tall.actualTop, current.actualTop);
    assert.deepEqual(tall.windowProfile, current.windowProfile);
    assert.deepEqual(tall.leaves, current.leaves);
    const surfaces = projectIsoOpeningStructure(tall, camera(35), true);
    if (input.type === 'window') {
      assert.ok(surfaces.some(surface => surface.kind === 'opening-lintel-top'));
      assert.equal(tall.windowProfile.frameTop, current.wallHeight);
    }
    if (input.type === 'gate' || input.type === 'passage') {
      assert.ok(surfaces.some(surface => surface.kind === 'opening-lintel-underside'));
    }
  }
});

test('a door frame closes both jambs at and below the head cut without a lintel', () => {
  for (const direction of [0, 37, 90]) {
    const radians = direction * Math.PI / 180;
    const normal = [-Math.sin(radians), Math.cos(radians)];
    const door = opening({ type: 'door', height_cm: 200, angle: direction,
      face: { ox: 5 * normal[0], oy: 5 * normal[1], cm: 20, side: 1 } });
    for (const wallHeight of [120, 84, .6]) {
      const basis = buildIsoOpeningBasis(door, wallHeight);
      const surfaces = projectIsoOpeningStructure(basis, camera(35), true);
      const frames = surfaces.filter(surface => surface.kind === 'door-frame');
      assert.equal(basis.apertureTop, wallHeight);
      assert.equal(basis.actualTop, 120);
      assert.ok(!surfaces.some(surface => surface.kind.startsWith('opening-lintel')));
      const caps = frames.filter(surface => surface.points.every(point => point.z === wallHeight));
      assert.equal(caps.length, 2, 'each wall face has a continuous upper rail');
      for (const { points } of caps) {
        const across = points.map(({ point: [x, y] }) => x * basis.axis.tangent[0] + y * basis.axis.tangent[1]);
        assert.ok(Math.max(...across) - Math.min(...across) > door.length, 'the rail reaches both jambs');
      }
      const edges = new Map();
      const vertexKey = ({ point, z }) => [...point, z].map(value => value.toFixed(8)).join(',');
      for (const { points } of frames) {
        assert.ok(points.every(({ z }) => z >= 0 && z <= wallHeight));
        for (const [i, point] of points.entries()) {
          const a = vertexKey(point);
          const b = vertexKey(points[(i + 1) % points.length]);
          assert.notEqual(a, b, 'the frame has no collapsed edges');
          const key = [a, b].sort().join('|');
          edges.set(key, (edges.get(key) ?? 0) + 1);
        }
        const frameMesh = planFaceMesh([[points.map(({ point: [x, y], z }) => [x, y, z])]]);
        assert.ok(frameMesh.getAttribute('position').count >= 3, 'every frame face triangulates');
        frameMesh.dispose();
      }
      assert.ok(edges.size > 0 && [...edges.values()].every(count => count === 2), 'no open or doubled jamb joins');
    }
    const zeroDepth = buildIsoOpeningBasis({ ...door, face: { ox: 0, oy: 0, cm: 0, side: 1 } }, 84);
    assert.ok(!projectIsoOpeningStructure(zeroDepth, camera(35), true).some(surface => surface.kind === 'door-frame'));
  }
});

test('#1451 opening volumes preserve canonical inputs and all leaf poses in every quarter view',()=>{
  for(const type of ['window','door','passage','gate']) for(const angle of [0,90,27]) {
    const a=angle*Math.PI/180;
    const input=opening({type,angle,face:{ox:-Math.sin(a)*5,oy:Math.cos(a)*5,cm:20,side:1}});
    const saved=JSON.stringify(input),basis=buildIsoOpeningBasis(input,84),before=JSON.stringify(basis);
    const poses=[0,.4,1].map(amount=>projectIsoOpening(basis,amount));
    for(const yaw of [35,125,215,305]) {
      const surfaces=projectIsoOpeningStructure(basis,camera(yaw),true);
      assert.ok(surfaces.every(s=>!/(NaN|Infinity)/.test(s.d)));
      if(type==='gate'||type==='passage') assert.ok(!surfaces.some(s=>s.kind.includes('lintel')));
      else {
        const volume=isoOpeningMasonry(basis);
        assert.deepEqual(volume.ring,[basis.face.selectedStart,basis.face.selectedEnd,basis.face.oppositeEnd,basis.face.oppositeStart]);
        assert.equal(volume.bottom,type==='window'?0:84*.92);
        assert.equal(volume.top,type==='window'?84*.38-84*.05*.4:84);
        const top=surfaces.find(s=>s.kind===(type==='window'?'window-apron-top':'opening-lintel-top'));
        for(const point of volume.ring) {
          const [x,y]=projectPlanPoint(point,volume.top,camera(yaw)).map(v=>Number(v.toFixed(4)));
          assert.ok(top.d.includes(`${x} ${y}`),'surface meets the physical jamb without a screen-space offset');
        }
      }
    }
    assert.equal(JSON.stringify(input),saved);
    assert.equal(JSON.stringify(basis),before);
    assert.deepEqual([0,.4,1].map(amount=>projectIsoOpening(basis,amount)),poses);
  }
});

test('#1451 zero-depth hosts and external gates acquire no floating masonry',()=>{
  for(const type of ['window','door','passage','gate'])
    assert.equal(isoOpeningMasonry(buildIsoOpeningBasis(opening({type,face:{ox:0,oy:0,cm:0,side:1}}))),null);
  assert.equal(isoOpeningMasonry(buildIsoOpeningBasis(opening({type:'gate'}))),null);
  assert.deepEqual(projectIsoOpeningStructure(buildIsoOpeningBasis(opening({type:'passage'}))),[]);
});

test('#1566 translucent window aprons keep outside normals and omit only the host seams', () => {
  for (const side of [-1, 1]) {
    const basis = buildIsoOpeningBasis(opening({ face: { ox: 0, oy: side * 5, cm: 20, side } }), 84);
    const ring = isoOpeningMasonry(basis).ring;
    const center = ring.reduce(([x, y], [a, b]) => [x + a / 4, y + b / 4], [0, 0]);
    for (let yaw = 0; yaw < 360; yaw += 45) {
      const sides = projectIsoOpeningStructure(basis, camera(yaw), true).filter(s => s.kind === 'window-apron-side');
      assert.equal(sides.filter(s => s.masonrySide === 'join').length, 2);
      for (const face of sides.filter(s => s.masonrySide !== 'join')) {
        const [a, b] = face.points.map(({ point }) => point);
        const points = face.points.map(({ point: [x, y], z }) => [x, y, z]);
        if (face.masonrySide === 'reverse') points.reverse();
        const mesh = planFaceMesh([[points]]);
        const normal = mesh.getAttribute('normal');
        assert.ok(normal.getX(0) * (a[0] - center[0]) + normal.getZ(0) * (a[1] - center[1]) > 0);
        mesh.dispose();
      }
      for (const reveal of projectIsoOpeningStructure(basis, camera(yaw), true).filter(s => s.kind === 'jamb-reveal')) {
        const points = reveal.points.map(({ point: [x, y], z }) => [x, y, z]);
        if (reveal.masonrySide === 'reverse') points.reverse();
        const mesh = planFaceMesh([[points]]);
        const normal = mesh.getAttribute('normal');
        assert.ok(normal.getX(0) * (reveal.jamb === 0 ? 1 : -1) > .9);
        mesh.dispose();
      }
    }
  }
});

test('#1566 wall sides and ink have no joints behind an apron or lintel', () => {
  const rect = (x0, x1) => [[[x0, 5], [x1, 5], [x1, -5], [x0, -5], [x0, 5]]];
  for (const type of ['door', 'window', 'passage', 'gate']) {
    const height_cm = type === 'passage' || type === 'gate' ? 120 : undefined;
    const basis = buildIsoOpeningBasis(opening({type, y: 0, height_cm}), 84);
    const shell = plan3dWallShell([rect(0, 40), rect(160, 200)], [basis], 84);
    const body = isoOpeningMasonry(basis);
    const expected = type === 'window' ? [body.top, 84] : [0, body.bottom];
    assert.equal(shell.joined, true);
    const faces = plan3dWallSideFaces(shell.bands);
    for (const x of [40, 160]) {
      const joins = faces.filter(face => face.every(vertex => vertex[0] === x));
      assert.equal(joins.length, 1, type);
      assert.deepEqual([...new Set(joins[0].map(vertex => vertex[2]))], expected, type);
      const actual = planFaceMesh([[joins[0]]]);
      assert.equal(actual.getAttribute('normal').getX(0), x === 40 ? 1 : -1);
      actual.dispose();
    }
    const { vertical } = plan3dWallInk(shell.bands);
    const segments = Array.from({ length: vertical.length / 6 }, (_, i) => vertical.slice(i * 6, i * 6 + 6));
    const atJambs = segments.filter(([x]) => x === 40 || x === 160);
    assert.equal(atJambs.length, 4, type);
    for (const [, low, , , high] of atJambs) assert.deepEqual([low, high], expected, type);
    assert.ok(segments.some(([x, low, , , high]) => x === 0 && low === 0 && high === 84), 'external corner is unbroken');
    const facade = faces.find(face => face.every(vertex => vertex[1] === -5));
    const mesh = planFaceMesh([[facade]]);
    assert.equal(mesh.getAttribute('normal').getZ(0), -1, 'outer faces point out of masonry');
    mesh.dispose();
  }
});

test('#1451 a lintel occludes only its actual height interval, not the clear doorway',()=>{
  const cam=camera(0),wall=[[[[-10,20],[10,20],[10,25],[-10,25]]]];
  assert.equal(isoMarkerBehindWall([0,0],wall,84,cam),true);
  assert.equal(isoMarkerBehindWall([0,0],wall,84,cam,84*.92),false);
  assert.equal(isoMarkerBehindWall([0,-74],wall,84,cam,84*.92),true);
  assert.equal(isoMarkerBehindWall([0,0],wall,84*.36,cam),true);
});

test('#1569 opening finish owns the shared jamb region, preserving the uncoated thickness and height', () => {
  for (const angle of [0, 27, 90]) for (const type of ['window', 'door', 'passage', 'gate']) {
    const radians = angle * Math.PI / 180, cos = Math.cos(radians), sin = Math.sin(radians);
    const point = ([x, y]) => [x * cos - y * sin, x * sin + y * cos];
    const rect = (x0, x1) => [[[x0, 5], [x1, 5], [x1, -5], [x0, -5], [x0, 5]].map(point)];
    const [x, y] = point([100, 0]);
    const [ox, oy] = point([0, 5]);
    const basis = buildIsoOpeningBasis(opening({ type, x, y, angle, face: { ox, oy, cm: 20, side: 1 } }), 84);
    const surfaces = projectIsoOpeningStructure(basis, camera(35), true);
    const shell = plan3dWallShell([rect(0, 40), rect(160, 200)], [basis], 84);
    assert.equal(shell.joined, type !== 'gate' && type !== 'passage');
    const boundary = plan3dWallSideFaces(shell.bands);
    const length = face => Math.hypot(face[1][0] - face[0][0], face[1][1] - face[0][1]);
    const area = face => length(face) * (face[2][2] - face[0][2]);
    const totalArea = faces => faces.reduce((total, face) => total + area(face), 0);
    const isJamb = (face, at) => face.every(([a, b]) => Math.abs(a * cos + b * sin - at) < 1e-6);
    const openings = surfaces.filter(surface => surface.kind === 'jamb-reveal');
    for (const [index, at] of [40, 160].entries()) {
      const reveal = openings[index];
      const a = reveal.points[0].point;
      const low = Math.min(...reveal.points.map(p => p.z)), high = Math.max(...reveal.points.map(p => p.z));
      const clippedReveal = { ...reveal, points: reveal.points.map(({ point: [px, py], z }) => ({
        point: [(px + a[0]) / 2, (py + a[1]) / 2], z: (z + (low + high) / 2) / 2,
      })) };
      const original = totalArea(boundary.filter(face => isJamb(face, at)));
      const remaining = totalArea(plan3dCladWallSides(shell.bands, [reveal]).filter(face => isJamb(face, at)));
      const partial = totalArea(plan3dCladWallSides(shell.bands, [clippedReveal]).filter(face => isJamb(face, at)));
      const owned = Math.max(...reveal.points.map(({ point: [px, py] }) => Math.hypot(px - a[0], py - a[1]))) * (high - low);
      assert.ok(Math.abs(original - remaining - owned) < 1e-4, `${type} ${angle} jamb ${index}: ${original}/${remaining}/${owned}`);
      assert.ok(Math.abs(original - partial - owned / 4) < 1e-4, 'partial finish removes area only at its junction');
      const detached = { ...reveal, points: reveal.points.map(({ point: [px, py], z }) => ({
        point: [px + .001 * cos, py + .001 * sin], z,
      })) };
      assert.deepEqual(plan3dCladWallSides(shell.bands, [detached]), boundary, 'a separate plane remains separate');
    }
  }
});

test('#1668 a flush passage leaves the adjacent face intact and clads only a real pier', () => {
  for (const angle of [0, 27, 90]) for (const pierAtStart of [false, true]) {
    const radians = angle * Math.PI / 180;
    const cos = Math.cos(radians), sin = Math.sin(radians);
    const rotate = ([x, y]) => [x * cos - y * sin, x * sin + y * cos];
    const wall = (outer, inner, tip) => [[
      [outer, -40], [inner, -40], [inner, -5], [tip, -5], [tip, 5],
      [inner, 5], [inner, 40], [outer, 40], [outer, -40],
    ].map(rotate)];

    const start = pierAtStart ? 50 : 40;
    const end = pierAtStart ? 160 : 150;
    const [x, y] = rotate([(start + end) / 2, 0]);
    const [ox, oy] = rotate([0, 5]);
    const basis = buildIsoOpeningBasis(opening({ type: 'passage', x, y, angle, length: end - start,
      face: { ox, oy, cm: 20, side: 1 } }), 84);
    const walls = [wall(30, 40, start), wall(170, 160, end)];
    const shell = plan3dWallShell(walls, [basis], 84);
    const candidates = projectIsoOpeningStructure(basis, camera(35), true)
      .map(surface => ({ ...surface, type: basis.type, id: basis.id, sourceIndex: basis.sourceIndex }));
    const surfaces = plan3dOpeningSurfaces(shell.bands, candidates);
    const jambs = candidates.filter(surface => surface.kind === 'jamb-reveal');
    const real = jambs[pierAtStart ? 0 : 1];
    assert.equal(jambs.length, 2, 'the opening supplies two potential jambs');
    assert.deepEqual(surfaces, [real], 'only the genuine end of the pier owns an opening finish');

    const wallSides = plan3dWallSideFaces(shell.bands);
    const clad = plan3dCladWallSides(shell.bands, surfaces);
    const onPlane = at => face => face.every(([px, py]) => Math.abs(px * cos + py * sin - at) < 1e-6);
    const flush = onPlane(pierAtStart ? end : start);
    const pier = onPlane(pierAtStart ? start : end);
    assert.equal(wallSides.filter(flush).length, 1, 'a continuous adjacent face is present');
    assert.deepEqual(clad.filter(flush), wallSides.filter(flush), 'the wall material keeps the whole face');
    assert.equal(wallSides.filter(pier).length, 1, 'the pier has an exposed end');
    assert.deepEqual(clad.filter(pier), [], 'the real jamb finish owns the exposed end');
  }
});
