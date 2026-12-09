// #101: View/editor navigation has one controller for toolbar height, stage
// geometry and camera. This smoke deliberately observes real animation frames;
// it never asserts an exact wall-clock millisecond.
import { launch, checkAll, finish } from './serve.mjs';
import { clickHeaderAction } from './helpers/header-actions.mjs';
import { collectModeTransitionSamples } from './performance/mode-transition.mjs';

const { page, browser } = await launch({ width: 820, height: 760 });
page.on('console',message=>{if(message.text().startsWith('Hidden projection')||message.text().startsWith('Warm chrome geometry'))console.log(message.text());});
const lazyScene = await page.evaluate(async () => {
  const card = window.__card;
  const test = window.__hpTest;
  const hasPlanInk = () => !!card.renderRoot.querySelector('[data-hp-mode-layer="plan-base"] .hp-plan-only-layer');
  const planBuilds = () => card._editorRuntime.modeSceneBuilds.planStatic + card._editorRuntime.modeSceneBuilds.planNodes;
  const counts = () => ['planStatic', 'planNodes', 'planSnap'].map(name => card._editorRuntime.modeSceneBuilds[name]);
  const firstFloor = card._space;
  const another = card._model.find(space => space.id !== firstFloor).id;
  const sharedRooms = () => card.renderRoot.querySelector('[data-hp-mode-layer="rooms"]');
  const hasPlanControls = () => hasPlanInk() || !!card.renderRoot.querySelector('.rlgearbtn,.rlhandle');
  const roomsBefore = sharedRooms();
  const installLeavesPlanCold = !hasPlanControls() && planBuilds() === 0 && !!roomsBefore;
  await test.setMode('devices');
  const devicesLeavesPlanCold = !hasPlanControls() && planBuilds() === 0 && sharedRooms() === roomsBefore;
  await test.setMode('plan');
  const planOpensWithInk = hasPlanInk() && planBuilds() > 0;
  await test.setMode('view');
  const warmInk = card.renderRoot.querySelector('[data-hp-mode-layer="plan-base"] .hp-plan-only-layer');
  await test.setMode('plan');
  const sameFloorRetainsInk = !!warmInk && warmInk === card.renderRoot.querySelector('[data-hp-mode-layer="plan-base"] .hp-plan-only-layer');
  await test.setMode('view');
  const beforeSwitch = planBuilds();
  await test.switchSpace(another);
  const nextFloorLeavesPlanCold = !hasPlanControls() && planBuilds() === beforeSwitch && sharedRooms() === roomsBefore;
  const startCounts = counts();
  let firstFrame = null;
  const apply = card._applyModeTransitionFrame;
  card._applyModeTransitionFrame = function (state) {
    const first = firstFrame === null && state.targetMode === 'plan' && state.phase === 'running' && state.progress > 0;
    if (first) firstFrame = { before: counts(), after: null, checkpoint: null,
      slideRetired: card._slideTimer === undefined && !card.renderRoot.querySelector('.zoomwrap.slide-left,.zoomwrap.slide-right') };
    const result = apply.call(this, state);
    if (first) {
      firstFrame.after = counts();
      queueMicrotask(() => { firstFrame.checkpoint = counts(); });
    }
    return result;
  };
  try { await test.setMode('plan'); } finally { card._applyModeTransitionFrame = apply; }
  const firstFrameUsesExistingPlan = firstFrame?.slideRetired === true && ['before', 'after', 'checkpoint'].every(
    phase => firstFrame[phase]?.every((count, i) => count === startCounts[i]));
  const newFloorBuildsAllCurrentInk = counts().every((count, i) => count > startCounts[i]);
  const newFloorOpensWithInk = card._space === another && hasPlanInk() && planBuilds() > beforeSwitch && !warmInk.isConnected;
  await test.setMode('view');
  await test.switchSpace(firstFloor);
  return { installLeavesPlanCold, devicesLeavesPlanCold, planOpensWithInk, sameFloorRetainsInk,
    nextFloorLeavesPlanCold, firstFrameUsesExistingPlan, newFloorBuildsAllCurrentInk, newFloorOpensWithInk };
});

