// #649 (2.5D stage 6): the pure parts — wall colours from the user's data,
// light-floor luma, tile edge/shadow numbers from the designer lab, soft window
// light geometry. Browser behaviour is proven by demo/smoke_iso_*.mjs.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  colorLuma, compositeFloor, isLightFloor, isoLightFloorRooms, memoIsoLightFloorRooms,
  isoWallMaterial,
  parseCssColor, parseHexColor,
} from '../test-build/iso-materials.js';
import { IsoFirstFrameState, isoPaperContext } from '../test-build/iso-first-frame.js';
import {
  ISO_ICON_SCALE, ISO_STATE_BODIES, ISO_TILE, isoEdgeColor, isoTileShadow, isoTileStateCss,
} from '../test-build/iso-tiles.js';
import { computeIsoSunBeams, computeIsoSunLights, isoSunDepth } from '../test-build/iso-sun.js';
import { packShadowAtlas } from '../test-build/plan-3d-physical-shadows.js';
import { pointInPolygon, volumetricViewOf } from '../test-build/logic.js';

test('#649 п.4 volumetric_view: only an explicit true enables 2.5D', () => {
  assert.equal(volumetricViewOf({ volumetric_view: true }), true);
  for (const s of [undefined, null, {}, { volumetric_view: false }, { volumetric_view: 'true' }, { volumetric_view: 1 }]) {
    assert.equal(volumetricViewOf(s), false, JSON.stringify(s));
  }
});

test('#649 3b walls: top = user colour, sides darker per channel; default white = lab matte', () => {
  assert.deepEqual(isoWallMaterial('#ffffff'), {
    topHi: '#ffffff', topLo: '#ededed', sideHi: '#c4c4c4', sideMid: '#adadad', sideLo: '#999999',
  });
  const user = isoWallMaterial('#d9c8b4');
  assert.equal(user.topHi, '#d9c8b4');
  assert.equal(user.sideLo, '#82786c');
  assert.equal(isoWallMaterial('nonsense').topHi, '#ffffff', 'a malformed colour falls back to white');
});

test('#1491 wall cuts blend the top gradient with white at any tint strength', () => {
  const full = isoWallMaterial('#123456', '#246844');
  const white = isoWallMaterial('#123456', '#246844', 0);
  const mixed = isoWallMaterial('#123456', '#246844', .5);
  assert.deepEqual(isoWallMaterial('#123456', '#246844', 1), full);
  assert.deepEqual(white, { ...full, topHi: '#ffffff', topLo: '#ffffff' });
  assert.deepEqual(mixed, { ...full, topHi: '#899aab', topLo: '#8898a7' });
});

test('#649 light floor: lab luma > 0.55 on the fill composited over the paper', () => {
  assert.deepEqual(parseHexColor('#abc'), [170, 187, 204]);
  assert.deepEqual(parseCssColor('rgb(238, 232, 222)'), [238, 232, 222]);
  assert.equal(isLightFloor([0xee, 0xe8, 0xde]), true, 'lab warm floor');
  assert.equal(isLightFloor([0x73, 0x77, 0x77]), false, 'lab dark floor');
  assert.equal(Math.round(colorLuma([255, 255, 255]) * 100), 100);
  assert.deepEqual(compositeFloor(null, 1, [1, 2, 3]), [1, 2, 3], 'no fill = paper');
  assert.deepEqual(compositeFloor([0, 0, 0], 0.5, [200, 200, 200]), [100, 100, 100]);
  const rooms = isoLightFloorRooms(new Map([
    ['light', null], ['dark', { color: '#0d1b2a', opacity: 0.5 }], ['half', { color: '#486a8f', opacity: 0.42 }],
  ]), [255, 255, 255]);
  assert.deepEqual([...rooms].sort(), ['half', 'light']);
});

