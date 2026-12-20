// #649 п.1 (docs/ISOMETRIC.md, Stage 6): device markers are raised tiles in the
// 2.5D View — no ring, rounded body, solid edge below, 1.12 × Flat, the whole
// marker lifted, a floor-shadow layer under the markers, a frame that
// hugs tile and edge with the icon-package
// colours and priority, forced colours without edge and shadow. Flat keeps its
// circles; editors stay Flat.
//
// #813 AC5: keyboard focus lifts an ordinary marker over the ordinary marker
// it overlaps in the 2.5D View, as it does in Flat. The 2.5D marker layer
// (z-index 2, a (0,4,0) selector) used to beat the (0,2,0) focus layer, so the
// focused tile stayed under its neighbour. Real Shift+Tab focus; the computed
// layer and a differential raster probe must agree, in both themes, with
// hover and Flat as controls; focusing acts on nothing.
import { launch, check, checkAll, finish } from './serve.mjs';

const { page, browser } = await launch({ width: 1000, height: 850 },1,[],{},undefined,undefined,
  '/demo.html?large-coordinate-fixture');
const WHITE = 'd_lamp';
const TINTED = 'd_light1'; // state on → #F0A00C

// Two markers one above the other: the upper shadow falls where the lower tile is.
await page.evaluate(() => window.__hpTest.setLayout((layout) => {
  layout.d_lamp = { s: 'f1', x: 1.1, y: 0.875 };
  return layout;
}));

const read = (ids) => page.evaluate(([white, tinted]) => {
  const c = window.__card;
  const root = c.renderRoot;
  const px = (v) => Number.parseFloat(v) || 0;
  const marker = (id) => root.querySelector(`.devlayer .dev:not(.iso-tile-shadow)[data-id="${id}"]`);
  const twin = (id) => root.querySelector(`.iso-tile-shadows .iso-tile-shadow[data-shadow-of="${id}"]`);
  const shadow = (id) => {
    const ellipse = twin(id)?.querySelector('ellipse');
    const matrix = ellipse?.getScreenCTM();
    if (!ellipse || !matrix) return null;
    const p = new DOMPoint(ellipse.cx.baseVal.value, ellipse.cy.baseVal.value).matrixTransform(matrix);
    const stops = [...root.querySelectorAll('#hp-iso-marker-penumbra stop')]
      .map(stop => [Number(stop.getAttribute('offset')), Number(stop.getAttribute('stop-opacity'))]);
    return {
      y: p.y, rx: ellipse.rx.baseVal.value, ry: ellipse.ry.baseVal.value,
      gradient: ellipse.getAttribute('fill'), stops,
    };
  };
  const tile = (id) => {
    const dev = marker(id);
    const core = dev?.querySelector('.device-core');
    if (!core) return null;
    const cs = getComputedStyle(core);
    const edge = cs.boxShadow.match(/^(rgba?\([^)]*\)) 0px ([\d.]+)px 0px/);
    const frame = dev.querySelector('.device-shell-frame');
    const rect = core.getBoundingClientRect();
    const floorShadow = shadow(id);
    return {
      w: rect.width, h: rect.height, top: rect.top,
      radius: px(cs.borderTopLeftRadius), bg: cs.backgroundColor,
      edgeColor: edge?.[1] ?? null, edgeDepth: edge ? +edge[2] : 0,
      ring: frame ? getComputedStyle(frame).borderTopColor : null,
      lift: floorShadow ? floorShadow.y - (rect.top + rect.height / 2) : null,
      floorLight: dev.classList.contains('iso-floor-light'),
      shadow: floorShadow,
      frameColor: getComputedStyle(core, '::after').borderTopColor,
      hit: (() => { const b = getComputedStyle(dev, '::before'); return [px(b.width), px(b.height)]; })(),
    };
  };
  const shadows = root.querySelector('.iso-tile-shadows');
  return {
    iso: root.querySelector('.stage')?.classList.contains('projection-iso') ?? false,
    white: tile(white), tinted: tile(tinted),
    layer: !!shadows,
    layerDisplay: shadows ? getComputedStyle(shadows).display : 'none',
    twinsInLayerOnly: [...root.querySelectorAll('.iso-tile-shadow')].every((s) => s.parentElement === shadows),
    twinsInert: [...root.querySelectorAll('.iso-tile-shadow')].every((s) => getComputedStyle(s).pointerEvents === 'none'
      && s.getAttribute('aria-hidden') === 'true' && !s.hasAttribute('tabindex')),
    twinsGeometryOnly: [...root.querySelectorAll('.iso-tile-shadows .iso-tile-shadow')]
      .every(s => s.namespaceURI === 'http://www.w3.org/2000/svg'
        && s.childElementCount > 0 && [...s.children].every(child => child.localName === 'ellipse')),
    badgeGap: (() => {
      const dev = marker('d_temp');
      const core = dev?.querySelector('.device-core')?.getBoundingClientRect();
      const badge = dev?.querySelector('.value-badge')?.getBoundingClientRect();
      if (!core || !badge) return null;
      return badge.left >= core.right ? badge.left - core.right
        : badge.top >= core.bottom ? badge.top - core.bottom : core.left - badge.right;
    })(),
    badgeEdge: (() => {
      const b = marker('d_temp')?.querySelector('.value-badge');
      return b ? getComputedStyle(b).boxShadow.match(/0px ([\d.]+)px 0px/)?.[1] ?? null : null;
    })(),
    markerCount: root.querySelectorAll('.devlayer .dev:not(.iso-tile-shadow)').length,
    twinCount: root.querySelectorAll('.iso-tile-shadows [data-shadow-kind="device"]').length,
  };
}, ids);
const setTheme = (dark) => page.evaluate(async (isDark) => {
  const c = window.__card;
  c.hass = { ...c.hass, themes: { ...(c.hass.themes || {}), darkMode: isDark } };
  await window.__hpTest.settled();
  await new Promise((done) => setTimeout(done, 450)); // colour transitions settle
}, dark);
// Floor colour = the space's custom room fill over the paper (ТЗ «Светлый пол»).
const setFloor = (color) => page.evaluate((c) => window.__hpTest.setServerConfig((cfg) => {
  const space = cfg.spaces.find((item) => item.id === 'f1');
  space.settings = { ...(space.settings || {}), fill_mode: 'custom', custom_fill: { c, a: 1 } };
  return cfg;
}), color);
const near = (a, b, tol) => Number.isFinite(a) && Math.abs(a - b) <= tol;

