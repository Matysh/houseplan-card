import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ISO_OPENING_FRAME_THICKNESS_RATIO, ISO_OPENING_GEOMETRY_POLICY,
  ISO_OPENING_LEAF_THICKNESS_RATIO,
  buildIsoOpeningBasis, isoOpeningBounds, isoOpeningMasonry, projectIsoOpening,
  projectIsoOpeningStructure, resolveIsoDecoration,
} from '../test-build/iso-openings.js';
import { openingAmount } from '../test-build/logic.js';
import { ISO_CAMERA, ISO_WALL_HEIGHT, projectPlanPoint, isoCameraDepth } from '../test-build/iso-projection.js';
import { GRID_PITCH } from '../test-build/canvas-constants.js';

// This reference fixture represents 20 cm as 12 plan units at the 140 cm wall cut.
const opening = (patch = {}) => ({
  id: 'op-1', sourceIndex: 0, type: 'door', x: 100, y: 80,
  angle: 0, length: 60, flipH: false, flipV: false, topShift: 12,
  face: { ox: 0, oy: 5, cm: 20, side: 1 }, ...patch,
});

test('#1024 mixed window leaves have independent volume poses and a parallel top translation', () => {
  const input = opening({ type:'window', length:120, topShift:20, opening_features:{version:1,side:'negative',leaves:[
    {id:'left',hinge:'start'}, {id:'upper',hinge:'top'}, {id:'right',hinge:'end'},
  ]} });
  const before = structuredClone(input), basis = buildIsoOpeningBasis(input);
  assert.equal(basis.leaves.length, 3);
  assert.deepEqual(basis.leaves.map(leaf=>leaf.closedVector), [[40,0],[40,0],[-40,0]]);
  assert.equal(basis.leaves[0].turnDeg, -65);
  assert.equal(basis.leaves[2].turnDeg, 65);
  assert.equal(basis.leaves[1].turnDeg, 0);
  assert.deepEqual(basis.leaves[1].translation, [0,-20]);
  const closed = projectIsoOpening(basis,[0,0,0]);
  const mixed = projectIsoOpening(basis,[0,1,0]);
  assert.deepEqual(mixed[0],closed[0]); assert.deepEqual(mixed[2],closed[2]);
  assert.notEqual(mixed[1].d,closed[1].d);
  assert.deepEqual(input,before);
  const bounds = isoOpeningBounds([basis]);
  for(const leaf of basis.leaves) for(const point of [leaf.hinge, leaf.translation
    ? leaf.hinge.map((value,i)=>value+leaf.translation[i]):leaf.hinge]) {
    assert.ok(point[0]>=bounds.x && point[0]<=bounds.x+bounds.w);
    assert.ok(point[1]>=bounds.y && point[1]<=bounds.y+bounds.h);
  }
});

test('#1024 slide volume uses one full panel on the already resolved physical face', () => {
  for(const type of ['door','gate']) for(const slide_direction of ['start','end']) {
    const basis = buildIsoOpeningBasis(opening({type,opening_features:{version:1,mechanism:'slide',slide_direction}}));
    assert.equal(basis.leaves.length,1);
    assert.deepEqual(basis.leaves[0].hinge,basis.face.selectedStart);
    assert.deepEqual(basis.leaves[0].closedVector,[60,0]);
    assert.equal(basis.leaves[0].turnDeg,0);
    assert.deepEqual(basis.leaves[0].translation,[slide_direction==='end'?60:-60,0]);
  }
});

test('#1662 a lift gate keeps its physical aperture and clips its translating assembly vertically', () => {
  const basis = buildIsoOpeningBasis(opening({ type: 'gate', opening_features: {
    version: 1, mechanism: 'slide', slide_direction: 'up',
  } }));
  const [closed] = projectIsoOpening(basis, 0, ISO_CAMERA, true);
  const [halfOpen] = projectIsoOpening(basis, .5, ISO_CAMERA, true);
  const [open] = projectIsoOpening(basis, 1, ISO_CAMERA, true);
  const from = closed.surfaces.find(surface => surface.kind === 'leaf-front').points;
  const half = halfOpen.surfaces.find(surface => surface.kind === 'leaf-front').points;
  const after = closed.lift.surfacesAt(.25).find(surface => surface.kind === 'leaf-front').points;
  const top = basis.leaves[0].top;
  assert.equal(closed.lift.amount, 0);
  assert.equal(open.lift.amount, 1);
  assert.deepEqual(open.surfaces, []);
  assert.deepEqual(from.map(({point}) => point), half.map(({point}) => point));
  assert.equal(Math.min(...half.map(({z}) => z)), top / 2);
  assert.equal(Math.max(...half.map(({z}) => z)), top);
  assert.equal(Math.min(...after.map(({z}) => z)), top / 4);
  assert.equal(basis.apertureTop, top);
  assert.deepEqual(basis.axis.center, [100, 80]);
});

