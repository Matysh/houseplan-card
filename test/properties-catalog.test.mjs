import { test } from 'node:test';
import assert from 'node:assert/strict';
import { propertiesCatalog, resolvePropertiesTarget } from '../test-build/editors/properties/catalog.js';
import { propertiesT } from '../test-build/editors/properties/strings.js';
const space = { id: 'one', title: 'Floor', plan_url: '/plan.png', plan_aspect: 1,
  partitions: [{ id: 'p', a: [.1,.1], b: [.8,.1], cm: 12 }],
  wall_segments: [{ id: 'c', a: [.1,.2], b: [.8,.2], cm: 15 }],
  wall_columns: [{ id: 'column', shape: 'square', center: [.5,.5], cm: 30, angle: 15 }],
  openings: [{ id: 'opening', type: 'door', x: .4, y: .1, angle: 0, length: .1, host: { kind: 'partition', id: 'p', t: 3/7 } }],
  stairs: [{ id: 'stair', kind: 'straight', x: .5, y: .6, length: .2, width: .1, angle: 90, direction: 'forward', target_space_id: 'two' }],
  decor: [{ id: 'text', kind: 'text', x: .2, y: .3, text: 'Label', size_cm: 10 }],
  led_strips: [{ id: 'led', points: [[.1,.1],[.2,.1],[.2,.3]], marker: 'marker' }],
};
const marker = { id: 'marker', binding: 'virtual', space: 'one', angle: 356, size: 1.5 };
const device = { id: 'marker', name: 'My lamp', space: 'one', marker, bindingKind: 'virtual', entities: [], icon: 'mdi:lamp' };
const context = { space, t: (key,values) => propertiesT('en',key,values),
  position: () => ({ x: .4, y: .2 }), textBox: () => ({ w:.2,h:.02 }), fontCm: () => 10,
  imageName: () => 'Picture.png', openingReference: { distance: 100, source: 'host-end' },
  openingSides: ['A', 'B'], ratioLocked: true };
const model = (target) => propertiesCatalog(target, context);
const fields = m => Object.fromEntries(m.groups.flatMap(g=>g.fields).map(f=>[f.key,f]));

test('#931 r1 metadata names only owning contour rooms and resolved opening sides without inflecting custom names',()=>{
  const local={...context,space:{...space,rooms:[
    {name:'Детская Элины',wall_ids:['c']},{name:'Кухня',wall_ids:['other']} ]},
    t:(key,vars)=>propertiesT('ru',key,vars),openingRooms:['Гостиная','Кухня']};
  assert.equal(propertiesCatalog({kind:'contour',value:space.wall_segments[0]},local).meta,'Контур «Детская Элины» · Floor');
  assert.equal(propertiesCatalog({kind:'opening',value:space.openings[0]},local).meta,'Floor · Гостиная — Кухня');
  assert.equal(propertiesCatalog({kind:'opening',value:space.openings[0]},{...local,openingRooms:[]}).meta,'Дверной проём · Floor');
  assert.equal(propertiesCatalog({kind:'contour',value:space.wall_segments[0]}, {...local,space:{...space,rooms:[
    {name:'Legacy',poly:[[.1,.2],[.8,.2],[.8,.5],[.1,.5]]},
    {name:'Not an owner',poly:[[.1,.3],[.8,.3],[.8,.6],[.1,.6]]} ]}}).meta,'Контур «Legacy» · Floor');
  assert.equal(fields(propertiesCatalog({kind:'backdrop',value:space},local)).reset.icon,'reset');
  assert.equal(propertiesT('ru','backdrop_delete_reason').replace(/\s+/g,' '),'Чтобы убрать картинку, измените вид подложки в настройках пространства.');
});

test('#931 stable selection rejects another floor, deleted ID, rebinding and a retired strip binding', () => {
  const id = { spaceId:'one',editor:'devices',kind:'device',objectId:'marker',binding:'virtual' };
  assert.equal(resolvePropertiesTarget(id,space,[device],[marker]).value,device);
  for (const change of [{ spaceId:'two' },{ objectId:'missing' },{ binding:'device:foreign' }]) assert.equal(resolvePropertiesTarget({...id,...change},space,[device],[marker]),null);
  assert.equal(resolvePropertiesTarget(id,space,[],[marker]),null);
  assert.equal(resolvePropertiesTarget({...id,kind:'led',objectId:'led',binding:'foreign'},space,[device],[marker]),null);
});