await setTheme(false);
await setFloor('#737777');
const flat = await read([WHITE, TINTED]);
const flatCircle = !flat.iso && !!flat.white && flat.white.radius >= flat.white.w / 2 - 0.5
  && !/rgba\(0, 0, 0, 0\)/.test(flat.white.ring) && !flat.layer;

await page.evaluate(async () => { await window.__hpTest.setVolumetricView(true); });
await page.waitForTimeout(250);

// ---- AC2/AC3: tile geometry, light theme · dark floor ----------------------
const iso = await read([WHITE, TINTED]);
const D = iso.white?.w ?? NaN;
const res = { flatStaysCircleWithRing: flatCircle };
const native = await page.evaluate(() => !!window.__card.renderRoot.querySelector('canvas[data-hp-plan-3d-ready]'));
res.isoOn = iso.iso;
if (native) {
  Object.assign(res, await page.evaluate(([white, tinted]) => {
    const card=window.__card, host=card._plan3dHost, layer=host.world.markers.markers;
    const shell = id=>layer.get(id+':0')?.body;
    const props = id=>{
      const body=shell(id), material=body?.material, pos=body?.geometry.getAttribute('position');
      if (!pos?.count) return null;
      let bottom=Infinity, top=-Infinity;
      for(let i=0;i<pos.count;i++){bottom=Math.min(bottom,pos.getY(i));top=Math.max(top,pos.getY(i));}
      const marker=host.markers.find(marker=>marker.id===id);
      return { up:body.position.y===host.presentation.sectionHeight, thickness:top-bottom,
        diameter:marker.diameter, depth:material.every(m=>m.depthWrite&&m.depthTest),
        cap:material[0].map?.image.width, color:marker.faces[0].color };
    };
    const a=props(white), b=props(tinted), contacts=host.world.contacts.children;
    const shadow=contacts[0]?.material.map?.image;
    const alpha=shadow?.getContext('2d').getImageData(0,0,shadow.width,shadow.height).data;
    return {
      nativeRaisedRoundedSolid: !!a&&!!b&&[a,b].every(row=>row.up&&row.depth&&row.cap>0
        &&Math.abs(row.thickness/row.diameter-.24)<.001),
      configuredTintInTheNativePaint: b?.color==='rgb(240, 160, 12)',
      onePassivePaintedShadow: contacts.length===1&&contacts[0].userData.plan3dPick.occludes===false
        &&!!alpha?.some((value,offset)=>offset%4===3&&value>15),
      noDuplicateTilePaint: [white,tinted].every(id=>{
        const node=card.renderRoot.querySelector(`.dev[data-id="${id}"]`);
        return node?.hasAttribute('data-hp-3d-native')&&Number(getComputedStyle(node.querySelector('.device-core')).opacity)===0;
      }),
    };
  }, [WHITE,TINTED]));
  const previous = await page.evaluate(async id=>{
    let previous;
    await window.__hpTest.setServerConfig(cfg=>{
      const i=cfg.markers.findIndex(marker=>marker.id===id||marker.binding==='device:'+id);
      previous=i>=0 ? structuredClone(cfg.markers[i]) : null;
      if(previous) cfg.markers[i]={...previous,angle:90};
      else cfg.markers.push({id,binding:'device:'+id,angle:90});
      return cfg;
    });
    return previous;
  }, TINTED);
  await page.waitForFunction(id=>window.__card.renderRoot.querySelector(`.dev[data-id="${id}"]`)
    ?.getAttribute('data-hp-3d-device')==='90', TINTED);
  const nativeHoverPoint = await page.waitForFunction(id => {
    const c = window.__card, host = c._plan3dHost;
    const core = c.renderRoot.querySelector(`.dev[data-id="${id}"] .device-core`);
    const rect = core?.getBoundingClientRect();
    if (!rect || !host.viewport.painted?.complete || host.viewport.painted !== host.frame) return null;
    for (const [u,v] of [[.5,.5],[.55,.4],[.45,.4],[.5,.65]]) {
      const x = rect.x + rect.width * u, y = rect.y + rect.height * v;
      if (host.pickPaintedDevice(x,y) === id) return [x,y];
    }
    return null;
  }, TINTED);
  const nativeFace = (id) => {
    const node = window.__card.renderRoot.querySelector(`.dev[data-id="${id}"]`);
    const face = window.__card._plan3dHost.markers.find(marker=>marker.id===id)?.faces[0];
    return { color: face?.color, angle: face?.glyph?.angle, configured: node.getAttribute('data-hp-3d-device') };
  };
  const before = await page.evaluate(nativeFace, TINTED);
  await page.mouse.move(...await nativeHoverPoint.jsonValue());
  await page.waitForFunction(id=>window.__card._plan3dHost.markers.find(marker=>marker.id===id)
    ?.faces[0].color==='rgb(12, 130, 240)', TINTED, {timeout:2000});
  const hovered = await page.evaluate(nativeFace, TINTED);
  res.nativeHoverIsBlue = hovered.color === 'rgb(12, 130, 240)';
  await page.mouse.move(5, 5);
  await page.waitForFunction(id=>window.__card._plan3dHost.markers.find(marker=>marker.id===id)
    ?.faces[0].color==='rgb(240, 160, 12)', TINTED, {timeout:2000});
  const after = await page.evaluate(nativeFace, TINTED);
  res.nativeLeaveRestoresTint = after.color === 'rgb(240, 160, 12)';
  res.nativeHoverKeepsAuthoredRotation = before.configured === '90' && Number.isFinite(before.angle)
    && near(before.angle, hovered.angle, 1e-10) && near(before.angle, after.angle, 1e-10);
  await page.evaluate(({id,previous})=>window.__hpTest.setServerConfig(cfg=>{
    const i=cfg.markers.findIndex(marker=>marker.id===id||marker.binding==='device:'+id);
    if(i>=0) cfg.markers.splice(i,1,...(previous ? [previous] : []));
    return cfg;
  }), {id:TINTED,previous});
} else {
res.scale112 = near(D / flat.white.w, 1.12, 0.01);
res.noRing = /rgba\(0, 0, 0, 0\)/.test(iso.white.ring) && /rgba\(0, 0, 0, 0\)/.test(iso.tinted.ring);
res.radiusFormula = near(iso.white.radius, Math.min(0.275 * D, 0.3 * iso.white.h), 0.05);
res.edgeDepth = near(iso.white.edgeDepth, 0.1 * D, 0.05) && near(iso.tinted.edgeDepth, 0.1 * D, 0.05);
// brightness(.7) saturate(.85): white → #b3b3b3, #F0A00C → rgb(160, 113, 25).
res.edgeColourWhite = iso.white.edgeColor === 'rgb(179, 179, 179)';
res.edgeColourTinted = iso.tinted.edgeColor === 'rgb(160, 113, 25)';
res.lifted = near(iso.white.lift, 0.075 * D, 0.1);
res.badgeGap = near(iso.badgeGap, 0.075 * D, 0.3);
res.badgeOwnEdge = near(Number(iso.badgeEdge), 0.1 * D, 0.05);
res.hitTarget44 = iso.white.hit[0] >= 44 && iso.white.hit[1] >= 44;

// ---- AC4: one shadow layer, table per theme × floor -------------------------
res.oneShadowLayer = iso.layer && iso.twinsInLayerOnly && iso.twinCount === iso.markerCount;
res.shadowsInert = iso.twinsInert;
res.shadowTwinsAreGeometryOnly = iso.twinsGeometryOnly;
const TABLE = ['light-dark', 'light-light', 'dark-dark', 'dark-light'];
const shadowMatches = shadow => !!shadow && shadow.rx > 0 && shadow.ry > 0
  && shadow.gradient === 'url(#hp-iso-marker-penumbra)'
  && shadow.stops.length >= 3 && shadow.stops[0][0] === 0
  && shadow.stops[0][1] > 0 && shadow.stops.at(-1).every((value, i) => value === (i ? 0 : 1))
  && shadow.stops.every((stop, i, all) => !i || stop[0] > all[i - 1][0] && stop[1] < all[i - 1][1]);
const combos = {};
for (const key of TABLE) {
  const [theme, floor] = key.split('-');
  await setTheme(theme === 'dark');
  await setFloor(floor === 'light' ? '#eee8de' : '#737777');
  const now = await read([WHITE, TINTED]);
  combos[key] = now;
  res[`shadow_${key}`] = now.white.floorLight === (floor === 'light')
    && shadowMatches(now.white.shadow) && shadowMatches(now.tinted.shadow);
}
// Light floor: lighter edge brightness(.82) saturate(.8) → #d1d1d1; dark theme → #4a4a4a.
res.edgeLightFloor = combos['light-light'].white.edgeColor === 'rgb(209, 209, 209)';
res.edgeDarkTheme = combos['dark-dark'].white.edgeColor === 'rgb(74, 74, 74)'
  && combos['dark-light'].white.edgeColor === 'rgb(74, 74, 74)';
res.tintedBodyThemeFree = combos['dark-dark'].tinted.bg === 'rgb(240, 160, 12)';

// No shadow ever lands on a neighbour's tile: the lower tile's inside is the
// same with and without the shadow layer (the upper marker casts onto it).
await setTheme(false);
await setFloor('#737777');
const lowerClip = await page.evaluate((id) => {
  const r = window.__card.renderRoot.querySelector(`.devlayer .dev:not(.iso-tile-shadow)[data-id="${id}"] .device-core`)
    .getBoundingClientRect();
  const inset = r.width * 0.3;
  return { x: r.left + inset, y: r.top + inset, width: r.width - 2 * inset, height: r.height - 2 * inset };
}, TINTED);
const withShadows = await page.screenshot({ clip: lowerClip });
await page.evaluate(() => { window.__card.renderRoot.querySelector('.iso-tile-shadows').style.display = 'none'; });
const withoutShadows = await page.screenshot({ clip: lowerClip });
await page.evaluate(() => { window.__card.renderRoot.querySelector('.iso-tile-shadows').style.display = ''; });
res.shadowNeverOnNeighbourTile = Buffer.compare(withShadows, withoutShadows) === 0;

// ---- AC5: frames — hover, focus, selected, alert; the body is not repainted --
const centre = await page.evaluate((id) => {
  const r = window.__card.renderRoot.querySelector(`.devlayer .dev:not(.iso-tile-shadow)[data-id="${id}"] .device-core`)
    .getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
}, WHITE);
const before = (await read([WHITE, TINTED])).white;
await page.mouse.move(centre[0], centre[1]);
await page.waitForTimeout(80);
const hovered = (await read([WHITE, TINTED])).white;
res.hoverFrameBlue = hovered.frameColor === 'rgb(12, 130, 240)';
res.hoverBodyUnchanged = hovered.bg === before.bg;
res.frameIdleInvisible = /rgba\(0, 0, 0, 0\)/.test(before.frameColor);
await page.mouse.move(5, 5);
const frames = await page.evaluate(async (id) => {
  const dev = window.__card.renderRoot.querySelector(`.devlayer .dev:not(.iso-tile-shadow)[data-id="${id}"]`);
  const core = dev.querySelector('.device-core');
  const colour = () => getComputedStyle(core, '::after').borderTopColor;
  const frame = () => {
    const a = getComputedStyle(core, '::after');
    const r = core.getBoundingClientRect();
    return { w: Number.parseFloat(a.width), h: Number.parseFloat(a.height), coreW: r.width, coreH: r.height,
      radius: Number.parseFloat(a.borderTopLeftRadius), coreRadius: Number.parseFloat(getComputedStyle(core).borderTopLeftRadius) };
  };
  const out = {};
  dev.classList.add('sel');
  out.selected = colour();
  out.geometry = frame();
  dev.focus({ focusVisible: true });
  out.focusVisible = dev.matches(':focus-visible');
  out.focusOverSelected = colour();
  dev.classList.add('alarm');
  out.alarmOverFocus = colour();
  dev.classList.remove('alarm', 'sel');
  out.focusOnly = colour();
  dev.blur();
  // CODE-REVIEW-649-r1 L4: Alert also beats a plain Selected.
  dev.classList.add('sel', 'alarm');
  out.alarmOverSelected = colour();
  dev.classList.remove('sel', 'alarm');
  // L5 (Q1): a virtual marker has no dashed contour in 2.5D either.
  dev.classList.add('virtual');
  const shell = dev.querySelector('.device-shell-frame');
  out.virtualRing = shell ? getComputedStyle(shell).borderTopColor : null;
  dev.classList.remove('virtual');
  return out;
}, WHITE);
// L4: Alert beats a plain Hover.
await page.evaluate((id) => window.__card.renderRoot
  .querySelector(`.devlayer .dev:not(.iso-tile-shadow)[data-id="${id}"]`).classList.add('alarm'), WHITE);
await page.mouse.move(centre[0], centre[1]);
await page.waitForTimeout(80);
const alarmHover = await page.evaluate((id) => {
  const dev = window.__card.renderRoot.querySelector(`.devlayer .dev:not(.iso-tile-shadow)[data-id="${id}"]`);
  const hovered = dev.hasAttribute('data-hp-device-hover');
  const colour = getComputedStyle(dev.querySelector('.device-core'), '::after').borderTopColor;
  dev.classList.remove('alarm');
  return { hovered, colour };
}, WHITE);
await page.mouse.move(5, 5);
res.alarmBeatsHover = alarmHover.hovered && alarmHover.colour === 'rgb(240, 65, 12)';
res.alarmBeatsSelected = frames.alarmOverSelected === 'rgb(240, 65, 12)';
res.virtualNoDashedRing = /rgba\(0, 0, 0, 0\)/.test(frames.virtualRing || '');
res.selectedAmber = frames.selected === 'rgb(240, 160, 12)';
res.focusBeatsSelected = !frames.focusVisible || frames.focusOverSelected === 'rgb(12, 130, 240)';
res.alarmBeatsFocus = frames.alarmOverFocus === 'rgb(240, 65, 12)';
res.focusBlue = !frames.focusVisible || frames.focusOnly === 'rgb(12, 130, 240)';
// Frame: tile bbox + 0.075 D per side (outset 6 + half stroke 2.5 lab units), height + edge.
const g = frames.geometry;
res.frameHugsTileAndEdge = near(g.w - g.coreW, 2 * (6 + 2.5) / 80 * D, 0.1)
  && near(g.h - g.coreH, 2 * (6 + 2.5) / 80 * D + 0.1 * D, 0.1)
  && near(g.radius - g.coreRadius, (6 + 2.5) / 80 * D, 0.1);

// ---- AC6: forced colours — no edge, no shadow; size and frames stay ---------
await page.emulateMedia({ forcedColors: 'active' });
const forced = await read([WHITE, TINTED]);
res.forcedNoShadow = forced.layerDisplay === 'none';
res.forcedNoEdge = forced.white.edgeColor === null;
res.forcedKeepsSize = near(forced.white.w, D, 0.05);
await page.emulateMedia({ forcedColors: 'none' });
}