test('lift gate pull stays horizontal and centred below the first rail on both faces', () => {
  for (const angle of [0, 90, 37]) {
    const basis = buildIsoOpeningBasis(opening({ type: 'gate', angle, length: 180,
      opening_features: { version: 1, mechanism: 'slide', slide_direction: 'up' } }));
    const [closed] = projectIsoOpening(basis, 0, ISO_CAMERA, true);
    const {hinge, top, bottom} = basis.leaves[0];
    const [ux, uy] = basis.axis.tangent;
    for (const amount of [0, .35, .75]) {
      const surfaces = closed.lift.surfacesAt(amount);
      const hardware = surfaces.filter(s => s.kind === 'door-handle').flatMap(s => s.points);
      const firstRail = Math.min(...surfaces.filter(s => s.kind === 'gate-rail').flatMap(s => s.points.map(p => p.z)));
      for (const side of [-1, 1]) {
        const points = hardware.filter(({point:[x,y]}) => side * ((y-hinge[1])*ux - (x-hinge[0])*uy) > 0);
        const along = points.map(({point:[x,y]}) => (x-hinge[0])*ux + (y-hinge[1])*uy);
        const min = Math.min(...along), max = Math.max(...along);
        const low = Math.min(...points.map(p => p.z)), high = Math.max(...points.map(p => p.z));
        assert.ok(points.length && Math.abs((min + max)/2 - 90) < 1e-6);
        assert.ok(max - min > high - low);
        assert.ok(low > bottom + amount*(top-bottom) && high < firstRail);
      }
    }
  }
});

test('door basis is immutable and live amount preserves the exact jamb anchor', () => {
  const basis = buildIsoOpeningBasis(opening());
  assert.equal(Object.isFrozen(basis.leaves), true);
  const closed = projectIsoOpening(basis, 0)[0];
  const open = projectIsoOpening(basis, 1)[0];
  const hinge = projectPlanPoint(basis.leaves[0].hinge, basis.leaves[0].bottom)
    .map((value) => Number(value.toFixed(4))).join(' ');
  assert.match(closed.d, new RegExp(`^M ${hinge.replace('.', '\\.')}`));
  assert.match(open.d, new RegExp(`^M ${hinge.replace('.', '\\.')}`));
  assert.notEqual(open.d, closed.d);
  assert.deepEqual(basis.leaves[0].hinge, basis.face.oppositeStart,
    'the derived swing opens toward the negative face independently of the old reveal face');
  assert.equal(basis.leaves[0].top, ISO_WALL_HEIGHT * 0.92);
  assert.equal(basis.leaves[0].turnDeg, -50);
});

