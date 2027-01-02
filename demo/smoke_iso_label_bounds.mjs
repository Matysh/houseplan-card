// Raised room labels must keep their camera anchors, independent actions,
// live updates and scene lifetime through interaction.
import { check, finish } from './serve.mjs';
import { startIsoPaintScene, settleIsoPaint, zoomIsoPaint } from './helpers/iso-paint-scene.mjs';

const {page,browser}=await startIsoPaintScene();
await page.locator('canvas[data-hp-plan-3d-ready]').waitFor({state:'attached'});
const snapshot=()=>page.evaluate(()=>{
  const card=window.__isoPaint,root=card.renderRoot;
  const host=card._plan3dHost, world=host?.world, camera=host?.viewport.painted?.camera;
  const stage=host?.canvas.closest('.stage');
  return {layout:JSON.stringify(card._layout), owner:host?.captions.group.id,
    native:stage?.hasAttribute('data-hp-3d-room-captions'),
    moving:stage?.hasAttribute('data-hp-3d-overlay-motion'),
    atlas:JSON.parse(stage?.dataset.hpCaptionCache??'{}'),
    labels:[...root.querySelectorAll('.iso-room-label-plane .roomlabel')].map(label=>{
      const [x,z,height]=label.dataset.hpWorld?.split(',').map(Number)??[];
      const point=camera?.position.clone().set(x,height,z).project(camera);
      const names=label.querySelector('.rlname');
      const xy=[parseFloat(label.style.getPropertyValue('--hp-free-x')),parseFloat(label.style.getPropertyValue('--hp-free-y'))];
      const error=point ? Math.hypot(xy[0]-(point.x+1)*50,xy[1]-(1-point.y)*50):Infinity;
      return {error,xy,width:names?.offsetWidth??0,worldPlane:label.style.getPropertyValue('--hp-room-world-plane'),
        heightCm:height/card._gridPitch, ink:names?.hasAttribute('data-hp-caption-ink'),
        opacity:names?getComputedStyle(names).opacity:null};
    }),builds:card._isoStructuralBuildCount,lightMaskVersion:world?.light.masks.version,
    wallLights:world?.structure.children.slice(1).some(mesh=>[mesh.material].flat()
      .some(material=>material.customProgramCacheKey().startsWith('houseplan-wall-light:')))&&world?.light.uniforms.uHpLightCount.value>0};
});
const nativePaint=({labels,native,atlas})=>native&&atlas.captions>=8&&atlas.sideTriangles>0&&labels.length===8
  &&labels.every(row=>row.worldPlane.startsWith('matrix3d(')&&row.ink&&row.opacity==='0'
    &&Math.abs(row.heightCm-30)<1e-6);
