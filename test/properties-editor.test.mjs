import test from 'node:test';
import assert from 'node:assert/strict';
import { PropertiesEditor } from '../test-build/editors/properties/editor.js';
import { ConfigWriteContext } from '../test-build/config-write-context.js';
import { createConfigAdoption } from '../test-build/config-adoption.js';
import { CommandStack } from '../test-build/command-stack.js';
import { applyDevicePlacement } from '../test-build/device-position-history.js';
import { translateDecorSelection, decorGroupColorState } from '../test-build/editors/decor/group-edit.js';
import { groupColorDraft, editGroupColor } from '../test-build/editors/properties/group-color-draft.js';

const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function harness(kind='rect') {
  const config={model_version:10,spaces:[{id:'floor',title:'Floor',rooms:[],decor:[
    {id:'shape',kind:'rect',x:.1,y:.2,w:.3,h:.2,color:'#ABCDEF',opacity:1,future:null}]}],
    markers:[{id:'light',binding:'virtual',space:'floor',name:'Light',size:null,angle:0,future:{keep:true}}],settings:{}};
  const state={writes:[],records:[],toasts:[],prepareError:false,hold:null,saveError:null,nudgeRetirements:0};
  const adoption=createConfigAdoption(), context=new ConfigWriteContext();
  adoption.adoptResponses({config:structuredClone(config),rev:1},undefined,()=>{},()=>{});
  const host={_clearPlanObjectAddress:()=>{},_regSignature:'ready',_maybeRebuildDevices(){assert.equal(this._regSignature,'');this._regSignature='ready';},
    hass:{connection:{},user:{id:'owner'},callWS:async()=>({}),states:{}},
    isConnected:true,_canEdit:true,_kiosk:false,_norm:true,_loadOk:true,_mode:kind==='device'?'devices':'decor',_space:'floor',
    get _serverCfg(){return adoption.config;},set _serverCfg(value){adoption.stageLocalConfig(value);},
    get _curSpaceCfg(){return adoption.config.spaces[0];},get _markers(){return adoption.config.markers;},
    get _devices(){return [{id:'light',space:'floor',name:'Light',bindingKind:'virtual',marker:adoption.config.markers[0]}];},
    _config:{language:'en'},_cfgEpoch:0,_adoption:adoption,_configWriteContext:context,_writeChain:Promise.resolve(),_writesPending:false,
    _configWriteGuard:()=>()=>true,_saveConfigDebounced:{pending:()=>false,flush(){},cancel(){}},
    _imperial:false,_decorStyle:{color:'#010203',opacity:1},_decorAssets:new Map(),
    _devicePositionHistory:new CommandStack(),_layout:{light:{x:.4,y:.222222222,k:1.7,s:'floor'}},
    _livePos(){return {x:400,y:222.222222};},_spaceModel:()=>null,_decorTextSizeCm:()=>12,
    _persistDevicePlacement:async(id,pos)=>{host._layout=applyDevicePlacement(host._layout,id,pos);},
    _previewDevicePlacement(id,pos){host._layout=applyDevicePlacement(host._layout,id,pos);},
    _rollbackOptimistic:attempt=>adoption.rollbackOptimistic(attempt),_t:key=>key,
    _showToast:message=>state.toasts.push(message),_commitSpace:id=>{host._space=id;},_restoreZoom(){},requestUpdate(){},
    updateComplete:Promise.resolve(),renderRoot:{querySelectorAll:()=>[]},
  };
  context.observe(host.hass);
  const runtime={host,backdropGesture:{active:false},stairs:{select(){}},keyboardNudge:{retire(){state.nudgeRetirements++;}},_geometrySnapshot:()=>structuredClone(host._curSpaceCfg),
    _recordGeometry:(name,before)=>state.records.push({name,before,after:structuredClone(host._curSpaceCfg)}),
    _prepareConfigCandidate:candidate=>{if(state.prepareError)throw Error('preflight');return candidate;},
    _stageOptimisticConfig:(previous,candidate)=>{const attempt=adoption.beginOptimistic(previous,candidate);adoption.stageLocalConfig(candidate);return attempt;},
    _saveConfigNow:async(attempt,current)=>{
      if(current&&!current())throw Object.assign(Error('stale'),{code:'conflict'});
      state.writes.push(structuredClone(host._serverCfg));
      if(state.hold)await state.hold.promise;
      if(state.saveError)throw state.saveError;
      adoption.acceptConfigWrite(host._serverCfg,{rev:adoption.configRev+1});
    },
    _updateDecorStyle:(style)=>{host._decorStyle={...host._decorStyle,...style};},
  };
  const editor=new PropertiesEditor(runtime);editor.width=1200;
  editor.select(kind,kind==='device'?'light':'shape',kind==='device'?'virtual':undefined);
  const set=async(key,raw)=>{assert.equal(editor.fields.edit(key,raw),true);return editor.fields.finish();};
  return {host,state,editor,runtime,adoption,context,set,config:structuredClone(config)};
}

test('#1047 native decor selection follows a new object, preserving a dirty field until completion',async()=>{
  const h=harness();
  assert.equal(h.state.nudgeRetirements,1,'initial selection retires the former keyboard owner');
  Object.defineProperty(h.host,'_decorList',{get:()=>h.host._curSpaceCfg.decor});
  h.host._curSpaceCfg.decor.push({id:'new',kind:'rect',x:.4,y:.4,w:.1,h:.1,color:'#123456'});
  assert.equal(h.editor.fields.edit('w','invalid'),true);
  h.host._decorSel='new';h.editor.syncNative();
  assert.equal(h.editor.identity.objectId,'shape');
  assert.equal(await h.editor.fields.finish(),false);
  h.editor.syncNative();assert.equal(h.editor.identity.objectId,'shape');
  assert.equal(h.state.nudgeRetirements,1,'a held dirty selection does not retire a new owner');
  assert.equal(h.state.writes.length,0);
  h.editor.fields.invalidate();h.editor.syncNative();
  assert.equal(h.editor.identity.objectId,'new');assert.equal(h.host._decorSel,'new');
  assert.equal(h.state.nudgeRetirements,2,'accepted identity change retires the old keyboard owner');
  assert.equal(await h.set('w','48'),true);
  assert.equal(h.host._curSpaceCfg.decor[0].w,.3);
  assert.equal(h.host._curSpaceCfg.decor[1].w,.2);
});