test('Stage 4 basis freezes the real axis, physical face depth and jamb endpoints', () => {
  const basis = buildIsoOpeningBasis(opening());
  assert.equal(Object.isFrozen(basis), true);
  assert.equal(Object.isFrozen(basis.axis), true);
  assert.equal(Object.isFrozen(basis.face), true);
  assert.equal(Object.isFrozen(basis.reveals), true);
  assert.equal(Object.isFrozen(basis.axis.start), true);
  assert.deepEqual(basis.axis, {
    center: [100, 80],
    tangent: [1, 0],
    normal: [0, 1],
    start: [70, 80],
    end: [130, 80],
  });
  assert.deepEqual(basis.face, {
    side: 1,
    cm: 20,
    depth: 10,
    offset: [0, 5],
    selectedStart: [70, 85],
    selectedEnd: [130, 85],
    oppositeStart: [70, 75],
    oppositeEnd: [130, 75],
  });
  assert.deepEqual(basis.reveals, [
    { jamb: 0, center: [70, 80], selected: [70, 85], opposite: [70, 75] },
    { jamb: 1, center: [130, 80], selected: [130, 85], opposite: [130, 75] },
  ]);
  assert.equal(basis.leafThickness, ISO_WALL_HEIGHT * ISO_OPENING_LEAF_THICKNESS_RATIO);
  assert.equal(basis.frameThickness, ISO_WALL_HEIGHT * ISO_OPENING_FRAME_THICKNESS_RATIO);

  const rotated = buildIsoOpeningBasis(opening({
    angle: 90,
    face: { ox: -5, oy: 0, cm: 20, side: 1 },
  }));
  assert.ok(Math.abs(rotated.axis.start[0] - 100) < 1e-9);
  assert.ok(Math.abs(rotated.axis.start[1] - 50) < 1e-9);
  assert.ok(Math.abs(rotated.axis.end[0] - 100) < 1e-9);
  assert.ok(Math.abs(rotated.axis.end[1] - 110) < 1e-9);
  assert.equal(rotated.face.depth, 10);
});

test('door and gate expose matte fixed-thickness leaf prisms plus real jamb reveals', () => {
  for (const type of ['door', 'gate']) {
    const basis = buildIsoOpeningBasis(opening({ type }));
    const structure = projectIsoOpeningStructure(basis);
    assert.equal(Object.isFrozen(structure), true);
    assert.equal(structure.filter((surface) => surface.kind === 'jamb-reveal').length, 2);
    assert.equal(structure.every((surface) => surface.material === 'reveal'), true);
    assert.deepEqual(
      structure.filter((surface) => surface.kind === 'jamb-reveal')
        .map((surface) => surface.jamb).sort(),
      [0, 1],
    );

    const panels = projectIsoOpening(basis, 0.5);
    assert.equal(panels.length, type === 'gate' ? 2 : 1);
    for (const panel of panels) {
      assert.equal(panel.material, 'matte-leaf');
      assert.equal(panel.thickness, basis.leafThickness);
      assert.equal(Object.isFrozen(panel), true);
      assert.equal(Object.isFrozen(panel.surfaces), true);
      assert.equal(panel.surfaces.filter((surface) => surface.kind === 'leaf-front').length, 1);
      assert.equal(panel.surfaces.filter((surface) => surface.kind === 'leaf-back').length, 1);
      assert.deepEqual(
        panel.surfaces.filter((surface) => surface.kind === 'leaf-edge')
          .map((surface) => surface.edge).sort(),
        ['hinge', 'tip'],
      );
      assert.equal(panel.surfaces.filter((surface) => surface.kind === 'leaf-top').length, 1);
      assert.equal(panel.surfaces.every((surface) => surface.material === 'matte-leaf'), true);
    }
  }
});

test('window separates neutral fixed/sash frames from blue glass above the sill', () => {
  const basis = buildIsoOpeningBasis(opening({ type: 'window' }));
  assert.deepEqual(basis.windowProfile, {
    handleSides: [false, false],
    frameBottom: ISO_WALL_HEIGHT * 0.38,
    frameTop: ISO_WALL_HEIGHT,
    sashBottom: 53.2 * .6,
    sashTop: ISO_WALL_HEIGHT,
    glassBottom: 53.2 * .6,
    glassTop: ISO_WALL_HEIGHT,
    member: ISO_WALL_HEIGHT * 0.05,
  });
  const structure = projectIsoOpeningStructure(basis);
  assert.equal(structure.filter((surface) => surface.kind === 'jamb-reveal').length, 2);
  assert.equal(structure.filter((surface) => surface.kind === 'window-frame-side').length, 4);
  assert.equal(structure.filter((surface) => surface.kind === 'window-frame-top').length, 2);
  assert.equal(structure.filter((surface) => surface.kind === 'window-sill').length, 1);
  assert.equal(structure.filter((surface) => surface.kind.startsWith('window-'))
    .every((surface) => ['light-frame', 'light-sill'].includes(surface.material)), true);

  const panels = projectIsoOpening(basis, 0.5);
  assert.equal(panels.length, 2);
  assert.equal(panels.every((panel) => panel.material === 'light-window'
    && panel.thickness === 0
    && panel.surfaces.length === 7
    && panel.surfaces.filter((surface) => surface.material === 'light-frame').length === 4
    && panel.surfaces.filter((surface) => surface.material === 'glass-side').length === 2
    && panel.surfaces.filter((surface) => surface.material === 'glass-top').length === 1), true);
  assert.equal(panels.flatMap((panel) => panel.surfaces)
    .filter((surface) => surface.material.startsWith('glass'))
    .every((surface) => ['window-glass', 'window-glass-top'].includes(surface.kind)), true);
});

