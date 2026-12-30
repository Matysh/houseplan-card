import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { launchColdView, reportPageErrors } from './serve.mjs';
import { projectViewPlanPair } from '../test-build/view-source-coordinates.js';
import { canonicalizeConfigGeometry } from '../test-build/coordinate-canonicalization.js';

const online = 'https://raw.githubusercontent.com/Matysh/houseplan-card/furniture-catalog/v1/';
const directory = process.env.HP_FURNITURE_SHOWROOMS_V1;
const evidence = process.env.HP_FURNITURE_EVIDENCE;
const get = async name => {
  if (directory) return readFile(join(directory, name));
  let result = await fetch(online + name);
  // The host limits requests per address, and CI runners share theirs.
  for (const seconds of [5, 15, 30]) {
    if (result.status !== 429 && result.status < 500) break;
    await new Promise(resolve => setTimeout(resolve, seconds * 1000));
    result = await fetch(online + name);
  }
  if (!result.ok) throw Error('Showroom catalog unavailable: ' + result.status);
  return Buffer.from(await result.arrayBuffer());
};
const hash = data => createHash('sha256').update(data).digest('hex');
const { sha256, version } = JSON.parse(await get('latest-material-finishes.json'));
const bytes = await get('manifests/' + sha256 + '.json');
assert.equal(hash(bytes), sha256);
const manifest = JSON.parse(bytes);
const archivedFloors = await Promise.all(['furniture', 'holiday'].map(async name => {
  const fixture = new URL(name === 'furniture'
    ? '../src/first-plan-example.json'
    : './fixtures/furniture-showrooms/houseplan-space-' + name + '-showroom.json', import.meta.url);
  const document = JSON.parse(await readFile(fixture, 'utf8'));
  return document.payload.config.spaces[0];
}));
// The showcase archives predate the current wire format. Start their edit
// checks from the same physical, lattice-canonical values as persisted plans.
const projected = structuredClone(projectViewPlanPair({ spaces: archivedFloors }, {}).config);
const floors = canonicalizeConfigGeometry(projected).spaces;
assert.deepEqual(floors.map(floor => floor.decor.length), [80, 13]);
assert.ok(Object.values(manifest.items).filter(item => !item.hidden).length >= 92);
for (const floor of floors) for (const shape of floor.decor) assert.ok(manifest.items[shape.symbol], shape.symbol);

const { page, browser } = await launchColdView({ width: 1440, height: 900 }, 1,
  ['--enable-unsafe-swiftshader'], { reducedMotion: 'reduce' });
