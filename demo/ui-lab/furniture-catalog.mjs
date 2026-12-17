/** #1826: the stock furniture catalog recommended by this checkout, verified and served read-only. */
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { digest, within } from './ha-runtime.mjs';

const require = createRequire(import.meta.url);
export const CATALOG_ORIGIN = 'https://raw.githubusercontent.com/Matysh/houseplan-card/furniture-catalog';
export const RECOMMENDATION = 'custom_components/houseplan/furniture_catalog_recommendation.json';
const LOCAL_REFS = ['origin/furniture-catalog', 'furniture-catalog'];
const HASH = /^[a-f0-9]{64}$/;
const KINDS = new Set(['glb', 'webp', 'png']);
const MAX_ARCHIVE = 24 * 1024 ** 2;
const MAX_OBJECTS = 1500;
const RECOVERY = 'Run npm run ui-lab:prepare (network, a local furniture-catalog branch or --furniture-archive FILE)';

const fail = (reason, recovery = RECOVERY) => { throw Object.assign(new Error(`${reason}. ${recovery}.`), { reason, recovery }); };
const record = value => value && typeof value === 'object' && !Array.isArray(value);

/** The pointer the integration of this checkout would install; never a pinned catalog number. */
export function readRecommendation(repoRoot) {
  let value;
  try { value = JSON.parse(readFileSync(resolve(repoRoot, RECOMMENDATION))); }
  catch { fail(`Furniture catalog recommendation ${RECOMMENDATION} is missing or not JSON`, 'Use a complete House Plan checkout'); }
  if (!record(value) || value.format !== 1 || typeof value.version !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,62}$/.test(value.version)
      || !HASH.test(value.sha256) || !record(value.archive) || !HASH.test(value.archive.sha256)
      || !Number.isInteger(value.archive.bytes) || value.archive.bytes < 1 || value.archive.bytes > MAX_ARCHIVE) {
    fail(`Furniture catalog recommendation ${RECOMMENDATION} is invalid`, 'Use a complete House Plan checkout');
  }
  return { format: 1, version: value.version, sha256: value.sha256, archive: { bytes: value.archive.bytes, sha256: value.archive.sha256 } };
}

function parseManifest(raw, recommendation) {
  if (digest(raw) !== recommendation.sha256) fail(`Furniture catalog ${recommendation.version} manifest SHA-256 differs from the recommendation`);
  let manifest;
  try { manifest = JSON.parse(raw); } catch { fail(`Furniture catalog ${recommendation.version} manifest is not JSON`); }
  if (!record(manifest) || manifest.format !== 1 || manifest.version !== recommendation.version || !record(manifest.items) || !record(manifest.objects)
      || Object.keys(manifest.objects).length > MAX_OBJECTS) fail(`Furniture catalog ${recommendation.version} manifest is invalid`);
  for (const [sha, row] of Object.entries(manifest.objects)) {
    if (!HASH.test(sha) || !record(row) || !KINDS.has(row.kind) || !Number.isInteger(row.bytes) || row.bytes < 1) {
      fail(`Furniture catalog ${recommendation.version} manifest lists an invalid object`);
    }
  }
  for (const item of Object.values(manifest.items)) {
    for (const [field, kind] of [['model', 'glb'], ['preview', 'webp'], ['mask', 'png'], ['neutral', 'webp']]) {
      if ((field === 'model' || field === 'preview' || item?.[field] !== undefined) && manifest.objects[item?.[field]]?.kind !== kind) {
        fail(`Furniture catalog ${recommendation.version} item refers to a missing ${kind} object`);
      }
    }
  }
  return manifest;
}

/** Objects are named by content: size and SHA-256 must match the manifest row. */
function checkObject(name, data, manifest, recommendation) {
  const [sha, kind] = name.split('.'), row = manifest.objects[sha];
  if (!row || row.kind !== kind || data.length !== row.bytes || digest(data) !== sha) {
    fail(`Furniture catalog ${recommendation.version} object ${name} is missing or damaged`);
  }
}

const packageDir = (cache, recommendation) => join(resolve(cache), recommendation.sha256);

/** Synchronous, complete verification of a prepared package; returns what the server keeps in memory. */
export function loadFurnitureCatalog({ repoRoot, furnitureCache }) {
  const recommendation = readRecommendation(repoRoot), root = packageDir(furnitureCache, recommendation);
  // Messages reach the browser: name the version, never local paths.
  if (!existsSync(join(root, 'manifest.json'))) fail(`Furniture catalog ${recommendation.version} is not prepared`);
  const manifestRaw = readFileSync(join(root, 'manifest.json'));
  const manifest = parseManifest(manifestRaw, recommendation);
  const objects = new Map();
  for (const [sha, row] of Object.entries(manifest.objects)) {
    const name = `${sha}.${row.kind}`, file = join(root, 'objects', name);
    let data;
    try { data = statSync(file).isFile() ? readFileSync(file) : null; } catch { data = null; }
    checkObject(name, data ?? Buffer.alloc(0), manifest, recommendation);
    objects.set(name, data);
  }
  const unexpected = existsSync(join(root, 'objects')) ? readdirSync(join(root, 'objects')).filter(name => !objects.has(name)) : [];
  if (unexpected.length) fail(`Furniture catalog ${recommendation.version} cache contains unexpected files`);
  return { recommendation, manifest, objects };
}

/** The response of a host-managed integration with this package active; the lab never refreshes. */
export function catalogSnapshot({ recommendation, manifest }) {
  const reference = { format: 1, version: recommendation.version, sha256: recommendation.sha256 };
  return { automatic: false, loading: false, error: null, reference, manifest, historical: [],
    status: { recommended: reference, archiveUrl: `${CATALOG_ORIGIN}/v1/packages/${recommendation.archive.sha256}.zip`,
      recommendationState: 'current', managedBy: 'host', refreshing: false, result: null, latestError: false } };
}

