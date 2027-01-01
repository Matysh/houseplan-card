import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { request } from 'node:http';
import { once } from 'node:events';
import { createLabServer } from '../demo/ui-lab/server.mjs';
import { parseOptions, resolveOptions } from '../demo/ui-lab/config.mjs';
import { digest, runtimeManifest, verifyHaRuntime, safeFile } from '../demo/ui-lab/ha-runtime.mjs';
import { prepareHa } from '../demo/ui-lab/prepare-ha.mjs';
import { RECOMMENDATION, prepareFurnitureCatalog } from '../demo/ui-lab/furniture-catalog.mjs';
import { modelGlbFixture } from '../demo/helpers/model-glb-fixture.mjs';
import { createRequire } from 'node:module';
import { mdiPalette } from '@mdi/js';

test('#1919 the default two-floor scene is writable and keeps its physical scale and layout', () => {
  const { fixture, privateDataset } = resolveOptions();
  const { config, layout } = JSON.parse(readFileSync(fixture, 'utf8'));
  assert.equal(privateDataset, false, 'exercise the default launch, not an explicit fixture');
  assert.deepEqual(config.spaces.map(({ id, title, coordinate_version, cell_cm, view_box }) =>
    [id, title, coordinate_version, cell_cm, view_box]), [
    ['lab_ground', 'Ground floor', 1, 1, [0, 0, 5, 5]],
    ['lab_upper', '2nd floor', 1, 1, [0, 0, 1, 1]],
  ]);
  const [ground, upper] = config.spaces;
  const cm = (renderUnits) => Math.round(renderUnits * 240);
  for (const [space, wallId, openingId, wallCm, openingCm] of [
    [ground, 'lab_object_2012', 'lab_object_1962', 135, 80],
    [upper, 'lab_object_2092', 'lab_object_2064', 120, 160],
  ]) {
    const wall = space.wall_segments.find(item => item.id === wallId);
    assert.equal(cm(Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1])), wallCm);
    assert.equal(cm(space.openings.find(item => item.id === openingId).length), openingCm);
  }
  // Independent landmarks for scaled positions, unscaled positions and the
  // upper-floor backdrop; metadata-only edits must fail these numbers.
  const table = ground.decor.find(item => item.id === 'lab_object_1991');
  assert.deepEqual([cm(table.x), cm(table.y), cm(table.w)], [625, 75, 204]);
  assert.deepEqual([cm(layout.lab_marker_002.x), cm(layout.lab_marker_002.y)], [320, 830]);
  assert.equal(layout.lab_marker_002.s, ground.id);
  const image = upper.decor.find(item => item.id === 'lab_object_2113');
  assert.deepEqual([cm(image.x), cm(image.y), cm(image.w)], [31, 652, 100]);
  assert.ok(image.asset_id);
});

test('#1916 editor audit fixture uses writable coordinates without changing physical dimensions', () => {
  const { config, layout } = JSON.parse(readFileSync(new URL('../demo/ui-lab/fixtures/editor-kit.json', import.meta.url), 'utf8'));
  assert.deepEqual(config.spaces.map(({ id, coordinate_version, cell_cm, view_box }) =>
    [id, coordinate_version, cell_cm, view_box]), [
    ['golden-geometry', 1, 1, [0, 0, 5, 5]],
    ['golden-lighting', 1, 1, [0, 0, 5, 5]],
  ]);
  const space = config.spaces[0];
  const window = space.openings.find(item => item.id === 'geo-window');
  assert.equal(window.length * 240, 144, 'window still measures 144 cm');
  assert.ok(space.wall_segments.some(wall => wall.id === window.host.id));
  assert.deepEqual(space.led_strips.find(strip => strip.id === 'kit-led').points, [[3, 1], [4.25, 1], [4.25, 1.5]]);
  assert.equal(layout['kit-device'].x, 3.25);
});