try {
  await page.addStyleTag({ content: '#host { width: 100%; padding: 0; margin: 0 }' });
  const downloaded = new Map();
  await page.route(/\/showroom-catalog\/[a-f0-9]{64}\.(?:glb|png|webp)$/, async route => {
    const file = new URL(route.request().url()).pathname.split('/').pop();
    const [sha, ext] = file.split('.');
    if (!downloaded.has(file)) downloaded.set(file, get('objects/' + file).then(data => {
      assert.equal(hash(data), sha);
      return data;
    }));
    const body = await downloaded.get(file);
    await route.fulfill({ status: 200, contentType: ext === 'glb' ? 'model/gltf-binary' : 'image/' + ext, body });
  });
  const mount = (floor, view) => page.evaluate(({ floors, manifest, sha256, version, floor, view }) => {
    const base = window.__showroomHass ??= window.__card.hass;
    const card = document.createElement('houseplan-card');
    card.setConfig({ type: 'custom:houseplan-card', default_floor: floor, view });
    localStorage.clear();
    card.hass = { ...base, callWS: async command => {
      if (command.type === 'houseplan/config/get') {
        if (!window.__showroomConfig) {
          const response = await base.callWS(command);
          window.__showroomConfig = { ...response, config: { ...response.config, spaces: floors, markers: [],
            settings: { ...response.config.settings, volumetric_view: true } } };
        }
        return structuredClone(window.__showroomConfig);
      }
      if (command.type === 'houseplan/config/set') {
        const saved = window.__showroomConfig;
        if (command.expected_rev !== saved.rev) throw Error('Showroom config revision conflict');
        saved.config = structuredClone(command.config);
        return { rev: ++saved.rev, config: structuredClone(saved.config) };
      }
      if (command.type === 'houseplan/content/sign') {
        return { urls: Object.fromEntries(command.paths.filter(path => path.includes('/furniture/'))
          .map(path => [path, '/showroom-catalog/' + path.split('/').pop()])) };
      }
      return base.callWS(command);
    }, fetchWithAuth: async path => {
      if (path.startsWith('/api/houseplan/furniture/catalog')) {
        return Response.json({ automatic: true, loading: false, error: null,
          reference: { format: 1, version, sha256 }, manifest });
      }
      if (path.startsWith('/api/houseplan/content/furniture/'))
        return fetch('/showroom-catalog/' + path.split('/').pop());
      return new Response(null, { status: 404 });
    } };
    document.getElementById('host').replaceChildren(card);
    window.__card = card;
  }, { floors, manifest, sha256, version, floor, view });
  if (evidence) await mkdir(evidence, { recursive: true });

  const properties = page.locator('[data-hp="properties-panel"]');
  const select = async (mode, kind, id) => {
    await page.evaluate(mode => window.__card._setMode(mode, false), mode);
    await page.waitForFunction(mode => window.__card._mode === mode && window.__card._editorRuntime, mode);
    await page.evaluate(([kind, id]) => window.__card._editorRuntime.properties.select(kind, id), [kind, id]);
  };
  const savedFloor = () => page.evaluate(() => window.__showroomConfig.config.spaces[0]);
  const exerciseEdits = async floor => {
    const stairId = 'gallery_stairs', sofaId = 'gallery_sofa', spiralId = 'gallery_stair_spiral';
    const stairs = page.locator('[data-furniture-preview="catalog"][data-id="gallery_stairs"]');
    const before = await stairs.getAttribute('href');
    await select('decor', 'furniture', stairId);
    await page.evaluate(() => window.__card._editorRuntime._activateDecorTool('furniture'));
    await page.locator('[data-action="furniture-category-filter"]').click();
    const holiday = page.locator('[data-hp="furniture-category"][data-id="holiday"]');
    assert.match(await holiday.innerText(), /Holiday decor/i);
    await holiday.click();
    assert.equal(await page.locator('[data-hp="furniture-item"]').count(),
      Object.values(manifest.items).filter(item => item.category === 'holiday' && !item.hidden).length);
    await page.locator('[data-action="furniture-palette-close"]').click();
    await select('decor', 'furniture', stairId);
    await properties.locator('[data-property="stair_railing"] select').selectOption('right');
    await properties.locator('[data-action="properties-save"]').click();
    await page.waitForFunction(() => window.__showroomConfig.config.spaces[0].decor
      .some(shape => shape.id === 'gallery_stairs' && shape.railing === 'right'));
    const unreflected = await stairs.getAttribute('href');
    assert.ok(unreflected && unreflected !== before, 'the right handrail has its own top view');
    await properties.locator('[data-property="flip_h"] button').click();
    await properties.locator('[data-action="properties-save"]').click();
    await page.waitForFunction(() => window.__showroomConfig.config.spaces[0].decor
      .some(shape => shape.id === 'gallery_stairs' && shape.flip_h && shape.railing === 'right'));
    assert.equal(await stairs.getAttribute('href'), before, 'reflection swaps the modeled rail side before mirroring');
    const oldStair = floor.decor.find(shape => shape.id === stairId);
    const newStair = (await savedFloor()).decor.find(shape => shape.id === stairId);
    for (const key of ['w', 'h', 'height_cm', 'elevation_cm']) assert.equal(newStair[key], oldStair[key], key);

    await select('decor', 'furniture', sofaId);
    const seat = properties.locator('[data-property="surface_furn.seat"] hp-furniture-surface');
    await seat.locator('button[data-part]').click();
    await seat.locator('button[data-mode="catalog"]').click();
    const sample = seat.locator('button[data-preset]:not([data-preset="original"])').first();
    const preset = await sample.getAttribute('data-preset');
    await sample.click();
    await properties.locator('[data-action="properties-save"]').click();
    await page.waitForFunction(preset => window.__showroomConfig.config.spaces[0].decor
      .some(shape => shape.id === 'gallery_sofa' && shape.material_patterns?.['furn.seat'] === preset), preset);
    await page.waitForFunction(() => window.__card.renderRoot
      .querySelector('[data-furniture-preview="catalog"][data-id="gallery_sofa"]')?.getAttribute('href')?.startsWith('data:image/'));

    await select('plan', 'stair', spiralId);
    await properties.locator('[data-property="stair_railing"] select').selectOption('both');
    await properties.locator('[data-action="properties-save"]').click();
    await page.waitForFunction(() => window.__showroomConfig.config.spaces[0].stairs
      .some(stair => stair.id === 'gallery_stair_spiral' && stair.railing === 'both'));
    assert.equal(await page.locator('[data-id="gallery_stair_spiral"] [data-stair-rail-plan]').count(), 2);
    console.log('Saved and rendered catalog rail, mirrored stair and seat upholstery, and native spiral handrails');
  };

  for (const floor of floors) {
    await mount(floor.id, 'flat');
    await page.waitForFunction(count => {
      const card = window.__card;
      return !card._booting && !card._bootFading && !card._floorPreparation?.pending
        && card.renderRoot.querySelectorAll('image[data-furniture-preview="catalog"]').length === count;
    }, floor.decor.length, { timeout: 35_000 });
    await page.evaluate(async () => {
      const images = window.__card.renderRoot.querySelectorAll('image[data-furniture-preview="catalog"]');
      await Promise.all([...images].map(svg => {
        const image = new Image();
        image.src = svg.getAttribute('href');
        return image.decode();
      }));
    });
    if (evidence) await page.screenshot({ path: join(evidence, floor.id + '-2d.png') });

    await mount(floor.id, 'iso');
    const spirals = floor.stairs.filter(stair => stair.kind === 'spiral');
    await page.waitForFunction(({ count, shadows, ids }) => {
      const card = window.__card, host = card._plan3dHost;
      return !card._booting && !card._bootFading && card._spatial.hasCurrentPaint() && !host?.viewport.blocked
        && host?.viewport.painted?.complete && host?.world?.labModels.group.children.length === count
        && host.world.labModels.shadows.length === shadows
        && ids.every(id => host.presentation.world.stairs.some(stair => stair.id === id && stair.catalog))
        && host.world.furniture.children.length === 0;
    }, {
      count: floor.decor.length + spirals.length,
      shadows: floor.decor.length + spirals.filter(stair => !stair.descending).length,
      ids: spirals.map(stair => stair.id),
    }, { timeout: 50_000 }).catch(async error => {
      console.log(await page.evaluate(() => {
        const card = window.__card, host = card._plan3dHost;
        return { floor: card._space, projection: card._renderProjection, booting: card._booting,
          loaded: host?.world.labModels.group.children.length, fallback: host?.world.furniture.children.length,
          failure: card._plan3dFailure };
      }));
      throw error;
    });
    if (evidence) await page.screenshot({ path: join(evidence, floor.id + '-3d.png') });
    console.log(floor.id + ': ' + floor.decor.length + ' authentic 2D views and GLBs');
    if (floor.stairs.length) {
      await mount(floor.id, 'flat');
      await page.waitForFunction(() => !window.__card._booting && window.__card._furnitureCatalog?.available);
      await exerciseEdits(floor);
      await mount(floor.id, 'iso');
      await page.waitForFunction(() => {
        const card = window.__card, space = card._serverCfg?.spaces[0];
        return card._plan3dHost?.viewport.painted?.complete
          && space?.stairs[0]?.railing === 'both'
          && space?.decor.some(shape => shape.id === 'gallery_stairs' && shape.railing === 'right' && shape.flip_h)
          && space?.decor.some(shape => shape.id === 'gallery_sofa' && shape.material_patterns?.['furn.seat']);
      });
    }
  }
  assert.equal(await reportPageErrors(), false);
} finally {
  await browser.close();
}