const deferredInk = await page.evaluate(async () => {
  const c = window.__card, test = window.__hpTest, rt = c._editorRuntime;
  const floor = c._floorPreparation, start = rt.prepareModeWallNodes, paint = c._applyModeTransitionFrame;
  const previous = Object.getOwnPropertyDescriptor(floor, 'canStartWallNodeTopology');
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const ready = async mode => {
    for (let i = 0; i < 180; i++) {
      if (c._mode === mode && !c._modeTransitionBusy && !c._stageEl.inert) {
        await c.updateComplete;
        return;
      }
      await frame();
    }
    throw Error('Deferred Plan probe did not settle: ' + mode);
  };
  const ids = c._model.map(s => s.id), initial = c._space;
  const newFloor = async () => {
    await test.setMode('view');
    await test.switchSpace(ids.find(id => id !== c._space));
    if (c._modePlanColdFloor !== c._space) throw Error('Expected editor-cold destination floor');
  };
  const samples = [], submittedAt = [];
  let release, generation, mode = 'late';
  Object.defineProperty(floor, 'canStartWallNodeTopology', { configurable: true, get: () => mode !== 'late' || c._modePlanControls?.frames >= 3 });
  rt.prepareModeWallNodes = async () => {
    submittedAt.push(c._modePlanControls?.frames);
    if (mode === 'fallback') return false;
    if (mode === 'retarget') return await new Promise(resolve => { release = resolve; });
    return true; // Deterministic readiness; the real worker path is compared separately.
  };
  c._applyModeTransitionFrame = function (state) {
    const result = paint.call(this, state);
    const prep = this._modePlanControls;
    if (state.targetMode !== 'plan' || !prep) return result;
    const base = this.renderRoot.querySelector('[data-hp-mode-layer="plan-base"]');
    const ink = this.renderRoot.querySelector('[data-hp-mode-layer="plan-ink"]');
    samples.push({ mode, phase: state.phase, mounted: prep.ink.mounted.size, attached: prep.attachedWeight,
      weight: this._modeTransitionVisual.planControlsWeight, plan: this._modeTransitionVisual.planWeight,
      baseAlpha: Number(getComputedStyle(base).opacity), inkAlpha: Number(getComputedStyle(ink).opacity),
      baseHasInk: !!base.querySelector('.hp-plan-only-layer') });
    if (mode === 'retarget' && release && !generation) {
      generation = prep;
      queueMicrotask(() => { this._setMode('view'); release(true); });
    }
    return result;
  };
  try {
    await newFloor(); await test.setMode('plan');
    const late = samples.filter(row => row.mode === 'late');
    const attached = late.findIndex(row => row.attached !== null);
    const after = late[attached + 1], at = late[attached];
    const installsAfterSchedulerBecomesIdle = submittedAt.length === 1 && submittedAt[0] === 3;
    const latePlanInkStartsTransparent = attached >= 0 && at.phase === 'running'
      && at.mounted === 3 && at.baseHasInk && at.weight === 0 && at.baseAlpha === 0 && at.inkAlpha === 0
      && after?.phase === 'running' && after.weight > 0 && after.weight <= after.plan && after.baseAlpha > 0 && after.inkAlpha > 0;
    const mountedPlanInkRemainsThroughEndpoint = attached >= 0
      && late.slice(attached).every(row => row.mounted === 3 && row.baseHasInk)
      && late.at(-1)?.phase === 'settling' && late.at(-1)?.weight === 1;
    mode = 'fallback';
    await newFloor(); await test.setMode('plan');
    const fallback = samples.filter(row => row.mode === 'fallback');
    const endpoint = fallback.find(row => row.phase === 'settling');
    const fallbackPublishesCompleteEndpoint = fallback.some(row => row.phase === 'running' && row.mounted === 0)
      && endpoint?.attached === null && endpoint.mounted === 3 && endpoint.weight === 1
      && endpoint.baseHasInk && endpoint.baseAlpha === 1 && endpoint.inkAlpha === 1;
    mode = 'retarget';
    await newFloor(); c._setMode('plan');
    for (let i = 0; i < 90 && !generation; i++) await frame();
    await ready('view');
    const retargetDropsOldInk = !!generation && generation.ink.mounted.size === 0 && !generation.ready
      && c._modePlanControls === null && c._mode === 'view' && !c._stageEl.inert;
    if (!(latePlanInkStartsTransparent && mountedPlanInkRemainsThroughEndpoint && fallbackPublishesCompleteEndpoint && retargetDropsOldInk))
      console.log('Deferred Plan ink', JSON.stringify({ samples, submittedAt, oldMounted: generation?.ink.mounted.size }));
    return { installsAfterSchedulerBecomesIdle, latePlanInkStartsTransparent,
      mountedPlanInkRemainsThroughEndpoint, fallbackPublishesCompleteEndpoint, retargetDropsOldInk };
  } finally {
    if (previous) Object.defineProperty(floor, 'canStartWallNodeTopology', previous);
    else delete floor.canStartWallNodeTopology;
    rt.prepareModeWallNodes = start;
    c._applyModeTransitionFrame = paint;
    await test.setMode('view');
    if (c._space !== initial) await test.switchSpace(initial);
  }
});

