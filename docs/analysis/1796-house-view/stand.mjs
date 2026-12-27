// Запуск браузера и общая подготовка стенда #1796.
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, extname } from 'node:path';
import { chromium } from 'playwright';
import { currentGraphFixture } from '../../../demo/helpers/graph-fixture.mjs';
import { modelGlbFixture } from '../../../demo/helpers/model-glb-fixture.mjs';
import { LEVELS, makeHouse } from './house.mjs';
import * as levels from './levels.mjs';

export const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(HERE, '../../..');
export const OUT = process.env.HP_1796_OUT || resolve(ROOT, 'output/1796');
mkdirSync(OUT, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json' };

/** Уникальная подложка на этаж, без внешних файлов. */
function texturePng(side, seed) {
  const raw = Buffer.alloc((side * 3 + 1) * side);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const v = 215 + 25 * Math.sin((x + seed * 97) / 37) * Math.cos((y - seed * 31) / 53), at = y * (side * 3 + 1) + 1 + x * 3;
    raw[at] = v; raw[at + 1] = v - seed * 9; raw[at + 2] = v - 20 + seed * 6;
  }
  const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]); let c = ~0;
    for (const b of body) c = table[(c ^ b) & 255] ^ (c >>> 8);
    const head = Buffer.alloc(4), tail = Buffer.alloc(4); head.writeUInt32BE(data.length); tail.writeUInt32BE(~c >>> 0); return Buffer.concat([head, body, tail]); };
  const info = Buffer.alloc(13); info.writeUInt32BE(side, 0); info.writeUInt32BE(side, 4); info[8] = 8; info[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', info), chunk('IDAT', deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
}

export async function openStand({ width = 1280, height = 800, dpr = 1, house: options = {}, texture = 2048, context: extra = {}, args = [] } = {}) {
  const { row, bytes } = modelGlbFixture({ repetitions: 1 });
  const house = makeHouse({ ...options, model: row });
  house.config = currentGraphFixture(house.config); house.model = row;
  if (texture) for (const space of house.config.spaces) space.plan_url = `/stand/${space.id}.png`;
  const executablePath = process.env.HP_CHROME || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
  const browser = await chromium.launch({ executablePath, headless: !process.env.HP_HEADED, args: ['--no-sandbox', ...args, ...(process.env.HP_CHROME_ARGS?.split(' ') ?? [])] });
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, reducedMotion: 'reduce', ...extra });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => { errors.push(error.message); console.error('EXC', error.stack); });
  page.on('console', message => { if (message.type() === 'error' || process.env.HP_LOG) console.error('PAGE', message.text()); });
  const textures = new Map(LEVELS.map((level, i) => [`/stand/${level.id}.png`, texture ? texturePng(texture, i + 1) : null]));
  await page.route('**/*', route => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    if (textures.get(path)) return route.fulfill({ contentType: 'image/png', body: textures.get(path) });
    if (path === row.url) return route.fulfill({ contentType: 'model/gltf-binary', body: bytes });
    const file = resolve(ROOT, 'demo/srv', '.' + (path === '/' ? '/demo.html' : path));
    return existsSync(file) && extname(file) ? route.fulfill({ contentType: TYPES[extname(file)] || 'application/octet-stream', body: readFileSync(file) }) : route.fulfill({ status: 404, body: '' });
  });
  await page.goto('http://demo.local/demo.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__card?._model?.length > 0, { timeout: 30000 });
  await page.addScriptTag({ type: 'module', content: readFileSync(resolve(HERE, 'levels.mjs'), 'utf8').replaceAll('export ', '') + '\nwindow.__levels={levelMatrix,toHouse,toLevel,storedToCm,cmToStored};' });
  await page.addScriptTag({ content: readFileSync(resolve(HERE, 'page.js'), 'utf8') });
  await page.evaluate(({ house, levels }) => { window.__house = house; window.__poses = levels; }, { house, levels: LEVELS });
  const machine = await page.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'), info = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER); gl.getExtension('WEBGL_lose_context')?.loseContext(); return { gpu, cores: navigator.hardwareConcurrency }; });
  return { browser, page, house, errors, machine: { ...machine, browser: browser.version(), node: process.version, viewport: [width, height], dpr } };
}
export { LEVELS, levels };