test('Compact properties use the current selection and guard unsaved changes without reserving stage width',async()=>{
  const {editor,runtime,host,state}=harness();
  editor.width=390;
  Object.defineProperty(host,'_decorList',{get:()=>host._curSpaceCfg.decor});
  host.renderRoot.querySelector=()=>null;
  assert.equal(editor.panelOpen,false);
  editor.openCompact('another');
  assert.equal(editor.panelOpen,false);
  editor.openCompact('shape');
  assert.equal(editor.panelOpen,true);
  assert.equal(editor.wide,false);
  assert.equal(editor.reservedWidthForMode('decor'),0);
  assert.equal(editor.fields.edit('w','48'),true);
  assert.equal(editor.planPreview().decor.get('shape').w,.2);
  const calls=[];
  runtime.decorOrder={command:(...args)=>calls.push(args)};
  const command=key=>editor.fields.finishThen(()=>editor.action(key));
  assert.equal(await command('decor-copy'),false);
  editor.closeCompact();
  assert.equal(editor.panelOpen,true);
  assert.equal(editor.fields.blocked,true);
  assert.deepEqual(calls,[]);
  assert.equal(editor.fields.cancel(),true);
  for (const key of ['decor-front','decor-back','decor-copy']) assert.equal(await command(key),true);
  assert.deepEqual(calls,[['shape','front'],['shape','back'],['shape','copy']]);
  assert.equal(editor.escape({key:'Escape',preventDefault(){}}),true);
  assert.equal(editor.panelOpen,false);assert.equal(editor.identity.objectId,'shape');
  assert.equal(state.writes.length,0);
});

test('#1047 Properties yields Escape to the active native drawing gesture',()=>{
  const h=harness();h.host._decorDraft={kind:'rect',a:[10,10],b:[50,50],pid:1};
  let prevented=false;
  assert.equal(h.editor.escape({key:'Escape',preventDefault(){prevented=true;}}),false);
  assert.equal(prevented,false);assert.equal(h.editor.identity.objectId,'shape');
});

test('#1263 Properties yields Escape to device drag without retiring its selection',async()=>{
  const h=harness('device');
  h.host._deviceDrag={id:'light'};
  let prevented=0;
  const event={key:'Escape',preventDefault(){prevented++;}};
  assert.equal(h.editor.escape(event),false);
  assert.equal(prevented,0,'the drag owner must receive the cancellation key');
  assert.equal(h.editor.identity.objectId,'light');
  assert.deepEqual(h.state.writes,[]);
  assert.equal(h.host._devicePositionHistory.size,0);
  h.host._deviceDrag=null;
  assert.equal(h.editor.escape(event),true,'idle selection can still be dismissed');
  assert.equal(prevented,1);
  await h.editor.fields.finishThen(()=>{});
  assert.equal(h.editor.identity,null);
});

test('#1381 Properties yields Escape to node, Resize and physical-body owners before clearing selection',()=>{
  for(const owner of ['node','resize','body']) {
    const h=harness();
    h.host._resize={dragging:owner==='resize'};
    h.runtime.nodeMove={dragging:owner==='node'};
    h.runtime.physicalGesture={active:owner==='body'};
    let prevented=false;
    assert.equal(h.editor.escape({key:'Escape',preventDefault(){prevented=true;}}),false,owner);
    assert.equal(prevented,false,owner);assert.equal(h.editor.identity.objectId,'shape',owner);
    assert.deepEqual(h.state.writes,[]);
  }
});

test('#1047 only the current wide text owner supplies a Properties text measurement',()=>{
  const h=harness();
  Object.defineProperty(h.host,'_decorList',{get:()=>h.host._curSpaceCfg.decor});
  h.host._curSpaceCfg.decor.push({id:'label',kind:'text',x:.4,y:.4,text:'New label',color:'#123456'});
  assert.equal(h.editor.selectedTextId,null);
  h.host._decorSel='label';h.editor.syncNative();assert.equal(h.editor.selectedTextId,'label');
  h.editor.width=850;assert.equal(h.editor.selectedTextId,null);
  h.editor.width=1200;h.host._space='other';assert.equal(h.editor.selectedTextId,null);
});

test('#931 runtime preparer refusal restores the entire local candidate, with no writer/history/default-style residue',async()=>{
  const h=harness();h.state.prepareError=true;
  assert.equal(await h.set('stroke',JSON.stringify({color:'#123456',opacity:.5})),false);
  assert.deepEqual(h.host._serverCfg,h.config);assert.equal(h.state.writes.length,0);assert.equal(h.state.records.length,0);
  assert.deepEqual(h.host._decorStyle,{color:'#010203',opacity:1});assert.equal(h.editor.fields.draft.error.key,'geometry_error');
});

test('#931 failed accepted-writer attempt rolls back only its owned candidate, retaining draft and all unknown siblings',async()=>{
  const h=harness();h.state.saveError=Error('refused');
  assert.equal(await h.set('w','480'),false);assert.deepEqual(h.host._serverCfg,h.config);
  assert.equal(h.state.records.length,0);assert.equal(h.editor.fields.draft.raw,'480');assert.equal(h.editor.fields.draft.error.key,'save_error');
  h.state.saveError=null;assert.equal(await h.editor.fields.finish(),true);assert.equal(h.state.records.length,1);
  assert.equal(h.host._curSpaceCfg.decor[0].future,null);
});

test('#931 colour normalization is a no-op, completed field edits do not rewrite untouched coordinates',async()=>{
  const h=harness();
  assert.equal(await h.set('stroke',JSON.stringify({color:'#abcdef',opacity:1})),true);
  assert.equal(h.state.writes.length,0);assert.equal(h.host._curSpaceCfg.decor[0].color,'#ABCDEF');
  assert.equal(await h.set('w','480'),true);assert.equal(h.state.writes.length,1);assert.equal(h.state.records.length,1);
  assert.equal(h.host._curSpaceCfg.decor[0].y,.2);assert.equal(h.host._curSpaceCfg.decor[0].future,null);
});