// Without borders the current 3D viewer intentionally uses Flat; the old
// SVG renderer permitted a wall-free projected view.
await page.evaluate(() => window.__hpTest.setServerConfig((cfg) => {
  const space = cfg.spaces.find((item) => item.id === 'f1');
  space.settings = { ...(space.settings || {}), show_borders: false };
  return cfg;
}));
await page.waitForTimeout(250);
const noBorders = await read([WHITE, TINTED]);
if(native){
  res.noBordersFlatWithoutStaleCanvas=!noBorders.iso&&await page.evaluate(()=>
    !window.__card.renderRoot.querySelector('canvas[data-hp-plan-3d]'));
} else {
res.noBordersKeepsTiles = noBorders.iso && near(noBorders.white.radius, Math.min(0.275 * D, 0.3 * noBorders.white.h), 0.05)
  && near(noBorders.white.edgeDepth, 0.1 * D, 0.05);
res.noBordersKeepsShadows = noBorders.layer && noBorders.twinCount === noBorders.markerCount
  && !!noBorders.white.shadow;
}
await page.evaluate(() => window.__hpTest.setServerConfig((cfg) => {
  const space = cfg.spaces.find((item) => item.id === 'f1');
  space.settings = { ...(space.settings || {}), show_borders: true };
  return cfg;
}));

