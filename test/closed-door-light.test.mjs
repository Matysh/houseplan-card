import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveLightBarrierRevision, buildLightBarrierScene, glowSourceInOpaqueBody } from '../test-build/glow-scene.js';
import { RENDER_UNITS_PER_CM, renderLengthFromCm } from '../test-build/physical-coordinates.js';
import { geometryOpenings } from '../test-build/plan-geometry-preflight.js';
import { physicalBodyParts } from '../test-build/physical-geometry.js';
import { wallKey } from '../test-build/wall-thickness.js';
import { pointInPolygon } from '../test-build/logic.js';
import { visibilityPolygon } from '../test-build/light-visibility.js';

const rect = (id, y0, y1) => ({ id, poly: [[0,y0],[100,y0],[100,y1],[0,y1]] });
function fixture({ partition = false, exterior = false, angle = 0, flipH = false, flipV = false,
  mechanism = 'swing', direction = 'start', glass = false, host, features,
  presentation = 'flat', wallCm = 20 } = {}) {
  const rad = angle * Math.PI / 180;
  const point = ([x,y]) => [x*Math.cos(rad)-y*Math.sin(rad), x*Math.sin(rad)+y*Math.cos(rad)].map(renderLengthFromCm);
  const rooms = (partition ? [rect('one',0,200)] : exterior ? [rect('a',0,100)] : [rect('a',0,100),rect('b',100,200)])
    .map(r => ({ ...r, poly: r.poly.map(point) }));
  const walls = [...new Map(rooms.flatMap(r => r.poly.map((a,i) => {
    const b = r.poly[(i+1)%r.poly.length], key = wallKey(a,b,1);
    return [key,{key,a,b,cm:wallCm}];
  }))).values()];
  const partitions = partition ? [{ id:'p', a:point([0,100]), b:point([100,100]), cm:wallCm }] : [];
  const space = { id:'s',rooms,partitions,wall_columns:[],
    wall_segments:walls.map((w,i) => ({id:`w${i}`,a:w.a,b:w.b,cm:w.cm})) };
  const [x,y] = point([50,100]);
  const door = { id:'d',type:'door',x,y,length:renderLengthFromCm(40),angle,flip_h:flipH,flip_v:flipV,
    ...(partition ? {host:{kind:'partition',id:'p',t:.5}} : {}), ...(host ? {host} : {}),
    ...(mechanism === 'slide' ? {opening_features:{version:1,mechanism:'slide',slide_direction:direction,manual:'closed'}} : {}),
    ...(features ? {opening_features:features} : {}), ...(glass ? {light_transparent:true} : {}) };
  const raw = { ...space, walls, openings:[door] };
  const openings = geometryOpenings(raw,space,RENDER_UNITS_PER_CM,1);
  const revision = amount => resolveLightBarrierRevision({rawSpaceConfig:raw,space,openings,
    openingAmount:()=>amount,closedDoorPlacement:presentation});
  const scene = amount => buildLightBarrierScene({space,revision:revision(amount),walls,
    zeroWalls:{contour:[],barriers:[],transmissive:[]},wallKeyPitch:1,coordScale:1,
    physicalBodies:cuts=>physicalBodyParts(space,RENDER_UNITS_PER_CM,.001,cuts).all});
  const lit = (s, target, source) => {
    const p = point(target), origin = point(source);
    return s.floor.some(poly => pointInPolygon(p,poly))
      && pointInPolygon(p,visibilityPolygon(origin,renderLengthFromCm(500),s.occluders,96));
  };
  return {space,raw,door,revision,scene,point,lit};
}

for (const wallCm of [20,96]) for (const partition of [false,true])
  for (const angle of [0,27,90,180]) for (const flipH of [false,true]) for (const flipV of [false,true]) {
    test(`#1449 Iso closes at actual host face: cm=${wallCm}, partition=${partition}, angle=${angle}, flips=${flipH}/${flipV}`, () => {
      const f=fixture({wallCm,partition,angle,flipH,flipV,presentation:'iso-volume'}), s=f.scene(0);
      const plane=100+(flipV?1:-1)*wallCm/2;
      for(const side of [-1,1]) {
        const source=[50,side<0?50:150];
        assert.equal(f.lit(s,[50,plane+side*2],source),true);
        assert.equal(f.lit(s,[50,plane-side*2],source),false);
      }
      const flat=fixture({wallCm,partition,angle,flipH,flipV});
      assert.deepEqual(s.floor,flat.scene(0).floor,'presentation never changes bounded physical floor');
      assert.deepEqual(s.masonryGeometry,flat.scene(0).masonryGeometry,'same proven slot and masonry');
      assert.notEqual(f.revision(0).fingerprint,flat.revision(0).fingerprint,'placement cannot reuse a stale optical clip');
      assert.equal(f.revision(0).geometryFingerprint,flat.revision(0).geometryFingerprint);
    });
  }