test('#931 empty selection has exactly three common groups, inapplicable dashes and disabled Delete', () => {
  const m=model(null);
  assert.deepEqual(m.groups.map(g=>g.key),['position','geometry','appearance']);
  assert.ok(m.groups.flatMap(g=>g.fields).every(f=>f.mode==='disabled'&&f.value===null));
  assert.ok(m.actions[0].disabled); assert.equal(m.title,'Nothing selected');
});

test('#931 every contour coordinate is readonly and independent free ends use structural eligibility', () => {
  const contour=model({kind:'contour',value:space.wall_segments[0]});
  assert.ok(contour.groups[0].fields.every(f=>f.mode==='readonly'));
  assert.equal(fields(contour).cm.mode,undefined); assert.equal(contour.actions[0].disabled,'contour_delete_reason');
  assert.equal(contour.groups.length,3,'#963 shared-node note must not leave an empty fourth section');
  assert.equal(contour.groups[0].hint,'contour_context');
  const wall=model({kind:'partition',value:space.partitions[0]});
  assert.ok(wall.groups[0].fields.every(f=>!f.mode)); assert.equal(fields(wall).length.mode,'readonly');
  assert.equal(wall.groups.length,3,'no empty type/features group');
});

test('#931 column, stair and all opening variants expose only applicable controls', () => {
  let f=fields(model({kind:'column',value:space.wall_columns[0]}));
  assert.equal(f.cm.label,'side'); assert.equal(f.h.mode,'disabled'); assert.equal(f.shape.control,'choices');
  f=fields(model({kind:'column',value:{...space.wall_columns[0],shape:'circle'}}));
  assert.equal(f.cm.label,'diameter'); assert.equal(f.angle.mode,'disabled');
  for(const type of ['door','window','gate','passage']) {
    const m=model({kind:'opening',value:{...space.openings[0],type}}), f=fields(m);
    assert.equal(f.x.mode,'readonly'); assert.equal(f.gap.label,'wall_end_gap'); assert.equal(f.length.max,600);
    assert.equal(f.angle.mode,'readonly'); assert.equal(f.invert,undefined);
    assert.equal(f.light_transparent?.control, type === 'door' ? 'toggle' : undefined);
    if (type === 'door') assert.equal(f.light_transparent.value, false);
    if(type==='passage') assert.equal(m.groups.length,3);
    else if(type==='gate'||type==='window') {
      assert.equal(f.flip_h,undefined);
      assert.equal(f.flip_v.control,'choices');
      assert.equal(f.flip_v.label,'opening_side');
      assert.deepEqual(f.flip_v.options,[{value:'false',label:'A'},{value:'true',label:'B'}]);
    }
    else assert.ok(f.flip_h);
  }
  const straight=fields(model({kind:'stair',value:space.stairs[0]}));
  assert.equal(straight.length.min,30); assert.equal(straight.length.max,10000); assert.equal(straight.stroke_width.mode,'disabled');
  const spiral=fields(model({kind:'stair',value:{...space.stairs[0],kind:'spiral',radius:.1,direction:'clockwise'}}));
  assert.equal(spiral.radius.value,24); assert.equal(spiral.h.mode,'disabled');
});

test('#931 device legacy angle stays visible; disabled HA device has no editable geometry and no new colour fields', () => {
  const f=fields(model({kind:'device',value:device,marker}));
  assert.equal(f.angle.value,356); assert.equal(f.angle.step,5); assert.equal(f.size.value,150);
  assert.equal(f.stroke.mode,'disabled'); assert.equal(f.w.mode,'disabled');
  const ghost=fields(model({kind:'device',value:{...device,bindingStatus:{kind:'ha_disabled'}},marker}));
  assert.equal(ghost.x.mode,'readonly'); assert.equal(ghost.size.mode,'readonly'); assert.equal(ghost.w.mode,'disabled');
});

test('#931 bound and orphan strips keep geometry readonly and contextual actions honest', () => {
  const bound=model({kind:'led',value:space.led_strips[0],device});
  assert.equal(fields(bound).length.mode,'readonly'); assert.equal(fields(bound).length.value,72);
  assert.deepEqual(bound.actions.map(a=>a.key),['copy','display_device']);
  const orphan=model({kind:'led',value:{...space.led_strips[0],marker:null}});
  assert.ok(orphan.actions.every(a=>a.disabled==='orphan_strip_reason'));
  assert.equal(fields(orphan).settings.mode,'disabled');
});