// ---- editors are Flat; switching off restores Flat --------------------------
await page.evaluate(() => window.__hpTest.setMode('plan'));
await page.waitForFunction(()=>!window.__card._modeTransitionBusy&&!window.__card._modeTransitionPreparing);
const editor = await read([WHITE, TINTED]);
res.editorFlat = !editor.iso && !editor.layer;
await page.evaluate(() => window.__hpTest.setMode('view'));
await page.evaluate(async () => { await window.__hpTest.setVolumetricView(false); });
const back = await read([WHITE, TINTED]);
res.offRestoresFlat = !back.iso && !back.layer && near(back.white.w, flat.white.w, 0.05)
  && back.white.radius >= back.white.w / 2 - 0.5;

// ---- #813 AC5: keyboard focus over an overlapping ordinary neighbour ---------
await page.evaluate(() => {
  const c = window.__card;
  const hass = c.hass;
  window.__hpServiceCalls = 0;
  c.hass = { ...hass, callService: (...args) => {
    window.__hpServiceCalls += 1;
    return hass.callService(...args);
  } };
});
await page.evaluate(async () => { await window.__hpTest.setVolumetricView(true); });
// Two ordinary markers next to each other in tab order; the later one paints
// over the earlier one when both share a layer.
const tabPair = () => page.evaluate(() => [...window.__card.renderRoot
  .querySelectorAll('.devlayer .dev:not(.iso-tile-shadow)[tabindex="0"]')].slice(0, 2).map((dev) => dev.dataset.id));
