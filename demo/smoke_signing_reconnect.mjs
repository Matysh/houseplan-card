import assert from 'node:assert/strict';
import { launch, checkAll, finish } from './serve.mjs';

const { page, browser } = await launch();
const image = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#498"/></svg>';
const png = Buffer.from(await page.evaluate(() => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 16;
  canvas.getContext('2d').fillRect(0, 0, 16, 16);
  return canvas.toDataURL().split(',')[1];
}), 'base64');
const fixture = ['a', 'b', 'c', 'd', 'e'].map((suffix, index) => {
  const asset_id = suffix.repeat(64);
  return {
    asset_id, name: 'Image ' + (index + 1), mime: 'image/png', width: 32, height: 32,
    bytes: 100, url: '/api/houseplan/content/assets/_/' + asset_id + '.png',
  };
});

const requests = [];
const recovery = new Map([
  ['retry401', [401, 200]], ['opaque', ['garbled-image', 200]], ['repeated', [401, 401]],
  ['forbidden', [403]], ['same', [401]], ['unavailable', [503, 200]],
  ['overload', [429, 200]], ['busy', [503, 503, 503]],
]);
const backdropFaults = new Map([
  ['panel-403', [403, 200]], ['panel-503', [503, 503, 503, 200]],
  ['compact-403', [403, 200]], ['compact-503', [503, 503, 503, 200]],
  ['late-refresh', [503, 503, 503, 200]],
]);
for (const [name, statuses] of backdropFaults) recovery.set(name, statuses);
const attachment = '/api/houseplan/content/files/d_temp/witness.pdf';
let session = 1;
let releaseOld;
const old = new Promise(resolve => { releaseOld = resolve; });
let active = 0, peak = 0, invalid = 0;
const counts = new Map();
await page.route('**/api/houseplan/content/**', async route => {
  const url = new URL(route.request().url()), sig = url.searchParams.get('authSig');
  const purpose = url.pathname.split('/').at(-1).split('.')[0];
  requests.push({ path: url.pathname, sig, session });
  if (session === 1) {
    await old;
    await route.abort().catch(() => {});
    return;
  }
  if (!sig?.startsWith('ws' + session + '-')) {
    invalid++;
    await route.fulfill({ status: invalid >= 5 ? 403 : 401 });
    return;
  }
  const index = counts.get(purpose) ?? 0;
  counts.set(purpose, index + 1);
  const code = purpose.startsWith('all401-') ? 401 : recovery.get(purpose)?.[index] ?? 200;
  active++;
  peak = Math.max(peak, active);
  try {
    await new Promise(resolve => setTimeout(resolve, 55));
    await route.fulfill({ status: typeof code === 'number' ? code : 200,
      contentType: purpose === 'raster' ? 'image/png' : 'image/svg+xml',
      headers: { 'cache-control': 'no-store' },
      body: code === 200 ? purpose === 'raster' ? png : image : code === 'garbled-image' ? 'Not an image' : '' });
  } finally { active--; }
});

