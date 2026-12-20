import test from 'node:test';
import assert from 'node:assert/strict';
import {nothing} from 'lit';
import {WallSideDimensionEditor} from '../test-build/wall-side-dimension-editor.js';

function harness(){
  const space={id:'floor',coordinate_version:1,rooms:[],partitions:[{id:'w',a:[1,1.5],b:[2.5,1.5],cm:20}]};
  const host={isConnected:true,_mode:'plan',_canEdit:true,_kiosk:false,_modeTransitionBusy:false,
    _space:'floor',_serverCfg:{spaces:[space],settings:{}},_tool:'select',_config:{language:'en'},hass:{states:{}},
    _path:[],_cursorPt:null,_contourClosed:false,_drawWallCm:15,_markup:false,
    _resize:{dragging:false,liveLabels:null},_lastValidStageSize:[600,400],_imperial:false,
    _framePercent:(p,view)=>[(p[0]-view.x)/view.w*100,(p[1]-view.y)/view.h*100],_spaceModel:()=>space,
    requestUpdate(){},ownerDocument:{createElement:()=>({getContext:()=>({measureText:()=>({width:7})})})}};
  const runtime={host,properties:{dimensionTarget:{kind:'partition',id:'w'}},physicalGesture:{active:false},nodeMove:null};
  return{host,runtime,editor:new WallSideDimensionEditor(runtime),view:{x:0,y:0,w:5000,h:5000},space};
}

test('#1381 selection is retired for every disconnected/blocked/wrong-surface context',()=>{
  for(const patch of [{isConnected:false},{_mode:'view'},{_mode:'devices'},{_canEdit:false},{_kiosk:true},
    {_modeTransitionBusy:true},{_openingDialog:{}},{_roomDialog:true},{_space:'missing'},{_tool:'column'}]){
    const h=harness();assert.notEqual(h.editor.render(h.view),nothing);
    Object.assign(h.host,patch);assert.equal(h.editor.render(h.view),nothing,JSON.stringify(patch));h.editor.dispose();
  }
});

test('#1381 no stale selection faces during body/invalid-node preview; accepted adoption is read afresh',()=>{
  const h=harness();let result=h.editor.render(h.view);assert.notEqual(result,nothing);
  h.runtime.physicalGesture.active=true;assert.equal(h.editor.render(h.view),nothing);
  h.runtime.physicalGesture.active=false;
  h.runtime.nodeMove={dimensionContext:{before:h.space,candidate:null,moved:true}};
  assert.equal(h.editor.render(h.view),nothing,'a refused outline must not inherit the last valid faces');
  h.runtime.nodeMove=null;
  const next={...h.space,partitions:[{...h.space.partitions[0],b:[3,1.5]}]};
  h.host._serverCfg={...h.host._serverCfg,spaces:[next]};
  h.editor.retire();result=h.editor.render(h.view);assert.notEqual(result,nothing);
  const { intervals } = h.editor.geometry.read(next,['partition:w']);
  assert.ok(intervals.length > 0);
  assert.ok(intervals.every(interval => Math.abs(interval.lengthCm - 480) < 1e-9));
  h.editor.dispose();
});

test('#1381 draw adds only the active edge to confirmed material and never edits its baseline',()=>{
  const h=harness();h.host._tool='draw';h.host._path=[[1000,1500],[2500,1500]];h.host._cursorPt=[2500,2250];
  const original=JSON.stringify(h.host._serverCfg),reads=[];
  const read=h.editor.geometry.read.bind(h.editor.geometry);
  h.editor.geometry.read=(space,ids)=>{reads.push(space);return read(space,ids);};
  assert.notEqual(h.editor.render(h.view),nothing);
  const candidate=reads.find(space=>space!==h.space);
  assert.equal(candidate.partitions.length,2,'confirmed wall plus one rubber band, not a duplicate of the path');
  assert.equal(candidate.partitions[0].id,'w');
  assert.deepEqual(candidate.partitions[1].a,[2.5,1.5]);assert.deepEqual(candidate.partitions[1].b,[2.5,2.25]);
  assert.equal(JSON.stringify(h.host._serverCfg),original);
  h.host._path=[];assert.equal(h.editor.render(h.view),nothing);h.editor.dispose();
});