let pair = await tabPair();
let [under, over] = pair;
const coreBox = (id) => page.evaluate((markerId) => {
  const r = window.__card.renderRoot
    .querySelector(`.devlayer .dev:not(.iso-tile-shadow)[data-id="${markerId}"] .device-core`).getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}, id);
const placePair = (dx) => page.evaluate(([a, b, offset]) => window.__hpTest.setLayout((layout) => {
  layout[a] = { s: 'f1', x: 2.5, y: 3.1 };
  layout[b] = { s: 'f1', x: 2.5 + offset, y: 3.1 };
  return layout;
}), [under, over, dx]);
await placePair(0.1);
{
  const [a, b] = [await coreBox(under), await coreBox(over)];
  // Keep enough shared opaque interior after excluding both rounded edges.
  await placePair(0.1 * (a.width * .38) / Math.max(1, b.left - a.left));
}
const focusable = () => page.evaluate(([a, b]) => {
  const root = window.__card.renderRoot;
  const dev = (id) => root.querySelector(`.devlayer .dev:not(.iso-tile-shadow)[data-id="${id}"]`);
  return {
    focused: root.activeElement?.dataset?.id ?? null,
    focusVisible: dev(a).matches(':focus-visible'),
    z: [getComputedStyle(dev(a)).zIndex, getComputedStyle(dev(b)).zIndex],
    classes: [dev(a).className, dev(b).className],
  };
}, pair);
/** Real keyboard focus on `under`: from `over`, one Shift+Tab back. */
const keyboardFocusUnder = async () => {
  await page.evaluate((id) => window.__card.renderRoot
    .querySelector(`.devlayer .dev:not(.iso-tile-shadow)[data-id="${id}"]`).focus(), over);
  await page.keyboard.press('Shift+Tab');
  await page.waitForTimeout(120);
};
const blurAll = () => page.evaluate(() => window.__card.renderRoot.activeElement?.blur());
/**
 * Pixels of the overlap that belong to both cores, with the neighbour shown
 * and hidden. If the focused (earlier) marker is on top, hiding the neighbour
 * changes nothing there; if it is underneath, the neighbour's body covered it.
 */