function write(root, name, value) {
  const path = join(root, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof value === 'object' && !Buffer.isBuffer(value) ? JSON.stringify(value) : value);
  return path;
}

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'houseplan-ui-lab-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const repoRoot = join(root, 'repo'), labRoot = join(repoRoot, 'demo/ui-lab'), haCache = join(root, 'ha');
  const snapshot = { config: { spaces: [], markers: [] }, layout: {}, states: {}, devices: {}, entities: {}, areas: {} };
  write(labRoot, 'fixture.json', snapshot);
  write(labRoot, 'default-plan/fixture.json', snapshot);
  write(labRoot, 'default-plan/theme.css', '/* default scene */');
  mkdirSync(join(labRoot, 'default-plan/assets'), { recursive: true });
  write(labRoot, 'index.html', '<!doctype html><title>UI Lab</title>');
  write(labRoot, 'app.mjs', 'export const local = true;');
  write(labRoot, 'session.mjs', 'export const session = true;');
  write(repoRoot, 'package.json', { version: '1.0.0-test' });
  write(repoRoot, 'demo/srv/fixture-state.js', 'export const mock = true;');
  // #1739: a stale ignored map must not be served; sources decide the icons.
  write(repoRoot, 'demo/srv/assets/icons.js', 'globalThis.demoIcons = {};');
  write(repoRoot, 'src/card.ts', 'const icon = "mdi:palette";');
  const product = ['houseplan-card.js', 'houseplan-panel.js', 'houseplan-assets/chunk.js'].map(path => {
    const bytes = Buffer.from(`export const name = ${JSON.stringify(path)};`);
    write(repoRoot, `dist/${path}`, bytes);
    return { path, sha256: digest(bytes) };
  });
  write(repoRoot, 'dist/houseplan-assets.json', { fingerprint: 'a'.repeat(64), files: product });
  const haLock = { version: 'test-pinned', sha256: 'b'.repeat(64), app: 'app.test.js', entry: 'o(7);',
    modules: { theme: '1', dialog: '2', icon: '3', card: '4', contexts: '5' }, translations: { en: 'en-test.json' } };
  const sources = {
    'hass_frontend/frontend_latest/app.test.js': 'function o() {}o(7);',
    'hass_frontend/frontend_latest/123.abc.js': 'export const __webpack_modules__ = {};',
    'hass_frontend/static/fonts/test.woff2': 'font data',
  };
  const files = Object.entries(sources).map(([path, source]) => { write(haCache, path, source); return { path, sha256: digest(source) }; });
  const modules = Object.fromEntries(Object.values(haLock.modules).map(id => [id, { file: '123.abc.js', bytes: 41, dependencies: [] }]));
  const manifest = runtimeManifest({ files, modules }, haLock);
  haLock.manifestSha256 = digest(JSON.stringify(manifest));
  write(haCache, 'manifest.json', manifest);
  return { root, repoRoot, labRoot, haCache, haLock, snapshot };
}

async function serve(t, options) {
  const server = createLabServer({ ...options, port: 0 });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  return server;
}

function http(server, path, { method = 'GET', host = `localhost:${server.address().port}` } = {}) {
  return new Promise((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port: server.address().port, path, method, headers: { Host: host } }, res => {
      const parts = [];
      res.on('data', part => parts.push(part));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, raw: Buffer.concat(parts), body: Buffer.concat(parts).toString() }));
    });
    req.on('error', reject); req.end();
  });
}

test('UI Lab validates portable CLI options and missing inputs', () => {
  assert.deepEqual(parseOptions(['--port=8892', '--ha-cache', 'cache', '--fixture=f.json']), { port: 8892, haCache: 'cache', fixture: 'f.json' });
  assert.deepEqual(parseOptions(['--wheel', 'a.whl'], { prepare: true }), { wheel: 'a.whl' });
  assert.throws(() => parseOptions(['--host=0.0.0.0']), /Unknown/);
  assert.throws(() => parseOptions(['--fixture']), /Missing/);
  assert.throws(() => parseOptions(['--port=2', '--port=3']), /Repeated/);
  assert.throws(() => resolveOptions({ port: NaN }), /port/);
  assert.throws(() => resolveOptions({ port: 65536 }), /port/);
  assert.throws(() => resolveOptions({ fixture: '/missing-ui-lab-fixture.json' }), /existing file/);
});

