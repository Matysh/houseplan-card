import test from 'node:test';
import assert from 'node:assert/strict';
import {externalScreensOf,externalScreensForEdit,defaultExternalScreen,defaultExternalScreenView,
  externalScreenView,ExternalScreenResolver,externalScreenEventCandidate} from '../test-build/external-screens.js';
const legacy=()=>({version:1,next_id:2,opaque:'kept',screens:[{id:1,space:null,rotation:90,cycle:30,idle:120,
 summary:'show',hidden_devices:'show',icon_scale:1.5,font_scale:null,controls:true,future:{nested:[1,2]}}]});
const current=()=>({version:2,next_id:2,screens:[defaultExternalScreen(1)]});
test('#1165 legacy conversion is read-only, memoized and preserves inherited presentation',()=>{
 const raw=legacy(),before=structuredClone(raw),converted=externalScreensForEdit(raw);
 assert.equal(externalScreensOf(raw),raw);assert.equal(externalScreensForEdit(raw),converted);
 assert.deepEqual(raw,before);assert.equal(converted.version,3);assert.equal(converted.opaque,'kept');
 assert.deepEqual(converted.screens[0].future,{nested:[1,2]});
 assert.deepEqual(converted.screens[0].default_view,{...defaultExternalScreenView(),rotation:90,summary:'show',icon_scale:1.5});
 assert.deepEqual(converted.screens[0].space_views,{});
 for(const key of ['rotation','summary','hidden_devices','controls','icon_scale','font_scale'])assert.ok(!Object.hasOwn(converted.screens[0],key));
});
test('#1165 each stable space and profile resolves independently and retains raw identity',()=>{
 const raw=current(),row=raw.screens[0];row.space_views.a={...defaultExternalScreenView(),rotation:270,zoom:.5,center_summary:true,summary:'hide',font_scale:2};
 raw.next_id=3;raw.screens.push({...defaultExternalScreen(2),default_view:{...defaultExternalScreenView(),zoom:10}});
 const r=new ExternalScreenResolver(),route={enabled:true,profile:1};
 const a=r.read(raw,route,'a');assert.equal(a.zoom,.5);assert.equal(a.rotation,270);assert.equal(a.summary,false);assert.equal(a.center_summary,true);
 assert.equal(r.read(raw,route,'a'),a);const b=r.read(raw,route,'b');assert.equal(b.zoom,1);assert.equal(b.rotation,0);assert.equal(b.summary,undefined);
 assert.equal(r.read(raw,{enabled:true,profile:2},'a').zoom,10);
 assert.equal(externalScreenView(row,'b'),row.default_view);
});
test('#1165 raw v2 rejects invalid known fields instead of treating them as future',()=>{
 for(const patch of [{zoom:NaN},{zoom:Infinity},{zoom:.09},{zoom:10.01},{zoom:.105},{zoom:true},{center_summary:1},{rotation:45},{font_scale:.51},{summary:'auto'}]){
  const raw=current();Object.assign(raw.screens[0].default_view,patch);assert.equal(externalScreensOf(raw),null,JSON.stringify(patch));
  assert.equal(externalScreenEventCandidate({settings:{}},4,{rev:5,external_screens_update:{version:1,base_rev:4,value:raw}}),null);
 }
 const big=current();big.opaque='я'.repeat(70000);assert.equal(externalScreensOf(big),null);
 assert.equal(externalScreensForEdit({version:4,opaque:'future'}),null);
});
test('#1165 space maps use own stable keys including prototype-like names',()=>{
 const raw=current();raw.screens[0].space_views=JSON.parse('{"__proto__":'+JSON.stringify({...defaultExternalScreenView(),zoom:2})+'}');
 assert.equal(externalScreensOf(raw),raw);assert.equal(externalScreenView(raw.screens[0],'__proto__').zoom,2);
 assert.equal(externalScreenView(raw.screens[0],'constructor').zoom,1);
});
test('#1165 obsolete profile and injected URL controls cannot override House Plan visibility',()=>{
 const raw=legacy(),r=new ExternalScreenResolver();
 const result=r.read(raw,{enabled:true,profile:1,overrides:{hidden_devices:true,controls:true,summary:false}},'floor');
 assert.equal(result.hidden_devices,undefined);assert.equal(result.controls,undefined);assert.equal(result.summary,false);
});


