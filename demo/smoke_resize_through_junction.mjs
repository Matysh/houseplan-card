import {launch,check,finish} from './serve.mjs';
import {prepareGoldenScenario} from './golden/harness.mjs';
import {resizeJunctionPointer,waitResizeJunctionSaved,settleResizeJunction} from './golden/resize-junctions.mjs';
import {validateOrdinaryRoomWrite} from './helpers/room-write-python.mjs';
import {validateGraph,graphIndex} from '../test-build/plan-graph.js';
import * as Q from '../test-build/plan-exact.js';
const{page,browser}=await launch({width:1180,height:1000});
const config=()=>page.evaluate(async()=>(await window.__goldenCard.hass.callWS({type:'houseplan/config/get'})).config);
const writes=()=>page.evaluate(()=>window.__resizeJunctionWrites?.length||0);
const sourceScale=()=>page.evaluate(()=>window.__goldenSourceScale);
function degree(space,x,y){
 const index=graphIndex(space.plan_graph),p=Q.readSourcePoint([x,y]);
 const nodes=space.plan_graph.nodes.filter(n=>Q.pointEq(index.points.get(n.id),p));
 return nodes.length===1?index.incident.get(nodes[0].id).length:nodes.length===0?0:-1;
}
try{
 for(const kind of ['cross','partition']){
  const name=`resize-through-junction.${kind}`;
  await prepareGoldenScenario(page,{id:name,fixture:'visual',space:'resize-junctions',panelHost:true,
   resizeJunction:{kind,phase:'before'},mode:'plan',theme:'light',language:'ru',zoom:.65,zoomCenter:[500,500],
   viewport:{width:1180,height:1000},capture:'stage'});
  const scale=await sourceScale(), move=(from,to,release=true)=>resizeJunctionPointer(page,from,to,release,scale);
  let previous=await config();
  await move(.5,.6);
  const before=await config(),count=await writes();
  await move(.6,.4,false);
  check(`${name}.heldNoWrite`,await writes(),count);
  check(`${name}.heldSavedUnchanged`,await config(),before);
  const paint=await page.evaluate(scale=>{
   const c=window.__goldenCard,root=c.renderRoot;
   const paths=[...root.querySelectorAll('.wallbodies path.wallbody')].filter(path=>{
    for(let e=path;e&&e!==root;e=e.parentElement)if(+getComputedStyle(e).opacity===0)return false;return true;
   });
   const inside=(x,y)=>paths.some(p=>p.isPointInFill(new DOMPoint(x*1000*scale,y*1000*scale)));
   return{newWall:inside(.4,.18),oldGone:!inside(.6,.18),openingClear:!inside(.4,.3),
    noInternalT:!paths.some(p=>p.isPointInStroke(new DOMPoint(400*scale,500*scale))),
    noSafeStop:!c._toast?.includes('последней безопасной')};
  },scale);
  for(const[key,value]of Object.entries(paint))check(`${name}.${key}`,value);
  await page.mouse.up();await waitResizeJunctionSaved(page,.4*scale);
  const crossed=await config(),space=crossed.spaces[0];
  check(`${name}.oneWriteForWholeCrossing`,await writes(),count+1);
  check(`${name}.graphValid`,validateGraph(space.plan_graph,{hosts:space.openings}).ok);
  check(`${name}.newT`,degree(space,.4*scale,.5*scale),3);check(`${name}.stationaryT`,degree(space,.5*scale,.5*scale),3);
  check(`${name}.oldNodeGone`,degree(space,.6*scale,.5*scale),0);
  check(`${name}.partitionsFixed`,space.partitions,before.spaces[0].partitions);
  await page.locator('[data-action="geometry-undo"]').click();await waitResizeJunctionSaved(page,.6*scale);
  check(`${name}.undoWholeGesture`,await config(),before);
  await page.locator('[data-action="geometry-redo"]').click();await waitResizeJunctionSaved(page,.4*scale);
  check(`${name}.redoWholeGesture`,await config(),crossed);
  const countBeforeCancel=await writes();
  await move(.4,.6,false);await page.keyboard.press('Escape');await page.mouse.up();await settleResizeJunction(page);
  check(`${name}.cancelNoWrite`,await writes(),countBeforeCancel);check(`${name}.cancelExact`,await config(),crossed);
  await move(.4,.6);
  const returned=await config();check(`${name}.reverseLeavesNoNode`,degree(returned.spaces[0],.4*scale,.5*scale),0);
  await page.evaluate(()=>{
   const old=window.__goldenPanel,panel=document.createElement('houseplan-panel'),hass=old.hass;
   panel.narrow=false;panel.route={prefix:'/houseplan',path:''};panel.panel={component_name:'houseplan-panel'};
   old.replaceWith(panel);panel.hass=hass;window.__goldenPanel=panel;
  });
  await page.waitForFunction(()=>{
   const c=window.__goldenPanel.shadowRoot?.querySelector('houseplan-card');
   if(!c?._loadOk||c._booting)return false;window.__goldenCard=c;return true;
  });
  check(`${name}.reloadExact`,await page.evaluate(()=>window.__goldenCard._serverCfg),returned);
  const sequence=await page.evaluate(()=>window.__resizeJunctionWrites);
  for(const message of sequence)previous=validateOrdinaryRoomWrite(previous,message);
  check(`${name}.productionPythonAcceptsSequence`,previous.spaces[0].plan_graph,returned.spaces[0].plan_graph);
 }
 const name='resize-through-junction.obstacle';
 await prepareGoldenScenario(page,{id:name,fixture:'visual',space:'resize-junctions',panelHost:true,
  resizeJunction:{kind:'cross',phase:'before',obstacle:true},mode:'plan',theme:'light',language:'ru',zoom:.65,zoomCenter:[500,500],
  viewport:{width:1180,height:1000},capture:'stage'});
 const scale=await sourceScale();
 let previous=await config();
 await resizeJunctionPointer(page,.5,.6,true,scale);
 const before=await config(),count=await writes();
 const points=await page.evaluate(scale=>{
  const c=window.__goldenCard,h=[...c.renderRoot.querySelectorAll('.rszhandle')].find(h=>
   h.getAttribute('aria-disabled')==='false'&&Math.abs(+h.getAttribute('cx')-600*scale)<.01&&Math.abs(+h.getAttribute('cy')-300*scale)<.01);
  if(!h)throw Error('enabled obstacle-scene handle missing');
  const matrix=h.getScreenCTM(),a=new DOMPoint(600*scale,300*scale).matrixTransform(matrix),b=new DOMPoint(400*scale,300*scale).matrixTransform(matrix);
  return{a:{x:a.x,y:a.y},b:{x:b.x,y:b.y}};
 },scale);
 await page.mouse.move(points.a.x,points.a.y);await page.mouse.down();await page.mouse.move(points.b.x,points.b.y,{steps:8});
 await page.evaluate(()=>window.__goldenCard._editorRuntime._whenLiveEditorSettled());
 const held=await page.evaluate(()=>({dragging:window.__goldenCard._resize.dragging,
  space:window.__goldenCard._resize.preview?.sp}));
 const x=held.space?.openings.find(o=>o.id==='moving-door').x;
 check(`${name}.dragging`,held.dragging);check(`${name}.crossedJunction`,x<.5*scale);
 check(`${name}.notJumpedColumn`,(x/scale-.44)*1000>=40/(2*5)*(1000/240)+10-1e-6);
 check(`${name}.stationaryT`,degree(held.space,.5*scale,.5*scale),3);
 check(`${name}.noIntermediateWrite`,await writes(),count);check(`${name}.sourceStillSaved`,await config(),before);
 check(`${name}.columnUnchangedDuringDrag`,held.space.wall_columns,before.spaces[0].wall_columns);
 await page.mouse.up();await waitResizeJunctionSaved(page,x);
 const stopped=await config();
 check(`${name}.onlySafeVisibleResultSaved`,stopped.spaces[0].plan_graph,held.space.plan_graph);
 check(`${name}.oneWrite`,await writes(),count+1);
 check(`${name}.columnUnchangedAfterSave`,stopped.spaces[0].wall_columns,before.spaces[0].wall_columns);
 const sequence=await page.evaluate(()=>window.__resizeJunctionWrites);
 for(const message of sequence)previous=validateOrdinaryRoomWrite(previous,message);
 check(`${name}.productionPythonAcceptsSafeStop`,previous.spaces[0].plan_graph,stopped.spaces[0].plan_graph);
}finally{await finish(browser);}