test('#654 light-floor memo reuses unchanged inputs and invalidates every visible input', () => {
  const base = new Map([
    ['light', null],
    ['tinted', { color: '#486a8f', opacity: 0.42 }],
  ]);
  const first = memoIsoLightFloorRooms(null, base, [255, 255, 255]);
  const same = memoIsoLightFloorRooms(first, new Map(base), [255, 255, 255]);
  assert.equal(same, first, 'equivalent paper/fills/rooms reuse the memo object');
  assert.equal(same.rooms, first.rooms, 'the hot render path reuses the Set too');

  const paperChanged = memoIsoLightFloorRooms(first, base, [20, 20, 20]);
  assert.notEqual(paperChanged, first, 'paper RGB participates in the key');
  assert.deepEqual([...paperChanged.rooms], [], 'dark paper changes an unfilled room');

  const fillChanged = memoIsoLightFloorRooms(first, new Map([
    ['light', { color: '#000000', opacity: 1 }],
    ['tinted', { color: '#486a8f', opacity: 0.42 }],
  ]), [255, 255, 255]);
  assert.notEqual(fillChanged, first, 'resolved fill participates in the key');
  assert.equal(fillChanged.rooms.has('light'), false);

  const roomsChanged = memoIsoLightFloorRooms(first, new Map([
    ...base,
    ['new-room', null],
  ]), [255, 255, 255]);
  assert.notEqual(roomsChanged, first, 'room membership participates in the key');
  assert.equal(roomsChanged.rooms.has('new-room'), true);
});

test('#654 first-frame state resolves paper after commit and releases failure to Flat', () => {
  const state = new IsoFirstFrameState();
  const light = isoPaperContext('floor', 'view', true, { darkMode: false, theme: 'light' });
  state.prepare('iso', light);
  assert.equal(state.pending('iso', false), true, 'runtime and image-paper are both cold');
  let resolves = 0;
  assert.equal(state.sync('iso', light, () => { resolves += 1; return [250, 250, 250]; }), true);
  assert.equal(state.sync('iso', light, () => { resolves += 1; return [0, 0, 0]; }), false);
  assert.equal(resolves, 1, 'unchanged HA updates do not resolve computed colour again');
  state.runtimeReady();
  assert.equal(state.readiness('iso', 'iso', true), 'ready');

  const dark = isoPaperContext('floor', 'view', true, { darkMode: true, theme: 'dark' });
  state.prepare('iso', dark);
  assert.equal(state.pending('iso', true), true, 'a theme change hides the stale classification');
  state.sync('iso', dark, () => { resolves += 1; return [17, 17, 17]; });
  assert.equal(resolves, 2);

  state.runtimeFailure();
  assert.equal(state.pending('iso', false), false, 'a failed chunk cannot leave the veil stuck');
  assert.equal(state.readiness('iso', 'flat', false), 'fallback');
  assert.equal(state.readiness('flat', 'flat', false), null, 'Flat never inherits 2.5D waiting');
});

test('#654 a drawn plan has deterministic white paper before its first render', () => {
  const state = new IsoFirstFrameState();
  state.prepare('iso', isoPaperContext('floor', 'view', false));
  assert.equal(state.pending('iso', true), false);
  assert.equal(state.sync('iso', isoPaperContext('floor', 'view', false), () => {
    assert.fail('drawn paper must not ask the DOM for its colour');
  }), false);
});