test('#931 marker visual writes use changed-key history, and refusal preserves null/presence plus siblings',async()=>{
  const h=harness('device'), rendered=[];
  h.host._maybeRebuildDevices=function(){
    assert.equal(this._regSignature,''); this._regSignature='ready';
    rendered.push(this._markers[0].angle);
  };
  h.editor.fields.edit('angle','20');
  assert.equal(h.editor.planPreview().device.angle,20); assert.deepEqual(rendered,[]);
  assert.equal(await h.set('angle','15'),true);assert.deepEqual(rendered,[15]);const command=h.host._devicePositionHistory.peekUndo();
  assert.deepEqual(command.before.fields,[{key:'angle',present:true,value:0}]);
  h.host._serverCfg.markers[0].name='Remote sibling';
  const position=h.host._devicePositionHistory.positionOf(command);h.host._devicePositionHistory.undo();
  await h.editor.restoreVisual('undo',command,position);
  assert.equal(h.host._markers[0].angle,0);assert.equal(h.host._markers[0].size,null);assert.equal(h.host._markers[0].name,'Remote sibling');
  assert.deepEqual(h.host._markers[0].future,{keep:true});
  assert.deepEqual(rendered,[15,0]);
});

test('#931 visual history conflict restores the exact cursor identity, never undoing a newer command',async()=>{
  const h=harness('device');assert.equal(await h.set('angle','15'),true);
  const command=h.host._devicePositionHistory.peekUndo(),position=h.host._devicePositionHistory.positionOf(command);
  h.host._devicePositionHistory.undo();h.host._markers[0].angle=25;
  const newer={name:'Newer',before:{deviceId:'other'},after:{deviceId:'other'}};h.host._devicePositionHistory.push(newer);
  await h.editor.restoreVisual('undo',command,position);
  assert.equal(h.host._markers[0].angle,25);assert.equal(h.host._devicePositionHistory.peekUndo(),newer);
  assert.equal(h.host._devicePositionHistory.size,2);assert.equal(h.state.writes.length,1);
});

test('#931 point writer preserves the untouched legacy coordinate, scale and floor',async()=>{
  const h=harness('device');assert.equal(await h.set('x','120'),true);
  assert.deepEqual(h.host._layout.light,{x:.5,y:.222222222,k:1.7,s:'floor'});
  assert.equal(h.host._devicePositionHistory.size,1);assert.equal(h.state.writes.length,0);
});

for (const stage of ['prepare', 'write']) for (const first of ['x', 'angle']) {
  test(`#1924 mixed device draft retries only the rejected visual write (${stage}, ${first} first)`, async () => {
    const h = harness('device');
    let layoutWrites = 0;
    const persist = h.host._persistDevicePlacement;
    h.host._persistDevicePlacement = async (...args) => { layoutWrites++; await persist(...args); };
    if (stage === 'prepare') h.state.prepareError = true;
    else h.state.saveError = Error('visual writer refused');
    const fields = h.editor.fields;
    for (const key of [first, first === 'x' ? 'angle' : 'x', 'y']) {
      assert.equal(fields.edit(key, { x: '120', angle: '35', y: '54' }[key]), true);
    }
    assert.equal(await fields.finish(), false);
    assert.equal(layoutWrites, 1);
    assert.equal(h.host._layout.light.x, .5);
    assert.equal(h.host._layout.light.y, .225);
    assert.equal(h.host._markers[0].angle, 0);
    assert.equal(h.host._devicePositionHistory.size, 1);
    assert.equal(fields.get('x'), undefined);
    assert.equal(fields.get('y'), undefined);
    assert.equal(fields.draft.field, 'angle');
    assert.equal(fields.draft.raw, '35');
    assert.equal(fields.draft.error.key, 'save_error');
    h.state.prepareError = false; h.state.saveError = null;
    assert.equal(await fields.finish(), true);
    assert.equal(layoutWrites, 1);
    assert.equal(h.host._markers[0].angle, 35);
    assert.equal(h.host._devicePositionHistory.size, 2);
  });
}

test('#1854 marker input round-trips the exact physical position for every movement step', async () => {
  for (const step of [10, .1, .5, 2.54]) {
    const h = harness('device');
    h.host._snapPitch = step * (1000 / 240);
    const original = structuredClone(h.host._layout.light);
    assert.equal(await h.set('x', '123'), true);
    assert.deepEqual(h.host._layout.light, { ...original, x: 123 / 240 });
    const undo = h.host._devicePositionHistory.undo();
    const { k, ...before } = original;
    assert.equal(h.host._layout.light.k, k);
    assert.deepEqual(undo.before.placement, before);
    assert.deepEqual(h.host._devicePositionHistory.redo().after.placement, { ...before, x: 123 / 240 });
  }
});

function groupHarness() {
  const h=harness();
  Object.defineProperty(h.host,'_decorList',{get:()=>h.host._curSpaceCfg.decor});
  h.host._decorTool='select';
  h.host._curSpaceCfg.decor.push({id:'second',kind:'rect',x:.6,y:.4,w:.2,h:.1,color:'#123456',opacity:.3,fill:false,future:{keep:[true]}});
  h.adoption.adoptResponses({config:structuredClone(h.host._serverCfg),rev:2},undefined,()=>{},()=>{});
  h.editor.retireSelection();
  assert.equal(h.editor.selectDecorIds(['shape','second']),true);
  return h;
}
function previewGroup(h,dx=.1,dy=.05) {
  const before={spaceId:'floor',decor:structuredClone(h.host._decorList)};
  const press={ids:['shape','second'],authority:h.context.claim(),adoption:h.adoption.adoptionEpoch};
  const result=translateDecorSelection(h.host._decorList,press.ids,dx,dy);
  assert.equal(result.ok,true);h.host._curSpaceCfg.decor=result.decor;
  const current=()=>h.host.isConnected&&h.host._mode==='decor'&&h.host._canEdit
    &&h.context.current(press.authority,h.host.hass)&&h.adoption.adoptionEpoch===press.adoption;
  return {before,press,current};
}
const settleGroup=async h=>{await h.editor.lane.settled();await Promise.resolve();};