const overlapChange = async () => {
  const [a, b] = [await coreBox(under), await coreBox(over)];
  const radius = await page.evaluate((id) => Number.parseFloat(getComputedStyle(window.__card.renderRoot
    .querySelector(`.devlayer .dev:not(.iso-tile-shadow)[data-id="${id}"] .device-core`)).borderTopLeftRadius), under);
  const clip = { x: Math.floor(b.left), y: Math.floor(a.top), width: Math.ceil(a.left + a.width - b.left), height: Math.ceil(a.height) };
  const toggle = (hidden) => page.evaluate(([id, hide]) => {
    const root = window.__card.renderRoot;
    root.querySelector(`.devlayer .dev:not(.iso-tile-shadow)[data-id="${id}"]`).style.visibility = hide ? 'hidden' : '';
    const tip = root.querySelector('[data-hp-live-tip]');
    if (tip) tip.style.visibility = hide === null ? '' : 'hidden';
  }, [over, hidden]);
  await toggle(false);
  const shown = await page.screenshot({ clip, animations: 'disabled' });
  await toggle(true);
  const hidden = await page.screenshot({ clip, animations: 'disabled' });
  await toggle(null);
  return page.evaluate(async ({ shown, hidden, clip, a, b, radius }) => {
    const decode = async (data) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 0);
      return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    };
    const [one, two] = await Promise.all([decode(shown), decode(hidden)]);
    const inside = (box, x, y, inset) => {
      const r = Math.min(radius, box.width / 2, box.height / 2);
      const left = box.left + inset, right = box.left + box.width - inset;
      const top = box.top + inset, bottom = box.top + box.height - inset;
      if (x < left || x > right || y < top || y > bottom) return false;
      const cx = Math.min(Math.max(x, left + r), right - r);
      const cy = Math.min(Math.max(y, top + r), bottom - r);
      return (x - cx) ** 2 + (y - cy) ** 2 <= r ** 2;
    };
    let total = 0, changed = 0;
    for (let y = 0; y < one.height; y++) {
      for (let x = 0; x < one.width; x++) {
        const px = clip.x + x + 0.5, py = clip.y + y + 0.5;
        if (!inside(a, px, py, 4) || !inside(b, px, py, 4)) continue;
        const i = (y * one.width + x) * 4;
        total++;
        if ([0, 1, 2].some((k) => Math.abs(one.data[i + k] - two.data[i + k]) > 12)) changed++;
      }
    }
    return { total, changed, ratio: total ? changed / total : NaN };
  }, { shown: shown.toString('base64'), hidden: hidden.toString('base64'), clip, a, b, radius });
};
const onTop = (probe) => probe.total >= 20 && probe.ratio <= 0.05;
const underneath = (probe) => probe.total >= 20 && probe.ratio >= 0.5;
const focusLayers = {};
for (const theme of ['light', 'dark']) {
  await setTheme(theme === 'dark');
  await blurAll();
  if(native){
    await keyboardFocusUnder();
    const state = await focusable();
    const [a, b] = await Promise.all([coreBox(under), coreBox(over)]);
    const overlap = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
    const overlapHeight = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
    focusLayers[`${theme}-focus`] = { ...state, overlap, overlapHeight };
    res[`nativeKeyboardFocusAndTooltip_${theme}`] = state.focused === under && state.focusVisible
      && await page.evaluate(() => !!window.__card.renderRoot.querySelector('[data-hp-live-tip]'));
    // WebGL owns physical depth. The focused DOM face and its outline still
    // need the promoted layer when the two marker faces overlap.
    res[`nativeKeyboardFaceAboveNeighbour_${theme}`] = overlap > 4 && overlapHeight > 4
      && state.z[0] === '5' && state.z[1] === '2' || JSON.stringify(focusLayers[`${theme}-focus`]);
    await blurAll();
    continue;
  }
  const idle = await overlapChange();
  focusLayers[`${theme}-idle`] = { ...(await focusable()), ...idle };
  // Control: the fixture really overlaps and the earlier marker is underneath.
  res[`isoFocusFixtureOverlaps_${theme}`] = underneath(idle) || JSON.stringify(focusLayers[`${theme}-idle`]);
  await keyboardFocusUnder();
  const state = await focusable();
  const focused = await overlapChange();
  focusLayers[`${theme}-focus`] = { ...state, ...focused };
  res[`isoKeyboardFocusReachesTheMarker_${theme}`] = state.focused === under && state.focusVisible
    || JSON.stringify(state);
  res[`isoFocusedMarkerLayerAboveNeighbour_${theme}`] = state.z[0] === '5' && state.z[1] === '2'
    || JSON.stringify(state.z);
  res[`isoFocusedMarkerPaintsOverNeighbour_${theme}`] = onTop(focused) || JSON.stringify(focused);
  await blurAll();
}
await setTheme(false);
// Control: hover lifts the same marker by its own rule (unchanged).
if(!native){
  const a = await coreBox(under);
  await page.mouse.move(a.left + a.width * 0.2, a.top + a.height / 2);
  await page.waitForTimeout(120);
  const hoveredProbe = await overlapChange();
  focusLayers.hover = { ...(await focusable()), ...hoveredProbe };
  res.isoHoveredMarkerPaintsOverNeighbour = onTop(hoveredProbe) || JSON.stringify(focusLayers.hover);
  await page.mouse.move(5, 5);
}
res.focusActsOnNothing = await page.evaluate(() => window.__hpServiceCalls === 0
  && !window.__card.renderRoot.querySelector('hp-dialog')
  && window.__card.renderRoot.querySelector('ha-card')?.dataset.hpMode === 'view')
  || await page.evaluate(() => JSON.stringify({ calls: window.__hpServiceCalls,
    dialog: !!window.__card.renderRoot.querySelector('hp-dialog'),
    mode: window.__card.renderRoot.querySelector('ha-card')?.dataset.hpMode }));
// Control: Flat keeps its focus layer.
await page.evaluate(async () => { await window.__hpTest.setVolumetricView(false); });
pair = await tabPair();
[under, over] = pair;
await placePair(.012);
if(native){
  const [a,b]=[await coreBox(under),await coreBox(over)];
  await placePair(.012*(a.width*.38)/Math.max(1,b.left-a.left));
}
await blurAll();
res.flatFocusFixtureOverlaps = underneath(await overlapChange());
await keyboardFocusUnder();
const flatFocus = await overlapChange();
focusLayers.flat = { ...(await focusable()), ...flatFocus };
res.flatFocusedMarkerPaintsOverNeighbour = onTop(flatFocus) && focusLayers.flat.z[0] === '5'
  || JSON.stringify(focusLayers.flat);
await blurAll();
console.log('Focus layer probes:', JSON.stringify(focusLayers));

checkAll(res);
await finish(browser, { ...res, D, gap: iso.badgeGap, badgeEdge: iso.badgeEdge });