test('live projection is O(leaves)-only and cannot mutate the structural Stage 4 basis', () => {
  const basis = buildIsoOpeningBasis(opening({ type: 'gate', flipV: true }));
  const snapshot = structuredClone(basis);
  const structure = projectIsoOpeningStructure(basis);
  const closed = projectIsoOpening(basis, 0);
  const open = projectIsoOpening(basis, 1);
  assert.notDeepEqual(open.map((panel) => panel.surfaces), closed.map((panel) => panel.surfaces));
  assert.deepEqual(projectIsoOpeningStructure(basis), structure);
  assert.deepEqual(basis, snapshot);
});

test('window and gate retain two leaves with reviewed height and turn policies', () => {
  const windowBasis = buildIsoOpeningBasis(opening({ type: 'window' }));
  const gateBasis = buildIsoOpeningBasis(opening({ type: 'gate', flipV: true }));
  assert.equal(windowBasis.leaves.length, 2);
  assert.equal(ISO_OPENING_GEOMETRY_POLICY.revision, 4);
  assert.equal(windowBasis.leaves.every((leaf) => leaf.bottom === 53.2 * .6
    && leaf.top === ISO_WALL_HEIGHT && Math.abs(leaf.turnDeg) === 65), true);
  assert.deepEqual(gateBasis.leaves.map((leaf) => Math.abs(leaf.turnDeg)), [10, 10]);
  assert.equal(gateBasis.leaves.every((leaf) => leaf.top === ISO_WALL_HEIGHT), true);
  assert.equal(projectIsoOpening(gateBasis, 1).length, 2);
});

test('paired window leaves open toward their resolved exterior face in every orientation', () => {
  for (const angle of [0, 90, 180, 270, 37]) {
    const radians = angle * Math.PI / 180;
    const normal = [-Math.sin(radians), Math.cos(radians)];
    for (const flipV of [false, true]) for (const flipH of [false, true]) {
      const side = flipV ? 1 : -1;
      const basis = buildIsoOpeningBasis(opening({
        type: 'window', angle, flipV, flipH,
        face: { ox: normal[0] * side * 5, oy: normal[1] * side * 5, cm: 20, side },
      }));
      for (const leaf of basis.leaves) {
        const turn = leaf.turnDeg * Math.PI / 180;
        const swingNormal = (leaf.quarterVector[0] * Math.sin(turn)) * normal[0]
          + (leaf.quarterVector[1] * Math.sin(turn)) * normal[1];
        assert.ok(swingNormal * side > 0,
          `angle=${angle} flipH=${flipH} flipV=${flipV} leaf=${leaf.leaf}`);
      }
    }
  }
});