try {
  await page.evaluate(rows => {
    const card = window.__card, base = card.hass;
    const connection = Object.create(base.connection);
    const events = new EventTarget();
    Object.assign(connection, {
      connected: true,
      addEventListener: events.addEventListener.bind(events),
      removeEventListener: events.removeEventListener.bind(events),
    });
    const seed = structuredClone(card._serverCfg);
    seed.spaces.find(space => space.id === 'f1').decor = rows.map((row, i) => ({
      id: 'restart-image-' + i, kind: 'image', asset_id: row.asset_id,
      x: .2 + i * .12, y: .45, w: .08, h: .08,
    }));
    let epoch = 1, earlySignRefusals = 0, revisions = 0;
    const signatures = new Map();
    window.__signing = {
      signatures,
      get earlySignRefusals() { return earlySignRefusals; },
      backdrop(path) {
        seed.spaces.find(space => space.id === 'f1').plan_url = path;
        revisions++;
      },
      lost() { connection.connected = false; events.dispatchEvent(new Event('disconnected')); },
      ready() { epoch++; connection.connected = true; events.dispatchEvent(new Event('ready')); },
    };
    card.hass = { ...base, connection, callWS: async message => {
      if (message.type === 'houseplan/config/get') {
        const result = await base.callWS(message);
        return { ...result, rev: result.rev + revisions, config: structuredClone(seed), decor_assets_api: 1 };
      }
      if (message.type === 'houseplan/assets/resolve') return { assets: rows };
      if (message.type === 'houseplan/content/sign') {
        if (!connection.connected) throw Error('signed while disconnected');
        if (epoch === 2 && !earlySignRefusals && message.paths.some(path => rows.some(row => row.url === path))) {
          earlySignRefusals++;
          throw Object.assign(new Error('integration is starting'), { code: 'unknown_command' });
        }
        return { urls: Object.fromEntries(message.paths.map(path => {
          const attempts = signatures.get(path) ?? [];
          const next = 'ws' + epoch + '-' + (path.includes('/same.') ? 1 : attempts.length + 1);
          signatures.set(path, [...attempts, next]);
          return [path, path + '?authSig=' + next];
        })) };
      }
      return base.callWS(message);
    } };
  }, fixture);
  await page.waitForFunction(paths => paths.every(path => window.__signing.signatures.has(path)), fixture.map(row => row.url));
  await page.waitForRequest(request => request.url().includes('authSig=ws1-'), { timeout: 5000 }).catch(() => {
    assert.ok(requests.some(entry => entry.sig?.startsWith('ws1-')), 'first signed requests began');
  });
  assert.ok(requests.length <= 2, 'at most two old-generation images entered the network');

  await page.evaluate(() => window.__signing.lost());
  const before = requests.length;
  await page.evaluate(async () => {
    window.__card.requestUpdate();
    await window.__card.updateComplete;
  });
  assert.equal(requests.length, before, 'a disconnected render starts no protected loads');
  session = 2;
  await page.evaluate(() => window.__signing.ready());
  releaseOld();
  await page.waitForFunction(() => {
    const root = window.__card.renderRoot;
    const images = [...root.querySelectorAll('image[data-id^="restart-image-"]')];
    return images.length === 5 && images.every(item => item.getAttribute('href')?.startsWith('data:image/svg+xml;'));
  });
  const renewed = requests.filter(entry => entry.session === 2);
  assert.deepEqual(new Set(renewed.map(entry => entry.path)), new Set(fixture.map(row => row.url)));
  assert.equal(renewed.length, fixture.length, 'one download per image after reconnect');
  assert.equal(invalid, 0, 'no stale authSig reached the replacement server');
  assert.equal(peak, 2, 'post-reconnect downloads respect the shared two-request limit');
  assert.equal(await page.evaluate(() => window.__signing.earlySignRefusals), 1);

  // Use the ordinary card image loader with real browser decoding for each
  // error type. Re-render repeatedly after terminal and successful results.
  for (const [name, responses] of recovery) {
    if (backdropFaults.has(name)) continue;
    const path = '/api/houseplan/content/plans/_/' + name + '.svg';
    const success = responses.at(-1) === 200;
    const prepared = await page.evaluate(path => {
      const card = window.__card;
      card._signer.retryImages(card.planHost);
      return card._signer.prepareImage(card.planHost, path, 6500);
    }, path);
    assert.equal(prepared, success, name);
    const lengths = await page.evaluate(async path => {
      const card = window.__card;
      for (let i = 0; i < 10; i++) card._display(path);
      await new Promise(resolve => setTimeout(resolve, 100));
      return window.__signing.signatures.get(path).length;
    }, path);
    assert.equal(counts.get(name), responses.length, name + ' downloads');
    const signatures = ['forbidden', 'unavailable', 'overload', 'busy'].includes(name) ? 1 : 2;
    assert.equal(lengths, signatures, name + ' signature calls');
  }
  const stageSelector = '.stage, .hp-static-stage';
  const warmPlans = [
    { tag: 'houseplan-card', compact: false, cases: ['panel-403', 'panel-503', 'late-refresh'] },
    { tag: 'houseplan-space-card', compact: true, cases: ['compact-403', 'compact-503'] },
  ];
  for (const plan of warmPlans) {
    if (plan.compact) {
      await page.evaluate(() => {
        const area = document.createElement('div');
        area.style.width = '500px';
        const compact = document.createElement('houseplan-space-card');
        compact.setConfig({ type: 'custom:houseplan-space-card', space: 'f1' });
        compact.hass = window.__card.hass;
        document.body.append(area);
        area.append(compact);
      });
    }
    const host = page.locator(plan.tag).first();
    await page.waitForFunction(tag => document.querySelector(tag)?._continuity?.hasCompleteFrame, plan.tag);
    for (const name of plan.cases) {
      const path = '/api/houseplan/content/plans/_/' + name + '.svg';
      const before = await host.evaluate((card, { selector, compact }) => {
        const stage = card.renderRoot.querySelector(selector);
        const backdrop = compact ? stage.querySelector('svg image') : stage.querySelector('[data-hp="backdrop"]');
        if (!backdrop) throw Error('The active plan needs a painted backdrop for the retry witness');
        return backdrop.getAttribute('href');
      }, { selector: stageSelector, compact: plan.compact });
      await host.evaluate(async (card, { path, compact }) => {
        window.__signing.backdrop(path);
        if (compact) await card._load(true);
        else await card._loadFromServer(true);
      }, { path, compact: plan.compact });
      const retry = host.locator('[data-hp="asset-retry"] button');
      await retry.waitFor({ state: 'visible', timeout: 8500 });
      assert.equal(counts.get(name), backdropFaults.get(name).length - 1);
      const retained = await host.evaluate((card, { before, compact, selector }) => {
        const stage = card.renderRoot.querySelector(selector);
        const backdrop = compact ? stage?.querySelector('svg image') : stage?.querySelector('[data-hp="backdrop"]');
        return { interactive: !!stage && !stage.closest('[inert]'), visible: getComputedStyle(stage).visibility === 'visible',
          uncovered: !card.renderRoot.querySelector('.recoveryoverlay'),
          sameBackdrop: backdrop?.getAttribute('href') === before,
          state: card._continuity.state, frames: card._continuity.hasCompleteFrame };
      }, { before, compact: plan.compact, selector: stageSelector });
      assert.deepEqual(retained, { interactive: true, visible: true, uncovered: true, sameBackdrop: true,
        state: 'steady', frames: true }, name + ' preserves interactive old plan');

      if (name !== 'late-refresh') await retry.click();
      await page.waitForFunction(({ tag, path, compact }) => {
        const card = document.querySelector(tag);
        const raw = compact ? card?._backdropRaw() : card?._spaceModel()?.bg?.href;
        return raw === path && card._continuity.state === 'steady'
          && !card.renderRoot.querySelector('[data-hp="asset-retry"]');
      }, { tag: plan.tag, path, compact: plan.compact }, { timeout: 22000 });
      assert.equal(counts.get(name), backdropFaults.get(name).length);
    }
    if (plan.compact) await host.evaluate(card => card.parentElement.remove());
  }

  await page.evaluate(async path => {
    const card = window.__card;
    card._openMarkerDialog(card._devices.find(device => device.id === 'd_temp'));
    await card.updateComplete;
    card._markerDialog = { ...card._markerDialog, pdfs: [{ name: 'Manual PDF', url: path }] };
    await card.updateComplete;
  }, attachment);
  await page.locator('[data-hp="settings-section"][data-section="details"]').click();
  await page.waitForFunction(path => {
    const anchor = [...window.__card.renderRoot.querySelectorAll('.hpf-chip a')]
      .find(link => link.textContent === 'Manual PDF');
    return anchor?.getAttribute('href')?.startsWith(path + '?authSig=ws2-');
  }, attachment);
  assert.equal(counts.has('witness'), false, 'editor signs a document link without downloading the attachment');
  await page.keyboard.press('Escape');

  const raster = '/api/houseplan/content/plans/_/raster.png';
  const remount = await page.evaluate(async path => {
    const card = window.__card, parent = card.parentElement;
    await card._signer.prepareImage(card.planHost, path);
    const first = card._display(path);
    if (!first.startsWith('blob:')) throw Error('The raster fixture did not load');
    card.remove();
    const released = await fetch(first).then(() => false, () => true);
    parent.append(card);
    const next = card._display(path);
    const image = new Image();
    image.src = next;
    await image.decode();
    return { released, remounted: next.startsWith('blob:') && next !== first && image.naturalWidth === 16 };
  }, raster);
  assert.deepEqual(remount, { released: true, remounted: true });
  assert.equal(counts.get('raster'), 1, 'a remount reuses verified bytes after releasing the old URL');

  session = 3;
  const wave = Array.from({ length: 5 }, (_, i) => '/api/houseplan/content/plans/_/all401-' + i + '.svg');
  const inaccessible = await page.evaluate(async paths => {
    const card = window.__card;
    window.__signing.lost();
    window.__signing.ready();
    await new Promise(resolve => setTimeout(resolve, 30));
    return Promise.all(paths.map(path => card._signer.prepareImage(card.planHost, path, 5000)));
  }, wave);
  assert.deepEqual(inaccessible, [false, false, false, false, false]);
  const refusalWave = requests.filter(entry => wave.includes(entry.path));
  assert.ok(refusalWave.length >= 2 && refusalWave.length <= 3,
    'a burst of failed fresh signatures stops after the initial pair and one renewed probe');

  checkAll({ assetsPaintAfterReconnect: true, downloadLimit: true, neverRequestsOldSignatures: true,
    singleUnauthorizedRecovery: true, singleOpaqueRecovery: true, terminalRefusals: true,
    temporaryRefusalsRecover: true, manualRetryWorks: true, oldPlansStayInteractive: true, delayedAutomaticRecovery: true,
    editorDownloadsOnlyOnClick: true,
    authorizationWaveBounded: true });
} finally {
  releaseOld();
  await finish(browser);
}
