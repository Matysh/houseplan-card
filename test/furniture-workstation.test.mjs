import test from 'node:test';
import assert from 'node:assert/strict';
import {standaloneWorkstation, removeWorkstationItems,
  remapWorkstationItems, desktopSurface, workstationParts} from '../test-build/iso-lab-workstation.js';
import {FURNITURE_VOLUME_RUNTIME} from '../test-build/furniture-volume-runtime.js';
import {copyDecor} from '../test-build/editors/decor/order.js';
import {createSpaceCopyCandidate} from '../test-build/space-copy.js';
import {CommandStack} from '../test-build/command-stack.js';
import {PhysicalWriteHistory, physicalHistoryChanged} from '../test-build/physical-write-history.js';

const desk = {id:'desk', kind:'furniture', symbol:'desk', x:.2,y:.2,w:.3,h:.2,angle:0,color:'#123456'};
const computer = {id:'computer',kind:'furniture',symbol:'computer',x:.26,y:.23,w:.12,h:.06,
  angle:0, color:'#abcdef', opacity:.6, future:{keep:true}};
const near = (actual, expected) => assert.ok(Math.abs(actual-expected)<1e-11, `${actual} != ${expected}`);
const towerCenter = shape => {
  const a=(shape.angle||0)*Math.PI/180, dx=(shape.flip_h?-1:1)*shape.w*.375;
  return [shape.x+shape.w/2+dx*Math.cos(a),shape.y+shape.h/2+dx*Math.sin(a)];
};

// Materialize the old on-disk roles in the fixture; production no longer creates them.
function storedPair(desk, pc) {
  const [x,y] = towerCenter(pc);
  return [
    {...desk,workstation:'mounted',workstation_tower_id:pc.id},
    {...pc,workstation:'tower',w:pc.w/4,x:x-pc.w/8,y:y-pc.h/2},
  ];
}