test('#1381 basis refreshes only its mounted hint, never the host, held frame or disposed surface',async()=>{
  const h=harness(),updates=[];
  await Promise.resolve();
  h.host.requestUpdate=()=>assert.fail('basis must not hand native ink to a full host render');
  h.editor.subscribeHint(()=>updates.push(h.editor.sourceHint));
  h.editor.render(h.view);await Promise.resolve();
  assert.deepEqual(updates,['axis']);
  h.editor.render(h.view);h.editor.render({...h.view,w:900});await Promise.resolve();
  assert.deepEqual(updates,['axis']);
  assert.equal(h.editor.sourceFallback,true);
  h.runtime.physicalGesture.active=true;h.editor.render(h.view);
  h.editor.dispose();await Promise.resolve();
  assert.deepEqual(updates,['axis'],'late hint callback cannot revive a retired editor');
});

test('#1381 the displayed source distinguishes proved zero-thickness boundaries from axis fallback',async()=>{
  const h=harness(),updates=[];
  await Promise.resolve();h.host.requestUpdate=()=>assert.fail('basis never requests a host render');
  const unsubscribe=h.editor.subscribeHint(()=>updates.push(h.editor.sourceHint));
  let source='boundary';
  h.editor.geometry.read=()=>({intervals:[{id:'zero',carrier:'partition:w',side:1,order:0,
    source,from:[1000,1500],to:[2500,1500],normal:[0,1],low:0,high:1500,lengthCm:360}],epsilonCm:1e-6});
  h.editor.render(h.view);await Promise.resolve();
  assert.equal(h.editor.sourceHint,'boundary');assert.equal(h.editor.sourceFallback,false);
  assert.deepEqual(updates,['boundary']);
  source='axis';h.editor.render(h.view);await Promise.resolve();
  assert.equal(h.editor.sourceHint,'axis');assert.equal(h.editor.sourceFallback,true);
  assert.deepEqual(updates,['boundary','axis']);
  unsubscribe();h.runtime.physicalGesture.active=true;h.editor.render(h.view);await Promise.resolve();
  assert.equal(updates.length,2,'an unmounted hint is not refreshed');
  h.editor.retire();h.editor.dispose();
});
test('#1398 native adapters reuse references across camera frames and retire on blocked surfaces',()=>{
  const h=harness();let reads=0;
  const opening={id:'door',x:1.5,y:1.5,length:.4,angle:0,host:{kind:'partition',id:'w'}};
  h.host._curSpaceCfg=h.space;h.host._gridPitch=1000/240;h.host._cfgEpoch=1;
  h.runtime.properties.dimensionTarget=null;h.runtime.properties.selectedOpening=opening;
  h.runtime.properties.openingReference=()=>{reads++;return {from:[1300,1500],to:[1000,1500],axis:[1,0],
    labelNormal:[0,-1],distance:300,source:'host-end'};};
  assert.notEqual(h.editor.render(h.view),nothing);
  h.editor.render({...h.view,x:50});h.editor.render({...h.view,w:500});assert.equal(reads,1);
  h.host._opDrag={preview:{...opening,x:2},dimensionReference:{},id:'door'};
  h.editor.render(h.view);assert.equal(reads,2);
  h.editor.render({...h.view,y:90});assert.equal(reads,2,'held camera only projects cached records');
  h.host._openingDialog={};assert.equal(h.editor.render(h.view),nothing);
  h.host._openingDialog=null;h.host._opDrag=null;h.runtime.properties.selectedOpening=null;
  assert.equal(h.editor.render(h.view),nothing);
  h.editor.dispose();
});
test('#1398 a retained opening selection cannot mask a later admitted/refused wall gesture',()=>{
  const h=harness(),candidate={...h.space,partitions:[{...h.space.partitions[0],b:[3.25,1.5]}]};
  h.runtime.properties.dimensionTarget=null;
  h.runtime.properties.selectedOpening={id:'old-opening'};
  h.runtime.properties.openingReference=()=>{throw Error('idle opening must not own a wall gesture');};
  h.runtime.nodeMove={dimensionContext:{before:h.space,candidate,moved:true}};
  assert.notEqual(h.editor.render(h.view),nothing,'node measurement is retained');
  h.runtime.nodeMove.dimensionContext.candidate=null;
  assert.equal(h.editor.render(h.view),nothing,'refused outline does not inherit the opening gap');
  h.runtime.nodeMove=null;h.runtime.physicalGesture.active=true;
  assert.equal(h.editor.render(h.view),nothing);
  h.runtime.physicalGesture.active=false;h.host._tool='resize';
  Object.assign(h.host._resize,{dragging:true,preview:{sp:candidate},plan:{}});
  assert.notEqual(h.editor.render(h.view),nothing,'Resize measurement is retained');
  h.editor.dispose();
});