test('#1038 complete group move and independent group field each use one accepted write/history command',async()=>{
  const h=groupHarness(), initial=structuredClone(h.host._serverCfg), gesture=previewGroup(h);
  const expected=structuredClone(h.host._serverCfg);
  h.editor.finishDecorGroupMove(gesture.before,gesture.press,gesture.current);
  await settleGroup(h);
  assert.deepEqual(h.state.writes,[expected]);assert.equal(h.state.records.length,1);
  assert.deepEqual(h.state.records[0].before,gesture.before);
  assert.equal(h.host._decorSel,null);assert.deepEqual(h.editor.decorSelectionIds,['shape','second']);
  const state=decorGroupColorState(h.host._decorList,'stroke',5);
  const raw=editGroupColor(groupColorDraft(state),'opacity','25');
  assert.equal(await h.set('stroke',raw),true);
  assert.equal(h.state.writes.length,2);assert.equal(h.state.records.length,2);
  assert.deepEqual(h.host._decorList.map(x=>x.color),initial.spaces[0].decor.map(x=>x.color));
  assert.deepEqual(h.host._decorList.map(x=>x.opacity),[.25,.25]);
  assert.deepEqual(h.host._decorList[1].future,{keep:[true]});
});

test('#1038 preparer, rejected prior queue and refused transport each restore the entire visible group with no accepted history',async()=>{
  for(const reason of ['prepare','queue','transport']){
    const h=groupHarness(),initial=structuredClone(h.host._serverCfg),gesture=previewGroup(h);
    if(reason==='prepare')h.state.prepareError=true;
    if(reason==='queue')h.host._writeChain=Promise.reject(Error('prior refused'));
    if(reason==='transport')h.state.saveError=Error('refused');
    h.editor.finishDecorGroupMove(gesture.before,gesture.press,gesture.current);await settleGroup(h);
    assert.deepEqual(h.host._serverCfg,initial,reason);assert.equal(h.state.records.length,0,reason);
    assert.equal(h.state.writes.length,reason==='transport'?1:0,reason);
    assert.deepEqual(h.editor.decorSelectionIds,['shape','second']);
  }
});

test('#1038 retired held group cannot send, roll back a foreign body or release a newer authority handoff',async()=>{
  const h=groupHarness(),oldQueue=deferred();h.host._writeChain=oldQueue.promise;
  const old=previewGroup(h);h.editor.finishDecorGroupMove(old.before,old.press,old.current);
  h.host.hass={...h.host.hass,connection:{},user:{id:'new-owner'}};h.context.observe(h.host.hass);
  const foreign=structuredClone(h.host._serverCfg);foreign.settings={foreign:'preserve'};
  foreign.spaces[0].decor[0].x=2;
  h.adoption.adoptResponses({config:foreign,rev:30},undefined,()=>{},()=>{});
  h.editor.retireSelection();assert.equal(h.editor.selectDecorIds(['shape','second']),true);
  const newQueue=deferred();h.host._writeChain=newQueue.promise;
  const fresh=previewGroup(h,.2,.1),candidate=structuredClone(h.host._serverCfg);
  h.editor.finishDecorGroupMove(fresh.before,fresh.press,fresh.current);
  oldQueue.reject(Error('retired prior queue'));await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(h.host._serverCfg,candidate);assert.equal(h.state.writes.length,0);
  assert.equal(h.editor.selectDecorIds(['shape']),false,'old finally must not release the newer held handoff');
  newQueue.resolve();await settleGroup(h);
  assert.deepEqual(h.state.writes,[candidate]);assert.equal(h.state.records.length,1);
  assert.deepEqual(h.host._serverCfg.settings,{foreign:'preserve'});
  assert.equal(h.editor.selectDecorIds(['shape']),true);
});

test('#1038 retirement while waiting never writes and rolls back only the unchanged owned preview',async()=>{
  for(const retire of [h=>{h.host._canEdit=false;},h=>{h.host.isConnected=false;},h=>{h.host._mode='view';}]){
    const h=groupHarness(),initial=structuredClone(h.host._serverCfg),queue=deferred();h.host._writeChain=queue.promise;
    const gesture=previewGroup(h);h.editor.finishDecorGroupMove(gesture.before,gesture.press,gesture.current);
    retire(h);queue.resolve();await settleGroup(h);
    assert.deepEqual(h.host._serverCfg,initial);assert.equal(h.state.writes.length,0);assert.equal(h.state.records.length,0);
  }
});

test('#1038 same-content external revision retires selection and permits a fresh explicit selection of the same IDs',()=>{
  const h=groupHarness();
  h.adoption.adoptResponses({config:structuredClone(h.host._serverCfg),rev:3},undefined,()=>{},()=>{});
  assert.equal(h.editor.identity,null);assert.deepEqual(h.editor.decorSelectionIds,[]);
  assert.equal(h.editor.selectDecorIds(['shape','second']),true);
  assert.deepEqual(h.editor.decorSelectionIds,['shape','second']);
  assert.equal(h.state.writes.length,0);assert.equal(h.state.records.length,0);
});

test('#1038 shared intent completion waits for its accepted field without losing the existing positive dialog path',async()=>{
  const h=harness(),hold=deferred();h.state.hold=hold;let opened=0;
  assert.equal(h.editor.fields.edit('w','480'),true);
  assert.equal(h.editor.beforeIntent(()=>{opened++;},true),false);
  assert.equal(h.state.writes.length,0); assert.equal(h.editor.fields.blocked,true);
  const save=h.editor.fields.finish();
  assert.equal(h.editor.beforeIntent(()=>{opened++;},true),false);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(opened,0);assert.equal(h.state.writes.length,1);
  hold.resolve();assert.equal(await save,true);await settleGroup(h);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(opened,1);assert.equal(h.state.records.length,1);
  assert.equal(h.editor.beforeIntent(()=>{opened++;},true),true);
});