const result = await page.evaluate(async () => {
  const card = window.__card;
  const root = () => card.shadowRoot || card.renderRoot;
  const sleepFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
  const sampleUntilSettled = async () => {
    const samples = [];
    const started = performance.now();
    do {
      await sleepFrame();
      const stage = root().querySelector('.stage');
      const svg = stage?.querySelector(':scope .zoomwrap .plan-svg');
      if (stage && svg) {
        const vb = svg.viewBox.baseVal;
        samples.push({
          busy: card._modeTransitionBusy,
          inert: stage.inert,
          height: stage.getBoundingClientRect().height,
          aspect: vb.width / vb.height,
          stageAspect: stage.clientWidth / stage.clientHeight,
          ppu: svg.getBoundingClientRect().width / vb.width,
        });
      }
    } while (card._modeTransitionBusy && performance.now() - started < 1000);
    return samples;
  };

  await card.updateComplete;
  card._setMode('view');
  await card.updateComplete;
  const viewHeight = root().querySelector('.stage').clientHeight;
  const initialSvg = root().querySelector('.plan-svg');
  const initialPpu = initialSvg.getBoundingClientRect().width / initialSvg.viewBox.baseVal.width;

  card._setMode('plan');
  const enter = await sampleUntilSettled();
  const planHeight = root().querySelector('.stage').clientHeight;
  const distinctEnterHeights = new Set(enter.map((sample) => Math.round(sample.height))).size;

  card._setMode('devices');
  const swap = await sampleUntilSettled();
  const chromeInner = root().querySelector('.editorchrome-inner');

  card._setMode('view');
  const leave = await sampleUntilSettled();
  const restoredHeight = root().querySelector('.stage').clientHeight;
  const allFrames = [...enter, ...swap, ...leave];
  return {
    enterHadIntermediateGeometry: distinctEnterHeights >= 3,
    editorConsumesViewportHeight: planHeight < viewHeight,
    stageInertDuringMotion: allFrames.filter((sample) => sample.busy).every((sample) => sample.inert),
    // The scene raster now stays fixed while the stage clips it. Its physical
    // scale, rather than matching two different viewport boxes, is invariant.
    cameraKeepsScreenScale: allFrames.every((sample) =>
      Number.isFinite(sample.ppu) && Math.abs(sample.ppu - initialPpu) < 1e-5),
    editorSwapUsesSharedTimeline: swap.some((sample) => sample.busy) && !!chromeInner,
    viewHeightRestored: Math.abs(restoredHeight - viewHeight) <= 2,
    controllerSettled: card._modeTransitionBusy === false
      && !root().querySelector('.stage').classList.contains('mode-transition'),
  };
});

