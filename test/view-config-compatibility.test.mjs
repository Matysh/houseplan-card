import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validatedSourceCoordinateFactor } from '../test-build/physical-coordinates.js';
import { projectViewConfigScalars } from '../test-build/view-config-compatibility.js';
import { projectViewPlanPair, ViewPlanProjection } from '../test-build/view-source-coordinates.js';

const fixtures = JSON.parse(readFileSync(new URL('./fixtures/config-lifecycle/ingress-v1.json',import.meta.url)));
const factor = space => {
  try { return validatedSourceCoordinateFactor(space); } catch { return undefined; }
};

for (const fixture of fixtures) test('1861 common decoder: '+fixture.label, () => {
  const source = structuredClone(fixture.source);
  const projected = projectViewConfigScalars(source,factor);
  if (fixture.no_change) assert.strictEqual(projected,source);
  else assert.deepEqual(projected,fixture.expected);
  assert.deepEqual(source,fixture.source);
  assert.strictEqual(projectViewConfigScalars(projected,factor),projected);
});

test('1861 current coordinate metadata does not skip scalar decode or cause repeated scalar work',()=>{
  const raw=structuredClone(fixtures[1].source), adapter=new ViewPlanProjection();
  const firstLayout={bot:{s:'a',x:0,y:.5}};
  const one=adapter.read(raw,firstLayout,1);
  const secondLayout={bot:{s:'a',x:0,y:.75}};
  const two=adapter.read(raw,secondLayout,1);
  assert.strictEqual(one.layout,firstLayout);
  assert.strictEqual(two.layout,secondLayout);
  assert.strictEqual(one.config,two.config);
  assert.strictEqual(adapter.read(raw,secondLayout,1),two);
  assert.deepEqual(one.config,fixtures[1].expected);
  raw.spaces[0].settings.fill_mode='custom';
  const three=adapter.read(raw,secondLayout,2);
  assert.equal(three.config.spaces[0].settings.fill_mode,'custom');
  assert.equal(three.config.spaces[0].settings.glow_enabled,undefined);
  assert.equal(raw.spaces[0].decor[0].width,12.5);
});

test('1861 source units are resolved once; the largest old styles stay readable without editing the input',()=>{
  const raw=structuredClone(fixtures[0].source), layout={bot:{s:'a',x:0,y:.2}};
  const projected=projectViewPlanPair(raw,layout);
  assert.deepEqual(projected.layout.bot,{s:'a',x:0,y:1});
  const space=projected.config.spaces[0];
  assert.deepEqual([space.coordinate_version,space.cell_cm],[1,1]);
  assert.deepEqual(space.wall_segments[0],{id:'keep',a:[0,0],b:[.25,0],cm:0});
  assert.deepEqual(space.decor[0],{id:'d',kind:'text',x:0,y:.5,width_cm:7.5,size_cm:30,future:{baseline:0}});
  assert.deepEqual(projected.config.markers[0].vacuum.calibration.map,[5,0,0,0,5,0]);
  assert.equal(projected.config.markers[0].vacuum.trail_mode,'never');
  assert.strictEqual(projectViewPlanPair(projected.config,projected.layout).config,projected.config);
  const other=structuredClone(fixtures[2].source);
  const view=projectViewPlanPair(other,{'unknown-floor':{s:'future',x:0,y:0}});
  assert.deepEqual(view.config.spaces.map(row=>row.id),['wide','canonical']);
  assert.deepEqual(view.layout,{});
  assert.ok(view.config.spaces[0].decor[0].width_cm>7200,'a refused value is still shown read-only, never rewritten');
  assert.deepEqual(other,fixtures[2].source);
  const large=projectViewPlanPair(structuredClone(fixtures[3].source),{}).config.spaces[1];
  assert.equal(large.decor[0].width_cm,7200);
  assert.equal(large.decor[0].size_cm,96000);
});

test('1861 warm cache and later server response use the same read-only projection',async t=>{
  const before=globalThis.localStorage;
  t.after(()=>{if(before===undefined)delete globalThis.localStorage;else globalThis.localStorage=before;});
  const raw=fixtures[1].source, layout={bot:{s:'a',x:0,y:.25}};
  const snapshot=JSON.stringify({config:raw,layout,rev:4,layout_rev:5,coordinate_api:1});
  globalThis.localStorage={
    getItem:key=>key==='houseplan_card_cfg_v2'?snapshot:null,
    setItem(){assert.fail('reading or rendering the warm pair must not save it');},
  };
  const calls=[], host={async callWS(request){
    calls.push(request.type);
    if(request.type==='houseplan/config/get')return {config:structuredClone(fixtures[1].expected),rev:9};
    assert.equal(request.type,'houseplan/layout/get');
    return {layout,rev:10};
  }};
  const {cachedSnapshot,getConfig}=await import('../test-build/config-store.js');
  const reader=new ViewPlanProjection(), warm=cachedSnapshot();
  assert.equal(warm.config.spaces[0].plan_scale,null);
  assert.equal(warm.decorAssetsApi,null);
  const first=reader.read(warm.config,warm.layout);
  assert.equal(first.config.spaces[0].plan_scale_x,1);
  const fresh=await getConfig(host);
  assert.deepEqual(reader.read(fresh.config,fresh.layout),first);
  assert.equal(fresh.rev,9);
  assert.equal(fresh.layoutRev,10);
  assert.deepEqual(calls,['houseplan/config/get','houseplan/layout/get']);
  assert.equal(globalThis.localStorage.getItem('houseplan_card_cfg_v2'),snapshot);
});