test('#1038 compact group press consumes an existing invalid hidden field instead of starting a gesture',async()=>{
  const h=groupHarness(),initial=structuredClone(h.host._serverCfg);
  const value=groupColorDraft(decorGroupColorState(h.host._decorList,'stroke',5));
  assert.equal(h.editor.fields.edit('stroke',editGroupColor(value,'hex','INVALID')),true);
  h.editor.width=850;
  assert.equal(h.editor.beforeDecorGroupPress(),false);
  await settleGroup(h);
  assert.equal(h.editor.fields.draft.error.key,'invalid_color');
  assert.deepEqual(h.host._serverCfg,initial);assert.equal(h.state.writes.length,0);assert.equal(h.state.records.length,0);
});

test('#1038 compact group press waits for the previous write instead of starting a gesture',async()=>{
  // Without a field draft only the compact rule stands between the press and an unsaved drag.
  const h=groupHarness(),prior=deferred();h.editor.width=850;
  assert.equal(h.editor.panelOpen,false);assert.equal(h.editor.fields.draft,null);
  h.host._writesPending=true;h.host._writeChain=prior.promise;
  assert.equal(h.editor.beforeDecorGroupPress(),false);
  h.host._writesPending=false;prior.resolve();
  for(let turn=0;turn<10;turn++)await Promise.resolve();
  assert.equal(h.editor.beforeDecorGroupPress(),true,'the next press after the write is accepted');
  assert.equal(h.state.writes.length,0);assert.equal(h.state.records.length,0);
});

test('Save applies both furniture heights, dimensions, and reflection in one history step',async()=>{
  const h=harness();
  const shape=h.host._curSpaceCfg.decor[0];
  Object.assign(shape,{kind:'furniture',symbol:'table',x:.123456789});
  h.host._haSceneHeightsApi=1;
  h.editor.select('furniture','shape');
  const before=structuredClone(h.host._serverCfg), fields=h.editor.fields;
  fields.edit('w','140'); fields.edit('h','70'); fields.edit('flip_h','true');
  fields.edit('furniture_height','50.400000000000006'); fields.edit('furniture_elevation','-2');
  assert.equal(await fields.finish(),false);assert.deepEqual(h.host._serverCfg,before);
  assert.equal(fields.get('furniture_elevation').error.key,'range');
  fields.edit('furniture_elevation','12,345');fields.validate('furniture_elevation');
  assert.equal(h.state.writes.length,0);assert.deepEqual(h.host._serverCfg,before);
  h.state.saveError=Error('offline');
  assert.equal(await fields.finish(),false); assert.deepEqual(h.host._serverCfg,before);
  assert.equal(fields.get('furniture_height').raw,'50.400000000000006');
  h.state.saveError=null;assert.equal(await fields.finish(),true);
  const result=h.host._curSpaceCfg.decor[0];
  assert.equal(result.height_cm,50.4); assert.equal(result.elevation_cm,12.35); assert.equal(result.flip_h,true);
  assert.equal(result.w,140/240); assert.equal(result.h,70/240); assert.ok(Math.abs((result.x+result.w/2)-(.123456789+.3/2))<1e-12);
  assert.ok(Math.abs((result.y+result.h/2)-(.2+.2/2))<1e-12);
  assert.equal(h.state.records.length,1); assert.equal(h.state.writes.length,2);
  assert.deepEqual(h.state.records[0].before,before.spaces[0]);
});

test('moving an edited item starts at its preview, preserves a free axis and saves one batch',async()=>{
  const {host,editor,state}=harness(), fields=editor.fields;
  const shape=host._curSpaceCfg.decor[0];
  Object.assign(shape,{kind:'furniture',symbol:'table',y:.25555555});
  host._decorTool='select'; editor.select('furniture',shape.id);
  const original=structuredClone(host._curSpaceCfg);
  assert.equal(editor.beginDraftMove(shape),undefined);
  fields.edit('stroke',JSON.stringify({color:'#e57373',opacity:.8}));
  fields.edit('w','120');fields.edit('x','80');fields.edit('angle','25');
  assert.equal(editor.beginDraftMove({...shape,id:'other'}),undefined);
  const draft=editor.beginDraftMove(shape), start=draft.decor.get(shape.id);
  assert.equal(start.w,.5);assert.equal(start.color.toLowerCase(),'#e57373');
  assert.ok(Math.abs((start.x+start.w/2)*240-80)<1e-8);
  host._decorMove={draft};draft.decor.set(shape.id,{...start,x:start.x+.25,angle:90});
  assert.equal(editor.planPreview().decor.get(shape.id).angle,90);
  assert.deepEqual(host._curSpaceCfg,original);
  host._decorMove=null; // Abort the gesture without invalidating the form.
  assert.deepEqual(editor.planPreview().decor.get(shape.id),start);
  editor.finishDraftMove(draft,start,draft.decor.get(shape.id));
  assert.equal(fields.get('x').raw,'140');assert.equal(fields.get('y'),undefined);
  const next=editor.beginDraftMove(shape), placed=next.decor.get(shape.id);
  assert.equal(placed.angle,90);assert.equal(placed.y,shape.y);
  editor.finishDraftMove(next,placed,{...placed,x:placed.x-.1});
  assert.equal(fields.get('x').raw,'116');assert.deepEqual(host._curSpaceCfg,original);
  assert.equal(state.writes.length,0);assert.equal(state.records.length,0);
  const preview=editor.planPreview().decor.get(shape.id);
  assert.equal(await fields.finish(),true);
  assert.deepEqual(host._curSpaceCfg.decor[0],preview);
  assert.equal(state.writes.length,1);assert.equal(state.records.length,1);
  assert.deepEqual(state.records[0].before,original);
});

