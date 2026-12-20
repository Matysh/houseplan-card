import assert from 'node:assert/strict';
import { launch, finish } from './serve.mjs';

const { page, browser } = await launch({ width: 1100, height: 900 }, 1, [], {
  hasTouch: true, reducedMotion: 'reduce',
});

const lock = id => page.locator(`houseplan-card .oplock[data-opening-id="${id}"]`);
const center = async id => {
  const box = await lock(id).boundingBox();
  assert.ok(box, id);
  return [box.x + box.width / 2, box.y + box.height / 2];
};
const setState = (id, state, darkMode) => page.evaluate(({ id, state, darkMode }) => {
  const c = window.__card, hass = c.hass;
  c.hass = { ...hass, themes: { ...hass.themes, darkMode },
    states: { ...hass.states, [id]: { ...hass.states[id], state } } };
}, { id, state, darkMode });
const nativeMarker = (id, color, theme) => page.waitForFunction(({ id, color, theme }) => {
  const c = window.__card, button = c.renderRoot.querySelector(`.oplock[data-opening-id="${id}"]`);
  const marker = c._plan3dHost?.markers.find(item => item.id === '\0lock:' + id);
  return button?.hasAttribute('data-hp-3d-native') && button.classList.contains('theme-' + theme)
    && marker?.faces[0]?.color === color && !!marker.faces[0].glyph;
}, { id, color, theme });
const open = async (id, input) => {
  const x = await center(id);
  if (input === 'touch') await page.touchscreen.tap(...x);
  else if (input === 'keyboard') await lock(id).press('Enter');
  else await page.mouse.click(...x);
  await page.waitForFunction(id => window.__card._openingInfo?.id === id, id);
  assert.equal(await page.evaluate(() => window.__hp1748LockCalls.length), 0);
  await page.locator('houseplan-card hp-dialog[data-kind="opening"] [slot="footer"] [data-hp="dialog-cancel"]').click();
  await page.waitForFunction(() => !window.__card._openingInfo);
};