test('passages and swing or slide gates follow the cut unless the opening height is fixed', () => {
  const unitsPerCm = GRID_PITCH / 5;
  const motion = direction => ({ version: 1, mechanism: 'slide', slide_direction: direction });
  for (const [type, opening_features] of [['passage'], ['gate'], ['gate', motion('start')], ['gate', motion('end')]]) {
    for (const height_cm of [undefined, 140]) {
      const input = opening({ type, height_cm, topShift: 20 * unitsPerCm, opening_features });
      for (const cut of [95, 140, 220]) {
        const wallHeight = cut * unitsPerCm;
        const basis = buildIsoOpeningBasis(input, wallHeight, undefined, ISO_WALL_HEIGHT);
        const apertureTop = Math.min(height_cm ?? cut, cut) * unitsPerCm;
        assert.equal(basis.apertureTop, apertureTop);
        assert.equal(basis.actualTop, (height_cm ?? cut) * unitsPerCm);
        const masonry = isoOpeningMasonry(basis);
        if (height_cm !== undefined && height_cm < cut) {
          assert.equal(masonry.bottom, apertureTop);
          assert.equal(masonry.top, wallHeight);
        } else {
          assert.equal(masonry, null);
        }
        const structure = projectIsoOpeningStructure(basis, ISO_CAMERA, true);
        assert.equal(structure.some(surface => surface.kind === 'opening-lintel-underside'), !!masonry);
        const jambs = structure.filter(surface => surface.kind === 'jamb-reveal');
        assert.equal(jambs.length, 2);
        for (const jamb of jambs) assert.equal(Math.max(...jamb.points.map(point => point.z)), apertureTop);
        const [closed, open] = [0, 1].map(amount => projectIsoOpening(basis, amount, ISO_CAMERA, true));
        assert.equal(closed.length, type === 'passage' ? 0 : opening_features ? 1 : 2);
        if (type !== 'passage') assert.notDeepEqual(open.map(panel => panel.d), closed.map(panel => panel.d));
        for (const panel of [...closed, ...open]) {
          const renderedTop = Math.max(...panel.surfaces.flatMap(surface => surface.points.map(point => point.z)));
          assert.equal(renderedTop, apertureTop);
        }
      }
    }
  }
});

test('door swing position and gate face selection leave the saved axes unchanged', () => {
  const selected = buildIsoOpeningBasis(opening());
  const oppositeResolvedFace = buildIsoOpeningBasis(opening({
    face: { ox: 0, oy: -5, side: -1 },
  }));
  assert.deepEqual(selected.axis, oppositeResolvedFace.axis,
    'the saved centreline axis remains canonical');
  assert.deepEqual(selected.leaves[0].hinge, selected.face.oppositeStart);
  assert.deepEqual(oppositeResolvedFace.leaves[0].hinge, oppositeResolvedFace.face.selectedStart);
  assert.deepEqual(oppositeResolvedFace.leaves, selected.leaves,
    'automatic swing uses the same negative face for either reveal reference');

  const flippedPositive = buildIsoOpeningBasis(opening({ flipV: true }));
  const flippedNegative = buildIsoOpeningBasis(opening({
    flipV: true, face: { ox: 0, oy: -5, side: -1 },
  }));
  assert.deepEqual(flippedPositive.leaves[0].hinge, flippedPositive.face.selectedStart);
  assert.deepEqual(flippedNegative.leaves[0].hinge, flippedNegative.face.oppositeStart);
  assert.deepEqual(flippedPositive.leaves[0].closedVector, selected.leaves[0].closedVector);
  assert.equal(
    flippedPositive.leaves[0].quarterVector[1],
    -selected.leaves[0].quarterVector[1],
    'flip mirrors the direction and automatic placement follows it',
  );

  const gate = buildIsoOpeningBasis(opening({ type: 'gate' }));
  const gateFlipped = buildIsoOpeningBasis(opening({
    type: 'gate', flipV: true, face: { ox: 0, oy: -5, side: -1 },
  }));
  assert.equal(gate.leaves[0].hinge[1], 85);
  assert.equal(gateFlipped.leaves[0].hinge[1], 75);
  assert.deepEqual(gate.leaves.map((leaf) => leaf.turnDeg), [10, -10]);
  assert.deepEqual(gateFlipped.leaves.map((leaf) => leaf.turnDeg), [-10, 10]);
  assert.notDeepEqual(
    projectIsoOpening(gate, 1).map((panel) => panel.d),
    projectIsoOpening(gateFlipped, 1).map((panel) => panel.d),
    'flip changes both the selected face and outward turn',
  );
});