test('imperial moves can be cancelled and stale or saving drafts cannot move',async()=>{
  const {host,editor,state}=harness(), shape=host._curSpaceCfg.decor[0];
  host._decorTool='select';host._imperial=true;
  editor.fields.edit('angle','12');
  const draft=editor.beginDraftMove(shape), start=draft.decor.get(shape.id);
  editor.finishDraftMove(draft,start,{...start,x:2.54*50/240-start.w/2});
  assert.equal(editor.fields.get('x').raw,'50');
  assert.equal(editor.fields.cancel(),true);assert.equal(editor.planPreview(),undefined);
  assert.equal(state.writes.length,0);
  editor.retireSelection();editor.select(shape.kind,shape.id);
  editor.fields.edit('angle','30');
  editor.finishDraftMove(draft,start,{...start,x:4});
  assert.equal(editor.fields.get('x'),undefined);
  const pending=editor.fields.finish();
  assert.equal(editor.beginDraftMove(shape),undefined);assert.equal(await pending,true);
  assert.equal(host._curSpaceCfg.decor[0].x,shape.x);
});

test('rounding to hundredths preserves an unchanged measurement and raw sibling coordinates',async()=>{
  const h=harness();const shape=h.host._curSpaceCfg.decor[0];
  shape.w=.123456789; shape.x=.142371528;
  h.editor.fields.edit('w','29.63'); h.editor.fields.edit('angle','25.2745');
  assert.equal(await h.editor.fields.finish(),true);
  const final=h.host._curSpaceCfg.decor[0];
  assert.equal(final.w,.123456789); assert.equal(final.x,.142371528);
  assert.ok(Math.abs(final.angle-25.27)<1e-8);
});

test('clearing an automatic height and reverting a toggle release the unsaved guard',()=>{
  const h=harness();
  const shape=h.host._curSpaceCfg.decor[0];
  Object.assign(shape,{kind:'furniture',symbol:'desk'});
  h.host._haSceneHeightsApi=1;
  h.editor.select('furniture','shape');
  const fields=h.editor.fields;
  fields.edit('furniture_height','81.555');
  fields.edit('flip_h','true');
  assert.equal(fields.guard(),true);
  fields.edit('furniture_height',''); fields.edit('flip_h','false');
  assert.equal(fields.guard(),false);
  assert.equal(fields.draft,null); assert.equal(h.state.writes.length,0);
});

test('comma decimals are rounded in inches before conversion to centimeters',async()=>{
  const h=harness(); h.host._imperial=true;
  const shape=h.host._curSpaceCfg.decor[0];
  Object.assign(shape,{kind:'furniture',symbol:'desk'});
  h.host._haSceneHeightsApi=1;
  h.editor.select('furniture','shape');
  assert.equal(await h.set('furniture_height','21,125'),true);
  assert.equal(h.host._curSpaceCfg.decor[0].height_cm,21.13*2.54);
});

test('undo snapshot for a decor batch excludes unrelated coordinate normalization on first save',async()=>{
  const h=harness();
  const floor=h.host._curSpaceCfg;
  floor.openings=[{id:'door',length:.5833333350000001}];
  const before=structuredClone(floor);
  h.runtime._prepareConfigCandidate=config=>{
    const normalized=structuredClone(config);
    normalized.spaces[0].openings[0].length=.583333335;
    return normalized;
  };
  h.editor.fields.edit('w','100');
  h.editor.fields.edit('h','30');
  assert.equal(await h.editor.fields.finish(),true);
  assert.equal(h.state.records.length,1);
  const record=h.state.records[0];
  assert.deepEqual(record.before.openings,record.after.openings);
  assert.notDeepEqual(record.before.openings,before.openings);
  assert.deepEqual(record.before.decor,before.decor);
  assert.notDeepEqual(record.before.decor,record.after.decor);
});

test('Preview ignores a retyped dimension, combines colors, keeps a partial HEX stable, and leaves no state on Cancel', () => {
  const h=harness(), {fields}=h.editor, original=structuredClone(h.host._serverCfg);
  const preview=()=>h.editor.planPreview()?.decor.get('shape');
  fields.edit('w','72');
  assert.equal(preview(),undefined);
  fields.edit('stroke', JSON.stringify({color:'#2266aa',opacity:.67}));
  fields.edit('fill', JSON.stringify({color:'#aabbcc',opacity:.35,noFill:false}));
  const expected={...original.spaces[0].decor[0],color:'#2266aa',opacity:.67,fill:true,fill_color:'#aabbcc',fill_opacity:.35};
  assert.deepEqual(preview(),expected);
  fields.edit('stroke',JSON.stringify({color:'#2266aa',opacity:.67,inline:{hex:'#3',opacity:'67'}}));
  assert.deepEqual(preview(),expected);
  assert.deepEqual(h.host._serverCfg,original);
  assert.equal(fields.cancel(),true);
  assert.equal(preview(),undefined);
  assert.deepEqual(h.host._serverCfg,original);
  assert.deepEqual(h.host._decorStyle,{color:'#010203',opacity:1});
  assert.equal(h.state.writes.length+h.state.records.length,0);
});