test('1861 embedded roster preserves unseeded discovery and respects seeded hidden devices',async()=>{
  const {buildSpaceDevices}=await import('../test-build/space-render.js');
  const hass={
    areas:{hall:{area_id:'hall',name:'Hall'}},
    devices:{group:{id:'group',name:'Group',model:'Group',area_id:'hall'}},
    entities:{'switch.group':{entity_id:'switch.group',device_id:'group'}},
    states:{'switch.group':{entity_id:'switch.group',state:'off',attributes:{}}},
  };
  const config={spaces:[{id:'floor',rooms:[{id:'r',area:'hall'}]}],markers:[]};
  const roster=cfg=>buildSpaceDevices({cfg,hass,lang:'en'}).map(d=>d.id);
  assert.deepEqual(roster({...config,settings:{show_all:false}}),[]);
  assert.equal(roster({...config,settings:{show_all:true}}).length,1);
  const seeded={...config,settings:{show_all:true,filter_seeded:true},
    markers:[{id:'hidden',binding:'device:group',hidden:true}]};
  const projected=projectViewConfigScalars(seeded,factor);
  assert.equal(projected.settings.show_all,undefined);
  assert.deepEqual(roster(seeded),roster(projected));
});

test('#1865 working readers see only the projected form of old device, Glow and backdrop settings', async () => {
  const { normalizeDeviceDisplay, displayIsNeutral, roomFillModeOf, roomGlowOf, roomStoredDataFill, spaceDisplayOf,
    spaceGlowOverrideOf, roomGlowOverrideOf } = await import('../test-build/logic.js');
  const { vacTrailMode } = await import('../test-build/vacuum.js');
  const { planRect } = await import('../test-build/space-geometry.js');
  const raw = {
    markers: [
      { display: 'ripple', vacuum: { trail: false } },
      { display: 'static_icon', vacuum: { trail: false, trail_mode: 'always' } },
      { display: 'value_static_icon', vacuum: { trail: null } },
      { display: 0, vacuum: { trail: true } },
      {},
    ],
    spaces: [
      { plan_aspect: 1, plan_scale: 2, plan_scale_x: 3, plan_scale_y: null,
        settings: { fill_mode: 'glow', glow_enabled: false }, rooms: [
          { settings: { fill_mode: 'glow' } }, { settings: { fill_mode: 'glow', glow: false } }, {}] },
      { plan_aspect: 1, plan_scale: null, settings: { fill_mode: 'temp', glow_enabled: true }, rooms: [
        { settings: { fill_mode: 'glow', glow: null } }, { settings: { fill_mode: 'future' } }, {}] },
    ],
  };
  const source = structuredClone(raw);
  const current = projectViewConfigScalars(raw, factor);
  assert.deepEqual(current.markers.map(marker => [normalizeDeviceDisplay(marker.display),
    displayIsNeutral(marker.display), vacTrailMode(marker.vacuum)]), [
    ['icon_ripple', false, 'never'], ['static_icon', true, 'always'], ['value_static_icon', true, 'cleaning'],
    ['badge', false, 'cleaning'], ['badge', false, 'cleaning'],
  ]);
  assert.deepEqual(current.spaces.map(space => {
    const appearance = spaceDisplayOf(space);
    return [appearance.fill, appearance.glow, spaceGlowOverrideOf(space.settings), space.rooms.map(room => [
      roomFillModeOf(appearance.fill, room), roomGlowOf(appearance.glow, room),
      roomStoredDataFill(room.settings), roomGlowOverrideOf(room.settings)])];
  }), [
    ['none', false, false, [['none', true, undefined, true], ['none', false, undefined, false], ['none', false, undefined, undefined]]],
    ['temp', true, true, [['temp', true, undefined, true], ['temp', true, 'future', undefined], ['temp', true, undefined, undefined]]],
  ]);
  assert.deepEqual(current.spaces.map(space => { const { w, h } = planRect(space, 1); return [w, h]; }), [[3, 2], [1, 1]]);
  assert.deepEqual(raw, source, 'the served plan is never edited');
  // Without the projection an old spelling means nothing to working code.
  assert.equal(normalizeDeviceDisplay('ripple'), 'badge');
  assert.equal(vacTrailMode({ trail: false }), 'cleaning');
  assert.equal(spaceDisplayOf({ settings: { fill_mode: 'glow' } }).glow, false);
  assert.equal(planRect({ plan_aspect: 1, plan_scale: 2 }, 1).w, 1);
});
