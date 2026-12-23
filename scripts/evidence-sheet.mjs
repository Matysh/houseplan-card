#!/usr/bin/env node
/**
 * A worksheet for the review of a run (houseplan-card#1923): groups the
 * unreviewed differences and cuts out the place that differs, so that one look
 * covers all frames changed by one cause.
 *
 *   node scripts/evidence-sheet.mjs --run=<dir> [--declarations=<dir>] --out=<dir>
 *
 * Writes `review.json`, a draft for scripts/evidence-review.mjs where every
 * group is `"kind": "?"`, and `<n>.png`: accepted | this run. A group is an
 * announcement or an equal place and size of the difference; it is a hint, the
 * reviewer splits and joins groups by what they see.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { announcedBy, readDeclarations, readRun } from './evidence-review.mjs';

const MARGIN = 40;
/** Accepted and current picture side by side, cut to the place that differs. */
export function strip(before, after, box) {
  const [a, b] = [before, after].map((buffer) => buffer && PNG.sync.read(buffer));
  const whole = b ?? a;
  const [x1, y1, x2, y2] = box ?? [0, 0, whole.width - 1, whole.height - 1];
  const [left, top] = [Math.max(0, x1 - MARGIN), Math.max(0, y1 - MARGIN)];
  const [width, height] = [Math.min(whole.width, x2 + MARGIN + 1) - left, Math.min(whole.height, y2 + MARGIN + 1) - top];
  const out = new PNG({ width: width * 2 + 8, height });
  out.data.fill(255);
  [a, b].forEach((image, side) => {
    if (image) PNG.bitblt(image, out, Math.min(left, image.width - 1), Math.min(top, image.height - 1),
      Math.min(width, image.width - Math.min(left, image.width - 1)), Math.min(height, image.height - Math.min(top, image.height - 1)), side * (width + 8), 0);
  });
  return PNG.sync.write(out);
}

export function group(rows, declared) {
  const groups = new Map();
  for (const row of rows.values()) {
    if (!['changed', 'size', 'new', 'missing'].includes(row.status) || row.review) continue;
    const [announced] = announcedBy(declared, row.frame);
    const key = announced ? `#${announced.issue}` : row.box ? row.box.join() : `${row.status} ${row.frame.split('/')[1]}`;
    const entry = groups.get(key) ?? { ...(announced ? { declared: announced.issue, change: announced.change } : {}), rows: [] };
    entry.rows.push(row);
    groups.set(key, entry);
  }
  return [...groups.values()].sort((a, b) => b.rows.length - a.rows.length);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? '';
  const out = resolve(arg('out'));
  mkdirSync(out, { recursive: true });
  const groups = group(readRun(resolve(arg('run'))), readDeclarations(arg('declarations') && resolve(arg('declarations'))));
  groups.forEach(({ rows: [row] }, i) => {
    const picture = (path) => (path ? readFileSync(join(row.suite, 'diff', path)) : null);
    writeFileSync(join(out, `${i + 1}.png`), strip(picture(row.accepted), picture(row.current), row.box));
  });
  writeFileSync(join(out, 'review.json'), `${JSON.stringify({ version: '', run: '', by: '', items: groups.map(({ rows, declared, change }, i) => ({
    kind: '?', what: '', picture: `${i + 1}.png`, ...(declared ? { declared, change } : {}), frames: rows.map((row) => row.frame) })) }, null, 2)}\n`);
  console.log(`${groups.length} groups, ${groups.reduce((sum, g) => sum + g.rows.length, 0)} frames → ${out}`);
}