test('door and gate face matrix keeps every live state on the selected physical hinge', () => {
  for (const type of ['door', 'gate']) {
    for (const angle of [0, 90, 37]) {
      const radians = angle * Math.PI / 180;
      const normal = [-Math.sin(radians), Math.cos(radians)];
      for (const side of [-1, 1]) {
        for (const flipH of [false, true]) {
          const basis = buildIsoOpeningBasis(opening({
            type, angle, flipH,
            face: { ox: normal[0] * 5 * side, oy: normal[1] * 5 * side, side },
          }));
          for (const leaf of basis.leaves) {
            const atEnd = flipH === (leaf.leaf === 0);
            const opposite = type === 'door' && side === 1;
            const expected = opposite
              ? atEnd ? basis.face.oppositeEnd : basis.face.oppositeStart
              : atEnd ? basis.face.selectedEnd : basis.face.selectedStart;
            assert.deepEqual(leaf.hinge, expected,
              `${type} angle=${angle} side=${side} flipH=${flipH} leaf=${leaf.leaf}`);
          }
          for (const amount of [0, 0.5, 1]) {
            const panels = projectIsoOpening(basis, amount);
            assert.equal(panels.length, basis.leaves.length);
            assert.ok(panels.every((panel) => panel.surfaces.length === 5
              && panel.surfaces.every((surface) => Number.isFinite(surface.depth)
                && Number.isFinite(surface.cameraDepth)
                && !/NaN|Infinity/.test(surface.d))),
            `${type} angle=${angle} side=${side} flipH=${flipH} amount=${amount}`);
          }
        }
      }
    }
  }
});

test('passage keeps the wall cut but never creates an isometric panel', () => {
  const passageBasis = buildIsoOpeningBasis(opening({ type: 'passage' }));
  assert.deepEqual(passageBasis.leaves, []);
  assert.deepEqual(passageBasis.reveals, []);
  assert.deepEqual(projectIsoOpening(passageBasis, 0), []);
  assert.deepEqual(projectIsoOpening(passageBasis, 1), []);
  assert.deepEqual(projectIsoOpeningStructure(passageBasis), []);
  assert.equal(isoOpeningBounds([passageBasis]), null);
});

test('state-independent opening bounds contain closed and open leaf tips', () => {
  const basis = buildIsoOpeningBasis(opening());
  const bounds = isoOpeningBounds([basis]);
  assert.ok(bounds);
  for (const amount of [0, 0.5, 1]) {
    const panel = projectIsoOpening(basis, amount)[0];
    assert.match(panel.d, /^M /);
  }
  const leaf = basis.leaves[0];
  assert.ok(bounds.x <= leaf.hinge[0] - 60 && bounds.x + bounds.w >= leaf.hinge[0] + 60);
  assert.ok(bounds.y <= leaf.hinge[1] - 60 && bounds.y + bounds.h >= leaf.hinge[1] + 60);
  assert.equal(isoOpeningBounds([]), null);
});

test('flipH and flipV independently mirror their exact structural axes', () => {
  const normal = buildIsoOpeningBasis(opening());
  const horizontal = buildIsoOpeningBasis(opening({ flipH: true }));
  const vertical = buildIsoOpeningBasis(opening({ flipV: true }));
  const both = buildIsoOpeningBasis(opening({ flipH: true, flipV: true }));
  const signature = (basis) => {
    const leaf = basis.leaves[0];
    const clean = (point) => point.map((value) => Math.abs(value) < 1e-9 ? 0 : value);
    return {
      hinge: clean(leaf.hinge),
      closedVector: clean(leaf.closedVector),
      quarterVector: clean(leaf.quarterVector),
    };
  };
  assert.deepEqual(signature(normal), {
    hinge: [70, 75], closedVector: [60, 0], quarterVector: [0, 60],
  });
  assert.deepEqual(signature(horizontal), {
    hinge: [130, 75], closedVector: [-60, 0], quarterVector: [0, 60],
  });
  assert.deepEqual(signature(vertical), {
    hinge: [70, 85], closedVector: [60, 0], quarterVector: [0, -60],
  });
  assert.deepEqual(signature(both), {
    hinge: [130, 85], closedVector: [-60, 0], quarterVector: [0, -60],
  });
});

test('HA state changes only projected leaves', () => {
  const normal = buildIsoOpeningBasis(opening());
  const basisSnapshot = structuredClone(normal);
  const noContact = projectIsoOpening(normal, openingAmount('door', null));
  const unavailable = projectIsoOpening(normal, openingAmount('door', 'unavailable'));
  const closed = projectIsoOpening(normal, openingAmount('door', 'off'));
  const inverted = projectIsoOpening(normal, openingAmount('door', 'off', true));
  assert.deepEqual(unavailable, noContact);
  assert.notDeepEqual(closed, inverted);
  assert.deepEqual(normal, basisSnapshot);
});

