import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {html, nothing} from 'lit';
import {ref} from 'lit/directives/ref.js';

// Exercise the real pending-floor template; geometry/HA ports are intentionally
// absent, so a loading-screen fix cannot start a canonical scene pull.
const source=ts.createSourceFile('card.ts',readFileSync(new URL('../src/houseplan-card.ts',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true);
const methods=[];
function visit(node){if(ts.isMethodDeclaration(node)&&['_renderPendingFloor','_renderStageEnvironment','_renderStartupFloor','_startupStatus','_floorStageHeight'].includes(node.name.getText(source)))methods.push(node.getText(source));ts.forEachChild(node,visit);}
visit(source);assert.equal(methods.length,5);
const code=ts.transpileModule(`export class Fixture { ${methods.join('\n')} }`,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
function harness(projection,dayCycle,hasPreview=true){
  const exports={},calls={environment:[],preview:0,adoptedPlanes:[]},moon={kind:'moon'},space={moon:true};
  new Function('exports','html','nothing','ref','styleMap','NORM_W','renderFloorPreview','renderDayCycleEnvironment','moonLayer',code)(
    exports,html,nothing,ref,x=>x,1000,()=>{calls.preview++;return html`<path></path>`;},
    (...args)=>{calls.environment.push(args);return nothing;},(owner,settings)=>{assert.equal(settings,space);return moon;});
  const card=new exports.Fixture();
  Object.assign(card,{_desiredProjection:projection,_mode:'view',_editorSessions:{},_modeTransitionVisual:null,_containerOwnedHeight:false,_kiosk:false,_hdrH:80,_startupStatusMotion:{track(){}},
    _floorPreparation:{preview:hasPreview?{fit:{base:[0,0,1000,1000],projection}}:null},
    _spatial:{recovering:false,statusVisible:false},
    _presentedViewPlane:p=>p === 'iso' ? {rotDeg:35} : null,_adoptViewPlane(plane){calls.adoptedPlanes.push(plane);},_viewOr:()=>({x:0,y:0,w:1000,h:1000}),
    _spaceModel:()=>({bg:null}),_spaceDisplayForRender:()=>({wallFill:{c:'#fff'}}),_stageBg:()=>'#1b2d50',
    _dayCycleState:()=>dayCycle,_sunSpace:()=>space,_moonSkyState:()=>null,_t:x=>x,_renderPreparedFloorFrame:x=>x,
    planHost:{capabilities:{summary:false}}});
  return{card,calls,moon};
}
test('#1490 pending floors use the same day/night environment, without geometry work',()=>{
  for(const phase of ['day','night'])for(const projection of ['flat','iso'])for(const cached of [false,true]){
    const state={phase},h=harness(projection,state,cached);h.card._renderPendingFloor();
    assert.equal(h.calls.environment.length,1);
    // A pending floor keeps the day/night palette without presenting a live background image.
    assert.deepEqual(h.calls.environment[0],[state,1,h.moon,undefined,false]);
    assert.equal(h.card._floorPassive,true);
  }
});
test('#1490 ISO fit data stays available but its simplified silhouette never paints',()=>{
  const h=harness('iso',null);const fit=h.card._floorPreparation.preview.fit;
  h.card._renderPendingFloor();assert.equal(h.calls.preview,0);
  assert.equal(h.card._floorPreparation.preview.fit,fit);
  assert.deepEqual(h.calls.adoptedPlanes,[]);
  h.card._warmCameraAdopted = true;
  h.card._renderPendingFloor();
  assert.deepEqual(h.calls.adoptedPlanes,[{rotDeg:35}]);
  assert.equal(h.calls.preview,0);
});
test('#1490 Flat keeps its passive preview; static background stays a stage style',()=>{
  const h=harness('flat',null);const result=h.card._renderPendingFloor();
  assert.equal(h.calls.preview,1);
  assert.deepEqual(h.calls.adoptedPlanes,[null]);
  assert.ok(result.values.some(value=>value?.background==='#1b2d50'));
});
test('#1520 cold SVG and numeric silhouette never compete for the same pending stage',()=>{
  const h=harness('flat',{phase:'night'});
  h.card._startupFloor={awaitsLive:true};
  const element={className:'hp-startup-view'};
  h.card._startupStyle={value:{element}};
  const result=h.card._renderPendingFloor();
  assert.equal(h.calls.preview,0);
  assert.equal(h.calls.environment.length,1);
  const startup=result.values.find(template=>template?.values?.includes(element));
  assert.ok(startup,'the verified image is carried as the same decoded element');
  assert.equal(startup.values.filter(value=>value?.strings?.join('').includes('floor-preparation-status')).length,1);
});
test('#1609 pending 3D restoration paints the background, not the neutral preview; the status is delayed',()=>{
  const h=harness('iso',{phase:'night'});
  const neutral={className:'hp-startup-view'};
  h.card._startupFloor={awaitsLive:true};
  h.card._startupStyle={value:{element:neutral}};
  h.card._spatial.recovering=true;
  const status=result=>result.values.some(value=>value?.strings?.join('').includes('floor-preparation-status'));
  const before=h.card._renderPendingFloor();
  assert.equal(status(before),false);
  assert.ok(!before.values.some(value=>value?.values?.includes(neutral)));
  h.card._spatial.statusVisible=true;
  const after=h.card._renderPendingFloor();
  assert.equal(status(after),true);
  assert.ok(!after.values.some(value=>value?.values?.includes(neutral)));
  assert.equal(h.calls.preview,0);
  assert.equal(h.calls.environment.length,2);
});