test('Unsaved furniture colors and patterns stack, cancel cleanly, and save exactly the preview once',async()=>{
  const h=harness();
  const shape={id:'desk',kind:'furniture',symbol:'desk',x:.3,y:.1,w:.2,h:.35,color:'#556688',opacity:1,
    material_colors:{'desk.handle':'#765432'},material_patterns:{'desk.top':'oak_pale'}};
  h.host._curSpaceCfg.decor.push(shape);
  h.host._furnitureCatalog={baseVariant:()=>({finishes:[
    {key:'desk.body',color:'#cccccc'}, {key:'desk.handle',color:'#444444'}, {key:'desk.top',color:'#c4a37d',pattern:'oak_fine'}
  ]})};
  assert.equal(h.editor.select('furniture','desk'),true);
  const before=structuredClone(h.host._serverCfg);
  const apply=()=>{
    h.editor.fields.edit('surface_desk.body','color/#b012ab');
    h.editor.fields.edit('surface_desk.top','preset/chalk');
    h.editor.fields.edit('stroke',JSON.stringify({color:'#336699',opacity:.41}));
    const view=h.editor.planPreview().decor;
    assert.equal(view.size,1);
    const desk=view.get('desk');
    assert.deepEqual(desk.material_colors,{'desk.body':'#b012ab','desk.handle':'#765432'});
    assert.deepEqual(desk.material_patterns,{'desk.top':'chalk'});
    assert.deepEqual(desk.material_modes,{'desk.body':'color','desk.top':'catalog'});
    assert.equal(desk.color,'#336699');assert.equal(desk.opacity,.41);
    assert.deepEqual(h.host._serverCfg,before);
    assert.equal(h.state.writes.length+h.state.records.length,0);
    return desk;
  };
  apply();h.editor.fields.cancel();
  assert.equal(h.editor.planPreview(),undefined);
  assert.deepEqual(h.host._serverCfg,before);
  const expected=apply();
  assert.equal(await h.editor.fields.finish(),true);
  assert.equal(h.editor.planPreview(),undefined);
  assert.deepEqual(h.host._curSpaceCfg.decor[1],expected);
  assert.equal(h.state.writes.length,1);assert.equal(h.state.records.length,1);
  assert.deepEqual(h.state.records[0].before.decor,before.spaces[0].decor);
});

test('Group preview respects mixed channels and drops an outdated draft on a replaced floor',()=>{
  const h=groupHarness(), items=h.host._curSpaceCfg.decor;
  const before=structuredClone(items);
  const draft=(channel,part,raw)=>editGroupColor(groupColorDraft(decorGroupColorState(items,channel)),part,raw);
  h.editor.fields.edit('stroke',draft('stroke','hex','#ee2233'));
  h.editor.fields.edit('fill',draft('fill','opacity','47'));
  const painted=h.editor.planPreview().decor;
  assert.equal(painted.size,2);
  for(const item of items) {
    const preview=painted.get(item.id);
    assert.equal(preview.opacity,item.opacity);
    assert.equal(preview.color,'#ee2233');
    assert.equal(preview.fill_opacity,.47);
    assert.equal(preview.fill,item.fill);
  }
  assert.deepEqual(items,before);
  h.adoption.adoptResponses({config:structuredClone(h.host._serverCfg),rev:7},undefined,()=>{},()=>{});
  assert.equal(h.editor.planPreview(),undefined);
  assert.equal(h.state.writes.length+h.state.records.length,0);
});

test('Stair geometry and finishes share a reversible preview without leaking into View',()=>{
  const h=harness();
  h.host._mode='plan';
  const stair={id:'flight',kind:'straight',x:.3,y:.4,width:.1,length:.2,direction:'forward',angle:90};
  h.host._curSpaceCfg.stairs=[stair];
  assert.equal(h.editor.select('stair','flight'),true);
  h.editor.fields.edit('finish_stair.tread','#339955');
  h.editor.fields.edit('stroke',JSON.stringify({color:'#887722',opacity:.7}));
  h.editor.fields.edit('angle','180');
  h.editor.fields.edit('w','96'); h.editor.fields.edit('length','180');
  assert.deepEqual(h.editor.planPreview().stair,{...stair,width:.4,length:.75,angle:180,color:'#887722',opacity:.7,material_colors:{'stair.tread':'#339955'}});
  assert.equal(h.host._curSpaceCfg.stairs[0],stair);
  assert.equal(stair.material_colors,undefined);
  h.host._mode='view';
  assert.equal(h.editor.planPreview(),undefined);
});

test('The plan shares the exact size, center, rotation and finish of one saved batch', async () => {
  const h=harness(), {fields}=h.editor, initial=structuredClone(h.host._serverCfg);
  const projected=()=>h.editor.planPreview()?.decor.get('shape');
  fields.edit('w','96'); fields.edit('y','-16.5'); fields.edit('angle','-44.125');
  fields.edit('x','88,129'); fields.edit('h','30'); fields.edit('width_cm','2');
  fields.edit('stroke',JSON.stringify({color:'#2266aa',opacity:.67}));
  const shown=projected();
  assert.equal(shown.w,.4); assert.equal(shown.h,.125);
  assert.ok(Math.abs((shown.x+shown.w/2)*240-88.13)<1e-10);
  assert.ok(Math.abs((shown.y+shown.h/2)*240+16.5)<1e-10);
  assert.ok(Math.abs(shown.angle+44.13)<1e-10);
  assert.equal(shown.width_cm,2); assert.equal(shown.color,'#2266aa');
  for(const raw of ['','-','#invalid','0','-1']){
    fields.edit('w',raw);
    assert.deepEqual(projected(),shown);
    assert.equal(await fields.finish(),false);
    assert.deepEqual(h.host._serverCfg,initial);
    assert.equal(h.state.writes.length+h.state.records.length,0);
  }
  fields.edit('w','96');
  assert.equal(await fields.finish(),true);
  assert.equal(h.editor.planPreview(),undefined);
  assert.deepEqual(h.host._curSpaceCfg.decor[0],shown);
  assert.equal(h.state.writes.length,1); assert.equal(h.state.records.length,1);
});

test('Image aspect lock uses a single unrounded measurement and cancel leaves geometry intact',()=>{
  const h=harness(), shape=h.host._curSpaceCfg.decor[0];
  Object.assign(shape,{kind:'image',asset_id:'sample',w:.375,h:.125});
  const initial=structuredClone(shape);
  h.editor.select('image','shape');
  h.editor.fields.edit('h','41.17');
  h.editor.fields.edit('flip_v','true');
  const projected=h.editor.planPreview().decor.get('shape');
  assert.equal(projected.h,41.17/240); assert.equal(projected.w,projected.h*3);
  assert.equal(projected.flip_v,true);
  assert.ok(Math.abs(projected.x+projected.w/2-(initial.x+initial.w/2))<1e-12);
  assert.deepEqual(shape,initial);
  h.editor.fields.cancel();
  assert.equal(h.editor.planPreview(),undefined);assert.deepEqual(shape,initial);
});