test('default scene supplies its own assets/theme, explicit fixtures do not inherit them', t => {
  const input = fixture(t);
  const defaults = resolveOptions(input);
  assert.equal(defaults.fixture, join(input.labRoot, 'default-plan/fixture.json'));
  assert.equal(defaults.assets, join(input.labRoot, 'default-plan/assets'));
  assert.equal(defaults.theme, join(input.labRoot, 'default-plan/theme.css'));
  assert.equal(defaults.privateDataset, false);
  assert.equal(parseOptions([]).lamps, undefined);
  assert.equal(parseOptions(['--lamps']).lamps, true);
  const explicit = resolveOptions({ ...input, fixture: join(input.labRoot, 'fixture.json') });
  assert.equal(explicit.privateDataset, true);
  assert.equal(explicit.assets, undefined);
  assert.equal(explicit.theme, undefined);
});

test('UI Lab serves actual bundle and authentic-loader shim without HA bootstrap', async t => {
  const input = fixture(t), server = await serve(t, input);
  const root = await http(server, '/');
  assert.equal(root.status, 200); assert.match(root.body, /UI Lab/);
  const bundle = await http(server, '/assets/houseplan-card.js');
  assert.match(bundle.body, /houseplan-card.js/);
  const icons = await http(server, '/assets/icons.js');
  assert.equal(icons.status, 200);
  assert.match(icons.headers['content-type'], /^text\/javascript/);
  assert.deepEqual(JSON.parse(icons.body.slice('window.__ICONS='.length, -2)), { 'mdi:palette': mdiPalette });
  write(input.repoRoot, 'demo/next.html', '<ha-icon icon="mdi:chip"></ha-icon>');
  assert.match((await http(server, '/assets/icons.js')).body, /"mdi:chip"/, 'a new reference appears without restarting the lab');
  if (process.platform !== 'win32' && process.getuid?.() !== 0) {
    const unreadable = write(input.repoRoot, 'src/unreadable.ts', 'const icon = "mdi:account";');
    chmodSync(unreadable, 0);
    const failed = await http(server, '/assets/icons.js');
    chmodSync(unreadable, 0o644);
    assert.equal(failed.status, 500);
    assert.match(failed.body, /^Demo icon map could not be built/, 'a source failure is not reported as a changed asset');
    assert.doesNotMatch(failed.body, new RegExp(input.repoRoot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  assert.equal((await http(server, '/fixture-state.js')).status, 200);
  assert.equal((await http(server, '/session.mjs')).status, 200);
  assert.deepEqual(JSON.parse((await http(server, '/fixture.json')).body), input.snapshot);
  const app = await http(server, '/frontend_latest/app.test.js');
  assert.equal(app.status, 200); assert.match(app.body, /window\.__hpHaRequire=o/); assert.doesNotMatch(app.body, /o\(7\)/);
  const modules = JSON.parse((await http(server, '/ha-modules.json')).body);
  assert.equal(modules['2'].file, '123.abc.js');
  assert.equal(JSON.parse((await http(server, '/ha-runtime.json')).body).modules.dialog, '2');
  assert.equal((await http(server, '/frontend_latest/core.js')).status, 404);
  assert.match(root.headers['content-security-policy'], /connect-src 'self' blob:;/);
  assert.match(root.headers['content-security-policy'], /worker-src 'self';/);
  assert.match(root.headers['content-security-policy'], /frame-ancestors 'none';/);
  assert.equal(root.headers['cross-origin-resource-policy'], 'same-origin');
  assert.equal(root.headers['cache-control'], 'no-store');
  const head = await http(server, '/', { method: 'HEAD' });
  assert.equal(head.status, 200); assert.equal(head.body, ''); assert.equal(Number(head.headers['content-length']), Buffer.byteLength(root.body));
});

test('UI Lab rejects non-loopback Hosts, writes, path traversal and non-allowlisted files', async t => {
  const input = fixture(t), server = await serve(t, input);
  for (const host of ['evil.test', 'localhost.evil.test', '127.0.0.2', '[::1]', `localhost:${server.address().port + 1}`, 'localhost@evil.test']) {
    assert.equal((await http(server, '/', { host })).status, 403, host);
  }
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']) assert.equal((await http(server, '/fixture.json', { method })).status, 405, method);
  for (const path of ['/../fixture.json', '/%2e%2e/fixture.json', '/assets/%2e%2e/package.json', '/assets%5c..%5cpackage.json', '/assets/%252e%252e/package.json', '/%00', '/%', '//evil.test/']) {
    assert.equal((await http(server, path)).status, 400, path);
  }
  for (const path of ['/package.json', '/config.mjs', '/ha-lock.json', '/server.mjs', '/assets/houseplan-assets.json', '/overrides/private.json', '/theme.css?file=../config.mjs']) {
    assert.equal((await http(server, path)).status, 404, path);
  }
});

test('private fixture identity is path+content derived; provenance never exposes private paths or names', async t => {
  const input = fixture(t);
  const privateFile = write(input.root, 'private-home-A.json', { ...input.snapshot, datasetId: 'user-controlled-collision' });
  const one = await serve(t, { ...input, fixture: privateFile });
  const two = await serve(t, { ...input, fixture: privateFile });
  const copy = write(input.root, 'private-home-B.json', JSON.parse(readFileSync(privateFile)));
  const three = await serve(t, { ...input, fixture: copy });
  const publicLab = await serve(t, input);
  assert.equal(one.provenance.datasetId, two.provenance.datasetId);
  assert.notEqual(one.provenance.datasetId, three.provenance.datasetId);
  assert.notEqual(one.provenance.datasetId, publicLab.provenance.datasetId);
  assert.equal(one.provenance.privateDataset, true);
  assert.equal(publicLab.provenance.privateDataset, false);
  const data = (await http(one, '/provenance.json')).body;
  assert.doesNotMatch(data, /private-home|user-controlled|repoRoot|haCache/);
  assert.equal(data.includes(input.root), false);
  write(input.root, 'private-home-A.json', { ...input.snapshot, states: { 'sensor.example': { state: '2' } } });
  const four = await serve(t, { ...input, fixture: privateFile });
  assert.notEqual(one.provenance.datasetId, four.provenance.datasetId);
});

test('optional theme, named CSS overrides and hashed local images are explicit and read-only', async t => {
  const input = fixture(t), assets = join(input.root, 'images'), overrides = join(input.root, 'overrides');
  const imageName = `${'c'.repeat(64)}.jpg`;
  write(assets, imageName, 'local image'); write(overrides, 'houseplan-card.css', ':host{color:red}');
  write(overrides, 'private.txt', 'not served');
  const theme = write(input.root, 'theme-private.css', ':root{--primary-color:blue}');
  const server = await serve(t, { ...input, assets, overrides, theme });
  assert.match((await http(server, '/theme-local.css')).body, /primary-color:blue/);
  assert.match((await http(server, '/overrides/houseplan-card.css')).body, /color:red/);
  assert.match((await http(server, '/overrides/ha-dialog.css')).body, /No local override/);
  const image = await http(server, `/api/houseplan/content/assets/_/${imageName}`);
  assert.equal(image.status, 200); assert.equal(image.headers['content-type'], 'image/jpeg');
  assert.equal((await http(server, '/api/houseplan/content/assets/_/private.jpg')).status, 404);
  assert.equal((await http(server, '/overrides/private.txt')).status, 404);
});

test('missing, mismatched and tampered product/runtime/fixture inputs fail closed', async t => {
  const input = fixture(t);
  assert.throws(() => createLabServer({ ...input, haCache: join(input.root, 'missing') }), /runtime is missing/);
  const manifestPath = join(input.haCache, 'manifest.json'), manifest = readFileSync(manifestPath);
  write(input.haCache, 'manifest.json', `${manifest}\n`);
  assert.throws(() => createLabServer(input), /manifest integrity mismatch/);
  writeFileSync(manifestPath, manifest);
  write(input.haCache, 'hass_frontend/static/fonts/test.woff2', 'changed');
  assert.throws(() => verifyHaRuntime(input.haCache, input.haLock), /asset integrity mismatch/);
  write(input.haCache, 'hass_frontend/static/fonts/test.woff2', 'font data');
  write(input.labRoot, 'bad.json', '{');
  assert.throws(() => createLabServer({ ...input, fixture: join(input.labRoot, 'bad.json') }), /valid JSON/);
  write(input.labRoot, 'bad.json', { config: {}, layout: [], states: {} });
  assert.throws(() => createLabServer({ ...input, fixture: join(input.labRoot, 'bad.json') }), /objects/);
  for (const invalid of [
    { ...input.snapshot, devices: undefined }, { ...input.snapshot, entities: [] },
    { ...input.snapshot, config: { spaces: {}, markers: [] } },
    { ...input.snapshot, config: { spaces: [], markers: ['not an object'] } },
    { ...input.snapshot, states: { 'sensor.example': 'invalid' } },
    { ...input.snapshot, areas: { invalid: [] } },
    { ...input.snapshot, layout: { invalid: false } },
  ]) {
    write(input.labRoot, 'bad.json', invalid);
    assert.throws(() => createLabServer({ ...input, fixture: join(input.labRoot, 'bad.json') }), /objects|collection shapes/);
  }
  write(input.repoRoot, 'dist/houseplan-card.js', 'mismatch');
  assert.throws(() => createLabServer(input), /bundle is missing or inconsistent/);
});

test('post-start asset tampering is not served and errors do not disclose paths', async t => {
  const input = fixture(t), server = await serve(t, input);
  write(input.haCache, 'hass_frontend/frontend_latest/123.abc.js', 'tampered');
  const response = await http(server, '/frontend_latest/123.abc.js');
  assert.equal(response.status, 500); assert.doesNotMatch(response.body, /tampered|houseplan-ui-lab-test/);
  write(input.repoRoot, 'dist/houseplan-card.js', 'tampered');
  assert.equal((await http(server, '/assets/houseplan-card.js')).status, 500);
});

test('directory symlinks and Windows junctions cannot escape a served root or HTTP route', async t => {
  const input = fixture(t), outside = join(input.root, 'outside'), base = join(input.root, 'base');
  write(outside, 'private.txt', 'private'); write(outside, 'test.woff2', 'private font'); mkdirSync(base);
  try { symlinkSync(outside, join(base, 'escape'), process.platform === 'win32' ? 'junction' : 'dir'); }
  catch (error) { if (error.code === 'EPERM') { t.skip('OS denied creating a test symlink'); return; } throw error; }
  assert.equal(safeFile(base, 'escape/private.txt'), null);
  assert.equal(safeFile(base, '../outside/private.txt'), null);
  assert.equal(safeFile(base, '..\\outside\\private.txt'), null);
  const server = await serve(t, input);
  const fonts = join(input.haCache, 'hass_frontend/static/fonts');
  rmSync(fonts, { recursive: true });
  symlinkSync(outside, fonts, process.platform === 'win32' ? 'junction' : 'dir');
  const reply = await http(server, '/static/fonts/test.woff2');
  assert.equal(reply.status, 404); assert.doesNotMatch(reply.body, /private font/);
  assert.throws(() => verifyHaRuntime(input.haCache, input.haLock), /asset integrity mismatch/);
});

test('preparer rejects unverified wheel before creating a cache', async t => {
  const input = fixture(t), wheel = write(input.root, 'bad.whl', 'not the official wheel');
  await assert.rejects(prepareHa({ haCache: join(input.root, 'new-cache'), wheel }), /hash\/size mismatch/);
});

// #1826: synthetic catalog packages in the integration's archive layout.
const { yazl } = createRequire(import.meta.url)('playwright-core/lib/utilsBundle');
function catalogPackage(version, { tamper } = {}) {
  const { bytes: glb, row } = modelGlbFixture({ rgba: [version.charCodeAt(6), 80, 40, 255] });
  const preview = Buffer.from(`webp preview ${version}`), mask = Buffer.from(`png mask ${version}`);
  const objects = { [digest(glb)]: { kind: 'glb', bytes: glb.length, model: row.model },
    [digest(preview)]: { kind: 'webp', bytes: preview.length }, [digest(mask)]: { kind: 'png', bytes: mask.length } };
  const manifest = Buffer.from(JSON.stringify({ format: 1, version, features: ['material-finishes'], objects, items: {
    sofa: { name: { en: 'Sofa', ru: 'Диван' }, group: 'furniture', category: 'sofa', width: 200, depth: 90, height: 80, elevation: 0,
      anchor: 'base-center', front: 'positive-z', model: digest(glb), preview: digest(preview), mask: digest(mask),
      fallback: [{ x: 0, y: 0, w: 1, h: 1, radius: 0, bottom: 0, top: 80 }] } } }));
  const files = [['manifest.json', manifest], ['LICENSE.txt', Buffer.from('CC0')],
    ...[glb, preview, mask].map((data, n) => [`objects/${digest(data)}.${['glb', 'webp', 'png'][n]}`, data])];
  if (tamper) files[2] = [files[2][0], Buffer.from(files[2][1]).fill(7, 0, 4)];
  return new Promise(resolve => {
    const zip = new yazl.ZipFile(), parts = [];
    for (const [name, data] of files) zip.addBuffer(data, name);
    zip.outputStream.on('data', part => parts.push(part)).on('end', () => {
      const archive = Buffer.concat(parts);
      resolve({ archive, glb, preview, mask, manifest, recommendation: { format: 1, version, sha256: digest(manifest),
        archive: { bytes: archive.length, sha256: digest(archive) } } });
    });
    zip.end();
  });
}

test('UI Lab prepares the recommended furniture package and serves real catalog responses read-only', async t => {
  const input = fixture(t), furnitureCache = join(input.root, 'furniture');
  const first = await catalogPackage('2030.01.02.1');
  write(input.repoRoot, RECOMMENDATION, first.recommendation);
  const archive = write(input.root, 'first.zip', first.archive);
  const prepared = await prepareFurnitureCatalog({ repoRoot: input.repoRoot, furnitureCache, archive });
  assert.equal(prepared.source, 'archive file');
  const server = await serve(t, { ...input, furnitureCache, requireFurniture: true });
  const responses = await Promise.all(['', '?view=3d', '?status=1'].map(query => http(server, `/api/houseplan/furniture/catalog${query}`)));
  for (const response of responses) {
    assert.equal(response.status, 200);
    const state = JSON.parse(response.body);
    assert.deepEqual(state.reference, { format: 1, version: '2030.01.02.1', sha256: first.recommendation.sha256 });
    assert.deepEqual(state.manifest, JSON.parse(first.manifest));
    assert.equal(state.status.recommendationState, 'current');
    assert.equal(state.status.managedBy, 'host', 'the read-only lab never offers a catalog refresh');
    assert.match(state.status.archiveUrl, new RegExp(`/v1/packages/${first.recommendation.archive.sha256}\\.zip$`));
  }
  for (const [data, ext, type] of [[first.glb, 'glb', 'model/gltf-binary'], [first.preview, 'webp', 'image/webp'], [first.mask, 'png', 'image/png']]) {
    const response = await http(server, `/api/houseplan/content/furniture/_/${digest(data)}.${ext}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers['content-type'], type);
    assert.deepEqual(response.raw, data);
  }
  assert.equal((await http(server, `/api/houseplan/content/furniture/_/${digest(first.glb)}.png`)).status, 404, 'kind belongs to the manifest object');
  assert.equal((await http(server, `/api/houseplan/content/furniture/_/${'d'.repeat(64)}.glb`)).status, 404);
  assert.equal((await http(server, '/api/houseplan/furniture/catalog', { method: 'POST' })).status, 405);
  assert.equal(JSON.parse((await http(server, '/provenance.json')).body).furnitureCatalog.version, '2030.01.02.1');
});

test('furniture preparation follows a changed recommendation and stays offline once cached', async t => {
  const input = fixture(t), furnitureCache = join(input.root, 'furniture');
  const [first, second] = await Promise.all([catalogPackage('2030.01.02.1'), catalogPackage('2030.02.03.4')]);
  const offline = async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }); };
  const downloads = [];
  const network = async (url, init) => {
    downloads.push(url);
    assert.equal(init.redirect, 'error');
    const body = [first, second].find(pack => url.endsWith(`/v1/packages/${pack.recommendation.archive.sha256}.zip`))?.archive;
    return body ? new Response(body) : new Response('missing', { status: 404 });
  };
  write(input.repoRoot, RECOMMENDATION, first.recommendation);
  await assert.rejects(prepareFurnitureCatalog({ repoRoot: input.repoRoot, furnitureCache, fetchImpl: offline }),
    /2030\.01\.02\.1 could not be downloaded \(ENOTFOUND\)\. Run npm run ui-lab:prepare/);
  assert.equal((await prepareFurnitureCatalog({ repoRoot: input.repoRoot, furnitureCache, fetchImpl: network })).source, 'download');
  assert.equal((await prepareFurnitureCatalog({ repoRoot: input.repoRoot, furnitureCache, fetchImpl: offline })).source, 'cache');
  write(input.repoRoot, RECOMMENDATION, second.recommendation);
  const updated = await prepareFurnitureCatalog({ repoRoot: input.repoRoot, furnitureCache, fetchImpl: network });
  assert.equal(updated.recommendation.version, '2030.02.03.4');
  assert.deepEqual(downloads.map(url => url.split('/').pop()), [first, second].map(pack => `${pack.recommendation.archive.sha256}.zip`));
  const server = await serve(t, { ...input, furnitureCache });
  assert.equal(JSON.parse((await http(server, '/api/houseplan/furniture/catalog?view=3d')).body).manifest.version, '2030.02.03.4');
  assert.equal((await http(server, `/api/houseplan/content/furniture/_/${digest(second.glb)}.glb`)).status, 200);
  assert.equal((await http(server, `/api/houseplan/content/furniture/_/${digest(first.glb)}.glb`)).status, 404, 'only the recommended package is served');
});

test('missing or damaged furniture packages are reported with recovery, never served as a catalog', async t => {
  const input = fixture(t), furnitureCache = join(input.root, 'furniture');
  const [good, tampered] = await Promise.all([catalogPackage('2030.01.02.1'), catalogPackage('2030.01.02.1', { tamper: true })]);
  write(input.repoRoot, RECOMMENDATION, good.recommendation);
  assert.throws(() => createLabServer({ ...input, furnitureCache, requireFurniture: true }), /2030\.01\.02\.1 is not prepared\. Run npm run ui-lab:prepare/);
  const missing = await serve(t, { ...input, furnitureCache });
  for (const path of ['/api/houseplan/furniture/catalog?view=3d', `/api/houseplan/content/furniture/_/${digest(good.glb)}.glb`]) {
    const response = await http(missing, path);
    assert.equal(response.status, 503);
    assert.deepEqual(JSON.parse(response.body), { error: 'furniture_catalog_unavailable',
      reason: 'Furniture catalog 2030.01.02.1 is not prepared', recovery: 'Run npm run ui-lab:prepare (network, a local furniture-catalog branch or --furniture-archive FILE)' });
    assert.ok(!response.body.includes(input.root), 'no local paths reach the browser');
  }
  assert.equal(JSON.parse((await http(missing, '/provenance.json')).body).furnitureCatalog.state, 'unavailable');
  const wrong = write(input.root, 'wrong.zip', tampered.archive);
  await assert.rejects(prepareFurnitureCatalog({ repoRoot: input.repoRoot, furnitureCache, archive: wrong }), /archive from archive file has the wrong size or SHA-256/);
  // An archive matching a recommendation that vouches for it is still checked object by object.
  write(input.repoRoot, RECOMMENDATION, { ...good.recommendation, archive: tampered.recommendation.archive });
  await assert.rejects(prepareFurnitureCatalog({ repoRoot: input.repoRoot, furnitureCache, archive: wrong }), /object [a-f0-9]{64}\.glb is missing or damaged/);
  write(input.repoRoot, RECOMMENDATION, good.recommendation);
  await prepareFurnitureCatalog({ repoRoot: input.repoRoot, furnitureCache, archive: write(input.root, 'good.zip', good.archive) });
  const object = join(furnitureCache, good.recommendation.sha256, 'objects', `${digest(good.glb)}.glb`);
  writeFileSync(object, Buffer.from(good.glb).fill(1, 0, 4));
  assert.throws(() => createLabServer({ ...input, furnitureCache, requireFurniture: true }), /object [a-f0-9]{64}\.glb is missing or damaged/);
  await assert.rejects(prepareFurnitureCatalog({ repoRoot: input.repoRoot, furnitureCache, archive: write(input.root, 'good.zip', good.archive) }),
    error => error.message.includes(`Remove ${join(furnitureCache, good.recommendation.sha256)} and run npm run ui-lab:prepare again`));
  assert.deepEqual(readFileSync(object).subarray(0, 4), Buffer.from([1, 1, 1, 1]), 'a damaged cache is reported, not overwritten');
});