// Numeric timings are diagnostics only; the existing behavioral checks above
// remain the only smoke assertions.
let diagnostics;
try { diagnostics=await page.evaluate(collectModeTransitionSamples,{fixture:"demo-smoke",samples:1}); }
catch(error) { diagnostics={status:"unavailable",diagnostic:true,reason:error.message}; }
console.log(JSON.stringify({modeTransitionDiagnostics:diagnostics}));

// A first unvisited mode after explicit installation uses accepted chrome metrics.
result.warmChromeAvoidsSceneMeasurements = await page.evaluate(async () => {
 const c=window.__card,frame=()=>new Promise(r=>requestAnimationFrame(r));
 c._setMode('view');while(c._modeTransitionBusy)await frame();await c.updateComplete;
 await c._ensureEditorRuntime();const rt=c._editorRuntime;
 const layout=rt.modeLayoutFor('decor');if(!layout)return false;
 const width=Object.getOwnPropertyDescriptor(Element.prototype,'clientWidth');
 const height=Object.getOwnPropertyDescriptor(Element.prototype,'scrollHeight');
 const header=rt._modeHeaderHeight,flip=c._headerMotion.start;
 try{
  Object.defineProperty(Element.prototype,'clientWidth',{...width,get(){if(c._modeTransitionBusy&&this.localName==='ha-card')throw Error('mode read card width');return width.get.call(this)}});
  Object.defineProperty(Element.prototype,'scrollHeight',{...height,get(){if(c._modeTransitionBusy&&this.classList.contains('editorchrome-inner'))throw Error('mode measured toolbar');return height.get.call(this)}});
  rt._modeHeaderHeight=function(...args){if(c._modeTransitionBusy)throw Error('mode remeasured header');return header.apply(this,args)};
  c._headerMotion.start=function(head,before,reduced,positions){if(!positions)throw Error('mode measured control positions');return flip.call(this,head,before,reduced,positions)};
  c._setMode('decor');let attempts=0;while(c._modeTransitionBusy&&attempts++<180)await frame();await c.updateComplete;
  const head=c.renderRoot.querySelector('.head'),origin=head.getBoundingClientRect();
  const positions=c._headerMotion.capture(head);
  const visible=[...head.querySelectorAll('button,hp-settings-select')].filter(n=>n.getBoundingClientRect().width>0);
  const geometry=[...positions].every(([key,point])=>{if(point.x===0&&point.y===0)return true;const expected=layout.header.positions.get(key);if(!expected)return false;
    return Math.abs(point.x-origin.x-expected.x)<.5&&Math.abs(point.y-origin.y-expected.y)<.5;});
  if(!geometry)console.log('Warm chrome geometry mismatch',JSON.stringify({origin:{x:origin.x,y:origin.y},expected:[...layout.header.positions],actual:[...positions]}));
  return !c._modeTransitionBusy&&!c._stageEl.inert&&c._mode==='decor'&&visible.length>0&&geometry;
 }finally{Object.defineProperty(Element.prototype,'clientWidth',width);Object.defineProperty(Element.prototype,'scrollHeight',height);rt._modeHeaderHeight=header;c._headerMotion.start=flip;}
});

// Ordinary View gestures keep one bounded scene promotion after editor install.
result.oneSceneGestureSurface = await page.evaluate(async () => {
 const c=window.__card,frame=()=>new Promise(r=>requestAnimationFrame(r));
 c._setMode('view');while(c._modeTransitionBusy)await frame();await c.updateComplete;
 const root=c.renderRoot,stage=c._stageEl,svg=root.querySelector('.plan-svg');
 const before=svg.getBoundingClientRect().width/svg.viewBox.baseVal.width;
 const rect=stage.getBoundingClientRect();
 stage.dispatchEvent(new WheelEvent('wheel',{deltaY:-120,clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2,bubbles:true,cancelable:true}));
 await frame();await frame();
 const surfaces=()=>[...root.querySelectorAll('[data-hp-live-scene="floor"],[data-hp-live-viewbox="floor"]')];
 const promoted=surfaces().filter(n=>n.style.willChange.includes('transform')).length;
 await new Promise(r=>setTimeout(r,500));await c.updateComplete;
 const after=svg.getBoundingClientRect().width/svg.viewBox.baseVal.width;
 return promoted===1&&after>before&&surfaces().every(n=>!n.style.transform&&!n.style.willChange);
});