test('Line length and bearing rotate about the draft center without accumulating deltas',()=>{
  const h=harness(), shape=h.host._curSpaceCfg.decor[0];
  Object.assign(shape,{kind:'line',x1:.25,y1:.5,x2:.75,y2:.5});
  const initial=structuredClone(shape);
  h.editor.select('line','shape');
  const fields=h.editor.fields;
  fields.edit('length','60'); fields.edit('x','0'); fields.edit('angle','30'); fields.edit('angle','90');
  const line=h.editor.planPreview().decor.get('shape');
  assert.ok(Math.abs(line.x1)+Math.abs(line.x2)<1e-12);
  assert.equal(line.y1,.375); assert.equal(line.y2,.625);
  assert.deepEqual(h.editor.planPreview().decor.get('shape'),line);
  assert.deepEqual(shape,initial);
});

test('Device position, scale and bearing preview never touch placement or marker state',()=>{
  const h=harness('device'), fields=h.editor.fields;
  const before=structuredClone(h.host._layout);
  fields.edit('x','120'); fields.edit('y','240'); fields.edit('size','125'); fields.edit('angle','60');
  const {x,y,...visual}=h.editor.planPreview().device;
  assert.ok(Math.abs(x-500)+Math.abs(y-1000)<1e-10);
  assert.deepEqual(visual,{id:'light',size:1.25,angle:60});
  assert.deepEqual(h.host._layout,before); assert.deepEqual(h.host._markers,h.config.markers);
  fields.cancel();
  assert.equal(h.editor.planPreview(),undefined);
  assert.equal(h.host._devicePositionHistory.size,0);
});

test('Backdrop projection is independent of the live floor and vanishes on cancel',()=>{
  const h=harness(), floor=h.host._curSpaceCfg;
  Object.assign(floor,{plan_url:'/image.png',plan_aspect:1});
  const before=structuredClone(floor);
  h.editor.select('backdrop',floor.id);
  h.editor.fields.edit('angle','18'); h.editor.fields.edit('opacity','35'); h.editor.fields.edit('w','120');
  const draft=h.editor.planPreview().backdrop;
  assert.equal(draft.plan_angle,18); assert.equal(draft.plan_opacity,.35); assert.ok(Math.abs(draft.plan_scale_x-.5)<1e-12);
  assert.deepEqual(floor,before);
  h.editor.fields.cancel(); assert.equal(h.editor.planPreview(),undefined);
  assert.deepEqual(floor,before);
});

test('Text preview keeps the chosen anchor and font size through one imperial conversion',async()=>{
  const h=harness(), shape=h.host._curSpaceCfg.decor[0];
  Object.assign(shape,{kind:'text',text:'Living room',size_cm:12});
  h.host._imperial=true;
  h.editor.select('text','shape');
  const fields=h.editor.fields;
  fields.edit('size_cm','6.234');fields.edit('angle','-90');fields.edit('x','22.5');
  const text=h.editor.planPreview().decor.get('shape');
  assert.equal(text.size_cm,6.23*2.54);
  assert.equal(text.angle,-90); assert.ok(Math.abs(text.x-22.5*2.54/240)<1e-12);assert.equal(text.y,shape.y);
  assert.equal(shape.size_cm,12);
  assert.equal(await fields.finish(),true);
  assert.deepEqual(h.host._curSpaceCfg.decor[0],text);
});

test('A geometry preview must not override a newer external dimension',async()=>{
  const h=harness(), shape=h.host._curSpaceCfg.decor[0];
  h.editor.fields.edit('w','132');
  assert.equal(h.editor.planPreview().decor.get('shape').w,132/240);
  shape.w=.75;
  assert.equal(h.editor.planPreview(),undefined);
  assert.equal(await h.editor.fields.finish(),false);
  assert.equal(h.state.writes.length,0);
  h.editor.fields.cancel();
  assert.equal(shape.w,.75);
});

test('A spiral staircase uses its new center, radius, winding and normalized rotation in the plan',()=>{
  const h=harness();
  h.host._mode='plan';
  const stair={id:'spiral',kind:'spiral',x:.3,y:.4,radius:.4,direction:'clockwise',angle:90};
  h.host._curSpaceCfg.stairs=[stair]; h.editor.select('stair','spiral');
  const fields=h.editor.fields;
  fields.edit('x','120');fields.edit('y','60');fields.edit('angle','-30');
  fields.edit('radius','180');fields.edit('direction','counterclockwise');
  assert.deepEqual(h.editor.planPreview().stair,{...stair,x:.5,y:.25,radius:.75,direction:'counterclockwise',angle:330});
  fields.cancel();assert.equal(h.editor.planPreview(),undefined);assert.equal(h.host._curSpaceCfg.stairs[0],stair);
});

test('Editing one item leaves drawing defaults and the next object independent',async()=>{
  const h=harness(), {fields}=h.editor, prior=structuredClone(h.host._decorStyle);
  h.host._curSpaceCfg.decor.push({id:'sibling',kind:'rect',x:.4,y:.3,w:.1,h:.2});
  const sibling=structuredClone(h.host._curSpaceCfg.decor[1]);
  h.runtime._updateDecorStyle=()=>assert.fail('Only drawing tools own the defaults');
  fields.edit('stroke', JSON.stringify({color:'#13579b',opacity:.42}));
  fields.edit('fill',JSON.stringify({color:'#ee3300',opacity:.5,noFill:false}));
  fields.edit('width_cm','2.3');
  assert.equal(await fields.finish(),true);
  assert.equal(h.host._curSpaceCfg.decor[0].color,'#13579b');
  assert.equal(h.host._curSpaceCfg.decor[0].opacity,.42);
  assert.equal(h.host._curSpaceCfg.decor[0].fill_color,'#ee3300');
  assert.equal(h.host._curSpaceCfg.decor[0].width_cm,2.3);
  assert.deepEqual(h.host._decorStyle,prior);
  assert.deepEqual(h.host._curSpaceCfg.decor[1],sibling);
  assert.equal(h.state.writes.length,1);
});