test('#2044 old computer roles offer no attach/detach command; the TV command still uses decoration history only',async()=>{
  globalThis.window ??= {customCards:[]};
  const {HouseplanEditorRuntime}=await import('../test-build/houseplan-editor-runtime.js');
  const {compactSelection}=await import('../test-build/editor-quick-actions.js');
  const [legacyDesk, legacyComputer] = structuredClone([desk, computer]);
  const legacy = storedPair(legacyDesk, legacyComputer);
  const space={id:'workstation-floor',rooms:[{id:'room',poly:[[0,0],[1,0],[1,1],[0,1]],
    wall_ids:['top','right','bottom','left']}],
    wall_segments:[{id:'top',a:[0,0],b:[1,0],cm:15},{id:'right',a:[1,0],b:[1,1],cm:15},
      {id:'bottom',a:[1,1],b:[0,1],cm:15},{id:'left',a:[0,1],b:[0,0],cm:15}],
    walls:[],partitions:[],wall_columns:[],open_spans:[],
    openings:[{id:'door',host:{kind:'wall',id:'top'},type:'door',x:.5,y:0,length:.1,angle:0}],
    decor:legacy};
  const config={model_version:11,spaces:[space],markers:[],settings:{}};
  const history=new CommandStack(), physicalHistory=new PhysicalWriteHistory();
  let saves=0;
  const host={_editorSecondaryContextId:'current-workstation',_decorTool:'select',_decorSel:desk.id,
    _canEdit:true,_haFurnitureWorkstationApi:2,_mode:'decor',_space:space.id,_serverCfg:config,
    _geometryHistory:history,_pendingPhysicalWrites:new Map(),_cfgEpoch:0,
    _t:key=>key,requestUpdate(){},_saveConfigDebounced(){saves++;},
    get _decorList(){return space.decor;},get _dtSel(){return space.decor.find(item=>item.id===this._decorSel);},
    get _curSpaceCfg(){return space;}};
  const runtime=Object.assign(Object.create(HouseplanEditorRuntime.prototype),{host,
    physicalWriteHistory:physicalHistory,decorLine:{reset(){}},decorOrder:{label:direction=>direction},
    properties:{panelOpen:false,t:key=>key,identity:{kind:'furniture',objectId:desk.id},
      select(kind,id){assert.equal(kind,'furniture');host._decorSel=id;}},
    _runEditorContext:(context,action)=>{assert.equal(context,host._editorSecondaryContextId);action();}});
  const findAction=(template,key)=>{
    if(!template||typeof template!=='object')return null;
    const values=Array.isArray(template)?template:Array.isArray(template.values)?template.values:[];
    if(values.includes(key)) return values.find(value=>typeof value==='function');
    for(const value of values){
      const action=findAction(value,key);if(action)return action;
    }
    return null;
  };
  const beforeLegacy=structuredClone(space.decor);
  assert.equal(findAction(compactSelection(runtime)?.content, 'decor-desktop-mount'), null);
  runtime.properties.panelOpen=true;
  assert.equal(compactSelection(runtime),null,'the tray does not duplicate the open inspector');
  assert.equal(runtime.decorDetachCommand(),null,'a legacy desk has no inspector detach command');
  runtime.properties.panelOpen=false;
  runtime.detachDecor('desktop-mount',desk.id);
  assert.deepEqual(space.decor,beforeLegacy);
  assert.equal(saves,0);

  const cabinet={...desk,id:'cabinet',symbol:'cabinet_tv'};
  const tv={...computer,id:'tv',symbol:'tv',tv_cabinet_id:cabinet.id};
  space.decor=[cabinet,tv];
  host._decorSel=cabinet.id;
  const original=runtime._geometrySnapshot();
  assert.equal(runtime.decorDetachCommand()?.key,'tv-mount','the TV action is unaffected');
  const action=findAction(compactSelection(runtime)?.content,'decor-tv-mount');
  assert.equal(typeof action,'function');
  action();
  const command = history.peekUndo();
  assert.notDeepEqual(command.before.decor, command.after.decor, 'a genuine decoration transaction was recorded');
  assert.equal(physicalHistoryChanged(command.before, command.after), false);
  for (const key of ['plan_graph','rooms','openings','walls','wall_segments','open_spans','partitions','wall_columns'])
    assert.deepEqual(command.after[key], command.before[key], key + ' is not rewritten by detaching');
  assert.equal(physicalHistory.capture(command.before).size, 0, 'no physical write batch owns the decoration command');
  assert.equal(space.decor.find(shape => shape.id === tv.id).tv_cabinet_id,undefined);
  assert.equal(findAction(compactSelection(runtime)?.content, 'decor-tv-mount'),null);
  assert.equal(history.size, 1); assert.equal(saves, 1);
  assert.deepEqual(history.commands()[0].before, original, 'Undo retains the exact mounted record');
  assert.equal(physicalHistoryChanged(original, runtime._geometrySnapshot()), false);
  const damaged=structuredClone(original);damaged.wall_segments[0].b[0]+=.01;
  assert.equal(physicalHistoryChanged(original,damaged),true,'the comparator still rejects an actual wall edit');
});

test('#2044 equipped straight and corner desks and their tower retain the old render pieces', async () => {
  await FURNITURE_VOLUME_RUNTIME.ensure();
  const pc=FURNITURE_VOLUME_RUNTIME.parts('computer');
  assert.equal(desktopSurface('dining_table'),null);
  for (const symbol of ['desk','desk_corner']) {
    const [linked,tower]=storedPair({...desk,symbol},computer);
    const bare=FURNITURE_VOLUME_RUNTIME.parts(symbol);
    const deskParts=workstationParts(linked,bare,pc);
    const towerParts=workstationParts(tower,pc,pc);
    assert.deepEqual(deskParts.slice(0,bare.length),bare);
    assert.ok(deskParts.some(part=>part.name==='monitor-screen'));
    assert.ok(towerParts.some(part=>part.name.startsWith('tower-')));
    assert.ok(towerParts.every(part=>part.name!=='monitor-screen'));
  }
});