// The projection crossing retains one real scene and switches it while faded;
// narrow and reduced-motion paths must leave neither a veil nor an inert stage.
for (const [name, width, reduced] of [['isoWide', 1440, false], ['isoNarrow', 380, false], ['isoRotated', 1440, false], ['isoReduced', 820, true]]) {
  await page.setViewportSize({width, height:760});
  await page.emulateMedia({reducedMotion: reduced ? 'reduce' : 'no-preference'});
  await page.evaluate(async () => { await window.__hpTest.setVolumetricView(true); await window.__hpTest.settled(); });
  if(name==='isoRotated'){
    await clickHeaderAction(page.locator('houseplan-card').first(),'rotate-right');
    await page.waitForTimeout(300);
  }
  result[name] = await page.evaluate(async () => {
    const c=window.__card, root=c.renderRoot, frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    const ready=async()=>{const start=performance.now();while(c._modeTransitionBusy){if(performance.now()-start>3000)throw Error('Mode did not settle');await frame();}await c.updateComplete;await frame();};
    await ready();
    const scale=()=>{const svg=root.querySelector('.plan-svg');return svg.getBoundingClientRect().width/svg.viewBox.baseVal.width;};
    const start=scale(), samples=[];
    for(const mode of ['plan','devices','decor','view','devices','view','decor','view']) {
      const expected = mode === 'view' ? 'iso' : 'flat';
      c._setMode(mode);
      const started = performance.now();
      do {
        await frame();
        if (performance.now() - started > 5_000) throw Error('Projection handoff did not settle: ' + mode);
        samples.push(scale());
        const scene = root.querySelector('.zoomwrap');
        const ink = scene && getComputedStyle(scene);
        const visible = ink?.visibility === 'visible' && Number(ink.opacity) > .02;
        if (visible && c._renderProjection === expected) {
          if (expected === 'flat' && scene.querySelector('[data-hp-3d-native], [data-hp-3d-native-outline]')) return false;
          // The entrance animates stage size and camera after the first copy.
          // Its original stamp can differ while those coordinates are moving.
          if (expected === 'iso' && (!c._spatial.paintedStamp || !c._plan3dHost?.keepsFullPixels
            || !scene.querySelector('canvas[data-hp-plan-3d-ready]'))) return false;
        }
      } while(c._modeTransitionBusy);
      await ready();
      if(root.querySelectorAll('.zoomwrap').length!==1)return false;
    }
    c._setMode('plan');await frame();c._setMode('view');await frame();c._setMode('devices');await ready();
    c._setMode('view');await ready();
    const stage=root.querySelector('.stage'),scene=root.querySelector('.zoomwrap');
    return samples.every(value=>Number.isFinite(value)&&Math.abs(value-start)<1e-5)
      &&stage.classList.contains('projection-iso')&&!stage.inert&&!scene.style.width&&!scene.style.opacity;
  });
}

