import { prepareDesktopControls } from './helpers/desktop-controls.mjs';
import { clickHeaderAction } from './helpers/header-actions.mjs';
// #1070: native controls/gestures plus exact painted-frame and persistence oracles.
import { launch, launchColdView, launchPanelCold, check, finish, requirePinnedBrowser } from './serve.mjs';
import { installHpTestOnPage } from './helpers/hp-test.mjs';
import { assertFreshDemoBundle } from './bundle-freshness.mjs';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';
requirePinnedBrowser();
const { page, browser } = await launch({ width: 2000, height: 1000 });
// The native panel owns the common per-space angle. Full dashboard cards
// now use a separate placement-scoped preference, covered in #1516.
await page.evaluate(() => {
  const card = window.__card;
  card.panelHost = true;
  card.layout = 'panel';
  card.style.cssText = 'display:block;width:100%;height:calc(100vh - 16px)';
});
await prepareDesktopControls(page);
const evidence = process.env.HP_ROTATION_EVIDENCE || 'artifacts/plan-rotation-1070';
mkdirSync(evidence, { recursive: true });
const card = page.locator('houseplan-card').first();
const stage = card.locator('.stage');
const wait = async () => {
  await page.waitForFunction(() => { const c = window.__card; return !c._booting && !c._bootSoft
    && !c._cameraTransition.active && !c._modeTransitionBusy && !c._refitRaf && !c._pendingRefitSize; });
  await page.evaluate(() => window.__hpTest.settled());
};
const snapshot = () => page.evaluate(() => window.__hpTest.viewFrameSnapshot());
const rotate = async (direction = 'right') => { await card.locator(`[data-hp="rotate-${direction}"]`).click(); await wait(); };
const frame = async name => { await page.mouse.move(2, 2); await wait();
  const image = await stage.screenshot(); writeFileSync(`${evidence}/${name}.png`, image); return image; };
const point = async (x, y) => stage.locator('.decorlayer').evaluate((ink, p) => {
  const out = new DOMPoint(p[0], p[1]).matrixTransform(ink.getScreenCTM()); return { x: out.x, y: out.y };
}, [x * 5, y * 5]);
const centre = locator => locator.boundingBox().then(box => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 }));

