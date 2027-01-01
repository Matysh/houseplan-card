import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {physicalViewCamera, canonicalPhysicalCamera,
  presentedView, shouldRebaseViewFrame, acceptedViewFrame, hasMeasuredViewSize, presentedViewPlane} from '../test-build/projection-view-camera.js';
import {isoCameraFor, isoPerspectiveCamera, isoViewTurn, unprojectFloorPoint, projectedFrame} from '../test-build/iso-projection.js';
import {turnRect, turnPoint, inversePlanRotation} from '../test-build/view-frame.js';

const close = (a,b) => assert.ok(Math.abs(a-b)<1e-8, `${a} != ${b}`);
test('#1469/#1964 same measured size reconciles missing or stale cameras without interrupting an active command',()=>{
  const source=ts.createSourceFile('houseplan-card.ts',readFileSync(new URL('../src/houseplan-card.ts',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true);
  const methods=new Map([['_refitView',null],['_applyOpeningViewport',null]]);
  const find=node=>{
    if(ts.isMethodDeclaration(node)&&methods.has(node.name.getText(source)))
      methods.set(node.name.getText(source),node.getText(source));
    ts.forEachChild(node,find);
  };
  find(source);
  for(const [name,method] of methods)assert.ok(method,`expected production method ${name}`);
  const code=ts.transpileModule(`export class Fixture { ${[...methods.values()].join('\n')} }`,{
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  const exports={};new Function('exports','document',code)(exports,{visibilityState:'visible'});
  const card=new exports.Fixture(),applied=[];let cancellations=0;
  Object.assign(card,{_recoveryViewport:null,_warmViewportPending:null,_floorPreparation:{pending:false},
    _modeTransitionBusy:false,_warmModeRequest:null,_usesScreenCamera:false,_bootSoft:false,
    _stageEl:{clientWidth:1280,clientHeight:655},_lastValidStageSize:[1280,655],_zoom:2.18,_view:null,
    updates:0, requestUpdate(){this.updates++;}, _cameraTransition:{active:false},
    _cancelCameraTransition(){cancellations++;},
    _savedCardViewport(){return null;},
    _applyView(zoom,x=0,y=0,size=[1280,655]){
      applied.push([zoom,x,y,size]);
      const w=2600*size[0]/size[1],h=2600;
      this._view={x:x-w/2,y:y-h/2,w,h};return true;
    }});
  card._refitView();assert.deepEqual(applied,[[2.18,0,0,[1280,655]]]);assert.ok(card._view);
  const accepted=card._view;card._cameraTransition={active:true};
  card._refitView();assert.strictEqual(card._view,accepted);
  assert.equal(applied.length,1);assert.equal(cancellations,0);
  assert.equal(card._cameraTransition.active,true);
  // The new two-row header's scene size has already been accepted. An older
  // 844×325 startup fit then arrived; no further resize is required to fix it.
  card._stageEl={clientWidth:844,clientHeight:271};card._lastValidStageSize=[844,271];
  card._view={x:100,y:200,w:6752,h:2600};
  const stale=card._view;card._refitView();assert.strictEqual(card._view,stale);
  card._cameraTransition.active=false;card._refitView();
  assert.deepEqual(applied[1],[2.18,3476,1500,[844,271]]);
  close(card._view.w/card._view.h,844/271);
  assert.equal(card.updates,1);
  card._refitView();assert.equal(applied.length,2,'a coherent camera is a no-op');
});
test('#1469 a cold camera cannot accept an absent, zero-axis or non-finite stage',()=>{
  for(const size of [null,undefined,[0,655],[1280,0],[-1,655],[NaN,655],[1280,Infinity]])
    assert.equal(hasMeasuredViewSize(size),false,JSON.stringify(size));
  for(const size of [[1280,655],[430,755],[.5,.5]])assert.equal(hasMeasuredViewSize(size),true);
});
test('#1451 passive preview plane follows the painted packet rather than desired/lazy geometry',()=>{
  const live=isoCameraFor(0),preview={projection:'iso',rotation:90};
  assert.strictEqual(presentedViewPlane(preview,true,null),isoCameraFor(90));
  assert.strictEqual(presentedViewPlane(preview,true,live),isoCameraFor(90));
  assert.equal(presentedViewPlane(preview,false,live),null,'ISO without borders is the Flat floor');
  assert.equal(presentedViewPlane({...preview,projection:'flat'},true,live),null,'a Flat packet is never desired ISO');
  assert.strictEqual(presentedViewPlane(null,false,live),live,'unreplaced live ISO remains visible during settings preparation');
  assert.equal(presentedViewPlane(null,true,null),null);
});

test('#1451 passive preview ISO90 same-fit cold and warm cameras adopt once without a second projection',()=>{
  const rect={x:137,y:209,w:760,h:486},rotation=90,size=[780,927],plane=isoCameraFor(rotation);
  const baseRect=projectedFrame({rect,wallHeight:116.66666666666667},isoCameraFor(0));
  const display=projectedFrame({rect,wallHeight:116.66666666666667},plane);
  const fit={base:[baseRect.x,baseRect.y,baseRect.w,baseRect.h],display,projection:'iso',rotation};
  const frozen=structuredClone(fit),live={...fit,plane,size};
  const canonical=canonicalPhysicalCamera({centerX:723.5,centerY:286.25,pixelsPerUnit:1.3},live);
  const passive={...fit,plane:presentedViewPlane(fit,true,null),size};
  assert.equal(acceptedViewFrame(canonical.viewBox,passive,null),null,'a packet is not an observed pixel stage');
  const accepted=acceptedViewFrame(canonical.viewBox,passive,size);
  for(const source of [accepted,structuredClone(accepted)]) {
    const full=canonicalPhysicalCamera(physicalViewCamera(canonical.viewBox,canonical.zoom,source),live);
    for(const key of ['x','y','w','h'])close(full.viewBox[key],canonical.viewBox[key]);
    const before=presentedView(canonical.viewBox,canonical.zoom,source),after=presentedView(full.viewBox,full.zoom,live);
    for(const key of ['x','y','w','h'])close(before[key],after[key]);
  }
  const wrong=canonicalPhysicalCamera(physicalViewCamera(canonical.viewBox,canonical.zoom,{...passive,plane:null}),live);
  assert.ok(Math.hypot(wrong.viewBox.x-canonical.viewBox.x,wrong.viewBox.y-canonical.viewBox.y)>10,
    'the witness detects treating an already projected preview camera as Flat');
  assert.deepEqual(fit,frozen,'adoption does not rewrite the stored fit or require geometry');
});

test('#1451 passive preview Flat and ISO-no-borders packets keep their exact Flat camera',()=>{
  const rect={x:61,y:184,w:830,h:516},rotation=90,size=[780,927];
  const live={base:[rect.x,rect.y,rect.w,rect.h],display:turnRect(rect,rotation),rotation,plane:null,size};
  const canonical=canonicalPhysicalCamera({centerX:687,centerY:302,pixelsPerUnit:1.4},live);
  for(const [projection,borders] of [['flat',true],['iso',false]]) {
    const fit={...live,projection},passive={...live,plane:presentedViewPlane(fit,borders,isoCameraFor(rotation))};
    const accepted=acceptedViewFrame(canonical.viewBox,passive,size);
    const full=canonicalPhysicalCamera(physicalViewCamera(canonical.viewBox,canonical.zoom,accepted),live);
    for(const key of ['x','y','w','h'])close(full.viewBox[key],canonical.viewBox[key]);
  }
});
test('#1451 cold fit placeholders never establish a presented physical camera',()=>{
  const placeholder={base:[0,0,1000,1000],display:{x:0,y:0,w:1000,h:1000},
    rotation:0,plane:null,size:[1,1]};
  const view={x:61.68498509396136,y:149.17140151219405,w:876.6300298120773,h:891.2405303089452};
  assert.equal(acceptedViewFrame(null,placeholder,null),null);
  assert.equal(acceptedViewFrame(view,{...placeholder,size:[view.w,view.h]},null),null,
    'a scene-unit fit cannot masquerade as the stage pixel dimensions');
  assert.equal(acceptedViewFrame(view,placeholder,[0,793]),null);
  const actual={...placeholder,base:[60,349.5833333333333,880,490.4166666666667],
    display:{x:60,y:349.5833333333333,w:880,h:490.4166666666667}};
  const accepted=acceptedViewFrame(view,actual,[780,793]);
  assert.deepEqual(accepted.size,[780,793]);
  const physical=physicalViewCamera(view,1.0038442331123942,accepted);
  close(physical.pixelsPerUnit,780/view.w);
  const warmed=acceptedViewFrame(view,actual,accepted.size);
  const next=canonicalPhysicalCamera(physical,warmed);
  close(next.viewBox.w,view.w);
  assert.ok(next.viewBox.w<1000,'the camera cannot square876 scene units into768480');
  const oldFalseCamera=physicalViewCamera(view,1,placeholder);
  const oldFailure=canonicalPhysicalCamera(oldFalseCamera,{...actual,size:[view.w,view.h]});
  close(oldFailure.viewBox.w,view.w*view.w);
});
test('#1451 provisional Flat fit becoming the prepared frame rebases the physical camera once',()=>{
  for(const rotation of [90,270]) {
    const square={x:0,y:0,w:1000,h:1000},real={x:-50,y:50,w:1100,h:900};
    const from={base:[0,0,1000,1000],display:turnRect(square,rotation),rotation,plane:null,size:[1440,1007]};
    const to={...from,base:[real.x,real.y,real.w,real.h],display:turnRect(real,rotation)};
    const wanted={centerX:345.05,centerY:486.49,pixelsPerUnit:1.1747};
    const current=canonicalPhysicalCamera(wanted,from);
    assert.equal(shouldRebaseViewFrame(from,to),true);
    // Keeping _view/_zoom while replacing the basis is the original failure.
    assert.ok(Math.abs(physicalViewCamera(current.viewBox,current.zoom,to).pixelsPerUnit-wanted.pixelsPerUnit)>.05);
    const next=canonicalPhysicalCamera(physicalViewCamera(current.viewBox,current.zoom,from),to);
    const actual=physicalViewCamera(next.viewBox,next.zoom,to);
    close(actual.centerX,wanted.centerX);close(actual.centerY,wanted.centerY);
    close(actual.pixelsPerUnit,wanted.pixelsPerUnit);
    assert.equal(shouldRebaseViewFrame(to,{...to}),false,'an already rebased owner is not applied twice');
    assert.equal(shouldRebaseViewFrame(to,{...to,size:[1080,812]}),false,'resize has its own camera owner');
    assert.equal(shouldRebaseViewFrame(from,{...to,rotation:rotation===90?270:90}),false,'rotation orbits rather than projection-rebases');
  }
});
for (const rotation of [0, 45, 90]) {
  test(`Affine and perspective frames preserve a panned camera at ${rotation}°`, () => {
    const floor = { x: 200, y: 120, w: 1050, h: 760 };
    const bounds = { x: -180, y: -70, w: 1520, h: 980 };
    const plane = isoCameraFor(rotation);
    const affine = { base: [bounds.x, bounds.y, bounds.w, bounds.h],
      display: turnRect(bounds, isoViewTurn(plane)),
      rotation, plane, size: [780, 927] };
    const live = { ...affine, plane: isoPerspectiveCamera(plane, floor) };
    const flat = { ...affine, display: turnRect(bounds, rotation), plane: null };
    const wanted = { centerX: 810, centerY: 680, pixelsPerUnit: 0.71 };
    const start = canonicalPhysicalCamera(wanted, live);

    let frame = live;
    let camera = start;
    for (const target of [flat, affine, live, flat, affine, live]) {
      assert.equal(shouldRebaseViewFrame(frame, target), true);
      camera = canonicalPhysicalCamera(physicalViewCamera(camera.viewBox, camera.zoom, frame), target);
      frame = target;
    }
    for (const axis of ['x', 'y', 'w', 'h']) close(camera.viewBox[axis], start.viewBox[axis]);
    close(camera.zoom, start.zoom);
    assert.equal(shouldRebaseViewFrame(live, structuredClone(live)), false);
  });
}
for (const rotation of [0,90,180,270]) {
  const flatRect={x:63,y:146,w:742,h:613};
  // Deliberately asymmetric elevated bounds: the displayed/canonical centres
  // differ, as actual wall extrusion does. Merely unprojecting _view fails.
  const volume={base:[172,181,761,548],display:rotation===0
    ?{x:172,y:181,w:761,h:548}:{x:118+rotation/3,y:92,w:617,h:703},
    rotation,plane:isoCameraFor(rotation),size:[1440,910]};
  const flat={base:[flatRect.x,flatRect.y,flatRect.w,flatRect.h],
    display:turnRect(flatRect,rotation),rotation,plane:null,size:[1440,910]};
  test(`#1451 presented quarter ${rotation}: off-centre full-frame roundtrip and narrower editor preserve physical camera`,()=>{
    const wanted={centerX:317.25,centerY:681.375,pixelsPerUnit:1.73};
    const start=canonicalPhysicalCamera(wanted,volume);
    const original=structuredClone(start), originalFrame=structuredClone(volume);
    for(const target of [flat,{...flat,size:[1080,812]},volume]) {
      const next=canonicalPhysicalCamera(physicalViewCamera(start.viewBox,start.zoom,volume),target);
      const shown=presentedView(next.viewBox,next.zoom,target);
      const point=[shown.x+shown.w/2,shown.y+shown.h/2];
      const actual=target.plane?unprojectFloorPoint(point,target.plane)
        :turnPoint(point,inversePlanRotation(rotation));
      close(actual[0],wanted.centerX);close(actual[1],wanted.centerY);
      close(target.size[0]/shown.w,wanted.pixelsPerUnit);
      close(target.size[1]/shown.h,wanted.pixelsPerUnit);
    }
    assert.deepEqual(start,original);assert.deepEqual(volume,originalFrame);
  });
  test(`#1451 presented quarter ${rotation}: source frame uses latest panned viewport rather than stale centre`,()=>{
    const initial=canonicalPhysicalCamera({centerX:270,centerY:640,pixelsPerUnit:2},volume);
    const panned={...initial.viewBox,x:initial.viewBox.x+93,y:initial.viewBox.y-47};
    const shown=presentedView(panned,initial.zoom,volume);
    const actual=unprojectFloorPoint([shown.x+shown.w/2,shown.y+shown.h/2],volume.plane);
    const camera=physicalViewCamera(panned,initial.zoom,volume);
    close(camera.centerX,actual[0]);close(camera.centerY,actual[1]);
    const warm=structuredClone(volume);
    const next=canonicalPhysicalCamera(camera,warm);
    for(const key of ['x','y','w','h'])close(next.viewBox[key],panned[key]);
  });
}


test('#1515 noncentrally panned view projects its offset with the actual change of yaw', async () => {
  const { ISO_CAMERA, projectPlanPoint } = await import('../test-build/iso-projection.js');
  const referencePlan = [273.8, 586.4], canonical = projectPlanPoint(referencePlan, 0, ISO_CAMERA);
  const offset = [canonical[0] - 500, canonical[1] - 500];
  const w = 1000 * (800 / 600) / 2, h = 500;
  const view = {x: 500 + offset[0] - w / 2, y: 500 + offset[1] - h / 2, w, h};
  for (const [rotation, yaw] of [[45,90],[135,180],[225,270],[315,0]]) {
    const plane = isoCameraFor(rotation), frame = {base:[0,0,1000,1000],display:{x:77,y:16,w:850,h:728},
      rotation,plane,size:[800,600]};
    const shown = presentedView(view,2,frame);
    const pointing = projectPlanPoint(referencePlan,0,{...plane,rotDeg:yaw});
    close(shown.x + shown.w/2, frame.display.x + frame.display.w/2 + pointing[0] - 500);
    close(shown.y + shown.h/2, frame.display.y + frame.display.h/2 + pointing[1] - 500);
    const physical = physicalViewCamera(view,2,frame);
    const restored = canonicalPhysicalCamera(physical,frame);
    close(restored.zoom,2);
    for (const key of ['x','y','w','h']) close(restored.viewBox[key],view[key]);
  }
});