try {
  await page.evaluate(async () => {
    const c = window.__card;
    window.__hp1748LockCalls = [];
    c.hass = { ...c.hass, themes: { darkMode: false },
      callService: (...call) => window.__hp1748LockCalls.push(call), states: { ...c.hass.states,
        'lock.nearby_demo': { entity_id: 'lock.nearby_demo', state: 'unlocked', attributes: { friendly_name: 'Inner door' } },
      } };
    await window.__hpTest.setServerConfig(config => {
      const space = config.spaces.find(item => item.id === 'f1');
      // These fractions were authored on a 12 m fixture saved with cell_cm=5.
      const xy = value => value * 5;
      space.settings = { ...space.settings, show_borders: true, wall_section_height_cm: 105 };
      space.partitions = [{ id: 'lock-panel', a: [0.18, 0.26].map(xy), b: [0.85, 0.26].map(xy), cm: 26 }];
      space.openings = [
        { id: 'lock-a', type: 'door', x: xy(0.36), y: xy(0.26), angle: 0, length: xy(0.075), lock: 'lock.front_door',
          host: { kind: 'partition', id: 'lock-panel', t: (0.36 - 0.18) / 0.67 } },
        { id: 'lock-b', type: 'door', x: xy(0.46), y: xy(0.26), angle: 0, length: xy(0.075), lock: 'lock.nearby_demo',
          host: { kind: 'partition', id: 'lock-panel', t: (0.46 - 0.18) / 0.67 } },
      ];
      return config;
    });
    await window.__hpTest.setVolumetricView(true);
    c._fitAll();
  });
  await page.waitForFunction(() => !window.__card._cameraTransition.target && !window.__card._screenFitRequest);
  await nativeMarker('lock-a', 'rgb(102, 209, 122)', 'light');
  await nativeMarker('lock-b', 'rgb(240, 65, 12)', 'light');
  const native = await page.evaluate(() => {
    const c = window.__card, host = c._plan3dHost;
    const locks = host.markers.filter(item => item.id.startsWith('\0lock:'));
    return locks.map(item => ({
      height: item.height, section: c._plan3dPresentation.sectionHeight,
      thickness: item.thickness, diameter: item.diameter, edge: item.faces[0].edge,
      outlined: host.outlineMembers.has(item.id),
      silhouette: getComputedStyle(c.renderRoot.querySelector(
        `.oplock[data-opening-id="${item.id.slice(6)}"] .oplock-shell`)).opacity,
    }));
  });
  assert.equal(native.length, 2);
  for (const marker of native) {
    assert.equal(marker.height, marker.section);
    assert.equal(marker.thickness, Math.min(marker.height, marker.diameter * .24));
    assert.equal(marker.edge, '#808080');
    assert.equal(marker.outlined, true);
    assert.equal(marker.silhouette, '0', 'the WebGL body owns the visible pixels');
  }

  for (const id of ['lock-a', 'lock-b']) {
    const position = await center(id);
    assert.equal(await page.evaluate(([x, y]) => window.__card._plan3dHost.pickPaintedDevice(x, y), position), '\0lock:' + id);
    const owner = await lock(id).evaluate((target, [clientX, clientY]) => {
      const card = window.__card;
      return card._planGestureOwner({ clientX, clientY, composedPath: () => [target, card._stageEl] });
    }, position);
    assert.deepEqual(owner, { kind: 'interactive' }, 'a painted door lock owns the gesture instead of the room');
  }
  await open('lock-a', 'mouse');
  await open('lock-b', 'touch');
  await open('lock-a', 'keyboard');
  await setState('lock.front_door', 'unlocked', true);
  await nativeMarker('lock-a', 'rgb(240, 65, 12)', 'dark');
  await setState('lock.front_door', 'unknown', true);
  await page.waitForFunction(() => {
    const c = window.__card, node = c.renderRoot.querySelector('.oplock.unknown[data-hp-3d-native] ha-icon');
    return node?.getAttribute('icon') === 'mdi:lock-question';
  });

  for (const limit of ['ZOOM_MIN', 'ZOOM_MAX']) {
    await page.evaluate(async limit => {
      const c = window.__card, stage = c._stageEl.getBoundingClientRect();
      const badge = c.renderRoot.querySelector('.oplock[data-opening-id="lock-b"]').getBoundingClientRect();
      c._zoomAt(badge.left + badge.width / 2 - stage.left, badge.top + badge.height / 2 - stage.top, c.constructor[limit]);
      await window.__hpTest.settled();
    }, limit);
    await page.waitForFunction(limit => {
      const c = window.__card, host = c._plan3dHost;
      const button = c.renderRoot.querySelector('.oplock[data-opening-id="lock-b"]');
      const box = button?.getBoundingClientRect();
      return !!box && c._zoom === c.constructor[limit]
        && host.pickPaintedDevice(box.left + box.width / 2, box.top + box.height / 2) === '\0lock:lock-b';
    }, limit, { timeout: 5000 }).catch(async error => {
      const current = await page.evaluate(limit => ({ zoom: window.__card._zoom, expected: window.__card.constructor[limit],
        lock: window.__card.renderRoot.querySelector('.oplock[data-opening-id="lock-b"]')?.getBoundingClientRect().toJSON(),
      }), limit);
      throw new Error(`${limit}: ${JSON.stringify(current)}`, { cause: error });
    });
  }
  await page.evaluate(async () => {
    window.__card._fitAll();
    await window.__hpTest.settled();
  });

  const box = await page.locator('houseplan-card canvas[data-hp-plan-3d]').boundingBox();
  const x = box.x + box.width * .15, y = box.y + box.height * .76;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x + 95, y - 25, { steps: 3 }); await page.mouse.up();
  await page.waitForFunction(() => window.__card._plan3dHost?.freeCamera
    && !window.__card.renderRoot.querySelector('[data-hp-3d-overlay-motion]'));
  const rotated = await center('lock-b');
  assert.equal(await page.evaluate(([x, y]) => window.__card._plan3dHost.pickPaintedDevice(x, y), rotated), '\0lock:lock-b');
  await open('lock-b', 'mouse');

  await page.evaluate(() => window.__hpTest.switchSpace('garden'));
  await page.waitForFunction(() => window.__card._space === 'garden'
    && !window.__card.renderRoot.querySelector('.oplock[data-opening-id="lock-a"]'));
  await page.evaluate(() => window.__hpTest.switchSpace('f1'));
  await nativeMarker('lock-b', 'rgb(240, 65, 12)', 'dark');
  await page.evaluate(() => window.__hpTest.setMode('plan'));
  await page.waitForFunction(() => window.__card._mode === 'plan' && !window.__card._modeTransitionBusy
    && !window.__card.renderRoot.querySelector('.oplock[data-hp-3d-native]'));
  await page.evaluate(() => window.__hpTest.setMode('view'));
  await nativeMarker('lock-b', 'rgb(240, 65, 12)', 'dark');
  await page.evaluate(() => window.__hpTest.setVolumetricView(false));
  await page.waitForFunction(() => !!window.__card.renderRoot.querySelector('.oplock:not([data-hp-world])')
    && !window.__card.renderRoot.querySelector('canvas[data-hp-plan-3d]'));
  await page.evaluate(() => window.__card._fitAll());
  await page.waitForFunction(() => !window.__card._cameraTransition.target && !window.__card._screenFitRequest);
  await open('lock-a', 'mouse');
  await finish(browser, { nativeOpeningLockRendersAndRetainsSafeInput: true });
} finally {
  await browser.close();
}
