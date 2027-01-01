import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import { RENDER_UNITS_PER_CM } from '../test-build/physical-coordinates.js';
import { CANONICAL_VIEW_BASIS } from '../test-build/view-coordinate-basis.js';
import { sceneWallSectionHeight } from '../test-build/iso-projection.js';

// Execute the real small publication/intent boundary without bootstrapping
// Lit or HA in Node. Only its external paint/host ports are supplied here.
const source=ts.createSourceFile('houseplan-card.ts',readFileSync(new URL('../src/houseplan-card.ts',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true);
let method;
const visit=node=>{if(ts.isMethodDeclaration(node)&&node.name.getText(source)==='_publishFloorCacheAfterPaint')method=node.getText(source);ts.forEachChild(node,visit);};
visit(source);assert.ok(method);
const code=ts.transpileModule(`export class Fixture { ${method} }`,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
function harness(){
  const frames=[],exports={};let publications=0;
  new Function('exports','requestAnimationFrame','captureFloorPreview',code)(exports,callback=>{frames.push(callback);return frames.length;},()=>{publications++;return{};});
  const card=new exports.Fixture(),authority={},raw={},runtime={pending:false,publicationNeeded:true,paintToken:'same',publish(){publications++;}};
  Object.assign(card,{_floorPreparation:runtime,_floorPublishing:false,_loadOk:true,_mode:'view',_canEdit:true,_kiosk:false,_floorPendingMode:{mode:'plan',animate:false,warm:true},
    _booting:false,_bootFading:false,_modeTransitionBusy:false,_continuity:{state:'steady',hasCompleteFrame:true},
    _isoFirstFrame:{pending:()=>false},_desiredProjection:'flat',_isoSceneRuntime:null,
    _continuityAssetsReady:()=>true,_curSpaceCfg:raw,_space:'floor',planHost:{authorityKey:authority},isConnected:true,
    _floorCacheSelection:()=>({fitKey:'key'}),_rotationMotion:{running:false},_floorSourceAccepted:()=>false,
    updateComplete:Promise.resolve(),_cfgPass:{run:fn=>fn()},requestUpdate(){this.updates=(this.updates??0)+1;},_setMode(mode){this.entered=mode;}});
  const paint=async()=>{for(let i=0;i<8;i++){await Promise.resolve();frames.splice(0).forEach(callback=>callback(0));}};
  return{card,runtime,paint,publications:()=>publications};
}
test('#1454 an accepted painted admin View can consume its editor intent while optimistic data cannot publish',async()=>{
  const h=harness();h.card._publishFloorCacheAfterPaint();await h.paint();
  assert.equal(h.card.entered,'plan');assert.equal(h.card._floorPendingMode,null);
  assert.equal(h.publications(),0,'unaccepted config/layout never enters IDB capture/publication');
});
test('#1454 retired authority cannot consume an editor intent after the paint await',async()=>{
  const h=harness();h.card._publishFloorCacheAfterPaint();h.card.planHost={authorityKey:{}};await h.paint();
  assert.equal(h.card.entered,undefined);assert.equal(h.publications(),0);
});
test('#1595 a changed fit retargets the existing paint wait without another Lit commit',async()=>{
  const h=harness();
  h.card._publishFloorCacheAfterPaint();
  h.runtime.paintToken='new-fit';
  h.card._floorPendingMode={mode:'decor',animate:false,warm:false};
  await h.paint();
  assert.equal(h.card.entered,'decor');
  assert.equal(h.card._floorPendingMode,null);
  assert.equal(h.card.updates,undefined);
  assert.equal(h.publications(),0);
});
test('#1521 a failed preparation cannot consume the queued editor request before a successful retry',async()=>{
  for(const alreadyFailed of [false,true]){
    const h=harness();
    if(alreadyFailed)h.runtime.failed='unavailable';
    h.card._publishFloorCacheAfterPaint();
    h.runtime.failed='unavailable';await h.paint();
    assert.equal(h.card.entered,undefined);assert.equal(h.publications(),0);
    assert.equal(h.card._floorPendingMode.mode,'plan');
    h.runtime.failed=null;h.card._publishFloorCacheAfterPaint();await h.paint();
    assert.equal(h.card.entered,'plan');assert.equal(h.card._floorPendingMode,null);
  }
});
test('#1454 a fresh read-only answer discards a previously queued direct editor command',async()=>{
  const h=harness();h.card._publishFloorCacheAfterPaint();h.card._canEdit=false;await h.paint();
  assert.equal(h.card.entered,undefined);assert.equal(h.card._floorPendingMode,null);assert.equal(h.publications(),0);
});

test('#1469 a pending ISO first frame blocks preview publication before and after the paint await',async()=>{
  for(const pendingAtEntry of [true,false]) {
    const h=harness();let pending=pendingAtEntry;
    Object.assign(h.card,{_desiredProjection:'iso',_isoSceneRuntime:{},_isoFirstFrame:{pending:()=>pending},
      _floorSourceAccepted:()=>true,_baseVb:()=>[0,0,1000,1000],_frameOf:()=>({x:0,y:0,w:1000,h:1000}),
      _displayBase:()=>({x:0,y:0,w:1000,h:1000}),_renderProjection:'iso',_rotation:0,renderRoot:{}});
    h.card._publishFloorCacheAfterPaint();
    if(pendingAtEntry)assert.equal(h.card._floorPublishing,false,'do not schedule an unready frame');
    pending=true;await h.paint();
    assert.equal(h.publications(),0,'an interim Flat shell is never captured as an ISO preview');
    assert.equal(h.card.entered,undefined);assert.ok(h.card._floorPendingMode);
    pending=false;h.card._publishFloorCacheAfterPaint();await h.paint();
    assert.equal(h.publications(),2,'readiness permits the ordinary capture and publication');
    assert.equal(h.card.entered,'plan');assert.equal(h.card._floorPendingMode,null);
  }
});

function modeHarness(){
  let declaration;
  const find=node=>{if(ts.isMethodDeclaration(node)&&node.name.getText(source)==='_requestMode')declaration=node.getText(source);ts.forEachChild(node,find);};
  find(source);assert.ok(declaration);
  const output=ts.transpileModule(`export class Fixture { ${declaration} }`,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  const exports={};new Function('exports',output)(exports);
  const card=new exports.Fixture();let commits=0,releases=0;
  Object.assign(card,{_editorModeRequest:0,isConnected:true,_canEdit:true,_kiosk:false,_loadOk:true,
    planHost:{authorityKey:{}},_holdWarmRefit(){},_releaseWarmRefit(){releases++;},_ensureEditorRuntime:async()=>true,
    _ensureFloorPreparation:()=>false,
    _editorRuntime:{resumeWarmMode(mode){commits++;card._mode=mode;card._tool='wall';}}});
  return{card,commits:()=>commits,releases:()=>releases};
}
test('#1454 warm resume defers the whole synchronous tool transaction until geometry is ready',async()=>{
  const h=modeHarness();await h.card._requestMode('plan',false,'resume');
  assert.equal(h.commits(),0);assert.equal(h.card._floorPendingMode.mode,'plan');
  h.card._floorPendingMode.resume();
  assert.equal(h.commits(),1);assert.equal(h.card._mode,'plan');assert.equal(h.card._tool,'wall');
});
test('#1454 a newer navigation retires the deferred warm transaction',async()=>{
  const h=modeHarness();await h.card._requestMode('plan',false,'resume');
  h.card._editorModeRequest++;h.card._floorPendingMode.resume();assert.equal(h.commits(),0);
});
test('#1454 a denied or replaced owner cannot resume a warm editor and releases its old refit hold',async()=>{
  for(const changedOwner of [false,true]){
    const h=modeHarness();await h.card._requestMode('plan',false,'resume');
    if(changedOwner)h.card.planHost={authorityKey:{}};else h.card._canEdit=false;
    h.card._floorPendingMode.resume();assert.equal(h.commits(),0);assert.equal(h.releases(),1);
  }
});
test('#1454 an explicit mode supersedes warm restoration before waiting for floor work',()=>{
  let declaration;
  const find=node=>{if(ts.isMethodDeclaration(node)&&node.name.getText(source)==='_setMode')declaration=node.getText(source);ts.forEachChild(node,find);};
  find(source);const output=ts.transpileModule(`export class Fixture { ${declaration} }`,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  const exports={};new Function('exports',output)(exports);const card=new exports.Fixture();
  let retries=0;
  const retired=[];
  Object.assign(card,{_editorSessions:{deferMode:()=>false},_pendingNavMode:'devices',_space:'floor',_canEdit:true,_loadOk:false,
    _retirePendingWarmObjectAddress(space){retired.push(space);},
    _ensureFloorPreparation(){assert.deepEqual(retired,['floor'],'retire the stale link before waiting');return false;},
    _retryFloorPreparation(){retries++;},
    _cancelPendingWarmMode(){this._pendingNavMode=null;}});
  card._setMode('plan',false);assert.equal(card._pendingNavMode,null);
  assert.equal(retries,1,'only the user request has the retry option');
  assert.deepEqual(card._floorPendingMode,{mode:'plan',animate:false,warm:false});
});
test('#1454 passive SVG follows an adopted camera without refitting, live writes or an update loop',()=>{
  let declaration;
  const find=node=>{if(ts.isMethodDeclaration(node)&&node.name.getText(source)==='_syncFloorPreviewCamera')declaration=node.getText(source);ts.forEachChild(node,find);};
  find(source);const output=ts.transpileModule(`export class Fixture { ${declaration} }`,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  const exports={};new Function('exports',output)(exports);const card=new exports.Fixture();
  const adopted={x:491,y:-104,w:777,h:924},calls=[];
  let camera={x:0,y:0,w:1000,h:1000},value='0 0 1000 1000',writes=0;
  const forbidden=()=>assert.fail('passive camera sync cannot refit, write live state or request another update');
  const svg={getAttribute:()=>value,setAttribute(name,next){assert.equal(name,'viewBox');calls.push('write');value=next;writes++;}};
  Object.assign(card,{renderRoot:{querySelector(selector){assert.equal(selector,'[data-hp-cache-preview]');return svg;}},
    _presentedPreviewFit:{projection:'flat'},
    _adoptViewPlane(actual){assert.equal(actual,null);calls.push('adopt');camera=adopted;},
    _baseVb:()=>[0,0,1000,1000],_viewOr(){calls.push('read');assert.strictEqual(camera,adopted);return camera;},
    _refitView:forbidden,_applyView:forbidden,_restoreZoom:forbidden,_saveZoom:forbidden,
    _saveConfig:forbidden,_writeConfig:forbidden,_persistLayout:forbidden,requestUpdate:forbidden});
  card._syncFloorPreviewCamera();assert.equal(value,'491 -104 777 924');assert.equal(writes,1);
  assert.deepEqual(calls,['adopt','read','write'],'adopt the actual presented plane before reading and painting its camera');
  calls.length=0;
  card._syncFloorPreviewCamera();assert.equal(writes,1,'same camera does not schedule/write again');
  assert.deepEqual(calls,['adopt','read'],'unchanged adoption causes no second attribute write or update');
  calls.length=0;
  card._presentedPreviewFit={projection:'iso'};card._syncFloorPreviewCamera();
  assert.deepEqual(calls,[],'an ISO fit hint never adopts an affine camera or rewrites a lingering SVG');
});

function scopedHintHarness(previous,version=2){
  let declaration;
  const find=node=>{if(ts.isMethodDeclaration(node)&&node.name.getText(source)==='_restoreScopedFloorHint')declaration=node.getText(source);ts.forEachChild(node,find);};
  find(source);assert.ok(declaration);
  const output=ts.transpileModule(`export class Fixture { ${declaration} }`,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  const exports={},authority={},scope='synthetic-origin/user',snapshot={virtual_lights:null};
  let reads=0,restores=0;
  new Function('exports','localStorage','cacheSha256','virtualLightSnapshot',output)(exports,
    {getItem(key){assert.equal(key,'houseplan_scoped_hint_v2:synthetic-key');reads++;return JSON.stringify({version,scope,snapshot});}},()=> 'synthetic-key',()=>null);
  const card=new exports.Fixture();
  Object.assign(card,{planHost:{cacheScope:scope,authorityKey:authority,environment:{ready:true,permissions:{read:true}}},
    _floorCompleteAuthority:previous==='same'?authority:previous==='foreign'?{}:undefined,
    _serverCfg:null,_serverStorage:false,_cfgEpoch:0,_cfgRev:1,_model:[],
    _adoption:{restoreCached(){restores++;card._serverCfg={spaces:[]};return true;}},
    _seedDecorStyle(){},_adoptInitialSpace(_model,authoritative){card.hintAdopted=authoritative===false;}});
  return{card,reads:()=>reads,restores:()=>restores};
}
test('#1454 a first instance restores its scoped early View without waiting for a fresh pair',()=>{
  const h=scopedHintHarness();h.card._restoreScopedFloorHint();
  assert.equal(h.restores(),1);assert.equal(h.card.hintAdopted,true);
  assert.equal(h.card._serverStorage,true);assert.equal(h.card._cfgEpoch,1);
});
test('#1848 a pre-transition hint cannot initialize geometry or grant server storage',()=>{
  const h=scopedHintHarness(undefined,1);h.card._restoreScopedFloorHint();
  assert.equal(h.reads(),1);assert.equal(h.restores(),0);
  assert.equal(h.card._serverCfg,null);assert.equal(h.card._serverStorage,false);
});
test('#1454 a previously complete foreign owner cannot re-seed quarantined targets from its scoped hint',()=>{
  const h=scopedHintHarness('foreign');h.card._restoreScopedFloorHint();
  assert.equal(h.reads(),0);assert.equal(h.restores(),0);
  assert.equal(h.card._serverCfg,null);assert.equal(h.card._serverStorage,false);assert.equal(h.card._cfgEpoch,0);
});
test('#1454 the same complete owner retains scoped-hint restoration rather than a blanket loaded gate',()=>{
  const h=scopedHintHarness('same');h.card._restoreScopedFloorHint();assert.equal(h.restores(),1);
});

function boundaryFixture(name,ports){
  let declaration;
  const find=node=>{if(ts.isMethodDeclaration(node)&&node.name.getText(source)===name)declaration=node.getText(source);ts.forEachChild(node,find);};
  find(source);assert.ok(declaration,name);
  const output=ts.transpileModule(`export class Fixture { ${declaration} }`,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  const exports={};new Function(...Object.keys(ports),'exports',output)(...Object.values(ports),exports);
  return new exports.Fixture();
}
test('#1454 silent light completion repaints without refitting or restoring the ready camera',()=>{
  let host,updates=0,refits=0,restores=0;
  const card=boundaryFixture('_ensureFloorPreparation',{FloorCacheRuntime:class{
    constructor(value){host=value;}ensure(){return true;}
  }});
  Object.assign(card,{_floorPreparation:null,_floorRestoreZoom:null,_isoProjectionSnapshot:{},
    requestUpdate(){updates++;},_refitView(){refits++;},_restoreZoom(){restores++;}});
  assert.equal(card._ensureFloorPreparation(),true);
  host.changed('light');
  assert.equal(updates,1);assert.equal(refits,0);assert.equal(restores,0);
  assert.equal(card._isoProjectionSnapshot,null);
  host.changed('geometry');assert.equal(refits,1,'structural completion keeps its viewport reconciliation');
});
test('#1454 ready View consumes retained light during background refresh, never a synchronous recut',()=>{
  const old={fingerprint:'accepted-light'},current={fingerprint:'current-light'};
  let builds=0;
  const card=boundaryFixture('_resolveLightBarriers',{
    CANONICAL_VIEW_BASIS,sceneWallSectionHeight,RENDER_UNITS_PER_CM,
    resolveLightBarrierRevision:()=>current,
    lruRead:()=>({hit:false}),lruWrite(){},NORM_W:1000,
    buildLightBarrierScene(){builds++;return current;},
  });
  Object.assign(card,{_mode:'view',_floorPreparation:{retainedLight:old},_renderProjection:'flat',
    _spaceDisplayForRender:()=>({showBorders:false}),_floorCacheBuilds:{lightBarrier:0},
    _lightBarrierPool:new Map(),_zeroWalls:()=>[],_wallUnionGeometry:()=>[],_sceneUnitsPerCm:1000/240});
  assert.equal(card._resolveLightBarriers({id:'floor'}),old);
  assert.equal(builds,0);assert.equal(card._floorCacheBuilds.lightBarrier,0);
  card._floorPreparation.retainedLight=undefined;
  assert.equal(card._resolveLightBarriers({id:'floor'}),current);
  assert.equal(builds,1,'a failed/unavailable refresh retains the honest canonical fallback');
  card._floorPreparation.retainedLight=old;card._mode='plan';
  assert.equal(card._resolveLightBarriers({id:'floor'}),current);
  assert.equal(builds,2,'editor lighting never consumes the View-only refresh shortcut');
});
