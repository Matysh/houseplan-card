#!/usr/bin/env node
/**
 * Evidence frames of this run next to the accepted frames (houseplan-card#1010,
 * #1920): for every frame a grey copy of the accepted one with the differing
 * pixels in pink, a `diff.json`, a static `index.html` gallery (accepted /
 * current / diff, the largest difference first) and a short table.
 *
 *   node scripts/evidence-diff.mjs --current=evidence-out --accepted=evidence/accepted \
 *     --out=artifacts/evidence [--results=playwright.json] [--summary=$GITHUB_STEP_SUMMARY] \
 *     [--title="journeys · HA stable"] [--artifact=<artifact name> --link=<run URL>]
 *
 * Not a gate: the exit code does not depend on the differences. Antialiasing is
 * detected by pixelmatch and left grey. A frame is accepted only by an explicit
 * review (scripts/evidence-review.mjs), never by a release. A difference that
 * has already been reviewed and still looks the same carries that review.
 */
import { createHash } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { sameEnvironment } from './evidence-environment.mjs';
import { EXCLUDED } from './evidence-policy.mjs';
import { knownReview, readOpen } from './evidence-open.mjs';

export const DIFF_COLOR = [255, 64, 160]; // pink
export const GREY_ALPHA = 0.35; // how strongly the accepted frame shows through
const AA_SENTINEL = [1, 2, 3];

export const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');
const readJson = (path, fallback) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback);

/** `<root>/index.json`: what was accepted, by which decision and where it was captured. */
export function readAccepted(root) {
  const index = readJson(join(root, 'index.json'), { schema: 1, frames: {} });
  if (index.schema !== 1 || !index.frames || typeof index.frames !== 'object') throw new Error('accepted index: unknown schema');
  return index;
}

/** `<project>\0<title path>` of the tests that passed in a Playwright JSON report. */
export function passedTests(report) {
  const passed = new Set();
  const walk = (suite, parents, isFile) => {
    const path = isFile ? [] : [...parents, suite.title].filter(Boolean);
    for (const spec of suite.specs ?? []) for (const test of spec.tests ?? []) {
      if (test.results?.at(-1)?.status === 'passed') passed.add(`${test.projectName}\0${[...path, spec.title].join(' › ')}`);
    }
    for (const child of suite.suites ?? []) walk(child, path, false);
  };
  for (const suite of report.suites ?? []) walk(suite, [], true);
  return passed;
}

export function listPngs(root) {
  const out = [];
  const walk = (dir) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('.png')) out.push(relative(root, path).split('\\').join('/'));
    }
  };
  walk(root);
  return out.sort();
}

/**
 * Compare two PNG buffers. Returns `{ width, height, diffPixels, diff }` where
 * `diff` is a PNG buffer: the accepted frame in grey, differences in pink,
 * antialiasing left grey. Different sizes return `{ sizeMismatch: true }`.
 */
export function comparePng(acceptedBuffer, currentBuffer) {
  const a = PNG.sync.read(acceptedBuffer);
  const b = PNG.sync.read(currentBuffer);
  if (a.width !== b.width || a.height !== b.height) {
    return { sizeMismatch: true, width: b.width, height: b.height, acceptedWidth: a.width, acceptedHeight: a.height };
  }
  const out = new PNG({ width: a.width, height: a.height });
  const diffPixels = pixelmatch(a.data, b.data, out.data, a.width, a.height, {
    threshold: 0.1, includeAA: false, alpha: GREY_ALPHA, aaColor: AA_SENTINEL, diffColor: DIFF_COLOR,
  });
  let box = null; // where the picture differs: [left, top, right, bottom]
  for (let i = 0; diffPixels && i < out.data.length; i += 4) {
    if (out.data[i] !== DIFF_COLOR[0] || out.data[i + 1] !== DIFF_COLOR[1] || out.data[i + 2] !== DIFF_COLOR[2]) continue;
    const [x, y] = [(i / 4) % a.width, Math.floor(i / 4 / a.width)];
    box = box ? [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)] : [x, y, x, y];
  }
  // pixelmatch paints antialiasing in aaColor; repaint those pixels grey
  for (let i = 0; i < out.data.length; i += 4) {
    if (out.data[i] === AA_SENTINEL[0] && out.data[i + 1] === AA_SENTINEL[1] && out.data[i + 2] === AA_SENTINEL[2]) {
      const y = 0.29889531 * a.data[i] + 0.58662247 * a.data[i + 1] + 0.11448223 * a.data[i + 2];
      const grey = 255 + (y - 255) * GREY_ALPHA * (a.data[i + 3] / 255);
      out.data[i] = out.data[i + 1] = out.data[i + 2] = Math.round(grey);
      out.data[i + 3] = 255;
    }
  }
  return { width: a.width, height: a.height, diffPixels, box, diff: PNG.sync.write(out) };
}

