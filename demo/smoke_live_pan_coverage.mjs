import {installScenePaintProbe} from './helpers/scene-paint-probe.mjs';
// #544: `setLayerProjection` must expose scene pixels beyond the old SVG
// viewport while the compositor transform is live. The outer `.stage` still
// clips the card. DOM strings and a screenshot after pointerup cannot prove
// this contract, so the oracle compares held and forced-settled pixels for the
// same camera target and counts scene pixels replaced by stage background.
import { launch, checkAll, finish } from './serve.mjs';

const { page, browser } = await launch(
  { width: 1100, height: 760 }, 1, [], { hasTouch: true },
);

await installScenePaintProbe(page);
const checks = {};
const diagnostics = {};
const frame = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
const settle = async () => {
  await page.evaluate(async () => {
    const card = document.querySelector('houseplan-card');
    await card.updateComplete;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
};
const stage = () => page.locator('houseplan-card').locator('.stage');

const resetCamera = async () => {
  await page.evaluate(async () => {
    const card = document.querySelector('houseplan-card');
    const stage = card.renderRoot.querySelector('.stage');
    const width = 300;
    card._view = {
      x: 350,
      y: 350,
      w: width,
      h: width * stage.clientHeight / stage.clientWidth,
    };
    card._zoom = 3;
    card.requestUpdate();
    await card.updateComplete;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
};

const liveState = () => page.evaluate(() => {
  const card = document.querySelector('houseplan-card');
  const root = card.renderRoot;
  const scenes = [...root.querySelectorAll('[data-hp-live-scene],[data-hp-live-viewbox]')]
    .filter(node => !node.matches('[data-hp-live-viewbox]') || !node.closest('[data-hp-live-scene],[data-hp-live-layer]'));
  const bounded = node => node.getAttribute('data-hp-live-overflow') === 'clip'
    ? !node.style.overflow && !node.style.clipPath
    : node.style.overflow === 'visible' && /^inset\(/.test(node.style.clipPath);
  const centre = (node) => {
    const rect = node?.getBoundingClientRect();
    return rect ? [rect.left + rect.width / 2, rect.top + rect.height / 2] : null;
  };
  const stage = root.querySelector('.stage');
  return {
    view: structuredClone(card._view),
    transformed: scenes.filter((node) => node.style.transform).length,
    sceneCount: scenes.length,
    // The actual reserve depends on visible content and the surface budget.
    allSceneOverflowOpen: scenes.length > 0 && scenes.every(bounded),
    allScenePromoted: scenes.length > 0 && scenes.every((node) => node.style.transform
      && node.style.transformOrigin && node.style.willChange === 'transform'
      && bounded(node)),
    allTemporaryStylesCleared: scenes.every((node) => {
      if (node.matches('.iso-scene-surface')) {
        const transform = getComputedStyle(node).transform;
        return transform === 'none' || new DOMMatrix(transform).isIdentity;
      }
      return !node.style.overflow && !node.style.clipPath && !node.style.transform
        && !node.style.transformOrigin && !node.style.willChange;
    }),
    marker: centre(root.querySelector('[data-hp="device"]')),
    room: centre(root.querySelector('[data-hp="room"]')),
    floorHint: getComputedStyle(root.querySelector('.plan-svg')).willChange,
    sharedFloorCamera: !!stage.querySelector('[data-hp-live-scene-exposed] [data-hp-mode-layer="rooms"].plan-svg'),
    effects: {
      dayCycle: [...root.querySelectorAll('.hp-day-cycle-env .hp-day-cycle-bg.active')].some(el=>window.__hpSceneOpacity(el)>0),
      glowBases: [...root.querySelectorAll('.glow-base-layer .glow-base')].filter(el=>window.__hpSceneOpacity(el)>0).length,
      glowPools: [...root.querySelectorAll('.glowlayer circle, .glow-pool')].filter(el=>window.__hpSceneOpacity(el)>0).length,
      roomFills: root.querySelectorAll('.room.filled').length,
      hatchedWalls: root.querySelectorAll('.wallbody:not(.solid)[fill^="url("]').length,
      customBackground: !!stage && getComputedStyle(stage).backgroundColor === 'rgb(18, 52, 86)',
    },
  };
});

const backgroundRgb = async () => page.evaluate(() => {
  const stage = document.querySelector('houseplan-card').renderRoot.querySelector('.stage');
  return (getComputedStyle(stage).backgroundColor.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
});

const compareCoverage = async (actual, reference, edge, background) => page.evaluate(async (input) => {
  const decode = async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    return {
      width: image.width,
      height: image.height,
      data: context.getImageData(0, 0, image.width, image.height).data,
    };
  };
  const [left, right] = await Promise.all([decode(input.actual), decode(input.reference)]);
  if (left.width !== right.width || left.height !== right.height) {
    return { sameSize: false, missing: Number.POSITIVE_INFINITY, referenceScenePixels: 0 };
  }
  const nearBackground = (data, index) => input.background.every(
    (channel, offset) => Math.abs(data[index + offset] - channel) <= 5,
  );
  const inBand = (x, y) => {
    if (input.edge === 'left') return x < left.width * 0.14;
    if (input.edge === 'right') return x >= left.width * 0.86;
    if (input.edge === 'top') return y < left.height * 0.14;
    if (input.edge === 'bottom') return y >= left.height * 0.86;
    return true;
  };
  let missing = 0;
  let referenceScenePixels = 0;
  let filled = 0, whitePaper = 0;
  for (let y = 0; y < left.height; y += 1) {
    for (let x = 0; x < left.width; x += 1) {
      if (!inBand(x, y)) continue;
      const index = (y * left.width + x) * 4;
      const referenceIsScene = !nearBackground(right.data, index);
      if (!referenceIsScene) continue;
      referenceScenePixels += 1;
      if (nearBackground(left.data, index)) missing += 1;
      // The room paper is opaque white. Losing just the red fill used to
      // pass the background-only check even when a whole strip was blank.
      if (right.data[index] > 170 && right.data[index + 1] < 65 && right.data[index + 2] < 65) {
        filled++;
        if (left.data[index] > 245 && left.data[index + 1] > 245 && left.data[index + 2] > 245) whitePaper++;
      }
    }
  }
  return { sameSize: true, missing, referenceScenePixels, filled, whitePaper };
}, {
  actual: actual.toString('base64'),
  reference: reference.toString('base64'),
  edge,
  background,
});

const pointerCentre = async () => {
  const rect = await stage().boundingBox();
  if (!rect) throw new Error('stage has no bounding box');
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
};

const preparePointerCapture = () => page.evaluate(() => {
  const stage = document.querySelector('houseplan-card').renderRoot.querySelector('.stage');
  stage.setPointerCapture = () => {};
  stage.releasePointerCapture = () => {};
});

const dispatchTouch = (type, id, x, y, buttons = type === 'pointerup' ? 0 : 1) => page.evaluate(
  ({ type, id, x, y, buttons }) => {
    const stage = document.querySelector('houseplan-card').renderRoot.querySelector('.stage');
    stage.dispatchEvent(new PointerEvent(type, {
      bubbles: true,
      composed: true,
      cancelable: true,
      pointerId: id,
      isPrimary: id % 2 === 1,
      pointerType: 'touch',
      button: type === 'pointerdown' ? 0 : -1,
      buttons,
      clientX: x,
      clientY: y,
    }));
  },
  { type, id, x, y, buttons },
);

const configureEffectMatrix = ({ dayCycle, glow }) => page.evaluate(async (variant) => {
  const card = document.querySelector('houseplan-card');
  const config = structuredClone(card._serverCfg);
  const space = config.spaces.find((item) => item.id === card._space) || config.spaces[0];
  config.settings = {
    ...(config.settings || {}),
    bg_color: '#123456',
    bg_mode: variant.dayCycle ? 'daynight' : 'static',
  };
  space.settings = {
    ...(space.settings || {}),
    bg_color: '#123456',
    bg_mode: variant.dayCycle ? 'daynight' : 'static',
    fill_mode: 'custom',
    custom_fill: { c: '#d02020', a: 1 },
    glow_enabled: variant.glow,
    show_borders: true,
  };
  card._serverCfg = config;
  card._cfgEpoch++;
  card.requestUpdate();
  await card.updateComplete;
  await new Promise((done) => setTimeout(done, 250));
}, { dayCycle, glow });

const runPan = async ({ name, kind, dx, dy, edge, effects = null }) => {
  await resetCamera();
  await preparePointerCapture();
  const origin = await pointerCentre();
  if (kind === 'mouse') {
    await page.mouse.move(origin.x, origin.y);
    await page.mouse.down();
    await page.mouse.move(origin.x + dx * 0.18, origin.y + dy * 0.18);
    await frame();
    await page.mouse.move(origin.x + dx, origin.y + dy);
  } else {
    await dispatchTouch('pointerdown', 701, origin.x, origin.y);
    await dispatchTouch('pointermove', 701, origin.x + dx * 0.18, origin.y + dy * 0.18);
    await frame();
    await dispatchTouch('pointermove', 701, origin.x + dx, origin.y + dy);
  }
  await frame();
  const immediateState = await liveState();
  const immediate = await stage().screenshot({ animations: 'disabled' });
  await page.waitForTimeout(160);
  const heldState = await liveState();
  const held = await stage().screenshot({ animations: 'disabled' });
  if (kind === 'mouse') await page.mouse.up();
  else await dispatchTouch('pointerup', 701, origin.x + dx, origin.y + dy, 0);
  await settle();
  const settledState = await liveState();
  const reference = await stage().screenshot({ animations: 'disabled' });
  const background = await backgroundRgb();
  const immediateCoverage = await compareCoverage(immediate, reference, edge, background);
  const heldCoverage = await compareCoverage(held, reference, edge, background);
  diagnostics[name] = {
    immediateCoverage,
    heldCoverage,
    transformed: immediateState.transformed,
    heldTransformed: heldState.transformed,
    sceneCount: immediateState.sceneCount,
    overflowImmediate: immediateState.allSceneOverflowOpen,
    overflowHeld: heldState.allSceneOverflowOpen,
    promotedImmediate: immediateState.allScenePromoted,
    promotedHeld: heldState.allScenePromoted,
    targetStableWhileHeld: JSON.stringify(immediateState.view) === JSON.stringify(heldState.view),
    temporaryStylesCleared: settledState.allTemporaryStylesCleared,
    effectsImmediate: immediateState.effects,
    effectsHeld: heldState.effects,
  };
  checks[`${name}ImmediateCoverage`] = immediateCoverage.sameSize
    && immediateCoverage.referenceScenePixels > 500 && immediateCoverage.missing === 0;
  checks[`${name}HeldCoverage`] = heldCoverage.sameSize
    && heldCoverage.referenceScenePixels > 500 && heldCoverage.missing === 0;
  checks[`${name}UsesTemporaryOverflow`] = immediateState.allScenePromoted
    && heldState.allScenePromoted
    && settledState.allTemporaryStylesCleared;
  checks[`${name}TargetStableWhileHeld`] = diagnostics[name].targetStableWhileHeld;
  if (effects?.dayCycle) {
    checks[`${name}PaperAndFillShareCamera`] = [immediateState, heldState].every(
      state => state.sharedFloorCamera && state.floorHint === 'auto',
    ) && settledState.floorHint === 'opacity';
    if (!effects.glow) checks[`${name}NoWhitePaperAtEdge`] = [immediateCoverage, heldCoverage]
      .every(sample => sample.filled > 500 && sample.whitePaper === 0);
  }
  if (effects) {
    const expected = (sample) => sample.roomFills > 0 && sample.hatchedWalls > 0
      && sample.customBackground
      && sample.dayCycle === effects.dayCycle
      && (effects.glow
        ? sample.glowPools > 0
        : sample.glowPools === 0);
    checks[`${name}EffectsVisible`] = expected(immediateState.effects)
      && expected(heldState.effects);
  }
};

const runTouchZoomOut = async ({ name }) => {
  await resetCamera();
  await preparePointerCapture();
  const origin = await pointerCentre();
  const beforeZoom = await page.evaluate(() => document.querySelector('houseplan-card')._zoom);
  await dispatchTouch('pointerdown', 711, origin.x - 80, origin.y);
  await dispatchTouch('pointerdown', 712, origin.x + 80, origin.y);
  await dispatchTouch('pointermove', 711, origin.x - 76, origin.y);
  await dispatchTouch('pointermove', 712, origin.x + 76, origin.y);
  await frame();
  await dispatchTouch('pointermove', 711, origin.x - 68, origin.y);
  await dispatchTouch('pointermove', 712, origin.x + 68, origin.y);
  await frame();
  const immediateState = await liveState();
  const immediate = await stage().screenshot({ animations: 'disabled' });
  await page.waitForTimeout(160);
  const heldState = await liveState();
  const held = await stage().screenshot({ animations: 'disabled' });
  await dispatchTouch('pointerup', 711, origin.x - 68, origin.y, 0);
  await dispatchTouch('pointerup', 712, origin.x + 68, origin.y, 0);
  await settle();
  const settledState = await liveState();
  const reference = await stage().screenshot({ animations: 'disabled' });
  const background = await backgroundRgb();
  const immediateCoverage = await compareCoverage(immediate, reference, 'all', background);
  const heldCoverage = await compareCoverage(held, reference, 'all', background);
  const afterZoom = await page.evaluate(() => document.querySelector('houseplan-card')._zoom);
  diagnostics[name] = {
    beforeZoom,
    afterZoom,
    immediateCoverage,
    heldCoverage,
    transformed: immediateState.transformed,
    heldTransformed: heldState.transformed,
    overflowImmediate: immediateState.allSceneOverflowOpen,
    overflowHeld: heldState.allSceneOverflowOpen,
    promotedImmediate: immediateState.allScenePromoted,
    promotedHeld: heldState.allScenePromoted,
    targetStableWhileHeld: JSON.stringify(immediateState.view) === JSON.stringify(heldState.view),
    temporaryStylesCleared: settledState.allTemporaryStylesCleared,
  };
  checks[`${name}ActuallyZoomsOut`] = afterZoom < beforeZoom;
  checks[`${name}ImmediateCoverage`] = immediateCoverage.sameSize
    && immediateCoverage.referenceScenePixels > 5000 && immediateCoverage.missing === 0;
  checks[`${name}HeldCoverage`] = heldCoverage.sameSize
    && heldCoverage.referenceScenePixels > 5000 && heldCoverage.missing === 0;
  checks[`${name}UsesTemporaryOverflow`] = immediateState.allScenePromoted
    && heldState.allScenePromoted
    && settledState.allTemporaryStylesCleared;
  checks[`${name}TargetStableWhileHeld`] = diagnostics[name].targetStableWhileHeld;
};

// #579: observe the actual style attribute through several budget refreshes.
// Starting the observer after the first promoted frame excludes the legitimate
// initial style construction; from that point until pointerup every oldValue
// must already describe the same promoted compositor lifecycle.
const runStablePromotion = async () => {
  await resetCamera();
  await preparePointerCapture();
  const origin = await pointerCentre();
  await dispatchTouch('pointerdown', 721, origin.x - 80, origin.y);
  // A reactive frame between contacts has no retained pinch basis yet. The
  // runtime still owns an active contact and must keep the scene promoted.
  const firstContactActive = await page.evaluate(async () => {
    const card = window.__card;
    card.requestUpdate();
    await card.updateComplete;
    return card._pointers.size === 1 && !card._pinchStart;
  });
  const firstContactFrame = await liveState();
  checks.firstContactLitCommitKeepsScenePromoted = firstContactActive && firstContactFrame.allScenePromoted;
  await dispatchTouch('pointerdown', 722, origin.x + 80, origin.y);
  await dispatchTouch('pointermove', 721, origin.x - 90, origin.y);
  await dispatchTouch('pointermove', 722, origin.x + 90, origin.y);
  await frame();
  const initial = await liveState();
  await page.evaluate(() => {
    const card = document.querySelector('houseplan-card');
    const scenes = [...card.renderRoot.querySelectorAll('[data-hp-live-scene="floor"],[data-hp-live-viewbox]')].filter(node=>node.getAttribute('data-hp-live-viewbox')!=='floor'||!node.closest('[data-hp-live-scene="floor"]'));
    const anchors=[...card.renderRoot.querySelectorAll('[data-hp-live-viewbox]')].filter(node=>node.getAttribute('data-hp-live-viewbox')!=='floor'||node.matches('[data-hp="stage"]'));
    const records = [];
    const observer = new MutationObserver((batch) => records.push(...batch));
    for (const scene of new Set([...scenes,...anchors])) observer.observe(scene, {
      attributes: true, attributeFilter: ['style','viewBox'], attributeOldValue: true,
    });
    window.__hp579Promotion = { observer, records };
  });

  // Force the exact second ownership boundary from the bug: Home Assistant or
  // another reactive input may deliver a complete Lit frame while both touch
  // contacts are still held. Waiting for incidental fixture activity made the
  // mutation witness timing-dependent on slower Linux runners.
  await page.evaluate(async () => {
    const card = document.querySelector('houseplan-card');
    card.requestUpdate();
    await card.updateComplete;
  });
  await frame();

  for (const distance of [112, 72, 118]) {
    await page.waitForTimeout(110);
    await dispatchTouch('pointermove', 721, origin.x - distance, origin.y);
    await dispatchTouch('pointermove', 722, origin.x + distance, origin.y);
    await frame();
  }
  const active = await page.evaluate(async () => {
    await Promise.resolve();
    const card = document.querySelector('houseplan-card');
    const scenes = [...card.renderRoot.querySelectorAll('[data-hp-live-scene="floor"],[data-hp-live-viewbox]')].filter(node=>node.getAttribute('data-hp-live-viewbox')!=='floor'||!node.closest('[data-hp-live-scene="floor"]'));
    const anchors=[...card.renderRoot.querySelectorAll('[data-hp-live-viewbox]')].filter(node=>node.getAttribute('data-hp-live-viewbox')!=='floor'||node.matches('[data-hp="stage"]'));
    const state = window.__hp579Promotion;
    const records = [...state.records, ...state.observer.takeRecords()];
    state.observer.disconnect();
    delete window.__hp579Promotion;
    const styleRecords = records.filter((record) => record.attributeName === 'style' && scenes.includes(record.target));
    const promoted = (text) => typeof text === 'string'
      && text.includes('overflow: visible') && text.includes('transform-origin:')
      && text.includes('will-change: transform') && text.includes('transform:');
    return {
      sceneCount: scenes.length,
      viewBoxAnchorCount:anchors.length,
      styleMutations: styleRecords.length,
      viewBoxMutations: records.filter((record) => record.attributeName === 'viewBox').length,
      demotedOldValues: styleRecords.filter((record) => !promoted(record.oldValue)).length,
      allPromoted: scenes.every((scene) => promoted(scene.getAttribute('style'))),
    };
  });
  await dispatchTouch('pointerup', 721, origin.x - 118, origin.y, 0);
  await dispatchTouch('pointerup', 722, origin.x + 118, origin.y, 0);
  await settle();
  const terminal = await liveState();
  diagnostics.stablePromotion = { initial, active, terminal };
  checks.stablePromotionStartsOnce = initial.allScenePromoted;
  checks.stablePromotionSurvivesRefresh = active.sceneCount > 0 && active.allPromoted
    && active.demotedOldValues === 0;
  // The movement stays within the anchor's twofold scale and coverage. The
  // induced full Lit frame can write once, and elapsed time alone cannot.
  checks.stablePromotionKeepsViewBoxBudget = active.viewBoxAnchorCount > 0
    && active.styleMutations > 0 && active.viewBoxMutations <= active.viewBoxAnchorCount;
  checks.stablePromotionCleansAtTerminal = terminal.allTemporaryStylesCleared;
};

await page.evaluate(async () => {
  const card = window.__card;
  const config = structuredClone(card._serverCfg);
  const space = config.spaces.find((item) => item.id === card._space) || config.spaces[0];
  const poly = [[0, 0], [1, 0], [1, 1], [0, 1]];
  space.rooms = [{
    id: 'coverage-room',
    name: 'Coverage room',
    poly,
    fill_mode: 'custom',
    fill_color: '#d02020',
    fill_opacity: 1,
  }];
  space.walls = poly.map((a, index) => ({
    key: `coverage-wall-${index}`,
    a,
    b: poly[(index + 1) % poly.length],
    cm: 15,
  }));
  config.settings = {
    ...(config.settings || {}), bg_color: '#123456', bg_mode: 'static',
  };
  space.settings = {
    ...(space.settings || {}),
    bg_color: '#123456',
    bg_mode: 'static',
    fill_mode: 'custom',
    custom_fill: { c: '#d02020', a: 1 },
    glow_enabled: false,
    show_borders: true,
  };
  card._serverCfg = config;
  card._space = space.id;
  card.requestUpdate();
  await card.updateComplete;
});
await settle();

await runPan({ name: 'flatMouseRightEdge', kind: 'mouse', dx: -65, dy: 0, edge: 'right' });
await runPan({ name: 'flatMouseLeftEdge', kind: 'mouse', dx: 65, dy: 0, edge: 'left' });
await runPan({ name: 'flatMouseBottomEdge', kind: 'mouse', dx: 0, dy: -48, edge: 'bottom' });
await runPan({ name: 'flatMouseTopEdge', kind: 'mouse', dx: 0, dy: 48, edge: 'top' });
await runPan({ name: 'flatTouchRightEdge', kind: 'touch', dx: -65, dy: 0, edge: 'right' });
await runTouchZoomOut({ name: 'flatTouchZoomOut' });
await runStablePromotion();

// #579 AC4: every combination keeps the same expensive scene effects alive
// in both the immediate and held compositor frames. The custom fill, wall
// hatch and user background stay on in all four rows of the matrix.
for (const dayCycle of [false, true]) {
  for (const glow of [false, true]) {
    await configureEffectMatrix({ dayCycle, glow });
    await runPan({
      name: `effectsDay${Number(dayCycle)}Glow${Number(glow)}`,
      kind: 'touch', dx: -65, dy: 0, edge: 'right', effects: { dayCycle, glow },
    });
  }
}

await page.evaluate(async () => {
  history.replaceState(null, '', '#space=f1');
  const card = document.querySelector('houseplan-card');
  await card.updateComplete;
  await window.__hpEnsureHarnessIsoRuntime(card);
  await window.__hpHarnessProjection(card, 'iso');
  await card.updateComplete;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
});
// Loading the runtime is not the same as committing the async floor and
// copying the current WebGL frame. Start the gesture on actual 3D, not on
// whichever transitional view was visible after two animation frames.
await page.waitForFunction(() => {
  const card = document.querySelector('houseplan-card');
  return card._effectiveProjection() === 'iso'
    && card.renderRoot.querySelector('.stage[data-hp-iso-stage="4"] canvas[data-hp-plan-3d-ready]')
    && card._continuityPaintReady();
}, null, { timeout: 12000 });
checks.isoEnabled = true;
const liveFallbackId = 'pan-dom-marker';
await page.evaluate(async id => {
  const icon = 'mdi:hp-pan-dom-witness';
  const prototype = customElements.get('ha-icon').prototype;
  const render = prototype._r;
  prototype._r = function () {
    render.call(this);
    if (this.getAttribute('icon') === icon) this.shadowRoot?.querySelector('path')?.remove();
  };
  const spaceId = window.__card._space;
  await window.__hpTest.setServerConfig(config => {
    config.markers.push({ id, binding: 'virtual', space: spaceId, icon, display: 'icon', height_cm: 0 });
    return config;
  });
  await window.__hpTest.setLayout(layout => ({ ...layout, [id]: { s: spaceId, x: .48, y: .45 } }));
  await window.__hpTest.settled();
}, liveFallbackId);
const waitForNativePaint = motion => page.waitForFunction(expectedMotion => {
  const host = window.__card._plan3dHost;
  const painted = host?.viewport.painted;
  return painted?.complete && painted === host.frame && !host.navigationFrame && !host.returning
    && Boolean(painted.motion) === expectedMotion
    && host.canvas.closest('.stage').hasAttribute('data-hp-3d-overlay-motion') === expectedMotion;
}, motion, { timeout: 15000 });
const resetNativeCamera = async () => {
  await page.evaluate(() => window.__card._plan3dHost.resetFree());
  await resetCamera();
  await waitForNativePaint(false);
  await page.evaluate(() => {
    window.__nativePanCanvas = window.__card._plan3dHost.canvas;
  });
};

const enterFreeCamera = async ({ x, y }) => {
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -40);
  await page.waitForFunction(() => window.__card._plan3dHost.freeCamera);
  await waitForNativePaint(false);
};

const nativeState = () => page.evaluate(() => {
  const host = window.__card._plan3dHost, canvas = host.canvas, stage = canvas.closest('.stage');
  const box = canvas.getBoundingClientRect(), stageBox = stage.getBoundingClientRect();
  const camera = host.viewport.painted.camera;
  const points = {};
  for (const marker of stage.querySelectorAll('.dev[data-hp-world],.roomlabel[data-hp-world]')) {
    const [x, z, y] = marker.dataset.hpWorld.split(',').map(Number);
    const point = camera.position.clone().set(x, y, z).project(camera);
    const sx = (point.x + 1) * box.width / 2, sy = (1 - point.y) * box.height / 2;
    const px = parseFloat(marker.style.getPropertyValue('--hp-free-x')) * box.width / 100;
    const py = parseFloat(marker.style.getPropertyValue('--hp-free-y')) * box.height / 100;
    points[marker.getAttribute('data-hp') + ':' + marker.dataset.id] = {
      x: px, y: py, error: Math.hypot(sx - px, sy - py),
      visible: point.z >= -1 && point.z <= 1 && sx >= 0 && sx <= box.width && sy >= 0 && sy <= box.height,
      domInk: marker.classList.contains('dev') && !marker.hasAttribute('data-hp-3d-native')
        && !marker.hasAttribute('data-hp-free-hidden')
        && getComputedStyle(marker.querySelector('.device-core')).opacity !== '0',
    };
  }
  return { eye: camera.position.toArray(), facing: camera.getWorldDirection(camera.position.clone()).toArray(),
    orientation: camera.quaternion.toArray(), points, free: host.freeCamera,
    fullCanvas: canvas === window.__nativePanCanvas && canvas.hasAttribute('data-hp-plan-3d-ready')
      && Math.abs(box.width - stageBox.width) <= 1 && Math.abs(box.height - stageBox.height) <= 1,
  };
});

const samePose = (left, right) => left.eye.every((value, i) => Math.abs(value - right.eye[i]) < 1e-5)
  && left.orientation.every((value, i) => Math.abs(value - right.orientation[i]) < 1e-5);

const runNativeMotion = async (name, pinch) => {
  await resetNativeCamera();
  await preparePointerCapture();
  const origin = await pointerCentre();
  if (!pinch) await enterFreeCamera(origin);
  const before = await nativeState();
  if (pinch) {
    await dispatchTouch('pointerdown', 711, origin.x - 80, origin.y);
    await dispatchTouch('pointerdown', 712, origin.x + 80, origin.y);
    for (const radius of [76, 68]) {
      await dispatchTouch('pointermove', 711, origin.x - radius, origin.y);
      await dispatchTouch('pointermove', 712, origin.x + radius, origin.y);
      await frame();
    }
  } else {
    await page.mouse.move(origin.x, origin.y);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(origin.x - 12, origin.y);
    await frame();
    await page.mouse.move(origin.x - 65, origin.y);
  }
  await waitForNativePaint(true);
  const immediate = await stage().screenshot({ animations: 'disabled' });
  const first = await nativeState();
  await page.waitForTimeout(160);
  const held = await stage().screenshot({ animations: 'disabled' });
  const heldState = await nativeState();
  if (pinch) {
    await dispatchTouch('pointerup', 711, origin.x - 68, origin.y, 0);
    await dispatchTouch('pointerup', 712, origin.x + 68, origin.y, 0);
  } else {
    await page.mouse.up({ button: 'right' });
  }
  await waitForNativePaint(false);
  const after = await nativeState();
  const reference = await stage().screenshot({ animations: 'disabled' });
  const background = await backgroundRgb(), edge = pinch ? 'all' : 'right';
  const immediateCoverage = await compareCoverage(immediate, reference, edge, background);
  const heldCoverage = await compareCoverage(held, reference, edge, background);
  const minScene = pinch ? 5000 : 500;
  const move = after.eye.map((part, index) => part - before.eye[index]);
  const alongView = move.reduce((sum, part, index) => sum + part * before.facing[index], 0);
  // Only ink still painted by the DOM must track the camera during the gesture.
  // GPU-native marker and room hit targets are moved on the full frame.
  const markerWitnesses = [first, heldState].map(state => state.points['device:' + liveFallbackId]);
  const markerErrors = markerWitnesses.map(point => point?.error);
  diagnostics[name] = { immediateCoverage, heldCoverage, alongView, markerErrors, markerWitnesses, move };
  checks[name + 'ImmediateCoverage'] = immediateCoverage.sameSize
    && immediateCoverage.referenceScenePixels > minScene && immediateCoverage.missing === 0;
  checks[name + 'HeldCoverage'] = heldCoverage.sameSize
    && heldCoverage.referenceScenePixels > minScene && heldCoverage.missing === 0;
  checks[name + 'KeepsTheFullViewport'] = first.fullCanvas && heldState.fullCanvas && after.fullCanvas;
  checks[name + 'HoldsThePhysicalPose'] = first.free && samePose(first, heldState) && samePose(heldState, after);
  checks[name + 'MarkerParity'] = markerWitnesses.every(point => point?.visible && point.domInk && point.error <= 1);
  checks[name + 'MovesTheCamera'] = pinch ? alongView < -1 : Math.hypot(...move) > 1 && Math.abs(alongView) < .01;
};

await runNativeMotion('isoMouseRightEdge', false);
await runNativeMotion('isoTouchZoomOut', true);

await page.evaluate(async () => {
  const spaceId = window.__card._space;
  await window.__hpTest.setServerConfig(config => {
    const space = config.spaces.find(item => item.id === spaceId);
    space.settings = { ...space.settings, show_names: true };
    config.markers.push({ id: 'pan-roundtrip-marker', binding: 'virtual',
      space: spaceId, name: 'Pan roundtrip marker', icon: 'mdi:lightbulb', height_cm: 0 });
    return config;
  });
  await window.__hpTest.setLayout(layout => ({
    ...layout, 'pan-roundtrip-marker': { s: spaceId, x: .5, y: .5 },
  }));
  await window.__hpTest.settled();
});
await resetNativeCamera();
const panRect = await stage().boundingBox();
const panX = Math.floor(panRect.x + panRect.width / 2);
const panY = Math.floor(panRect.y + panRect.height * .4);
await enterFreeCamera({ x: panX, y: panY });
const beforeRoundtrip = await nativeState();
await page.mouse.move(panX, panY);
await page.mouse.down({ button: 'right' });
const panSamples = [];
for (const step of [-.12, -.47, -.05, 0]) {
  await page.mouse.move(panX + Math.round(panRect.width * step), panY);
  await frame();
  panSamples.push(await nativeState());
}
await page.waitForTimeout(160);
await page.mouse.up({ button: 'right' });
await waitForNativePaint(false);
const afterRoundtrip = await nativeState();
const visiblePoints = Object.entries(beforeRoundtrip.points).filter(([, point]) => point.visible);
const settledErrors = visiblePoints.map(([id, point]) => {
  const after = afterRoundtrip.points[id];
  return { id, distance: after?.visible ? Math.hypot(point.x - after.x, point.y - after.y) : null };
});
diagnostics.isoPanRoundtrip = {
  before: beforeRoundtrip.eye, eyes: panSamples.map(sample => sample.eye), after: afterRoundtrip.eye, settledErrors,
};
checks.isoPanRoundtripExercisesANewPose = panSamples[1].free && !samePose(beforeRoundtrip, panSamples[1]);
checks.isoPanRoundtripSceneRestored = samePose(afterRoundtrip, beforeRoundtrip) && afterRoundtrip.fullCanvas;
checks.isoPanRoundtripOverlaysRestored = settledErrors.some(({ id }) => id.startsWith('device:'))
  && settledErrors.some(({ id }) => id.startsWith('room-label:'))
  && settledErrors.every(({ distance }) => distance !== null && distance <= .5);

await page.evaluate(async () => {
  const card = document.querySelector('houseplan-card');
  await window.__hpHarnessProjection(card, 'flat');
  card.setConfig({ type: 'custom:houseplan-card', kiosk: true });
  await card.updateComplete;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
});
checks.kioskEnabled = await page.evaluate(() => document.querySelector('houseplan-card')._kiosk === true);
await runPan({ name: 'kioskTouchRightEdge', kind: 'touch', dx: -65, dy: 0, edge: 'right' });

checkAll(checks);
await finish(browser, { checks, diagnostics });