await page.emulateMedia({reducedMotion:'no-preference'});
await page.waitForFunction(()=>!window.__card._reducedMotion);
await page.setViewportSize({width:1440,height:760});
await page.evaluate(()=>window.__hpTest.settled());
result.hiddenProjectionRecovery=await page.evaluate(async()=>{
 const c=window.__card,frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
 const ready=async()=>{for(let n=0;n<120;n++){await frame();if(!c._modeTransitionBusy&&c._continuity.state==='steady')break;}await c.updateComplete;};
 for(const mode of ['plan','view']){
  await ready();c.style.display='none';
  // This is a genuinely unmeasurable stage, not a mocked visual snapshot.
  if(c._stageEl.clientWidth||c._currentModeVisual()!==null){console.log('Hidden projection not hidden',mode);return false;}
  c._setMode(mode);await c.updateComplete;await frame();
  c.style.removeProperty('display');dispatchEvent(new Event('resize'));await ready();
  if(c._modeProjectionSource!==null||c._modeProjectionCrossing||c._modeTransitionBusy){console.log('Hidden projection flags',mode);return false;}
  const title=`Recovered ${mode}`;
  await window.__hpTest.setServerConfig(cfg=>{const space=cfg.spaces.find(space=>space.id===c._space);
    space.rooms[0].name=title;space.settings={...space.settings,show_names:true};});
  await ready();
  const label=c.renderRoot.querySelector('[data-hp=room-label]')?.textContent||'';
  if(!label.includes(title)||c.renderRoot.querySelector('.zoomwrap').style.opacity){console.log('Hidden projection stale',JSON.stringify({mode,label,opacity:c.renderRoot.querySelector('.zoomwrap').style.opacity}));return false;}
 }
 return true;
});


// #1649: use the actual toolbar switch and inspect the first visible frame.
await page.setViewportSize({width: 2080, height: 900});
await page.evaluate(() => { document.getElementById('host').style.width = '100%'; });
await page.evaluate(async () => {
  await window.__hpTest.setVolumetricView(false);
  await window.__hpTest.setServerConfig(config => {
    const space = config.spaces.find(row => row.id === window.__card._space);
    space.settings = { ...space.settings, show_borders: true };
    return config;
  });
  await window.__hpTest.settled();
});
const projectionButton = page.locator('houseplan-card').first().locator('[data-hp=view-3d]');
await projectionButton.waitFor({state: 'visible'});
const transitions = await page.evaluate(async () => {
  const card = window.__card, root = card.renderRoot;
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const read = () => {
    const scene = root.querySelector('.zoomwrap'), style = getComputedStyle(scene);
    return {
      visible: style.visibility === 'visible' && Number(style.opacity) > .002,
      busy: card._modeTransitionBusy,
      projection: card._renderProjection,
      native: scene.querySelectorAll('[data-hp-3d-native]').length,
      outlines: scene.querySelectorAll('[data-hp-3d-native-outline]').length,
      full: !!card._spatial.paintedStamp && !!card._plan3dHost?.keepsFullPixels,
      inert: card._stageEl.inert,
      header: root.querySelector('.hdr .head').getBoundingClientRect().height,
    };
  };
  const button = root.querySelector('[data-hp=view-3d]');
  const rows = [];
  for (const target of ['iso', 'flat']) {
    const samples = [], deadline = performance.now() + 10000;
    button.click();
    do {
      await frame();
      samples.push(read());
      if (performance.now() > deadline) throw Error('Toolbar projection handoff did not settle: ' + target);
    } while (samples.at(-1).busy || samples.at(-1).projection !== target);
    await frame();
    // The preference must be persisted as well as painted.
    const { config } = await card.hass.callWS({type: 'houseplan/config/get'});
    rows.push({ target, samples, last: read(), saved: config.settings?.volumetric_view === true,
      pressed: button.getAttribute('aria-pressed') === 'true' });
  }
  return rows;
});
for (const {target, samples, last, saved, pressed} of transitions) {
  const ascending = target === 'iso';
  const visibleDestination = samples.filter(row => row.projection === target && row.visible);
  result['toolbarProjectionVisibility-' + target] = samples.some(row => row.busy && row.inert)
    && samples.some(row => !row.visible) && samples.every(row => row.header > 0)
    && visibleDestination.some(row => row.busy) && last.visible && !last.inert && saved === ascending && pressed === ascending;
  result['toolbarFirstFrameContacts-' + target] = visibleDestination.length > 0 && (ascending
    ? last.native > 0 && last.outlines > 0 && visibleDestination.every(row => row.full
      && row.native === last.native && row.outlines === last.outlines)
    : visibleDestination.every(row => row.native === 0 && row.outlines === 0));
}