test('#1516 writes v3 only in editable drafts, with preserved legacy defaults',()=>{
 const raw=current();
 raw.screens[0].space_views.a={...defaultExternalScreenView(),rotation:270,zoom:2,custom:{preserved:1}};
 const before=structuredClone(raw), draft=externalScreensForEdit(raw);
 assert.equal(draft.version,3);
 assert.deepEqual(draft.screens,raw.screens);
 assert.deepEqual(raw,before);
 const malformed=structuredClone(draft);
 malformed.screens[0].default_view={...defaultExternalScreenView(),view:'flat',rotation:45};
 assert.equal(externalScreensOf(malformed),null);
 assert.equal(externalScreenEventCandidate({settings:{}},4,{rev:5,external_screens_update:{version:1,base_rev:4,value:malformed}}),null);
});

test('#1516 profile view is per space, URL rotation overrides it and row data is never changed',()=>{
 const raw={...current(),version:3};
 const row=raw.screens[0];
 row.default_view={...defaultExternalScreenView(),view:'iso',rotation:315};
 row.space_views.a={...defaultExternalScreenView(),view:'flat',rotation:null};
 const before=structuredClone(raw), resolver=new ExternalScreenResolver();
 const route={enabled:true,profile:1,overrides:{rotation:135,view:'flat'}};
 assert.equal(resolver.read(raw,route,'b').view,'iso');
 assert.equal(resolver.read(raw,route,'b').rotation,135);
 assert.equal(resolver.read(raw,route,'a').view,'flat');
 assert.equal(resolver.read(raw,{enabled:true,profile:1},'a').rotation,undefined);
 assert.deepEqual(raw,before);
});

test('#2123 the camera lock is one optional v3 profile field and reaches the resolved screen only when on',()=>{
 const raw={version:3,next_id:2,screens:[defaultExternalScreen(1)]},r=new ExternalScreenResolver(),route={enabled:true,profile:1};
 assert.ok(!('lock_camera' in r.read(raw,route,'a')));
 for(const lock_camera of [true,false]){
  const next=structuredClone(raw);next.screens[0].lock_camera=lock_camera;assert.equal(externalScreensOf(next),next);
  assert.equal(r.read(next,route,'a').lock_camera,lock_camera||undefined);
 }
 for(const lock_camera of [1,'true',null]){
  const bad=structuredClone(raw);bad.screens[0].lock_camera=lock_camera;assert.equal(externalScreensOf(bad),null);
 }
});

test('#1790 reduced shadows follow the selected screen profile and can be turned off live', () => {
 const raw={version:3,next_id:3,screens:[defaultExternalScreen(1), defaultExternalScreen(2)]};
 const resolver=new ExternalScreenResolver(), route={enabled:true,profile:1};
 assert.equal(resolver.read(raw,route,'a').reduced_shadows,undefined);
 const on=structuredClone(raw);
 on.screens[0].reduced_shadows=true;
 assert.equal(externalScreensOf(on),on);
 assert.equal(resolver.read(on,route,'a').reduced_shadows,true);
 assert.equal(resolver.read(on,route,'b').reduced_shadows,true);
 assert.equal(resolver.read(on,{enabled:true,profile:2},'a').reduced_shadows,undefined);
 assert.equal(resolver.read(on,{enabled:false,profile:1},'a').reduced_shadows,undefined);
 const off=structuredClone(on);
 off.screens[0].reduced_shadows=false;
 assert.equal(externalScreensOf(off),off);
 assert.equal(resolver.read(off,route,'a').reduced_shadows,undefined);
 off.screens[0].reduced_shadows='true';
 assert.equal(externalScreensOf(off),null);
});