try {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(async () => {
    const point = coords => coords.map(value => value * 5);
    await window.__hpTest.setServerConfig({ spaces: [
      { id: 'f1', title: 'Quarter turn', coordinate_version: 1, cell_cm: 1, view_box: [0, 0, 5, 5],
        settings: { show_names: true, show_borders: true, fill_mode: 'none', north_deg: 0, sun_rays: true },
        rooms: [{ id: 'west', name: 'West room', poly: [[.1,.2],[.5,.2],[.5,.55],[.1,.55]].map(point) },
          { id: 'east', name: 'East room', poly: [[.5,.2],[.9,.2],[.9,.4],[.5,.4]].map(point) }],
        partitions: [{ id: 'volume', a: point([.15,.3]), b: point([.45,.3]), cm: 15 }],
        openings: [{ id: 'sun-window', type: 'window', x: 1.5, y: 2.75, angle: 0, length: .6 },
          { id: 'lock-door', type: 'door', x: 3.5, y: 1, angle: 0, length: .5, lock: 'lock.front_door' }],
        decor: [{ id: 'caption', kind: 'text', x: 1.5, y: 2.25, text: 'Plan text', size_cm: 24, color: '#123456' },
          { id: 'rect', kind: 'rect', x: 3.25, y: 1.25, w: .5, h: .5, color: '#0080ff', fill: true }] },
      { id: 'f2', title: 'Other', coordinate_version: 1, cell_cm: 1, settings: { show_borders: true },
        rooms: [{ id: 'other-room', name: 'Other room', poly: [[.1,.1],[.4,.1],[.4,.3],[.1,.3]].map(point) }], decor: [] }],
      markers: [{ id: 'plain', binding: 'entity:sensor.living_temp', space: 'f1', name: 'Plain', icon: 'mdi:home',
        value_badge: { enabled: true, source: { kind: 'entity_state', entity_id: 'sensor.living_temp' }, position: 'right' } },
        { id: 'angled', binding: 'virtual', space: 'f1', name: 'Angled', icon: 'mdi:arrow-up', angle: 30, tap_action: 'info' }],
      settings: { filter_seeded: true, volumetric_view: false } });
    await window.__hpTest.setLayout({ plain: { s: 'f1', x: 1.25, y: 1.5 }, angled: { s: 'f1', x: 3.5, y: 1.5 } });
    await window.__hpTest.switchSpace('f1');
    const c = window.__card, callWS = c.hass.callWS;
    window.__rotationWrites = [];
    c.hass = { ...c.hass, states: { ...c.hass.states,
      'sun.sun': { entity_id: 'sun.sun', state: 'above_horizon', attributes: { azimuth: 180, elevation: 24 } } }, callWS: async message => {
      if (/houseplan\/.*(?:set|patch|save|copy|delete|move)/.test(message.type)) window.__rotationWrites.push(structuredClone(message));
      return callWS(message);
    } };
  });
  await wait();
  await card.locator('[data-hp="zoom-fit"]').click(); await wait();
  await page.evaluate(async () => { await window.__hpTest.waitForWrites(); window.__rotationWrites.length = 0; });
  const baseline = await frame('flat-0'), initial = await snapshot();
  const plain0 = await centre(card.locator('[data-hp="device"][data-id="plain"]'));
  const angled = card.locator('[data-hp="device"][data-id="angled"] .device-core > ha-icon');
  check('default and custom-angle fixtures are visibly rendered', !!plain0 && await angled.count() === 1);
  await rotate();
  check('clockwise native control selects 90 degrees', (await snapshot()).rotation === 90);
  const plain90 = await centre(card.locator('[data-hp="device"][data-id="plain"]'));
  const expected = await point(250, 300);
  check('HTML device anchor agrees with the rotated SVG world point', Math.hypot(plain90.x - expected.x, plain90.y - expected.y) < 1);
  check('custom icon angle is plan-relative', await angled.evaluate(el => el.style.transform === 'rotate(120deg)'));
  const badge = await centre(card.locator('[data-id="plain"] .value-badge.pos-right'));
  check('configured right badge remains on the right side of the screen', badge.x > plain90.x && Math.abs(badge.y - plain90.y) < 2);
  check('default device icon and room caption remain screen-facing', await card.locator('[data-hp="device"][data-id="plain"] .device-core > ha-icon').evaluate(el => !el.style.transform)
    && await card.locator('.roomlabel').first().evaluate(el => getComputedStyle(el).transform.startsWith('matrix(1, 0, 0, 1,')));
  await frame('flat-90');
  await card.screenshot({path:`${evidence}/header-controls-90.png`});
  await rotate('left');
  check('+90 then -90 preserves every canonical camera number', JSON.stringify((await snapshot()).camera) === JSON.stringify(initial.camera));
  check('+90 then -90 returns byte-identical painted stage', (await frame('flat-back')).equals(baseline));
  for (let n = 0; n < 4; n++) await rotate();
  check('four clockwise turns preserve camera and pixels', JSON.stringify((await snapshot()).camera) === JSON.stringify(initial.camera)
    && (await frame('flat-four')).equals(baseline));
  check('sunlight uses nonempty identical canonical polygons at every angle', initial.sunPolygons.length > 0
    && JSON.stringify((await snapshot()).sunPolygons) === JSON.stringify(initial.sunPolygons));
  const noWrites = await page.evaluate(() => window.__rotationWrites);
  writeFileSync(`${evidence}/rotation-io.json`, JSON.stringify({ initial, after: await snapshot(), writes: noWrites }, null, 2));
  check('rotation causes no config/layout WS writes or revision changes', noWrites.length === 0
    && (await snapshot()).configRevision === initial.configRevision && (await snapshot()).layoutRevision === initial.layoutRevision);
  await rotate();
  await page.evaluate(() => window.__hpTest.setMode('decor')); await wait();
  check('editor shares the chosen rotation and controls', (await snapshot()).rotation === 90 && await card.locator('[data-hp="rotate-right"]').isVisible());
  await page.evaluate(() => window.__hpTest.setMode('view')); await wait();
  const beforePan = await centre(card.locator('[data-hp="device"][data-id="plain"]'));
  const box = await stage.boundingBox();
  await page.mouse.move(box.x + box.width * .7, box.y + box.height * .8);
  await page.mouse.down(); await page.mouse.move(box.x + box.width * .7 + 70, box.y + box.height * .8 + 30, { steps: 8 }); await page.mouse.up(); await wait();
  const afterPan = await centre(card.locator('[data-hp="device"][data-id="plain"]'));
  check('native pan follows screen directions after a quarter turn', Math.abs(afterPan.x - beforePan.x - 70) < 2 && Math.abs(afterPan.y - beforePan.y - 30) < 2);
  const zoomAnchor = await point(350, 350);
  await page.mouse.move(zoomAnchor.x, zoomAnchor.y); await page.mouse.wheel(0, -120); await wait();
  const afterWheel = await point(350, 350);
  check('wheel keeps the same plan point under the screen pointer', Math.hypot(afterWheel.x - zoomAnchor.x, afterWheel.y - zoomAnchor.y) < 1);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  for (const [phase, mode] of ['plan', 'view', 'decor', 'view'].entries()) {
    const start = await snapshot();
    await page.evaluate(() => {
      window.__rotationModeTrace = []; window.__rotationTraceActive = true;
      const sample = () => { if (!window.__rotationTraceActive) return;
        const state = window.__hpTest.viewFrameSnapshot(), ink = window.__card.renderRoot.querySelector('.decorlayer');
        const matrix = ink?.getScreenCTM();
        window.__rotationModeTrace.push({ ...state, matrix: matrix ? [matrix.a,matrix.b,matrix.c,matrix.d,matrix.e,matrix.f] : null });
        requestAnimationFrame(sample);
      }; requestAnimationFrame(sample);
    });
    await clickHeaderAction(card, `mode-${mode}`); await wait();
    const trace = await page.evaluate(() => { window.__rotationTraceActive = false; return window.__rotationModeTrace; });
    const end = await snapshot();
    const centers = [start,end].map(state => [state.camera.view.x + state.camera.view.w/2, state.camera.view.y + state.camera.view.h/2]);
    const centerToleranceCm = 2.5;
    const bounded = trace.filter(state => state.camera.view).every(state => {
      const v = state.camera.view, center = [v.x+v.w/2,v.y+v.h/2];
      return center.every((value,axis) => value >= Math.min(centers[0][axis],centers[1][axis]) - centerToleranceCm
        && value <= Math.max(centers[0][axis],centers[1][axis]) + centerToleranceCm);
    });
    check(`animated rotated ${mode} transition keeps canonical camera and fixed quarter-turn basis`, trace.length > 2 && bounded
      && trace.every(state => state.rotation === 90 && (!state.matrix || Math.abs(state.matrix[0]) < 1e-10 && state.matrix[1] > 0)));
    writeFileSync(`${evidence}/mode-${phase}-${mode}.json`, JSON.stringify({ start,end,trace },null,2));
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await card.locator('[data-hp="zoom-fit"]').click(); await wait();
  const fit = await stage.boundingBox(), a = await point(100, 200), b = await point(900, 550);
  check('fit contains the rotated plan in the actual stage', [a,b].every(p => p.x >= fit.x - 1 && p.y >= fit.y - 1 && p.x <= fit.x + fit.width + 1 && p.y <= fit.y + fit.height + 1));
  await page.evaluate(async () => { await window.__hpTest.setVolumetricView(true); }); await wait();
  const isoInitial = await snapshot();
  const sides = [];
  const yawByRotation = new Map([[0,35],[45,90],[90,125],[135,180],[180,215],[225,270],[270,305],[315,0]]);
  const labelByYaw = new Map([[0,0],[35,35],[90,0],[125,-55],[180,0],[215,35],[270,0],[305,-55]]);
  const readingAxes = () => stage.evaluate(stage => {
    const card = window.__card, host = card._plan3dHost;
    const camera = host.viewport.painted?.camera;
    const bounds = host.canvas.getBoundingClientRect();
    const rooms = [...stage.querySelectorAll('.iso-room-label-plane .roomlabel')];
    const nativeRooms = stage.hasAttribute('data-hp-3d-room-captions') && host.captions.group.visible
      && host.captions.group.children.some(mesh => mesh.material.map && mesh.material.depthTest)
      && JSON.parse(stage.dataset.hpCaptionCache ?? '{}').sideTriangles > 0;
    const roomPlanes = camera ? rooms.map(room => {
      const [x, z, height] = room.dataset.hpWorld?.split(',').map(Number) ?? [];
      const project = (dx, dz) => {
        const point = camera.position.clone().set(x + dx, height, z + dz).project(camera);
        return [point.x * bounds.width, -point.y * bounds.height];
      };
      const transform = new DOMMatrixReadOnly(getComputedStyle(room).transform);
      const screen = (dx, dy) => {
        const point = transform.transformPoint(new DOMPoint(dx, dy));
        return [point.x / point.w, point.y / point.w];
      };
      const delta = (a, b) => [a[0] - b[0], a[1] - b[1]];
      const origin = project(0, 0), centre = screen(0, 0);
      // The room's two authored axes stay in the plan while the camera turns.
      // Compare the DOM hit plane against the actual painted perspective.
      const expected = [[.001, 0], [0, .001]].map(([dx, dz]) => delta(project(dx, dz), origin));
      const actual = [[1, 0], [0, 1]].map(([dx, dy]) => delta(screen(dx, dy), centre));
      const aligned = actual.every(([ax, ay], index) => {
        const [ex, ey] = expected[index];
        const dot = ax * ex + ay * ey;
        return dot > 0 && Math.abs(ax * ey - ay * ex) < .005 * dot;
      });
      const name = room.querySelector('.rlname');
      return { aligned, heightCm: height / card._gridPitch,
        nativeInk: !!name?.hasAttribute('data-hp-caption-ink') && getComputedStyle(name).opacity === '0' };
    }) : [];
    const axis = matrix => [matrix.a, matrix.b];
    const glyph = selector => {
      const element = stage.querySelector(selector);
      if (!element) return null;
      const angle = node => parseFloat(getComputedStyle(node).rotate) || 0;
      const capsule = element.closest('.value-badge');
      const inherited = capsule && capsule !== element ? angle(capsule) : 0;
      const carrier = element.closest('.dev, .oplock');
      const local = new DOMMatrixReadOnly(getComputedStyle(carrier).getPropertyValue('--hp-iso-marker-plane'));
      return axis(local.rotate(inherited + angle(element)));
    };
    return { nativeRooms, roomPlanes, glyphs: [
      glyph('.dev[data-id="plain"] .device-core > ha-icon'),
      glyph('.dev[data-id="plain"] .value-badge'),
      glyph('.dev[data-id="plain"] .value-badge-content'),
      glyph('.oplock[data-opening-id="lock-door"] .oplock-core > ha-icon'),
    ] };
  });
  for (let n = 0; n < 8; n++) {
    const state = await snapshot(), logical = (90 + n * 45) % 360;
    check('ISO logical rotation ' + logical, state.rotation === logical);
    const yaw = yawByRotation.get(logical);
    const proof = await stage.evaluate(element => {
      const card = window.__card;
      const camera = card._renderIsoScene.camera;
      const scene = element.querySelector('svg.plan-svg');
      const floor = element.querySelector('.iso-floor-scene');
      const marker = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      marker.setAttribute('x','1350');
      marker.setAttribute('y','2225');
      marker.setAttribute('width','0');
      marker.setAttribute('height','0');
      floor.append(marker);
      const spot = marker.getBoundingClientRect();
      const bounds = scene.getBoundingClientRect();
      const at = camera.perspective ? card._screenToVb(spot.x-bounds.x,spot.y-bounds.y) : [1350,2225];
      marker.remove();
      const canvas = element.querySelector('canvas[data-hp-plan-3d]'), markers = element.querySelector('.devlayer');
      const validPaintOrder = !!canvas && !!markers && card._plan3dHost?.view === scene
        && Boolean(canvas.compareDocumentPosition(markers) & Node.DOCUMENT_POSITION_FOLLOWING);
      return {lens:!!camera.perspective,validPaintOrder,error:Math.hypot(at[0]-1350,at[1]-2225)};
    });
    check('every 3D camera uses a perspective lens at ' + logical, proof.lens);
    check('perspective floor paint and pointer inverse agree at ' + logical, proof.error < .25);
    check('floor and architectural paint remain ordered at ' + logical, proof.validPaintOrder);
    check('ISO accepted physical camera ' + logical,
      Number(await card.locator('svg.plan-svg').first().getAttribute('data-yaw')) === yaw);
    const labelAngle = labelByYaw.get(yaw) * Math.PI / 180;
    const baseline = [Math.cos(labelAngle), Math.sin(labelAngle) * Math.sin(40 * Math.PI / 180)];
    const { nativeRooms, roomPlanes, glyphs } = await readingAxes();
    check('native room captions keep their world axes at 30 cm at ' + logical,
      nativeRooms && roomPlanes.length === 2
      && roomPlanes.every(room => room.aligned && room.nativeInk && Math.abs(room.heightCm - 30) < 1e-6));
    check('device icon, badge with its text, and lock read along the expected axis at ' + logical,
      glyphs.every(axis => {
        if (!axis) return false;
        const dot = axis[0] * baseline[0] + axis[1] * baseline[1];
        const cross = axis[0] * baseline[1] - axis[1] * baseline[0];
        return dot > 0 && Math.abs(cross) < .4 * dot;
      }));
    await frame('iso-' + logical);
    sides.push(await card.locator('canvas[data-hp-plan-3d-ready]').evaluate(canvas => canvas.toDataURL()));
    if (logical % 90) {
      await card.locator('[data-hp="device"][data-id="angled"]').click();
      await page.waitForFunction(() => window.__card._infoCard?.id === 'angled');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !window.__card._infoCard);
      if (logical === 45 || logical === 225) {
        // The door lies along world X, so these azimuths project its wall
        // face edge-on. Its real raised lock remains a usable pointer target.
        check('edge-on door is present at ' + logical, await page.evaluate(() =>
          window.__card._renderIsoScene.openings.some(opening => opening.id === 'lock-door')));
        await card.locator('.oplock[data-opening-id="lock-door"][data-hp-iso-raised="true"]').click();
        await page.waitForFunction(() => window.__card._openingInfo?.id === 'lock-door');
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !window.__card._openingInfo);
      }
    }
    await rotate();
  }
  check('WebGL 3D renders eight distinct projected sides', new Set(sides).size === 8);
  const isoAfter = await snapshot();
  check('rotation preserves physical floor/sun/body build counts', JSON.stringify(isoAfter.floorBuilds) === JSON.stringify(isoInitial.floorBuilds)
    && isoAfter.isoStructuralBuilds === isoInitial.isoStructuralBuilds);
  check('eight ISO steps preserve the logical orientation and canonical camera', isoAfter.rotation === 90
    && JSON.stringify(isoAfter.camera) === JSON.stringify(isoInitial.camera));

  // Both projections retain their own orientation after the user chose it.
  for (const isoAngle of [135,180,225,270,315,0,45,90]) {
    const flatAngle = 90;
    await rotate();
    check('direct ISO camera before Flat ' + isoAngle, (await snapshot()).rotation === isoAngle);
    await page.evaluate(() => window.__hpTest.setMode('plan')); await wait();
    check('editor uses the Flat orientation ' + isoAngle, (await snapshot()).rotation === flatAngle);
    await page.evaluate(() => window.__hpTest.setMode('view')); await wait();
    check('editor keeps ISO choice ' + isoAngle, (await snapshot()).rotation === isoAngle);
    await page.evaluate(() => window.__hpTest.setVolumetricView(false)); await wait();
    check('Flat keeps its own orientation ' + isoAngle, (await snapshot()).rotation === flatAngle);
    await page.evaluate(() => window.__hpTest.setVolumetricView(true)); await wait();
    check('return to ISO restores its independent angle ' + isoAngle, (await snapshot()).rotation === isoAngle);
  }
  const switchSpace = async id => { await page.evaluate(space => window.__hpTest.switchSpace(space), id); await wait(); };
  const toggleIso = async enabled => { await page.evaluate(on => window.__hpTest.setVolumetricView(on), enabled); await wait(); };
  await switchSpace('f2');
  check('another space has an independent default', (await snapshot()).rotation === 0);
  await rotate();
  check('the second space stores its own intermediate angle', (await snapshot()).rotation === 45);
  await switchSpace('f1');
  await toggleIso(false);
  check('returning to the first space keeps its quarter', (await snapshot()).rotation === 90);
  await toggleIso(true);
  await switchSpace('f2');
  check('space never opened in ordinary Flat retains the intermediate angle', (await snapshot()).rotation === 45);
  const showBorders = async enabled => {
    await page.evaluate(on => window.__hpTest.setServerConfig(cfg => {
      cfg.spaces.find(space => space.id === 'f2').settings.show_borders = on;
    }), enabled);
    await wait();
  };
  await showBorders(false);
  check('hidden borders paint the effective Flat quarter', (await snapshot()).rotation === 90);
  await showBorders(true);
  check('hidden borders did not replace the intermediate choice', (await snapshot()).rotation === 45);
  await switchSpace('f1');
  await toggleIso(false);
  await page.evaluate(async () => {
    const main = window.__card;
    const kiosk = document.createElement('houseplan-card'); kiosk.id = 'rotation-kiosk';
    kiosk.setConfig({ type: 'custom:houseplan-card', kiosk: true, floor: 'f1', rotation: 180 });
    document.getElementById('host').append(kiosk); kiosk.hass = main.hass;
    const staticCard = document.createElement('houseplan-space-card'); staticCard.id = 'rotation-static';
    staticCard.setConfig({ type: 'custom:houseplan-space-card', space: 'f1', rotation: 270 });
    document.getElementById('host').append(staticCard); staticCard.hass = main.hass;
  });
  await page.waitForFunction(() => !document.getElementById('rotation-kiosk')._booting
    && !document.getElementById('rotation-kiosk')._floorPreparation?.pending
    && document.getElementById('rotation-kiosk').renderRoot.querySelector('.stage')
    && document.getElementById('rotation-static').renderRoot.querySelector('.hp-static-stage'));
  check('kiosk ignores the device choice and has no rotation controls', await page.locator('#rotation-kiosk .stage').getAttribute('data-hp-plan-rotation') === '180'
    && await page.locator('#rotation-kiosk [data-hp="rotate-right"]').count() === 0);
  check('static card follows the effective per-space choice', await page.locator('#rotation-static .hp-static-stage').getAttribute('data-hp-plan-rotation') === '90');
  await page.evaluate(async () => {
    await window.__hpTest.setServerConfig(config => {
      config.settings.external_screens = {version:3,next_id:2,screens:[{
        id:1,space:'f1',lock_camera:false,cycle:0,idle:0,
        default_view:{view:'flat',rotation:null,zoom:1,summary:'hide'},space_views:{},
      }]};
      return config;
    });
    const main = window.__card, profile = document.createElement('houseplan-card');
    profile.id = 'rotation-profile';
    profile.panelHost = true;
    profile.setConfig({type:'custom:houseplan-card'});
    profile.hass = main.hass;
    profile.routeKiosk = {enabled:true,position:null,profile:1,overrides:{}};
    document.getElementById('host').append(profile);
  });
  const inheritedStage = page.locator('#rotation-profile .stage');
  await inheritedStage.waitFor({state:'attached'});
  await rotate();
  await page.waitForFunction(() => {
    const staticCard = document.getElementById('rotation-static'), profile = document.getElementById('rotation-profile');
    return [staticCard?.renderRoot.querySelector('.hp-static-stage'),profile?.renderRoot.querySelector('.stage')]
      .every(stage => stage?.getAttribute('data-hp-plan-rotation') === '180');
  });
  check('an already mounted static card and an inherited screen profile follow the new angle', true);
  await rotate('left');
  const configEditors = await page.evaluate(async () => {
    const output = [];
    for (const [tag,type] of [['houseplan-card','full'],['houseplan-space-card','static']]) {
      const editor = await customElements.get(tag).getConfigElement();
      editor.id = `rotation-${type}-editor`; editor.hass = window.__card.hass;
      const key = type === 'full' ? 'plan_rotation' : 'rotation';
      editor.setConfig({type:`custom:${tag}`,space:'f1',[key]:12}); document.getElementById('host').append(editor);
      await editor.updateComplete;
      const form = [...editor.renderRoot.querySelectorAll('ha-form')].find(item => item.schema?.some(row => row.name === key));
      const rotation = form.schema.find(row => row.name === key);
      const invalid = !!editor.renderRoot.querySelector('[role="alert"]');
      let saved;
      editor.addEventListener('config-changed', event => { saved = event.detail.config; editor.setConfig(saved); });
      // HA's ha-form is the integration boundary in this synthetic page. Its
      // value-changed event carries a select string; the editor must emit a numeric YAML value.
      form.dispatchEvent(new CustomEvent('value-changed', {detail:{value:{[key]:'270'}}}));
      await editor.updateComplete;
      output.push({invalid,options:rotation?.selector.select.options.map(option => option.value),saved:saved?.[key],
        cleared:!editor.renderRoot.querySelector('.card-config-error')});
    }
    return output;
  });
  check('both Lovelace editors expose quarter turns, flag invalid YAML, and emit numeric rotation', configEditors.every((editor,index) => editor.invalid
    && JSON.stringify(editor.options) === JSON.stringify(index === 0 ? ['', '0','90','180','270'] : ['0','90','180','270'])
    && editor.saved === 270 && editor.cleared));
  await page.evaluate(async () => {
    const c = document.getElementById('rotation-kiosk'); c.setConfig({type:'custom:houseplan-card',floor:'f1',kiosk:true,rotation:45}); await c.updateComplete;
  });
  check('invalid kiosk rotation renders safely at zero', await page.locator('#rotation-kiosk .stage').getAttribute('data-hp-plan-rotation') === '0');
  // #1113: exercise the profile through the real card/route input, keeping the
  // pre-existing Lovelace and browser-persistence assertions above and below.
  await page.evaluate(async () => {
    await window.__hpTest.setServerConfig(cfg => {
      cfg.settings.external_screens = { version: 1, next_id: 2, screens: [{ id: 1,
        space: 'f1', rotation: 90, cycle: 0, idle: 0, summary: 'local', hidden_devices: 'local',
        icon_scale: null, font_scale: null, controls: true }] }; return cfg;
    });
    const c = document.getElementById('rotation-kiosk'); c.panelHost = true;
    c.routeKiosk = { enabled: true, position: null, profile: 1 };
    c.setConfig({ type: 'custom:houseplan-card' });
  });
  await page.waitForFunction(() => document.getElementById('rotation-kiosk').renderRoot.querySelector('.stage')?.dataset.hpPlanRotation === '90');
  await page.evaluate(() => { document.getElementById('rotation-kiosk').routeKiosk = {
    enabled: true, position: null, profile: 1, overrides: { rotation: 270 } }; });
  await page.waitForFunction(() => document.getElementById('rotation-kiosk').renderRoot.querySelector('.stage')?.dataset.hpPlanRotation === '270');
  check('explicit URL rotation overrides the profile without changing the ordinary browser choice',
    await page.evaluate(() => window.__card._rotation === 90));
  // #1119/#1113: a real profile route and bounded namespace event retire a
  // queued ordinary turn without adopting it into profile or browser storage.
  const profileMotion = await launchColdView({ width: 1280, height: 920 }, 1, [], {},
    undefined, undefined, '/demo.html?panel-cold=1&external-screens=1', false);
  try {
    const p = profileMotion.page, c = p.locator('houseplan-card').first();
    await p.emulateMedia({ reducedMotion: 'no-preference' });
    await p.evaluate(async () => {
      history.replaceState(null, '', '/houseplan');
      const panel = document.createElement('houseplan-panel');
      panel.panel = { component_name: 'houseplan-panel' }; panel.hass = window.__mkHass();
      panel.narrow = false; panel.route = { prefix: '/houseplan', path: '' };
      const host = document.getElementById('host');
      host.style.cssText = 'width:100%;height:100vh;max-width:none;margin:0;padding:0';
      host.replaceChildren(panel); window.__1119Panel = panel;
      await import('/assets/houseplan-panel.js'); await customElements.whenDefined('houseplan-panel');
    });
    await p.waitForFunction(() => {
      const card = window.__1119Panel.shadowRoot?.querySelector('houseplan-card');
      if (!card?._loadOk || card._booting || card._bootSoft) return false;
      window.__card = card; return true;
    });
    await assertFreshDemoBundle(p, fileURLToPath(new URL('../', import.meta.url)));
    const seedRevision = await p.evaluate(async () => {
      const card = window.__card, reply = await card.hass.callWS({ type: 'houseplan/config/get' });
      reply.config.settings ||= {};
      reply.config.settings.external_screens = { version: 1, next_id: 2, screens: [{ id: 1,
        space: null, rotation: 90, cycle: 0, idle: 0, summary: 'local', hidden_devices: 'local',
        icon_scale: null, font_scale: null, controls: true }] };
      return window.__pushServerConfig(reply.config);
    });
    await p.waitForFunction(rev => window.__card._cfgRev === rev, seedRevision);
    await p.waitForFunction(() => window.__externalScreenSubscriptionCounts().own === 1);
    await p.evaluate(() => {
      window.__1119ProfileCalls = [];
      const panel = window.__1119Panel, call = panel.hass.callWS;
      panel.hass = { ...panel.hass, callWS: async message => {
        window.__1119ProfileCalls.push(message.type); return call(message);
      } };
    });
    const rotate = c.locator('[data-hp="rotate-right"]');
    await rotate.click();
    await p.waitForFunction(() => window.__card.renderRoot.querySelector('.zoomwrap').style.transform.startsWith('rotate('));
    await rotate.click();
    const entered = await p.evaluate(() => {
      const card = window.__card, root = card.renderRoot;
      const active = root.querySelector('.zoomwrap').style.transform;
      const preference = localStorage.getItem('houseplan_card_rotation_v1');
      const cache = JSON.stringify(card._floorCacheBuilds), element = root.querySelector('ha-card');
      window.__1119ProfileMotion = { preference, cache, element };
      history.replaceState(null, '', '/houseplan?hpprofile=1');
      window.__1119Panel.route = { prefix: '/houseplan', path: '' };
      const cfg = structuredClone(card._serverCfg);
      cfg.settings.external_screens.screens[0].rotation = 270;
      const rev = window.__pushServerConfig(cfg);
      return { active, rev };
    });
    check('profile event starts while the native queued turn is actually active', entered.active.startsWith('rotate('));
    await p.waitForFunction(rev => {
      const card = window.__card, root = card.renderRoot;
      return card._cfgRev === rev && root.querySelector('.stage').dataset.hpPlanRotation === '270'
        && root.querySelector('.zoomwrap').style.transform === '' && !root.querySelector('.stage').inert;
    }, entered.rev);
    await p.waitForTimeout(330);
    const live = await p.evaluate(() => {
      const card = window.__card, root = card.renderRoot, before = window.__1119ProfileMotion;
      return { rotation: root.querySelector('.stage').dataset.hpPlanRotation,
        transform: root.querySelector('.zoomwrap').style.transform,
        inert: root.querySelector('.stage').inert, preference: localStorage.getItem('houseplan_card_rotation_v1') === before.preference,
        cache: JSON.stringify(card._floorCacheBuilds) === before.cache, element: root.querySelector('ha-card') === before.element,
        gets: window.__1119ProfileCalls.filter(type => type === 'houseplan/config/get').length,
        writes: window.__1119ProfileCalls.filter(type => /houseplan\/.*(?:set|update|patch|save|copy|delete|move)$/.test(type)).length };
    });
    check('live profile rotation retires queued motion and keeps its real stage input',
      live.rotation === '270' && live.transform === '' && !live.inert);
    check('profile event preserves ordinary preference, physical cache and card', live.preference && live.cache && live.element);
    check('bounded live rotation has no config GET or writer', live.gets === 0 && live.writes === 0);
    // Fit on the real profile after a user zoom. The profile camera reports
    // 100% against the measured reference, so its internal scalar can differ.
    await p.waitForFunction(() => window.__card._screenAtReference && window.__card._continuity.state === 'steady');
    const profileStage = c.locator('.stage:not([inert])');
    const stageBox = await profileStage.boundingBox();
    const background = { x: stageBox.width / 2, y: 12 };
    await profileStage.hover({ position: background });
    await p.mouse.wheel(0, -120);
    await p.waitForFunction(() => window.__card._zoomBadge.percent > 100 && !window.__card._cameraTransition.active);
    await profileStage.dblclick({ position: background });
    await p.waitForFunction(() => window.__card._zoomBadge.percent === 100
      && !window.__card._screenFitRequest && !window.__card._cameraTransition.active);
    check('profile quarter-turn paints and fit-all settles at the rotated base',
      await profileStage.getAttribute('data-hp-plan-rotation') === '270');

    const overrideRevision = await p.evaluate(() => {
      const card = window.__card;
      history.replaceState(null, '', '/houseplan?hpprofile=1&hprotate=180');
      window.__1119Panel.route = { prefix: '/houseplan', path: '' };
      const cfg = structuredClone(card._serverCfg); cfg.settings.external_screens.screens[0].rotation = 0;
      return window.__pushServerConfig(cfg);
    });
    await p.waitForFunction(rev => window.__card._cfgRev === rev
      && window.__card.renderRoot.querySelector('.stage').dataset.hpPlanRotation === '180', overrideRevision);
    await p.evaluate(() => {
      history.replaceState(null, '', '/houseplan');
      window.__1119Panel.route = { prefix: '/houseplan', path: '' };
    });
    await p.waitForFunction(() => !window.__card._kiosk
      && window.__card.renderRoot.querySelector('.stage').dataset.hpPlanRotation === '90');
    const returned = await p.evaluate(() => ({
      preference: localStorage.getItem('houseplan_card_rotation_v1') === window.__1119ProfileMotion.preference,
      gets: window.__1119ProfileCalls.filter(type => type === 'houseplan/config/get').length,
      rotation: window.__card.renderRoot.querySelector('.stage').dataset.hpPlanRotation,
    }));
    check('URL override survives live profile edits and leaving kiosk restores only the accepted native turn',
      returned.preference && returned.rotation === '90' && returned.gets === 0);
    writeFileSync(`${evidence}/profile-motion-1119.json`, JSON.stringify({ entered, live, returned }, null, 2));
  } finally { await profileMotion.browser.close(); }
  await page.reload();
  await page.waitForFunction(() => window.__card?._booting === false);
  await installHpTestOnPage(page); await wait();
  check('a real page reload restores the browser choice', (await snapshot()).rotation === 90);
  const fresh = await launchColdView({ width: 900, height: 800 });
  try { check('a separate browser starts with its own orientation', await fresh.page.locator('houseplan-card .stage').getAttribute('data-hp-plan-rotation') === '0'); }
  finally { await fresh.browser.close(); }
  const denied = await launchPanelCold({ width: 900, height: 800 });
  try {
    await denied.page.evaluate(async () => {
      const get = Storage.prototype.getItem, set = Storage.prototype.setItem;
      Storage.prototype.getItem = function(key) { if (key === 'houseplan_card_rotation_v1') throw new Error('denied'); return get.call(this, key); };
      Storage.prototype.setItem = function(key, value) { if (key === 'houseplan_card_rotation_v1') throw new Error('denied'); return set.call(this, key, value); };
      await import('/assets/houseplan-card.js');
      const c = document.createElement('houseplan-card');
      c.panelHost = true;
      c.layout = 'panel';
      c.style.cssText = 'display:block;width:100%;height:calc(100vh - 16px)';
      c.setConfig({ type: 'custom:houseplan-card' });
      document.getElementById('host').append(c); window.__card = c; c.hass = window.__mkHass();
    });
    await denied.page.waitForFunction(() => window.__card?._booting === false);
    await clickHeaderAction(denied.page.locator('houseplan-card').last(),'rotate-right');
    await denied.page.waitForFunction(() => window.__card.renderRoot.querySelector('.stage').dataset.hpPlanRotation === '90');
    check('cold denied browser storage still permits rotation in memory', true);
  } finally { await denied.browser.close(); }
} finally { await browser.close(); finish(); }
