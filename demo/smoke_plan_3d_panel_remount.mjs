import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { launchPanelCold, reportPageErrors, requirePinnedBrowser } from './serve.mjs';
import { fixture } from './helpers/plan-3d-resume-fixture.mjs';
import { loadBundledPlan3dHost } from './helpers/plan-3d-bundle.mjs';

requirePinnedBrowser('3D panel remount with the same HA connection');
const entry = readFileSync(new URL('./srv/demo.html', import.meta.url));
const manifest = JSON.parse(readFileSync(new URL('./srv/assets/houseplan-assets.json', import.meta.url)));
const asset = manifest.files.find(({path}) => /(?:^|\/)plan-3d-runtime-[^/]+\.js$/.test(path))?.path;
assert.ok(asset);
const {page, browser} = await launchPanelCold({width:1320, height:820});
let phase = 'setup';
const wait = (fn, arg) => page.waitForFunction(fn, arg, { timeout:16000 });
try {
  await page.route('**/houseplan?panel-cold=1', r => r.fulfill({ contentType:'text/html', body:entry }));
  async function setup(admin) {
    await page.goto('http://demo.local/houseplan?panel-cold=1', {waitUntil:'domcontentloaded'});
    await page.evaluate(async ({ data, asset, admin, loadSource }) => {
      await import('/assets/houseplan-panel.js');
      const Plan3dHost = await (new Function('return (' + loadSource + ')'))()(asset);
      const host = document.querySelector('#host');
      host.style.cssText = 'width:100%;max-width:none;margin:0;padding:0';
      const connection = Object.assign(new EventTarget(), {
        connected:true, subscribeEvents:async () => () => {}, subscribeMessage:async () => () => {},
      });
      const base = window.__mkHass(), gate = {}, calls = [], writes = [];
      let config = data.config, rev = 1;
      const callWS = async request => {
        calls.push(request.type);
        if (request.type === 'houseplan/config/get') {
          await gate.config;
          return {config:structuredClone(config), rev, can_write:true, device_contact_api:1, plan_graph_api:1};
        }
        if (request.type === 'houseplan/layout/get') {
          await gate.layout;
          return {layout:structuredClone(data.layout), rev:1};
        }
        if (request.type === 'config/device_registry/list') return Object.values(data.devices);
        if (request.type === 'config/entity_registry/list') return Object.values(data.entities);
        if (/^(houseplan\/.*\/(?:put|set|save))$/.test(request.type)) writes.push(request.type);
        return base.callWS(request);
      };
      let hass = { ...base, ...Object.fromEntries(['devices','entities','states','areas'].map(k => [k,data[k]])),
        connection, connected:true, user:{id:'remount-owner', is_admin:admin}, callWS,
        callService: (...args) => { writes.push(args[1]); },
      };
      const audit = window.remountAudit = { calls, writes, frames: [], entrances: [], floor: data.config.spaces[1].id };
      audit.card = () => audit.panel?.shadowRoot?.querySelector('houseplan-card');
      const visibility = hidden => {
        Object.defineProperty(document, 'visibilityState', {configurable:true, value:hidden ? 'hidden' : 'visible'});
        Object.defineProperty(document, 'hidden', {configurable:true, value:hidden});
        document.dispatchEvent(new Event('visibilitychange'));
      };
      const visible = node => !!node?.checkVisibility({visibilityProperty:true, opacityProperty:true});
      const get = () => {
        const c = audit.card(), stage = c?.renderRoot.querySelector('.stage'), wrap = stage?.querySelector('.zoomwrap');
        return { c, stage, wrap, canvas: wrap?.querySelector('canvas[data-hp-plan-3d]') };
      };
      audit.frame = () => {
        const {c,stage,wrap,canvas} = get();
        const layer = selector => [...wrap?.querySelectorAll(selector) ?? []].some(visible);
        const pixels = Boolean(canvas && c._plan3dHost?.canvas === canvas && c._plan3dHost.keepsFullPixels);
        return {shown:visible(wrap) && pixels, pixels,
          markers:layer('.dev'), labels:layer('.roomlabel,.room-label,[data-hp="room-label"]'),
          status:visible(c?.renderRoot.querySelector('.floor-preparation-status')),
          stageId:stage ? id(stage) : 0, canvasId:canvas ? id(canvas) : 0,
          scope:c?._space, view:c?._view, projection:c?._renderProjection, ready:c?._loadOk, network:connection.connected,
          pose:c?._plan3dPresentation?.navigation?.pose,
          section:c?._plan3dPresentation?.sectionHeight, current:c?._spatial.hasCurrentPaint() === true,
          canWrite:c?.planHost.environment.permissions.write,
          inert:stage?.inert === true, native:!!wrap?.querySelector('.dev[data-hp-3d-native]'),
        };
      };
      const ids = new WeakMap(); let count = 0;
      function id(node) { if (!ids.has(node)) ids.set(node, ++count); return ids.get(node); }
      const mount = () => {
        const panel = document.createElement('houseplan-panel');
        panel.route = {prefix:'/houseplan',path:''};
        panel.panel = {component_name:'houseplan-panel'};
        panel.hass = hass;
        host.replaceChildren(panel);
        audit.panel = panel;
      };
      audit.suspend = () => {
        audit.before = audit.frame();
        visibility(true);
        connection.connected = false;
        connection.dispatchEvent(new Event('disconnected'));
        audit.panel.hass = hass = {...hass, connected:false};
        audit.panel.remove();
      };
      audit.remount = () => {
        visibility(false);
        gate.config = new Promise(resolve => { audit.releaseConfig = resolve; });
        gate.layout = new Promise(resolve => { audit.releaseLayout = resolve; });
        const prototype = Plan3dHost.prototype, present = prototype.present;
        audit.gpuBlocked = true; audit.submits = 0;
        prototype.present = function (...args) {
          audit.submits++;
          if (!audit.gpuBlocked) return present.apply(this,args);
        };
        audit.releaseGpu = () => { audit.gpuBlocked = false; audit.card().requestUpdate(); };
        mount();
        audit.card().renderRoot.addEventListener('animationstart', event => {
          if (event.target.matches?.('.stage > .zoomwrap')) audit.entrances.push(event.animationName);
        });
        audit.sampling = true;
        function tick() {
          if (!audit.sampling) return;
          audit.frames.push(audit.frame());
          requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      };
      audit.ready = () => {
        connection.connected = true;
        connection.dispatchEvent(new Event('ready'));
        audit.panel.hass = hass = {...hass, connected:true};
      };
      audit.burst = entity => {
        const state = hass.states[entity];
        const next = state.state === 'on' ? 'off' : 'on';
        const states = {...hass.states, [entity]:{...state, state:next}};
        for (const patch of [{states}, {entities:{...hass.entities}}, {devices:{...hass.devices}}, {areas:{...hass.areas}},
          {config:{...hass.config, time_zone:'UTC'}}]) audit.panel.hass = hass = {...hass,...patch};
        return next;
      };
      audit.replaceStructure = () => {
        config = structuredClone(config); rev++;
        const floor = config.spaces.find(({id}) => id === audit.floor);
        floor.settings = {...floor.settings, wall_section_height_cm:92};
      };
      audit.canvas = () => get().canvas?.toDataURL();
      audit.ink = () => {
        const {canvas} = get();
        if (!canvas) return 0;
        const copy = document.createElement('canvas');
        copy.width = 48; copy.height = 32;
        const ctx = copy.getContext('2d');
        ctx.drawImage(canvas,0,0,48,32);
        const pixels = ctx.getImageData(0,0,48,32).data;
        let visible = 0;
        for (let i=3;i<pixels.length;i+=4) if (pixels[i]>100) visible++;
        return visible;
      };
      mount();
    }, {data:fixture, asset, admin, loadSource:loadBundledPlan3dHost.toString()});
    await wait(() => {
      const a=window.remountAudit,c=a.card(), f=a.frame();
      return c?._loadOk && f.shown && f.native && !f.inert && c._continuity.state === 'steady'
        && Object.keys(localStorage).some(k => k.startsWith('houseplan_scoped_hint_v2:'));
    });
  }
  const variants = [{gap:80, change:false, admin:true}, {gap:15100, change:false, admin:false},
    {gap:80, change:true, admin:true}, {gap:80, change:false, admin:true, earlyReady:true}];
  for (const variant of variants) {
    phase = 'initial mount ' + JSON.stringify(variant);
    await setup(variant.admin);
    const floor = await page.evaluate(() => window.remountAudit.floor);
    const device = Object.values(fixture.entities).find(e => /^(light|fan)\./.test(e.entity_id)
      && fixture.layout[e.device_id]?.s === floor);
    assert.ok(device, 'the returned floor has a switchable live device');
    const card = page.locator('houseplan-panel houseplan-card');
    const compact = card.locator('[data-hp="space-select-value"]');
    if (await compact.count()) await compact.selectOption(floor);
    else await card.locator(`[data-hp="space-tab"][data-id="${floor}"]`).click();
    await wait(key => {
      const a=window.remountAudit,f=a.frame();
      return f.shown && f.scope===key && !f.inert && !a.card()._floorSwitch
        && a.card()._continuity.state === 'steady';
    }, floor);
    if (!variant.admin) {
      await card.locator('[data-hp="zoom-in"]').click();
      await wait(() => {
        const a=window.remountAudit;
        return a.frame().pose && a.card()._plan3dHost?.keepsFullPixels;
      });
    }
    await page.evaluate(() => window.remountAudit.suspend());
    await page.waitForTimeout(variant.gap);
    phase = 'offline remount ' + JSON.stringify(variant);
    await page.evaluate(() => window.remountAudit.remount());
    await wait(() => window.remountAudit.submits > 0);
    // Let the status timer and compositor run while the first canvas copy
    // and transport are both blocked. Do not infer visibility from DOM count.
    await page.waitForTimeout(250);
    const pending = await page.evaluate(() => ({...window.remountAudit.frame(),ink:window.remountAudit.ink()}));
    if (variant.earlyReady) {
      await page.evaluate(() => window.remountAudit.ready());
      await wait(() => window.remountAudit.calls.filter(t => t==='houseplan/layout/get').length >= 2);
    }
    await page.evaluate(() => window.remountAudit.releaseGpu());
    await wait(() => window.remountAudit.frame().shown);
    const first = await page.evaluate(() => ({frame:window.remountAudit.frame(), old:window.remountAudit.before,
      ink:window.remountAudit.canvas(), opaquePixels:window.remountAudit.ink()}));
    phase = 'ready with separately held HA reads';
    if (!variant.earlyReady) await page.evaluate(() => window.remountAudit.ready());
    await wait(() => window.remountAudit.calls.filter(t => t==='houseplan/layout/get').length >= 2);
    if (variant.change) await page.evaluate(() => window.remountAudit.replaceStructure());
    await page.evaluate(() => window.remountAudit.releaseConfig());
    const reading = await page.evaluate(() => window.remountAudit.frame());
    const next = await page.evaluate(id => window.remountAudit.burst(id), device.entity_id);
    await page.waitForTimeout(400);
    await page.evaluate(() => window.remountAudit.releaseLayout());
    await wait(() => {
      const a=window.remountAudit,f=a.frame(),c=a.card();
      return f.ready && f.shown && f.native && !f.inert && c._continuity.state === 'steady'
        && !c._startupPending && !c._spatial.recovering && !c._floorPreparation?.pending;
    });
    await page.waitForTimeout(250);
    const result = await page.evaluate(id => {
      const a=window.remountAudit; a.sampling = false;
      return {frames:a.frames, final:a.frame(), entrances:a.entrances, writes:a.writes,
        ink:a.canvas(), live:a.card()._renderPlanHass.states[id]?.state};
    }, device.entity_id);
    const bad = result.frames.filter(f => (f.markers || f.labels) && !f.pixels);
    const from = result.frames.findIndex(f => f.shown);
    const after = result.frames.slice(from);
    assert.ok(from >= 0);
    assert.deepEqual([pending.markers, pending.labels, pending.pixels], [false,false,false],
      'offline remount cannot reveal controls while its new canvas is empty');
    assert.ok(pending.status,'the existing status appears while the first copy is delayed');
    assert.equal(pending.ink,0,'the delayed canvas really has no scene pixels');
    assert.ok(first.opaquePixels>25,'the first revealed canvas contains sampled geometry pixels');
    assert.equal(bad.length, 0, 'no displayed frame is made of labels or markers alone');
    assert.equal(first.frame.network, !!variant.earlyReady, 'the first complete frame does not wait for HA');
    assert.equal(first.frame.ready, false, 'the authoritative pair is not needed to draw the scoped hint');
    assert.equal(first.frame.inert, true, 'cached controls cannot act before the authoritative pair');
    assert.equal(reading.inert, true, 'connected but not authoritative still cannot act');
    assert.equal(first.frame.scope, first.old.scope);
    for (const axis of ['x','y','w','h'])
      assert.ok(Math.abs(first.frame.view[axis]-first.old.view[axis])<1.5, 'restore the same camera: '+axis);
    if (!variant.admin) {
      assert.ok(first.old.pose,'the predecessor used the free camera');
      assert.deepEqual(first.frame.pose,first.old.pose,'restore the free 3D camera before the first reveal');
      assert.deepEqual(result.final.pose,first.old.pose,'revalidation does not reset the free camera');
    }
    assert.equal(result.live,next,'authoritative live states flow into the restored scene');
    assert.equal(result.writes.length,0);
    if (!variant.admin) assert.deepEqual([first.frame.canWrite, reading.canWrite, result.final.canWrite],
      [false,false,true], 'server write authorization changes independently of the visible frame');
    if (!variant.change) {
      assert.ok(after.every(f => f.shown && !f.status && f.stageId===first.frame.stageId
        && f.canvasId===first.frame.canvasId), 'ready and paired reads never blank or remount an identical scene');
      assert.ok(result.entrances.length<=1,'no second entrance for the same scene');
    } else {
      const complete = after.filter(f => f.shown);
      const sections = complete.map(f => f.section).filter((v,i,rows) => !i || v!==rows[i-1]);
      assert.equal(sections.length, 2, 'one visible structural replacement');
      assert.ok(complete.filter(f => f.section===sections[1]).every(f => f.current),
        'the changed structural frame cannot reveal before its matching copy');
      assert.notEqual(result.ink,first.ink,'the changed scene takes effect');
    }
    console.log(`checked ${variant.gap} ms remount; structural change=${variant.change}; early ready=${!!variant.earlyReady}; frames=${result.frames.length}`);
  }
  assert.equal(await reportPageErrors(),false);
  console.log('OK: the HA panel remount paints a complete offline 3D frame and revalidates it without flicker');
} catch (error) {
  console.error('Failed phase:',phase);
  console.error(await page.evaluate(() => {
    const a=window.remountAudit;
    const c=a?.card();
    const transitions = a?.frames.filter((f,i,rows) => i===0 || [f.shown, f.section, f.ready, f.stageId, f.current].some((v,j) => {
      const p=rows[i-1]; return v!==[p.shown, p.section, p.ready, p.stageId, p.current][j];
    }));
    return {current:a?.frame(), transitions, flags:c && [c._continuityDataReady,c._continuityAssetsReady(),
      c._floorPreparation?.pending,c._floorPreparation?.failed,c._floorPassive,c._booting,c._stagedToken],
      trace:c?.houseplanContinuityTrace()};
  }).catch(() => undefined));
  throw error;
} finally {
  await browser.close();
}