test('#1451 legacy tower cleanup preserves the physical tower under rotation and both mirrors', () => {
  for(const angle of [0,37,90,180,270])for(const flip_h of [false,true])for(const flip_v of [false,true]){
    const pc={...computer,angle,flip_h,flip_v}, items=[desk,pc], frozen=structuredClone(items);
    const expected=towerCenter(pc), mounted=storedPair(desk,pc), tower=mounted[1];
    assert.equal(mounted[0].workstation,'mounted'); assert.equal(mounted[0].workstation_tower_id,pc.id);
    assert.equal(tower.workstation,'tower'); near(tower.w,pc.w/4);
    near(tower.x+tower.w/2,expected[0]); near(tower.y+tower.h/2,expected[1]);
    assert.equal(tower.angle,angle); assert.equal(tower.flip_h,flip_h); assert.equal(tower.flip_v,flip_v);
    assert.deepEqual(items,frozen);
    // A changed desk is not the source of the detached computer's geometry.
    const changed=[{...mounted[0],x:.7,w:.5,angle:123,flip_h:!flip_h,flip_v:!flip_v},tower];
    const detached=standaloneWorkstation(changed[1]);
    near(detached.x,pc.x);near(detached.y,pc.y);near(detached.w,pc.w);near(detached.h,pc.h);
    assert.equal(detached.angle,pc.angle);assert.equal(detached.flip_h,pc.flip_h);
    assert.equal(detached.workstation,undefined);assert.deepEqual(detached.future,pc.future);
  }
});

test('#1451 detached computer follows independently moved/resized tower, not desk', () => {
  const mounted=storedPair(desk,computer);
  const tower={...mounted[1],x:.75,y:.65,w:.05,h:.08,angle:47,flip_h:true};
  const expected=standaloneWorkstation(tower);
  const [result]=removeWorkstationItems([mounted[0],tower],new Set([desk.id]));
  assert.deepEqual(result,expected);near(result.w,.2);
  const center=towerCenter(result);near(center[0],tower.x+tower.w/2);near(center[1],tower.y+tower.h/2);
});

test('#1451 delete repairs only the surviving endpoint; undo snapshot stays intact', () => {
  const mounted=storedPair(desk,computer), unrelated={...desk,id:'other'};
  const items=[...mounted,unrelated], before=structuredClone(items);
  assert.deepEqual(removeWorkstationItems(items,new Set(['desk'])),[standaloneWorkstation(mounted[1]),unrelated]);
  assert.deepEqual(removeWorkstationItems(items,new Set(['computer'])),[standaloneWorkstation(mounted[0]),unrelated]);
  assert.deepEqual(removeWorkstationItems(items,new Set(['desk','computer'])),[unrelated]);
  assert.deepEqual(items,before,'one history snapshot restores the entire original pair');
});

test('#1451 single copy detaches only the copied endpoint; whole pair remaps its own IDs', () => {
  const mounted=storedPair(desk,computer), frozen=structuredClone(mounted);
  for(const item of mounted){
    const result=copyDecor(mounted,item.id,'copy',20);
    assert.ok(result.shape);assert.equal(result.shape.workstation,undefined);
    assert.equal(result.shape.workstation_tower_id,undefined);
    near(result.shape.w,item.id==='computer'?computer.w:desk.w);
  }
  const ids=new Map([['desk','new-desk'],['computer','new-computer']]);
  const copied=remapWorkstationItems(mounted.map(item=>({...structuredClone(item),id:ids.get(item.id)})),ids);
  assert.equal(copied[0].workstation_tower_id,'new-computer');assert.equal(copied[1].workstation,'tower');
  assert.deepEqual(mounted,frozen);
});

test('#1451 space copy preserves the workstation with fresh local IDs',()=>{
  const mounted=storedPair(desk,computer);
  const source={spaces:[{id:'source',title:'Source',view_box:[0,0,1000,1000],rooms:[],wall_segments:[],decor:mounted}],markers:[],settings:{}};
  const frozen=structuredClone(source);
  const result=createSpaceCopyCandidate(source,'source','Copy','workstation',{furniture:true});
  const [copiedDesk,copiedTower]=result.space.decor;
  assert.notEqual(copiedDesk.id,desk.id);assert.notEqual(copiedTower.id,computer.id);
  assert.equal(copiedDesk.workstation_tower_id,copiedTower.id);assert.equal(copiedTower.workstation,'tower');
  assert.deepEqual(source,frozen);assert.deepEqual(result.config.spaces[0],source.spaces[0]);
});