test('#931 decor family matrix, local image ratio and transformed backdrop centre', () => {
  const common={id:'d',x:.1,y:.2,w:.3,h:.4,angle:15};
  for(const kind of ['rect','ellipse','furniture','image']) {
    const f=fields(model({kind:'decor',value:{...common,kind,symbol:'sofa',asset_id:'asset'}}));
    assert.equal(f.x.value,60); assert.equal(f.y.value,96); assert.equal(f.w.mode,undefined);
    if(kind==='image') { assert.ok(f.ratio); assert.equal(f.opacity.value,100); assert.equal(f.stroke.mode,'disabled'); }
    if(kind==='furniture') { assert.ok(f.flip_h); assert.equal(f.fill.mode,'disabled'); }
    if(kind==='rect'||kind==='ellipse') assert.equal(f.fill.value.noFill,true);
  }
  const text=fields(model({kind:'decor',value:space.decor[0]}));
  assert.equal(text.w.mode,'readonly'); assert.equal(text.text.control,'text'); assert.equal(text.size_cm.max,2000);
  const line=fields(model({kind:'decor',value:{id:'line',kind:'line',x1:0,y1:0,x2:.2,y2:0}}));
  assert.equal(line.length.value,48); assert.equal(line.h.mode,'disabled'); assert.equal(line.line_style.control,'select');
  const backdrop=model({kind:'backdrop',value:{...space,plan_x:.1,plan_scale_x:2,plan_opacity:0}});
  assert.equal(fields(backdrop).x.value,264); assert.equal(fields(backdrop).opacity.value,0);
  assert.equal(backdrop.actions[0].disabled,'backdrop_delete_reason');
});

test('#2131 furniture and model dimensions keep their axes and the image keeps its plan height', () => {
  const box = { id: 'item', x: .1, y: .2, w: .5, h: .25, height_cm: 220, elevation_cm: 15 };
  for (const [kind, height, elevation] of [
    ['furniture', 'furniture_height', 'furniture_elevation'],
    ['model3d', 'model_height', 'model_elevation'],
  ]) for (const angle of [0, 90]) {
    const view = propertiesCatalog({ kind: 'decor', value: { ...box, kind, angle, symbol: 'sofa', name: 'Model' } },
      { ...context, sceneHeightsEditable: true });
    const f = fields(view);
    assert.deepEqual([f.w, f.h, f[height], f[elevation]].map(({ label, value }) => [propertiesT('ru', label), value]),
      [['Ширина',120],['Глубина',60],['Высота',220],['Высота над полом',15]]);
    if (kind === 'model3d') assert.equal(f.ratio.value, true);
  }
  const image = fields(model({ kind: 'decor', value: { ...box, kind: 'image', asset_id: 'asset' } }));
  assert.deepEqual([image.w.label, image.h.label], ['width', 'height']);
});

test('Furniture separates the plan controls from material slots with or without a catalog image',()=>{
  const shape={id:'chair',kind:'furniture',symbol:'armchair',x:.1,y:.3,w:.2,h:.18,width_cm:2,color:'#607d8b'};
  const selected={kind:'decor',value:shape};
  for(const item of [undefined,{name:{ru:'Кресло',en:'Armchair'},finishes:[{key:'soft.seat'}]}]){
    const m=propertiesCatalog(selected,{...context,furnitureItem:()=>item,space:{...space,decor:[space.decor[0],shape]}});
    const group=m.groups.find(g=>g.key==='appearance'),f=fields(m);
    assert.equal(propertiesT('ru',group.title),'Вид на плане');
    assert.deepEqual(m.groups.filter(g=>g.initiallyCollapsed).map(g=>g.key),['appearance']);
    assert.equal(propertiesT('ru',f.stroke.label),'Цвет и прозрачность');
    assert.equal(propertiesT('ru',f.width_cm.label),'Толщина обводки');
    assert.match(propertiesT('ru',group.hint),/PDF/);
    assert.equal(f.width_cm.value,2);
    assert.equal(!!f['surface_soft.seat'],!!item);
    const actions=Object.fromEntries(m.actions.map(a=>[a.key,a]));
    assert.equal(propertiesT('ru',actions['decor-copy'].label),'Дублировать');
    assert.equal(actions['decor-front'].disabled,'already_front');
    assert.equal(actions['decor-back'].disabled,undefined);
  }
  assert.equal(model({kind:'decor',value:space.decor[0]}).groups.find(g=>g.key==='appearance').title,'appearance');
  assert.ok(!model({kind:'decor',value:space.decor[0]}).groups.some(g=>g.initiallyCollapsed));
  assert.ok(!model({kind:'device',value:device}).actions.some(a=>a.key==='decor-copy'));
});