test('#739 AC1 a known theme paper survives floor switches; theme and mode resolve it again', () => {
  const state = new IsoFirstFrameState();
  const light = { darkMode: false, theme: 'light' };
  const calls = [];
  const resolver = (label, rgb) => () => { calls.push(label); return rgb; };
  // An unfilled room is light on white paper and not light on a dark card
  // background, so the classification shows which paper the state holds.
  const fills = new Map([['unfilled', null]]);
  const themePaper = [30, 30, 30];

  // (а) floor A with a backdrop: the #654 cold path — veil until the paper is resolved.
  const a = isoPaperContext('A', 'view', true, light);
  state.prepare('iso', a);
  assert.equal(state.pending('iso', true), true, 'the first image floor waits for its paper');
  assert.equal(state.sync('iso', a, resolver('A', themePaper)), true);
  assert.deepEqual(calls, ['A']);
  assert.equal(state.pending('iso', true), false);
  assert.deepEqual([...state.lightFloors(fills)], []);

  // (б) floor B with a backdrop, same theme and mode: ready before its first render.
  const b = isoPaperContext('B', 'view', true, light);
  state.prepare('iso', b);
  assert.equal(state.pending('iso', true), false, 'a floor switch shows no veil');
  assert.equal(state.readiness('iso', 'iso', true), 'ready');
  assert.equal(state.sync('iso', b, resolver('B', [255, 255, 255])), false,
    'no second update pass for a floor switch');
  assert.deepEqual(calls, ['A'], 'a floor switch does not ask the DOM again');

  // (в) floor C with a drawn plan: white paper without the DOM.
  const c = isoPaperContext('C', 'view', false, light);
  state.prepare('iso', c);
  assert.equal(state.pending('iso', true), false);
  assert.equal(state.sync('iso', c, resolver('C', themePaper)), false);
  assert.deepEqual(calls, ['A']);
  assert.deepEqual([...state.lightFloors(fills)], ['unfilled'], 'drawn plans stay on white paper');

  // (г) back to B: the theme paper is still known and the floor classifies on it.
  state.prepare('iso', b);
  assert.equal(state.pending('iso', true), false, 'drawn → backdrop keeps the known theme paper');
  assert.equal(state.sync('iso', b, resolver('B again', [255, 255, 255])), false);
  assert.deepEqual(calls, ['A']);
  assert.deepEqual([...state.lightFloors(fills)], [], 'the theme paper, not white, classifies B');

  // (д) a theme change is the #654 path again: veil, one resolve.
  const dark = isoPaperContext('B', 'view', true, { darkMode: true, theme: 'dark' });
  state.prepare('iso', dark);
  assert.equal(state.pending('iso', true), true, 'a theme change hides the stale classification');
  assert.equal(state.sync('iso', dark, resolver('dark', [250, 250, 250])), true);
  assert.deepEqual(calls, ['A', 'dark']);
  assert.deepEqual([...state.lightFloors(fills)], ['unfilled']);

  // (е) another card mode resolves once more.
  const plan = isoPaperContext('B', 'plan', true, { darkMode: true, theme: 'dark' });
  state.prepare('iso', plan);
  assert.equal(state.pending('iso', true), true);
  assert.equal(state.sync('iso', plan, resolver('mode', [250, 250, 250])), true);
  assert.deepEqual(calls, ['A', 'dark', 'mode']);

  // A trip to an editor and back is a mode change too, whatever floors it passes.
  const drawnView = isoPaperContext('C', 'view', false, light);
  const imageView = isoPaperContext('B', 'view', true, light);
  state.prepare('iso', imageView);
  state.sync('iso', imageView, resolver('view', themePaper));
  state.prepare('iso', drawnView);
  assert.equal(state.pending('iso', true), false);
  state.prepare('flat', isoPaperContext('B', 'plan', true, light));
  state.prepare('iso', imageView);
  assert.equal(state.pending('iso', true), true, 'back from the editor the paper is resolved again');
  assert.equal(state.sync('iso', imageView, resolver('back', themePaper)), true);
  assert.deepEqual(calls, ['A', 'dark', 'mode', 'view', 'back']);
});

test('#649 п.1 tile numbers are the lab units / 80 and the scale 1.12', () => {
  assert.equal(ISO_ICON_SCALE, 1.12);
  assert.deepEqual({ ...ISO_TILE }, {
    depth: 0.1, radius: 0.275, radiusOfHeight: 0.3, lift: 0.075, badgeGap: 0.075,
    shadowInset: 0.0375, frameWidth: 0.0625, frameOutset: 0.075,
  });
});