for (const partition of [false,true]) for (const angle of [0,27,90,180])
  for (const flipH of [false,true]) for (const flipV of [false,true]) for (const mechanism of ['swing','slide']) {
    test(`#1421 closed ${mechanism} leaf seals its slot: partition=${partition}, angle=${angle}, flips=${flipH}/${flipV}`, () => {
      const f = fixture({partition,angle,flipH,flipV,mechanism}), before = JSON.stringify(f.raw), s = f.scene(0);
      const plane = mechanism === 'swing' ? 100 : flipV ? 110 : 90;
      for (const side of [-1,1]) {
        const source = [50,side < 0 ? 50 : 150];
        assert.equal(f.lit(s,[50,plane + side*2],source),true,'source-side pocket reaches the drawn panel');
        assert.equal(f.lit(s,[50,plane - side*2],source),false,'opaque leaf seals the opposite side');
      }
      assert.equal(glowSourceInOpaqueBody({x:f.point([50,100])[0],y:f.point([50,100])[1]},s),false,
        'the full wall volume is no longer the false occluder');
      assert.equal(JSON.stringify(f.raw),before,'derived optics never writes the plan');
    });
  }

for (const flipV of [false,true]) for (const mechanism of ['swing','slide']) test(`#1421 exterior ${mechanism}/${flipV} lights only the bounded pocket before the panel`, () => {
  const f = fixture({exterior:true,flipV,mechanism}), s = f.scene(0), plane = mechanism === 'swing' ? 100 : flipV ? 110 : 90;
  assert.equal(f.lit(s,[50,plane-2],[50,50]),true);
  assert.equal(f.lit(s,[50,plane+2],[50,50]),false);
  assert.equal(f.lit(s,[50,125],[50,50]),false,'no outdoor floor or light fan is invented');
});

test('#1421 partial opening, transparent doors and actual closure retain distinct optics/cache ownership', () => {
  const f = fixture();
  assert.equal(f.lit(f.scene(0),[50,95],[50,50]),true);
  assert.equal(f.lit(f.scene(.01),[50,95],[50,50]),false,'unchanged 5% optical quantisation for partial openings');
  assert.notEqual(f.revision(0).fingerprint,f.revision(.01).fingerprint,'actual closure must not share a zero-rounded partial cache');
  assert.equal(f.lit(f.scene(1),[50,150],[50,50]),true);
  assert.equal(f.lit(f.scene(0),[50,150],[50,50]),false,'closing again cannot retain the open mask');
  const glass = fixture({glass:true});
  assert.equal(glass.lit(glass.scene(0),[50,150],[50,50]),true);
  const slide = fixture({mechanism:'slide'});
  assert.equal(f.revision(0).geometryFingerprint,slide.revision(0).geometryFingerprint);
  assert.notEqual(f.revision(0).fingerprint,slide.revision(0).fingerprint,'closed slide placement is an optical cache input');
});

test('#1421 invalid explicit host and future feature data fail dark instead of carving a slot', () => {
  for (const options of [{host:{kind:'wall',id:'missing',t:.5}},{features:{version:9,mechanism:'slide'}}]) {
    const f = fixture(options);
    assert.equal(f.lit(f.scene(0),[50,95],[50,50]),false);
    assert.equal(f.lit(f.scene(0),[50,150],[50,50]),false);
  }
});

test('#1421 explicit wall carrier must contain the door at its declared position', () => {
  // The horizontal shared wall is the second edge of the first room.
  const f = fixture({ host: { kind: 'wall', id: 'w2', t: .5 } });
  const wall = f.space.wall_segments.find(w => w.id === 'w2');
  assert.equal(wall.a[1], renderLengthFromCm(100)); assert.equal(wall.b[1], renderLengthFromCm(100));
  assert.equal(f.lit(f.scene(0), [50,95], [50,50]), true);
  const wrong = fixture({ host: { kind: 'wall', id: 'w2', t: .1 } });
  assert.equal(wrong.lit(wrong.scene(0), [50,95], [50,50]), false);
});

test('#1421 source exactly on the closed leaf fails dark; slide direction cannot move a closed leaf', () => {
  for (const mechanism of ['swing','slide']) {
    const f = fixture({ mechanism }), plane = mechanism === 'swing' ? 100 : 90;
    assert.equal(f.lit(f.scene(0), [50,80], [50,plane]), false);
  }
  const a = fixture({ mechanism:'slide', direction:'start' });
  const b = fixture({ mechanism:'slide', direction:'end' });
  assert.deepEqual(a.scene(0).occluders,b.scene(0).occluders);
});

test('#1449 presentation changes only actual closed opaque doors, not partial/open/glass transport', () => {
  const flat=fixture(), iso=fixture({presentation:'iso-volume'});
  for(const amount of [.01,.5,1]) {
    assert.equal(flat.revision(amount).fingerprint,iso.revision(amount).fingerprint);
    assert.deepEqual(flat.scene(amount).occluders,iso.scene(amount).occluders);
  }
  const glass=fixture({glass:true}), isoGlass=fixture({glass:true,presentation:'iso-volume'});
  assert.equal(glass.revision(0).fingerprint,isoGlass.revision(0).fingerprint);
  assert.deepEqual(glass.scene(0).occluders,isoGlass.scene(0).occluders);
  const slide=fixture({mechanism:'slide'}), isoSlide=fixture({mechanism:'slide',presentation:'iso-volume'});
  assert.deepEqual(slide.scene(0).occluders,isoSlide.scene(0).occluders);
  assert.equal(iso.lit(iso.scene(0),[50,80],[50,90]),false,'source on actual Iso face fails dark');
});
