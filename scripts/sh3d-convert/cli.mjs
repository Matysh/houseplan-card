#!/usr/bin/env node
/**
 * CLI конвертера (#446): нужен гейтам и фикстурам, не пользователю.
 *
 *   node scripts/sh3d-convert/cli.mjs <файл.sh3d> [--out <каталог>] [--report]
 *
 * Пользовательский путь — страница /convert на houseplan.tech, где та же
 * конверсия идёт в браузере. Один и тот же код в двух средах: расхождение
 * между тем, что проверяет CI, и тем, что получает человек, — то, ради чего
 * инструмент вообще живёт в этом репозитории.
 */
import { readFileSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import { readSh3d } from './sh3d.mjs';
import { convertHome } from './convert.mjs';
import { convertEasy, TOOL_VERSION } from './easy.mjs';
import { convertPicture } from './picture.mjs';
import { convertIfc } from './ifc.mjs';
import { DEFAULT_DOWNLOAD_TARGET, DOWNLOAD_TARGETS, documentForDownload } from './output.mjs';

let args;
try { args = parseArgs({ allowPositionals: true, options: {
  out: { type: 'string' }, format: { type: 'string' }, now: { type: 'string' }, report: { type: 'boolean' },
  width: { type: 'string' }, height: { type: 'string' }, aspect: { type: 'string' },
  target: { type: 'string' }, 'cm-per-source-unit': { type: 'string' }, 'image-long-side-cm': { type: 'string' },
} }); } catch (error) { console.error(error.message); process.exit(2); }
const input = args.positionals[0], outDir = args.values.out, now = args.values.now;

if (!input || args.positionals.length !== 1) {
  console.error('использование: cli.mjs <файл.sh3d|ifc|yaml|json> [--format sh3d|easy|picture|ifc] [--target compatible|current] [--cm-per-source-unit <cm> (Easy)] [--width <px> --height <px> | --aspect <w/h>] [--image-long-side-cm <cm> (Picture)] [--out <каталог>] [--report] [--now <iso>]');
  process.exit(2);
}

try {
  const format = args.values.format || (/\.ifc$/i.test(input) ? 'ifc' : /\.sh3d$/i.test(input) ? 'sh3d' : 'easy');
  if (!['sh3d', 'easy', 'picture', 'ifc'].includes(format)) throw new Error('format: sh3d | easy | picture | ifc');
  const target = args.values.target ?? DEFAULT_DOWNLOAD_TARGET;
  if (!DOWNLOAD_TARGETS.includes(target)) throw new Error('target: compatible | current');
  if (args.values['cm-per-source-unit'] !== undefined && format !== 'easy')
    throw new Error('--cm-per-source-unit requires --format easy');
  if (args.values['image-long-side-cm'] !== undefined && format !== 'picture')
    throw new Error('--image-long-side-cm requires --format picture');
  if (statSync(input).size > (['sh3d','ifc'].includes(format) ? 64 : 8) * 1024 * 1024)
    throw Object.assign(new Error('Input file exceeds the size limit'), { code: format==='ifc'?'ifc_file_too_large':'file_too_large' });
  const source = readFileSync(input);
  const options = {
    now: now || '1970-01-01T00:00:00Z',
    toolVersion: TOOL_VERSION,
  };
  const size = key => args.values[key] === undefined ? undefined : Number(args.values[key]);
  const converted = format === 'ifc' ? await convertIfc(new Uint8Array(source), options) : format === 'sh3d'
    ? convertHome(await readSh3d(new Uint8Array(source)), options)
    : format === 'picture'
      ? convertPicture(source.toString('utf8'), { ...options, imageWidth: size('width'), imageHeight: size('height'), aspect: size('aspect'),
        longSideCm: size('image-long-side-cm') })
      : convertEasy(source.toString('utf8'), { ...options, cmPerSourceUnit: size('cm-per-source-unit') });
  const stem = basename(input).replace(/\.(sh3d|ifc|json|ya?ml)$/i, '');
  const { report } = converted;
  const documents = !outDir && args.values.report ? [] : converted.documents.map(document => documentForDownload(document, target));
  if (outDir) {
    mkdirSync(outDir, { recursive: true });
    for (const [index, document] of documents.entries()) {
      const name = `${stem}.space-${index + 1}.json`;
      writeFileSync(join(outDir, name), `${JSON.stringify(document, null, 2)}\n`);
      console.log(name);
    }
    writeFileSync(join(outDir, `${stem}.report.json`), `${JSON.stringify(report, null, 2)}\n`);
    console.log(`${stem}.report.json`);
  } else {
    process.stdout.write(`${JSON.stringify(args.values.report ? report : documents, null, 2)}\n`);
  }
} catch (error) {
  console.error(`FAILED ${error.code || 'error'}: ${error.message}`);
  process.exit(1);
}