test('#649 п.1 edge colours: brightness/saturate of the body, dark bodies fixed, light floor lighter', () => {
  assert.equal(isoEdgeColor('#ffffff', 'light', false), '#b3b3b3');
  assert.equal(isoEdgeColor('#ffffff', 'light', true), '#d1d1d1');
  assert.equal(isoEdgeColor('#F0A00C', 'light', false), '#a07119');
  assert.equal(isoEdgeColor('#000000', 'light', false), '#5b5e5a', 'black body (luma < 70)');
  assert.equal(isoEdgeColor('#252525', 'dark', false), '#4a4a4a', 'dark core');
  assert.equal(isoEdgeColor('#252525', 'dark', true), '#4a4a4a', 'the floor does not lighten a dark edge');
  const css = isoTileStateCss();
  for (const [state, body] of Object.entries(ISO_STATE_BODIES)) {
    assert.match(css, new RegExp(`\\.dev\\.${state} \\{ --iso-body: ${body}; [^}]*--iso-edge: ${isoEdgeColor(body, 'light', false)};`));
    assert.match(css, new RegExp(`\\.dev\\.${state}\\.iso-floor-light \\{ --iso-edge: ${isoEdgeColor(body, 'light', true)}; \\}`));
    // CODE-REVIEW-649-r1 L3: the dark theme computes its own state edge.
    assert.match(css, new RegExp(`\\.dev\\.theme-dark\\.${state} \\{ [^}]*--iso-edge: ${isoEdgeColor(body, 'dark', false)}; \\}`));
    assert.match(css, new RegExp(`\\.dev\\.theme-dark\\.${state}\\.iso-floor-light \\{ --iso-edge: ${isoEdgeColor(body, 'dark', true)}; \\}`));
  }
});

test('#649 п.1 shadow table: all four theme × floor combinations (SPEC-REVIEW-649-r1 M1)', () => {
  const row = (t, f) => { const s = isoTileShadow(t, f); return [s.dy * 80, s.sigma * 80, s.opacityWhite, s.opacityTinted]; };
  assert.deepEqual(row('light', false), [30, 22, 0.34, 0.5]);
  assert.deepEqual(row('light', true), [34, 11, 0.3, 0.42]);
  assert.deepEqual(row('dark', false), [30, 22, 0.4, 0.4]);
  assert.deepEqual(row('dark', true), [34, 11, 0.4, 0.4]);
});

test('#649 п.2 light depth: lab length curve in wall heights, low sun = long', () => {
  const H = 84;
  assert.ok(Math.abs(isoSunDepth(90, H) - 408 * 0.55 / 218.8 * H) < 1e-9, 'noon: the lab base × 0.55');
  assert.ok(isoSunDepth(90, 1) >= 215 / 218.8 - 1e-12, 'never below the lab minimum');
  assert.ok(isoSunDepth(10, H) > isoSunDepth(40, H), 'low sun reaches further');
  assert.ok(isoSunDepth(0, H) <= 910 / 218.8 * H + 1e-9);
  const e = 30;
  const lab = Math.min(910, Math.max(215, 408 * (0.55 + 1.4 * Math.pow(1 - e / 90, 1.6))));
  assert.ok(Math.abs(isoSunDepth(e, H) - lab / 218.8 * H) < 1e-9);
});

test('#649 п.2 beams: same exterior windows as Flat, parallelogram along the sun, room clip, light floor', () => {
  const rooms = [{ id: 'r', poly: [[0, 0], [400, 0], [400, 400], [0, 400]] }, { id: 'n', poly: [[400, 0], [800, 0], [800, 400], [400, 400]] }];
  // A south window (bottom wall, y = 400) and an interior window between the rooms.
  const windows = [
    { id: 'south', x: 200, y: 400, angle: 0, length: 80 },
    { id: 'interior', x: 400, y: 200, angle: 90, length: 80 },
  ];
  const base = { rooms, windows, azimuth: 200, elevation: 30, northDeg: 0, wallHeight: 84 };
  const beams = computeIsoSunBeams(base);
  assert.deepEqual(beams.map((b) => b.openingId), ['south'], 'interior windows never light');
  const [beam] = beams;
  assert.deepEqual(beam.normal.map((v) => Math.round(v)), [0, -1], 'light enters the room');
  assert.ok(Math.abs(beam.depth - isoSunDepth(30, 84)) < 1e-9);
  const lateral = beam.shift[0] / -beam.shift[1];
  assert.ok(Math.abs(lateral - Math.tan(20 * Math.PI / 180)) < 1e-6, 'oblique along the real sun, not the normal');
  assert.ok(beam.polys.every((poly) => poly.every(([x, y]) => x >= -1e-6 && x <= 400 + 1e-6 && y >= -1e-6 && y <= 400 + 1e-6)),
    'clipped to the room');
  assert.equal(beam.lightFloor, false);
  assert.equal(computeIsoSunBeams({ ...base, lightFloorRooms: new Set(['r']) })[0].lightFloor, true);
  assert.deepEqual(computeIsoSunBeams({ ...base, elevation: -1 }), [], 'night');
  assert.deepEqual(computeIsoSunBeams({ ...base, azimuth: 20 }), [], 'the sun behind the wall');
  // A wall face moves the base to the inner face (half the wall depth inward).
  const faced = computeIsoSunBeams({ ...base, wallDepthByOpening: { south: 20 } })[0];
  assert.equal(Math.round(faced.a[1]), 390);
});