const aligned=frame=>nativePaint(frame)&&frame.labels.every(row=>row.error<.01);
try {
  const original=await snapshot();
  check('eight labels share their 30 cm world anchors and have exactly one paint owner',aligned(original));
  check('the padded marker surface owns the projection while labels stay live',await page.evaluate(()=>{
    const root=window.__isoPaint.renderRoot;
    const surface=root.querySelector('[data-hp-marker-surface-active]');
    const layer=surface?.querySelector('.devlayer');
    return !!surface?.style.transform && !!layer && !layer.style.transform
      && getComputedStyle(surface).contain==='paint';
  }));
  check('native glyph and edge batches obey the architecture depth buffer', await page.evaluate(() => {
    const meshes=window.__isoPaint._plan3dHost.captions.group.children;
    return meshes.some(mesh=>mesh.material.map)&&meshes.some(mesh=>!mesh.material.map)
      &&meshes.every(mesh=>mesh.material.depthTest&&mesh.userData.plan3dPick.occludes===false);
  }));
  check('wall faces receive the world light field',original.wallLights===true);
  for(const rotation of [0,45,90,135,180,225,270,315]) {
    await zoomIsoPaint(page,1);
    const before=await snapshot();
    const stage=await page.locator('.stage:not([inert])').first().boundingBox();
    await page.mouse.move(stage.x+stage.width*.55,stage.y+stage.height*.55);await page.mouse.down();
    await page.mouse.move(stage.x+stage.width*.55+60,stage.y+stage.height*.55+29,{steps:4});
    await page.waitForFunction(()=>window.__isoPaint._plan3dHost.canvas.closest('.stage')
      .hasAttribute('data-hp-3d-overlay-motion'));
    const during=await snapshot();
    await page.mouse.up();await settleIsoPaint(page);
    await page.waitForFunction(()=>!window.__isoPaint._plan3dHost.canvas.closest('.stage')
      .hasAttribute('data-hp-3d-overlay-motion'));
    const after=await snapshot();
    check(`camera ${rotation}: GPU labels stay resident; hit targets freeze in motion and align at settle`,
      during.moving&&nativePaint(during)&&aligned(after)&&before.builds===after.builds&&before.owner===during.owner
      &&before.atlas.builds===during.atlas.builds
      &&before.labels.every((label,i)=>label.xy.every((value,j)=>value===during.labels[i].xy[j])));
    check('panning reuses the wall-light profile',
      before.lightMaskVersion===after.lightMaskVersion&&before.wallLights===after.wallLights);
    await page.locator('[data-hp="rotate-right"]').first().click();await settleIsoPaint(page);
  }
  await zoomIsoPaint(page,1);
  const beforeText=await snapshot();
  await page.evaluate(async()=>{const c=window.__isoPaint,next=structuredClone(c._serverCfg);next.spaces[0].rooms[0].name='A much longer fictional room name for live paint bounds';c._serverCfg=next;await c.updateComplete;});
  await settleIsoPaint(page);
  const afterText=await snapshot();
  check('live long label stays anchored',afterText.labels[0].width>beforeText.labels[0].width&&aligned(afterText));
  const roomFit = page.locator('.roomlabel:not([data-hp-free-hidden]) .rlfit').first();
  await roomFit.focus();
  check('room-fit remains keyboard focusable',await roomFit.evaluate(
    target=>target.getRootNode().activeElement===target));
  check('occluded room keeps its keyboard action but no pointer or touch target',await roomFit.evaluate(target=>{
    const label=target.closest('.roomlabel');
    label.setAttribute('data-hp-free-hidden','');
    try {
      target.focus();
      const pointerless=[label,...label.querySelectorAll('button,a,[role="button"]')]
        .every(node=>getComputedStyle(node).pointerEvents==='none');
      return pointerless&&getComputedStyle(label,'::before').pointerEvents==='none'
        &&target.getRootNode().activeElement===target;
    } finally { label.removeAttribute('data-hp-free-hidden'); }
  }));
  await page.keyboard.press('Tab');await page.mouse.move(5,5);
  await page.evaluate(async()=>{const c=window.__isoPaint,next=structuredClone(c._serverCfg);next.spaces[0].rooms[0].name='Room 1.1';c._serverCfg=next;await c.updateComplete;});
  await settleIsoPaint(page);
  const end=await snapshot();
  check('paint/navigation never changes persisted layout or invokes writers',end.layout===original.layout&&await page.evaluate(()=>window.__isoPaintWrites.length===0));
  await page.evaluate(async()=>{
    const c=window.__isoPaint,next=structuredClone(c._serverCfg),source=next.spaces[0];
    const empty={...source,id:'iso-paint-empty',title:'Empty fixture floor',rooms:[],walls:[],
      wall_segments:[],openings:[],partitions:[],wall_columns:[],decor:[],stairs:[],
      plan_graph:{version:1,nodes:[],edges:[],rooms:[],dependencies:[]}};
    next.spaces.push(empty);c._serverCfg=next;
    window.__isoOldLabels=[...c.renderRoot.querySelectorAll('.iso-room-label-plane .roomlabel')];
    await c.updateComplete;
  });
  await page.locator('[data-hp="space-tab"][data-space="iso-paint-empty"]').click();
  // Until the target presents, the retained outgoing frame can own the old labels.
  await page.waitForFunction(() => window.__isoPaint._floorCompleteSpace === 'iso-paint-empty'
    && !window.__isoPaint._floorSwitch);
  await settleIsoPaint(page);
  check('floor change retires the old label nodes and hit targets',await page.evaluate(()=>{
    const c=window.__isoPaint;return c._space==='iso-paint-empty'
      &&window.__isoOldLabels.length===8&&window.__isoOldLabels.every(label=>!label.isConnected)
      &&!c.renderRoot.querySelector('.iso-room-label-plane .roomlabel');
  }));
  await page.locator('[data-hp="space-tab"]').first().click();await settleIsoPaint(page);
  check('returning to the floor restores all raised labels',aligned(await snapshot()));
  check('all resources belong to the disconnected scene',await page.evaluate(async()=>{
    const card=window.__isoPaint,labels=[...card.renderRoot.querySelectorAll('.iso-room-label-plane .roomlabel')];
    card.remove();await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    return labels.length===8&&labels.every(label=>!label.isConnected);
  }));
  await page.evaluate(()=>document.getElementById('host').append(window.__isoPaint));await settleIsoPaint(page);
  const reconnected=await snapshot();
  check('reconnect restores the raised labels',aligned(reconnected));

  // Enter the free camera after reconnecting to exercise native room fit.
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForFunction(()=>!window.__isoPaint._reducedMotion);
  await zoomIsoPaint(page,2.18);
  const stage = await page.locator('.stage:not([inert])').first().boundingBox();
  await page.mouse.move(stage.x + stage.width * .2, stage.y + stage.height * .69);
  await page.mouse.wheel(0, -40);
  await page.waitForFunction(()=>window.__isoPaint._plan3dHost.freeCamera);
  await settleIsoPaint(page);
  const originalOwner=(await snapshot()).owner;
  await page.evaluate(()=>{
    const host=window.__isoPaint._plan3dHost,animate=host.animateFreeTo;
    window.__isoRoomSettled=false;
    host.animateFreeTo=function(to, done, animateMotion) {
      return animate.call(this,to,()=>{done();window.__isoRoomSettled=true;},animateMotion);
    };
  });
  await roomFit.press('Enter');
  await page.waitForFunction(()=>window.__isoRoomSettled);
  const settled=await snapshot();
  check('animated room fit settles with eight aligned labels and retains their paint owner',aligned(settled)&&settled.owner===originalOwner);
} finally {await finish(browser,{});}