const STATUS_ORDER = { size: 0, changed: 1, missing: 2, new: 3, 'view-only': 4, excluded: 5, same: 6 };

export function diffEvidence({ current, accepted: acceptedRoot, open: openRoot = join(dirname(acceptedRoot), 'open'), out, results = null, excluded = EXCLUDED }) {
  const open = readOpen(openRoot);
  const index = readAccepted(acceptedRoot);
  const currentFrames = listPngs(current);
  const environment = readJson(join(current, 'environment.json'), null);
  const about = new Map(currentFrames.map((f) => [f, readJson(join(current, f.replace(/\.png$/, '.json')), {})]));
  const project = (frame) => frame.split('/')[0];
  // A run checks only its own selection: a frame is missing when its test ran
  // to the end without taking it, not when the test was not selected or failed.
  const ran = results ? passedTests(results) : new Set(currentFrames.map((f) => `${project(f)}\0${about.get(f).test}`));
  const frames = [];
  let environmentMatches = true;
  const place = (frame, name, from) => {
    const target = join(out, 'frames', frame.replace(/\.png$/, ''), name);
    mkdirSync(dirname(target), { recursive: true });
    if (Buffer.isBuffer(from)) writeFileSync(target, from);
    else copyFileSync(from, target);
    return relative(out, target).split('\\').join('/');
  };
  for (const frame of currentFrames) {
    const body = readFileSync(join(current, frame));
    const png = PNG.sync.read(body);
    const meta = about.get(frame);
    const record = { frame, sha256: sha256(body), test: meta.test ?? null, width: png.width, height: png.height,
      diffPixels: null, ratio: null, current: place(frame, 'current.png', body), ...(meta.settled === false ? { unsettled: true } : {}) };
    const reason = meta.viewOnly ?? excluded[frame];
    if (reason) { frames.push({ ...record, status: meta.viewOnly ? 'view-only' : 'excluded', reason }); continue; }
    const entry = index.frames[frame];
    if (!entry) { frames.push({ ...record, status: 'new' }); continue; }
    const before = readFileSync(join(acceptedRoot, frame));
    if (sha256(before) !== entry.sha256) throw new Error(`accepted frame differs from its index: ${frame}`);
    if (!sameEnvironment(entry.environment, environment)) environmentMatches = false;
    record.accepted = place(frame, 'accepted.png', before);
    const result = comparePng(before, body);
    if (result.sizeMismatch) {
      frames.push({ ...record, status: 'size', acceptedWidth: result.acceptedWidth, acceptedHeight: result.acceptedHeight, ratio: 1 });
      continue;
    }
    frames.push({ ...record, diff: place(frame, 'diff.png', result.diff), status: result.diffPixels ? 'changed' : 'same',
      diffPixels: result.diffPixels, ratio: result.diffPixels / (result.width * result.height), ...(result.box ? { box: result.box } : {}) });
  }
  for (const [frame, entry] of Object.entries(index.frames)) {
    if (!about.has(frame) && ran.has(`${project(frame)}\0${entry.test}`)) {
      frames.push({ frame, test: entry.test, accepted: place(frame, 'accepted.png', join(acceptedRoot, frame)), status: 'missing', diffPixels: null, ratio: null });
    }
  }
  for (const record of frames) {
    const review = knownReview(open, record, { root: openRoot, current: record.current ? join(out, record.current) : null, compare: comparePng });
    if (review) record.review = review;
  }
  frames.sort((x, y) => (STATUS_ORDER[x.status] - STATUS_ORDER[y.status]) || ((y.ratio ?? 0) - (x.ratio ?? 0)) || x.frame.localeCompare(y.frame));
  const counts = Object.fromEntries(Object.keys(STATUS_ORDER).map((s) => [s, frames.filter((f) => f.status === s).length]));
  const report = { schema: 2, generated: new Date().toISOString(), environment: { current: environment, matches: environmentMatches }, counts, frames };
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'index.html'), gallery(report));
  // Last: its presence means that the comparison is complete.
  writeFileSync(join(out, 'diff.json'), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

export const REVIEW_LABELS = { bug: 'bug', disputed: 'waits for the owner', noise: 'capture noise' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pct = (ratio) => (ratio == null ? '—' : `${(ratio * 100).toFixed(ratio > 0 && ratio < 0.0001 ? 4 : 2)} %`);

export function gallery(report) {
  const cell = (src, label) => (src
    ? `<a href="${esc(src)}"><img loading="lazy" src="${esc(src)}" alt="${esc(label)}"></a>`
    : '<div class="none">—</div>');
  const rows = report.frames.map((f) => `<tr class="${f.status}">
<th scope="row"><code>${esc(f.frame)}</code><br><span class="tag">${esc(f.status)}</span> ${pct(f.ratio)}${f.diffPixels ? ` · ${f.diffPixels} px` : ''}${f.reason ? `<br>${esc(f.reason)}` : ''}${f.review ? `<br><b>${esc(REVIEW_LABELS[f.review.kind])}${f.review.issue ? ` #${f.review.issue}` : ''}</b>: ${esc(f.review.what)}` : ''}${f.unsettled ? '<br>the picture kept changing' : ''}</th>
<td>${cell(f.accepted, 'accepted')}</td><td>${cell(f.current, 'current')}</td><td>${cell(f.diff, 'diff')}</td></tr>`).join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>House Plan E2E evidence — diff to the accepted frames</title>
<style>
body{font:14px/1.4 system-ui,sans-serif;margin:16px;background:#fff;color:#111}
table{border-collapse:collapse;width:100%}th,td{border-top:1px solid #ddd;padding:8px;vertical-align:top}
th{text-align:left;width:22%;font-weight:400}td{width:26%}img{width:100%;height:auto;border:1px solid #ccc}
.tag{display:inline-block;padding:0 6px;border-radius:8px;background:#eee}.changed .tag,.size .tag{background:#ffd1e6}
.new .tag{background:#d6ecff}.missing .tag{background:#fff0c2}.none{color:#999;padding:24px;text-align:center;border:1px dashed #ccc}
thead th{position:sticky;top:0;background:#fff}
</style></head><body>
<h1>Evidence frames — this run against the accepted frames</h1>
<p>${Object.entries(report.counts).map(([k, v]) => `${esc(k)}: ${v}`).join(' · ')}. Pink pixels differ from the accepted frame;
antialiasing stays grey. Material for review — not a gate, no thresholds.${report.environment.matches ? '' : ' <strong>Captured in another environment: fonts or Chromium may explain differences.</strong>'}</p>
<table><thead><tr><th>frame</th><th>accepted</th><th>this run</th><th>diff</th></tr></thead>
<tbody>
${rows}
</tbody></table></body></html>
`;
}

export function summaryMarkdown(report, title = 'Evidence frames', { artifact = '', link = '' } = {}) {
  const lines = [`### ${title}: frames against the accepted ones`, '',
    Object.entries(report.counts).map(([k, v]) => `${k}: **${v}**`).join(' · '), ''];
  const shown = report.frames.filter((f) => !['same', 'view-only', 'excluded'].includes(f.status)).slice(0, 25);
  if (shown.length) {
    lines.push('| frame | status | differing pixels | review |', '| --- | --- | --- | --- |');
    for (const f of shown) lines.push(`| \`${f.frame}\` | ${f.status} | ${pct(f.ratio)}${f.diffPixels ? ` (${f.diffPixels})` : ''} | ${f.review ? `${REVIEW_LABELS[f.review.kind]}${f.review.issue ? ` #${f.review.issue}` : ''}` : 'not reviewed'} |`);
    lines.push('');
  }
  const where = artifact ? (link ? `[\`${artifact}\`](${link})` : `\`${artifact}\``) : 'the evidence artifact';
  lines.push(`Gallery: \`diff/index.html\` in ${where} (accepted / this run / diff). Not a gate.`, '');
  return lines.join('\n');
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const arg = (name, fallback) => {
    const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
    return hit ? hit.slice(name.length + 3) : fallback;
  };
  const report = diffEvidence({
    current: resolve(arg('current', 'evidence-out')),
    accepted: resolve(arg('accepted', 'evidence/accepted')),
    results: arg('results', '') ? JSON.parse(readFileSync(resolve(arg('results')), 'utf8')) : null,
    out: resolve(arg('out', 'artifacts/evidence')),
  });
  const md = summaryMarkdown(report, arg('title', 'Evidence frames'), { artifact: arg('artifact', ''), link: arg('link', '') });
  const summary = arg('summary', process.env.GITHUB_STEP_SUMMARY || '');
  if (summary) appendFileSync(summary, `${md}\n`);
  console.log(md);
}