test('#1024 ISO sunlight masks shares without shortening the parent gradient or inventing internal rims',()=>{
 const window={id:'south',x:200,y:400,angle:0,length:80};
 const input={rooms:[{id:'r',poly:[[0,0],[400,0],[400,400],[0,400]]}],windows:[window],
  azimuth:180,elevation:30,northDeg:0,wallHeight:84,lightFloorRooms:new Set(['r'])};
 const [full]=computeIsoSunBeams(input);
 const run=mask=>computeIsoSunBeams({...input,windows:[{...window,mask}]});
 assert.deepEqual(run([[0,1]]),[full]);assert.deepEqual(run([]),[]);
 const [half]=run([[0,.5]]),[middle]=run([[.25,.75]]);
 for(const beam of [half,middle]){
  for(const key of ['a','b','shift','normal','depth'])assert.deepEqual(beam[key],full[key]);
  assert.deepEqual(beam.clipPolys,beam.polys,'the sill and outer streaks use the same mask as the fill');
 }
 assert.ok(half.polys.flat().every(([x])=>x<=200+1e-8));
 assert.ok(half.polys.flat().some(([x])=>Math.abs(x-160)<1e-8));
 assert.ok(middle.polys.flat().every(([x])=>x>=180-1e-8&&x<=220+1e-8));
 const [separated]=run([[0,.25],[.75,1]]);
 assert.equal(separated.polys.length,2);assert.deepEqual(separated.a,full.a);assert.deepEqual(separated.b,full.b);
});

/**
 * #732: an overlay fixture names only fields of the production input type;
 * test/iso-overlay-fixture-types.test.mjs typechecks this file.
 * @typedef {{ [K in keyof import('../src/iso-scene-geometry.js').IsoOverlaySceneInput]?: unknown }} OverlaySceneFixture
 */