function localArchive(repoRoot, recommendation) {
  const path = `v1/packages/${recommendation.archive.sha256}.zip`;
  for (const ref of LOCAL_REFS) {
    try {
      execFileSync('git', ['cat-file', '-e', `${ref}:${path}`], { cwd: repoRoot, stdio: 'ignore' });
      return { source: `local ${ref}`, bytes: execFileSync('git', ['show', `${ref}:${path}`], { cwd: repoRoot, maxBuffer: MAX_ARCHIVE + 1, stdio: ['ignore', 'pipe', 'ignore'] }) };
    } catch { /* Clean clones have no catalog branch; try the next source. */ }
  }
  return null;
}

async function downloadArchive(recommendation, fetchImpl) {
  const url = `${CATALOG_ORIGIN}/v1/packages/${recommendation.archive.sha256}.zip`;
  console.log(`Downloading furniture catalog ${recommendation.version} (${recommendation.archive.bytes} bytes)`);
  let response;
  try { response = await fetchImpl(url, { redirect: 'error', signal: AbortSignal.timeout(120000) }); }
  catch (error) { fail(`Furniture catalog ${recommendation.version} could not be downloaded (${error.cause?.code || error.name})`); }
  if (!response.ok) fail(`Furniture catalog ${recommendation.version} download returned HTTP ${response.status}`);
  const chunks = []; let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > recommendation.archive.bytes) fail(`Furniture catalog ${recommendation.version} download exceeds its recommended size`);
    chunks.push(Buffer.from(chunk));
  }
  return { source: 'download', bytes: Buffer.concat(chunks) };
}

/** Same archive layout the integration imports: manifest.json, optional LICENSE.txt, objects/<sha>.<kind>. */
async function extract(bytes, recommendation) {
  const { yauzl } = require('playwright-core/lib/utilsBundle');
  const entries = new Map();
  await new Promise((done, reject) => yauzl.fromBuffer(bytes, { lazyEntries: true, validateEntrySizes: true }, (error, archive) => {
    if (error) { reject(error); return; }
    archive.on('error', reject); archive.on('end', done);
    archive.on('entry', entry => {
      const name = entry.fileName, mode = (entry.externalFileAttributes >>> 16) & 0xf000;
      if (entries.has(name) || entries.size > MAX_OBJECTS + 2 || (mode !== 0 && mode !== 0x8000)
          || !(name === 'manifest.json' || name === 'LICENSE.txt' || /^objects\/[a-f0-9]{64}\.(?:glb|webp|png)$/.test(name))) {
        archive.close(); reject(new Error('unexpected entry')); return;
      }
      archive.openReadStream(entry, async (error, stream) => {
        if (error) { archive.close(); reject(error); return; }
        try {
          const parts = [];
          for await (const part of stream) parts.push(part);
          entries.set(name, Buffer.concat(parts));
          archive.readEntry();
        } catch (failure) { archive.close(); reject(failure); }
      });
    });
    archive.readEntry();
  })).catch(() => fail(`Furniture catalog ${recommendation.version} archive is not a valid catalog ZIP`));
  const manifest = parseManifest(entries.get('manifest.json') ?? Buffer.alloc(0), recommendation);
  const names = [...entries.keys()].filter(name => name.startsWith('objects/'));
  if (names.length !== Object.keys(manifest.objects).length) fail(`Furniture catalog ${recommendation.version} archive objects differ from its manifest`);
  for (const name of names) checkObject(name.slice('objects/'.length), entries.get(name), manifest, recommendation);
  return entries;
}

/**
 * Prepare the recommended package once; later runs verify the cache and stay offline.
 * A damaged cache is reported, never repaired by overwriting it.
 */
export async function prepareFurnitureCatalog({ repoRoot, furnitureCache, archive, fetchImpl = fetch } = {}) {
  const recommendation = readRecommendation(repoRoot), cache = resolve(furnitureCache), target = packageDir(cache, recommendation);
  if (existsSync(target)) {
    try { return { ...loadFurnitureCatalog({ repoRoot, furnitureCache: cache }), source: 'cache' }; }
    catch (error) { fail(error.reason ?? `Furniture catalog ${recommendation.version} cache is unreadable`, `Remove ${target} and run npm run ui-lab:prepare again`); }
  }
  const found = archive ? { source: 'archive file', bytes: readFileSync(resolve(archive)) }
    : localArchive(repoRoot, recommendation) ?? await downloadArchive(recommendation, fetchImpl);
  if (found.bytes.length !== recommendation.archive.bytes || digest(found.bytes) !== recommendation.archive.sha256) {
    fail(`Furniture catalog ${recommendation.version} archive from ${found.source} has the wrong size or SHA-256`);
  }
  const entries = await extract(found.bytes, recommendation);
  mkdirSync(cache, { recursive: true });
  const staging = mkdtempSync(join(cache, '.staging-'));
  try {
    mkdirSync(join(staging, 'objects'));
    for (const [name, data] of entries) if (name !== 'LICENSE.txt') writeFileSync(join(staging, name), data, { flag: 'wx' });
    if (existsSync(target)) fail('Furniture catalog cache appeared during preparation; nothing was overwritten', 'Run npm run ui-lab:prepare again');
    renameSync(staging, target);
  } finally {
    if (within(cache, staging) && dirname(staging) === cache && existsSync(staging)) rmSync(staging, { recursive: true });
  }
  return { ...loadFurnitureCatalog({ repoRoot, furnitureCache: cache }), source: found.source };
}