test('#1038 group kind matrix retains disabled individual fields and exposes only compatible compound channels',()=>{
  const common={id:'first',x:.1,y:.2,w:.3,h:.2,color:'#ff0000',opacity:.2};
  for(const kind of ['rect','ellipse','line','text','furniture','image']){
    const first={...common,kind,x1:.1,y1:.2,x2:.4,y2:.2,text:'First',symbol:'sofa',asset_id:'first-asset'};
    const second={...first,id:'second',color:'#0000ff',opacity:.8,text:'Other',symbol:'armchair',asset_id:'second-asset'};
    const m=model({kind:'decor-group',value:[first,second]}),f=fields(m);
    assert.equal(m.title,'Selected: 2');assert.equal(f.x.mode,'disabled');assert.equal(f.y.mode,'disabled');
    assert.equal(f.angle.mode,'disabled');assert.equal(f.stroke.control,'group-color');assert.equal(f.stroke.wide,true);
    assert.equal(f.stroke.value.mixedOpacity,true);assert.equal(f.stroke.value.alphaOnly,kind==='image');
    assert.equal(f.fill.control==='group-color',kind==='rect'||kind==='ellipse');
    assert.ok(m.actions.every(action=>action.disabled==='group_single_only'));
    if(kind==='line')assert.equal(f.length.mode,'disabled');
    if(kind==='text'){assert.equal(f.size_cm.mode,'disabled');assert.equal(f.text.mode,'disabled');}
    if(kind==='image'){assert.equal(f.ratio.mode,'disabled');assert.equal(f.flip_h.mode,'disabled');}
    if(kind==='furniture')assert.equal(f.flip_v.mode,'disabled');
    if(kind==='rect'||kind==='ellipse')assert.equal(f.fill_enabled.mode,'disabled');
  }
  const mixed=model({kind:'decor-group',value:[{...common,kind:'rect'},{...common,id:'other',kind:'ellipse'}]});
  assert.ok(mixed.groups.flatMap(group=>group.fields).every(field=>field.mode==='disabled'));
  const local={...space,decor:[{...common,kind:'rect'},{...common,id:'second',kind:'rect'}]};
  const identity={spaceId:'one',editor:'decor',kind:'decor-group',objectId:'selection',objectIds:['second','first']};
  assert.deepEqual(resolvePropertiesTarget(identity,local,[],[]).value.map(x=>x.id),['first','second']);
  assert.equal(resolvePropertiesTarget({...identity,objectIds:['first','missing']},local,[],[]),null);
  assert.equal(resolvePropertiesTarget({...identity,objectIds:['first','first']},local,[],[]),null);
});

test('#2144 opening-height controls are gated and use the supporting wall height by default', () => {
  const opening = { kind: 'opening', value: { ...space.openings[0], type: 'passage' } };
  const supported = { ...context, sceneHeightsEditable: true, spanHeightEditable: true,
    space: { ...space, settings: { wall_section_height_cm: 285 },
      partitions: [{ ...space.partitions[0], height_cm: 223 }] } };
  const field = c => fields(propertiesCatalog(opening, c)).height_cm;
  assert.equal(field(supported).placeholder, 223);
  assert.equal(field(supported).allowToCeiling, true);
  assert.equal(field(supported).value, null);
  const updated = { ...opening, value: { ...opening.value, height_cm: 207 } };
  assert.equal(fields(propertiesCatalog(updated, supported)).height_cm.value, 207);
  assert.equal(field({ ...supported, space: { ...supported.space, partitions: [] } }).placeholder, 285);
  assert.equal(field({ ...supported, sceneHeightsEditable: false }), undefined);
  assert.equal(field({ ...supported, spanHeightEditable: false }), undefined);
});