test('#649 AC3 layout and collisions see the 2.5D tile size (× ISO_ICON_SCALE)', async () => {
  const { buildIsoOverlayRenderScene, isoRaisedOverlayHalfSize } = await import('../test-build/iso-scene-geometry.js');
  const { iconUnit } = await import('../test-build/space-geometry.js');
  const {isoCameraFor,projectPlanPoint,unprojectFloorPoint}=await import('../test-build/iso-projection.js');
  const presentation = { scale: 1, pulse: { animated: false }, classes: [], supplemental: [] };
  const space = {
    id: 'floor', title: 'Floor', cellCm: 5, vb: [0, 0, 1000, 1000], bg: null,
    rooms: [{ id: 'r', poly: [[0, 0], [1000, 0], [1000, 1000], [0, 1000]] }],
    wall_segments: [], room_drafts: [], partitions: [], wall_columns: [],
  };
  /** @type {OverlaySceneFixture} */
  const input = {
    space, devices: [{ id: 'd1' }], openings: [],
    display: { showNames: false, cardFontScale: 1 },
    structure: { topPath: '', topFaces: [], sides: [], contactPath: '', edgeCount: 0 },
    iconPct: 3, deviceBasePct: 3, showLqi: false, cellCm: 5, kioskIconScale: 1, kioskFontScale: 1,
    positionOf: () => ({ x: 500, y: 500 }),
    presentationOf: () => presentation, labelPositionOf: () => ({ x: 0, y: 0 }), labelScaleOf: () => 1,
    openingEntityAvailable: () => true, openingWallIndex: () => ({ adjacencyEps: 0.1, edges: [] }),
  };
  const base = 3 * iconUnit(space) / 100;
  const flat = isoRaisedOverlayHalfSize({ kind: 'device', core: base, presentation });
  for(const rotation of [0,90,180,270]) for(const floorAlignedMarkers of [false,true]) {
    const camera=isoCameraFor(rotation);
    /** @type {OverlaySceneFixture} */ const rotatedInput={...input,camera,floorAlignedMarkers};
    const scene=buildIsoOverlayRenderScene(rotatedInput);
    const footprint=scene.devices.get('d1').footprint;
    const expected=isoRaisedOverlayHalfSize({kind:'device',
      core:base*(floorAlignedMarkers?1:ISO_ICON_SCALE),presentation});
    // Screen AABBs widen under yaw. Collision dimensions are checked back
    // in plan space; height translation cannot change their span.
    const local=footprint.map(point=>unprojectFloorPoint(point,camera));
    const span=(points,axis)=>Math.max(...points.map(p=>p[axis]))-Math.min(...points.map(p=>p[axis]));
    for(const axis of [0,1])assert.ok(Math.abs(span(local,axis)/2-expected[axis])<1e-6);
    const projected=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>
      projectPlanPoint([500+x*expected[0],500+y*expected[1]],0,camera));
    for(const axis of [0,1])assert.ok(Math.abs(span(footprint,axis)-span(projected,axis))<1e-6);
    if(!floorAlignedMarkers)assert.ok(span(local,0)/2>flat[0]*1.1,
      'legacy raised tiles retain their 1.12 collision scale');
    else assert.ok(Math.abs(span(local,0)/2-flat[0])<1e-6,
      'the accepted floor-aligned product keeps its actual uninflated marker scale');
  }
});

test('#649 AC7 the 2.5D beam is cut by the same physical bodies as Flat, on the far side of the body', () => {
  const rooms = [{ id: 'r', poly: [[0, 0], [400, 0], [400, 400], [0, 400]] }];
  const windows = [{ id: 'south', x: 200, y: 400, angle: 0, length: 80 }];
  // Sun due south: the light goes straight north (−y) from the south window.
  const base = { rooms, windows, azimuth: 180, elevation: 30, northDeg: 0, wallHeight: 84 };
  const inside = (p, poly) => {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i]; const [xj, yj] = poly[j];
      if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  };
  const lit = (beam, p) => beam.polys.some((poly) => inside(p, poly));
  const area = (beam) => beam.polys.reduce((sum, poly) => sum + Math.abs(poly.reduce((s, p, i) => {
    const q = poly[(i + 1) % poly.length];
    return s + p[0] * q[1] - q[0] * p[1];
  }, 0)) / 2, 0);
  const [open] = computeIsoSunBeams(base);
  assert.ok(open.depth > 150, 'the beam reaches past the body');
  for (const p of [[200, 360], [200, 250], [170, 250]]) assert.ok(lit(open, p), `lit without a body at ${p}`);
  // A column in the middle of the beam, 80–100 units into the room.
  const column = [[190, 300], [210, 300], [210, 320], [190, 320]];
  const [cut] = computeIsoSunBeams({ ...base, occluders: [column] });
  assert.ok(lit(cut, [200, 360]), 'between the window and the body the floor stays lit');
  assert.ok(!lit(cut, [200, 250]), 'behind the body, away from the sun, the floor is in shadow');
  assert.ok(lit(cut, [170, 250]), 'beside the shadow the beam goes on');
  assert.ok(area(cut) < area(open) - 20 * 50, 'the shadow runs along the whole remaining beam');
});