test('decoration degradation never removes structure or creates floating panels', () => {
  assert.deepEqual(resolveIsoDecoration({
    showBorders: true, hideOpenings: false, filtersSupported: true, forcedColors: false,
  }), {
    structural: true, panels: true, shadows: true, materialNuance: true, floorSymbols: false,
  });
  assert.deepEqual(resolveIsoDecoration({
    showBorders: true, hideOpenings: false, filtersSupported: false, forcedColors: false,
  }), {
    structural: true, panels: true, shadows: false, materialNuance: false, floorSymbols: false,
  });
  assert.deepEqual(resolveIsoDecoration({
    showBorders: true, hideOpenings: false, filtersSupported: true, forcedColors: true,
  }), {
    structural: true, panels: true, shadows: false, materialNuance: false, floorSymbols: false,
  });
  assert.deepEqual(resolveIsoDecoration({
    showBorders: false, hideOpenings: false, filtersSupported: true, forcedColors: false,
  }), {
    structural: false, panels: false, shadows: false, materialNuance: false, floorSymbols: true,
  });
  assert.deepEqual(resolveIsoDecoration({
    showBorders: true, hideOpenings: true, filtersSupported: true, forcedColors: false,
  }), {
    structural: true, panels: false, shadows: true, materialNuance: true, floorSymbols: false,
  });
});

test('#1451 opening faces use the accepted orthographic projector depth', () => {
  const basis = buildIsoOpeningBasis(opening());
  const leaf = basis.leaves[0];
  const top = projectIsoOpening(basis, 0)[0].surfaces.find((surface) => surface.kind === 'leaf-top');
  assert.ok(top, 'the closed door leaf has a top face');
  // The four top corners straddle the leaf axis symmetrically, so their mean
  // plan point is the middle of the closed leaf.
  const mean = [leaf.hinge[0]+leaf.closedVector[0]/2,leaf.hinge[1]+leaf.closedVector[1]/2];
  assert.ok(Math.abs(top.cameraDepth-isoCameraDepth(mean,leaf.top,ISO_CAMERA))<1e-9);
  const yaw = ISO_CAMERA.rotDeg*Math.PI/180;
  const former = (mean[0]*Math.sin(yaw)+mean[1]*Math.cos(yaw))*Math.sin(ISO_CAMERA.tiltDeg*Math.PI/180)+leaf.top;
  assert.ok(Math.abs(top.cameraDepth-former)>1e-3,'unit Z coefficient would reintroduce the obsolete oblique policy');
});

test('#1475 a diagonal swing retains the selected physical origin and direction with either hinge on all four views', () => {
  const angle = 37, radians = angle * Math.PI / 180, depth = 21;
  const close = (a,b) => assert.ok(Math.abs(a-b) < 1e-8, String([a,b]));
  for (const flipV of [false,true]) for (const flipH of [false,true]) for (const swingDepth of [-depth,0,depth]) {
    const face = { ox: -Math.sin(radians)*depth, oy: Math.cos(radians)*depth, cm: 42, side: 1 };
    const input = opening({ angle, flipH, flipV, face, swingDepth });
    const basis = buildIsoOpeningBasis(input);
    assert.deepEqual(basis.reveals, buildIsoOpeningBasis({ ...input, swingDepth: 0 }).reveals);
    const hinge = basis.leaves[0].hinge;
    close((hinge[0]-input.x)*basis.axis.normal[0]+(hinge[1]-input.y)*basis.axis.normal[1],swingDepth);
    const leaf = basis.leaves[0];
    const direction = leaf.turnDeg * (leaf.quarterVector[0]*basis.axis.normal[0]+leaf.quarterVector[1]*basis.axis.normal[1]);
    assert.equal(Math.sign(direction), flipV ? 1 : -1);
    for (const rotation of [0,90,180,270]) {
      const camera = { ...ISO_CAMERA, rotDeg: rotation };
      assert.notDeepEqual(projectIsoOpening(basis,0,camera),projectIsoOpening(basis,.5,camera));
      const origin = projectPlanPoint(hinge,0,camera).map(v=>Number(v.toFixed(4))).join(' ');
      assert.ok(projectIsoOpening(basis,.5,camera)[0].d.startsWith('M '+origin+' '), 'the pivot stays fixed');
    }
  }
});