// #1344: both owned hold phases remain busy/inert; host consumers can cancel them.
await page.evaluate(async()=>{await window.__hpTest.setVolumetricView(false);await window.__card._viewRuntimes.live.ensure();await window.__hpTest.settled();});
for(const phase of [0,1])for(const action of ['ha','camera','reduced']){
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForFunction(()=>!window.__card._reducedMotion);
  await page.evaluate(async()=>{const c=window.__card;c._setMode('view',false);await c.updateComplete;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const clock=c._modeTransition._clock,hold={clock,pending:null,sequence:0,calls:[],sync:c._liveRt.syncContacts};
    c._liveRt.syncContacts=function(...args){hold.calls.push({busy:c._modeTransitionBusy,state:c._renderPlanHass?.states?.['light.ceiling']?.state});return hold.sync.apply(this,args);};
    window.__modeHold=hold;c._modeTransition._clock={...clock,requestFrame(callback){
      if(c._modeTransition.state?.phase==='settling'){const id=--hold.sequence;hold.pending={callback,id};return id;}return clock.requestFrame(callback);
    },cancelFrame(id){if(id<0){if(hold.pending?.id===id)hold.pending=null;}else clock.cancelFrame(id);}};c._setMode('plan');});
  await page.waitForFunction(()=>!!window.__modeHold.pending);
  if(phase===1){await page.evaluate(()=>{const h=window.__modeHold,cb=h.pending.callback;h.pending=null;h.clock.requestFrame(cb);});await page.waitForFunction(()=>!!window.__modeHold.pending);}
  const held=await page.evaluate(()=>{const c=window.__card;return c._modeTransition.active&&c._modeTransitionBusy&&c._stageEl.inert&&c._modeTransition.state.phase==='settling';});
  await page.evaluate(()=>{window.__modeHold.stale=window.__modeHold.pending.callback;});
  if(action==='ha'){
    await page.evaluate(async()=>{const c=window.__card,state=c.hass.states['light.ceiling'];c.hass={...c.hass,states:{...c.hass.states,'light.ceiling':{...state,state:'unavailable'}}};await c.updateComplete;});
    result['hold'+phase+'-ha-keeps-presentation']=held&&await page.evaluate(()=>{const c=window.__card;return c._modeTransition.active&&c._modeTransitionBusy&&c._stageEl.inert&&!!c.renderRoot.querySelector('.stage.mode-transition');});
    await page.evaluate(()=>{const c=window.__card,h=window.__modeHold,cb=h.pending.callback;c._modeTransition._clock=h.clock;h.pending=null;h.clock.requestFrame(cb);});
  }else if(action==='camera')await page.evaluate(async()=>{window.__card._prepareCameraCommand();await window.__card.updateComplete;});
  else{await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>!window.__card._modeTransitionBusy);}
  await page.waitForFunction(()=>!window.__card._modeTransitionBusy&&!window.__card._stageEl.inert);
  if(action!=='ha'){
    result['hold'+phase+'-'+action+'-cancels']=held&&await page.evaluate(async()=>{const c=window.__card,h=window.__modeHold;c._modeTransition._clock=h.clock;c._setMode('devices');h.stale(performance.now());await c.updateComplete;while(c._modeTransitionBusy)await new Promise(r=>requestAnimationFrame(r));await c.updateComplete;return c._mode==='devices'&&!c._stageEl.inert;});
  }else result['hold'+phase+'-one-latest-contact-sync']=await page.evaluate(()=>{const h=window.__modeHold;return h.calls.length===1&&h.calls[0].busy===false&&h.calls[0].state==='unavailable';});
  await page.evaluate(()=>{const c=window.__card,h=window.__modeHold;c._modeTransition._clock=h.clock;c._liveRt.syncContacts=h.sync;delete window.__modeHold;});
}

Object.assign(result, lazyScene, deferredInk);
checkAll(result);
await finish(browser, result);