test('#1631 sunlight uses the visible vertical span and real direction of the aperture', () => {
  const rooms = [{ id: 'r', poly: [[0, 0], [400, 0], [400, 400], [0, 400]] },
    { id: 'n', poly: [[400, 0], [800, 0], [800, 400], [400, 400]] }];
  const windows = [
    { id: 'south', x: 200, y: 400, angle: 0, length: 80, mask: [[0, .25], [.75, 1]] },
    { id: 'door', x: 310, y: 400, angle: 0, length: 40 },
    { id: 'internal', x: 400, y: 200, angle: 90, length: 80 },
  ];
  const base = { rooms, windows, azimuth: 200, elevation: 30, northDeg: 0, wallHeight: 84,
    sillHeightByOpening: { south: 34, door: 0, internal: 10 },
    topHeightByOpening: { south: 91, door: 70, internal: 90 },
    wallDepthByOpening: { south: 20, door: 20 } };
  const beams = computeIsoSunLights(base);
  assert.deepEqual(beams.map(b => [b.openingId, b.interval, b.bottom, b.top]),
    [['south', 0, 34, 84], ['south', 1, 34, 84], ['door', 0, 0, 70]]);
  assert.deepEqual(beams.map(b => [b.a, b.b]), [
    [[160, 410], [180, 410]], [[220, 410], [240, 410]], [[290, 410], [330, 410]],
  ], 'the rays start at the exterior face so that the glazed doorway is lit throughout');
  assert.deepEqual(beams[0].direction, beams[2].direction);
  assert.ok(Math.abs(beams[0].direction[1] - .5) < 1e-6);
  assert.deepEqual(computeIsoSunLights({ ...base, wallHeight: 30 }).map(b => b.openingId), ['door']);
  assert.deepEqual(computeIsoSunLights({ ...base, elevation: -1 }), []);
  assert.deepEqual(computeIsoSunLights({ ...base, azimuth: 20 }), []);
});

test('#1631 room receivers include a thick reveal and respect local bodyless barriers', () => {
  const rooms = [
    { id: 'inside', poly: [[0, 0], [350, 0], [350, 400], [0, 400]] },
    { id: 'neighbour', poly: [[350, 0], [600, 0], [600, 400], [350, 400]] },
  ];
  const windows = [{ id: 'glazing', x: 0, y: 250, angle: 90, length: 160 }];
  const [source] = computeIsoSunLights({ rooms, windows, azimuth: 270, elevation: 20, northDeg: 0,
    wallHeight: 140, wallDepthByOpening: { glazing: 20 }, sillHeightByOpening: { glazing: 40 },
    topHeightByOpening: { glazing: 110 },
    zeroWalls: { barriers: [[150, 200, 150, 310], [-25, 100, -25, 375]], contour: [] } });
  assert.ok(source);
  // Paths are polygon-clipping rings encoded with M/L/Z and rendered even/odd.
  const lit = point => source.receiverPaths.some(path => [...path.matchAll(/M ([^Z]+)Z/g)]
    .filter(([, ring]) => pointInPolygon(point, ring.trim().split(' L ').map(pair => pair.split(' ').map(Number))))
    .length % 2 === 1);
  assert.ok(lit([-5, 250]), 'the reveal remains a receiver');
  assert.ok(lit([130, 250]), 'the wall outside the emitting plane cannot darken the room');
  assert.ok(!lit([220, 250]), 'a solid zero-thickness barrier casts its shadow in the host room');
  assert.ok(lit([220, 140]), 'the shadow does not darken points beside the barrier');
  assert.ok(!lit([375, 250]), 'the host domain stops at the adjacent room');
});

test('#1631 shadow atlas keeps source indices without overlapping aperture tiles and cube faces', () => {
  const solar = [false, true, false, true, ...Array(35).fill(false), true];
  const { dimension, tiles } = packShadowAtlas(solar);
  const occupied = new Set();
  assert.equal(tiles.length, solar.length);
  for (const [index, [x, y, span]] of tiles.entries()) {
    assert.equal(span, solar[index] ? 4 : 1);
    assert.ok(x >= 0 && y >= 0 && x + span <= dimension && y + span <= dimension);
    for (let row = y; row < y + span; row++) for (let column = x; column < x + span; column++) {
      const cell = row * dimension + column;
      assert.ok(!occupied.has(cell));
      occupied.add(cell);
    }
  }
  assert.deepEqual(packShadowAtlas(solar), { dimension, tiles });
});
