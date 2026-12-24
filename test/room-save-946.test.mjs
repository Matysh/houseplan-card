import test from 'node:test';
import assert from 'node:assert/strict';
import { saveRoomEdit } from '../test-build/editors/room-save.js';
import { rememberRoomBaseline, roomDirty } from '../test-build/editors/room-form-state.js';
import { animateDialogExit } from '../test-build/editors/dialog-baseline.js';

function fixture(settings = {}) {
  const room = { id:'r1',name:'Living room',area:null,poly:[[0,0],[1,0],[1,1]],settings };
  const config = { version:8,spaces:[{id:'f1',rooms:[room]}],markers:[] };
  let payload;
  const host = { _serverCfg:config,_space:'f1',_roomEditId:'r1',_roomDialog:true,isConnected:true,
    _nameSel:'Living room edited',_areaSel:'',_roomFill:'',_roomCustomFill:null,
    _roomTempMin:'',_roomTempMax:'24',_roomTempSrc:'entity:sensor.missing',_roomHumSrc:'',
    _roomCo2Src:'entity:sensor.air',_roomNameScale:1.1,_roomLabelScale:.9,
    _saveConfigDebounced:{pending:()=>false},_maybeRebuildDevices(){},requestUpdate(){},
    _showToast(){},_t:key=>key,_errText:String,
  };
  const runtime = { host,_stageOptimisticConfig:(base,candidate)=>({base,candidate}),
    _saveConfigNow:async attempt=>{payload=attempt.candidate;},
  };
  return {host,runtime,original:structuredClone(config),payload:()=>payload};
}

test('#1246 late failed Save uses the originating dialog callback, not a nested or replacement surface',async()=>{
  const {host,runtime}=fixture();rememberRoomBaseline(host);
  let active='room',reject;
  const results=[];
  host._captureToast=()=>{const origin=active;return (text,id)=>results.push({origin,text,id});};
  host._showToast=()=>assert.fail('late Save must not resolve its owner at completion');
  host._rollbackOptimistic=()=>false;
  runtime._saveConfigNow=()=>new Promise((_,fail)=>{reject=fail;});
  const pending=saveRoomEdit(runtime);
  active='nested-confirm';reject(new Error('same failure'));await pending;
  assert.deepEqual(results,[{origin:'room',text:'toast.error',id:'toast.error'}]);
  assert.equal(host._roomDialog,true);
});

test('#1093 deferred ACK never closes a room early or retires a replacement owner', async()=>{
  for(const scenario of ['accepted','replacement','context','context-refused','refused']){
    const f=fixture();rememberRoomBaseline(f.host);
    let current=true,release,reject,rollbacks=0;
    f.host._configWriteGuard=()=>()=>current;
    f.host._rollbackOptimistic=()=>{rollbacks++;return false;};
    f.runtime._saveConfigNow=()=>new Promise((resolve,fail)=>{release=resolve;reject=fail;});
    const pending=saveRoomEdit(f.runtime);
    assert.equal(f.host._roomDialog,true);
    assert.equal(animateDialogExit(f.host,'room'),true);
    if(scenario==='replacement'||scenario==='context-refused')rememberRoomBaseline(f.host);
    if(scenario==='context'||scenario==='context-refused')current=false;
    if(scenario==='refused'||scenario==='context-refused')reject(new Error('refused'));else release();
    await pending;
    assert.equal(f.host._roomDialog,scenario!=='accepted',scenario);
    assert.equal(animateDialogExit(f.host,'room'),scenario!=='accepted',scenario);
    assert.equal(rollbacks,scenario==='refused'?1:0);
  }
});

test('#1078 the room draft is local, dirty on sunlight changes and sparse on accepted save', async()=>{
  for (const enabled of [true,false]) {
    const f=fixture({future:{keep:true},sun_transparent:!enabled});
    f.host._roomSunTransparent=!enabled;
    rememberRoomBaseline(f.host);
    assert.equal(roomDirty(f.host),false);
    f.host._roomSunTransparent=enabled;
    assert.equal(roomDirty(f.host),true);
    assert.deepEqual(f.host._serverCfg,f.original,'draft changes never alter the plan before Save');
    await saveRoomEdit(f.runtime);
    const settings=f.payload().spaces[0].rooms[0].settings;
    assert.equal(settings.sun_transparent,enabled ? true : undefined);
    assert.deepEqual(settings.future,{keep:true});
    assert.deepEqual(f.host._serverCfg,f.original);
  }
});

test('#946 actual Room save preserves unknowns, unavailable sources and independent inheritance',async()=>{
  const f=fixture({future:{x:42},temp_max:24,temp_source:'entity:sensor.missing',co2_source:'entity:sensor.air'});
  await saveRoomEdit(f.runtime);
  const saved=f.payload().spaces[0].rooms[0];
  assert.equal(saved.area,null);
  assert.deepEqual(saved.settings,{future:{x:42},temp_max:24,temp_source:'entity:sensor.missing',co2_source:'entity:sensor.air',name_scale:1.1,label_scale:.9});
  assert.deepEqual(f.host._serverCfg,f.original,'preparing the payload does not mutate the adopted config');
  assert.equal('fill_mode' in saved.settings,false,'the effective Space mode is never materialized');
  assert.equal('temp_min' in saved.settings,false,'the lower bound independently inherits');
  assert.equal('glow' in saved.settings,false,'ordinary plans receive no unnecessary override');
});

test('#946 removed room glow prohibition is retired only by an ordinary save',async()=>{
  for(const previous of [{glow:false},{glow:false,fill_mode:'temp'}]){
    const f=fixture({...previous,future:12});
    assert.deepEqual(f.host._serverCfg,f.original,'opening/preparing the form writes nothing');
    await saveRoomEdit(f.runtime);
    assert.equal(f.payload().spaces[0].rooms[0].settings.glow,true);
    assert.equal(f.payload().spaces[0].rooms[0].settings.future,12);
  }
});
