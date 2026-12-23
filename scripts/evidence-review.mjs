#!/usr/bin/env node
/**
 * Record what the differences of a finished E2E run are (houseplan-card#1923).
 * The only way a frame becomes accepted.
 *
 *   node scripts/evidence-review.mjs --run=<dir> --review=review.json [--declarations=<dir>] [--execute]
 *
 * --run: a directory with `raw/` and `diff/` of every suite of the run.
 * review.json:
 *   { "version": "v2.2.0-beta.6", "run": "<run URL>", "by": "agent", "items": [
 *     { "kind": "expected", "declared": 1924, "what": "…", "frames": ["admin/…png"] },
 *     { "kind": "bug", "issue": 1948, "what": "…", "frames": […] },
 *     { "kind": "disputed", "what": "…", "frames": […] },
 *     { "kind": "noise", "what": "the cause", "frames": […] } ] }
 *
 * `expected` accepts frames and names its grounds, exactly one of
 *   declared  the issue whose release entry announced a change of these frames
 *             (`evidence` in docs/release-ledger/<cycle>/<issue>.json of House Plan);
 *   owner     a link to the owner's decision;
 *   scenario  houseplan-e2e#N that added or removed the frame itself. A scenario
 *             that starts to show something else renames its frame.
 * An announcement alone accepts nothing: somebody compares the picture with it
 * and writes `what` they saw. A difference nobody lists stays unreviewed.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { acceptEvidence } from './evidence-accept.mjs';
import { readAccepted } from './evidence-diff.mjs';
import { OPEN_KINDS, readOpen } from './evidence-open.mjs';

const OPEN = ['changed', 'size', 'new', 'missing'];
const GROUNDS = { declared: (v) => Number.isSafeInteger(v) && v > 0, owner: (v) => /^https:\/\/\S+$|^houseplan-(?:card|e2e)#\d+/.test(v), scenario: (v) => /^houseplan-e2e#\d+$/.test(v) };

/** `*` stands for any part of a frame name. */
export const matchesFrame = (pattern, frame) => new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`).test(frame);

/** Changes announced in the current cycle, by issue, from docs/release-ledger of
 * House Plan. An announcement of a published stable explains nothing new. */
export function readDeclarations(root) {
  const declared = new Map();
  if (!root) return declared;
  const cycle = join(root, JSON.parse(readFileSync(join(root, 'cycle.json'), 'utf8')).baseStable);
  for (const file of existsSync(cycle) ? readdirSync(cycle) : []) {
    if (!/^\d+\.json$/.test(file)) continue;
    const entry = JSON.parse(readFileSync(join(cycle, file), 'utf8'));
    if (Array.isArray(entry.evidence)) declared.set(entry.issue, entry.evidence);
  }
  return declared;
}
export const announcedBy = (declared, frame) => [...declared].filter(([, rows]) => rows.some((row) => row.frames.some((pattern) => matchesFrame(pattern, frame))))
  .map(([issue, rows]) => ({ issue, change: rows.find((row) => row.frames.some((pattern) => matchesFrame(pattern, frame))).change }));

/** Every suite of a run: frame → its diff row and where its pictures are. */
export function readRun(root) {
  const rows = new Map();
  for (const suite of [root, ...readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => join(root, e.name))]) {
    const file = join(suite, 'diff/diff.json');
    if (!existsSync(file)) continue;
    const diff = JSON.parse(readFileSync(file, 'utf8'));
    if (diff.schema !== 2) throw new Error(`${file}: unknown schema`);
    for (const row of diff.frames) {
      if (rows.has(row.frame)) throw new Error(`two suites took ${row.frame}`);
      rows.set(row.frame, { ...row, suite });
    }
  }
  if (!rows.size) throw new Error(`no diff/diff.json under ${root}`);
  return rows;
}

/** Check the whole review before anything is written. */
export function checkReview(review, rows, declared) {
  if (!/^v\d+\.\d+\.\d+(-[A-Za-z0-9.]+)?$/.test(review?.version ?? '')) throw new Error('version: the House Plan tag shown in the frames');
  for (const key of ['run', 'by']) if (typeof review[key] !== 'string' || !review[key].trim()) throw new Error(`${key} is required`);
  if (!Array.isArray(review.items) || !review.items.length) throw new Error('items: at least one');
  const seen = new Set();
  for (const item of review.items) {
    const name = `${item.kind} "${item.what ?? ''}"`;
    if (!['expected', ...OPEN_KINDS].includes(item.kind)) throw new Error(`unknown kind: ${item.kind}`);
    if (typeof item.what !== 'string' || item.what.trim().length < 10 || /[\x00-\x1f]/.test(item.what)) throw new Error(`${name}: say what is different`);
    if (!Array.isArray(item.frames) || !item.frames.length) throw new Error(`${name}: list its frames`);
    const grounds = Object.keys(GROUNDS).filter((key) => key in item);
    if (item.kind === 'expected' ? grounds.length !== 1 || !GROUNDS[grounds[0]](item[grounds[0]]) : grounds.length) {
      throw new Error(`${name}: ${item.kind === 'expected' ? 'exactly one of declared, owner, scenario' : 'only an accepted change has grounds'}`);
    }
    if (item.kind === 'bug' ? !(Number.isSafeInteger(item.issue) && item.issue > 0) : 'issue' in item) throw new Error(`${name}: a bug, and only a bug, has an issue`);
    for (const frame of item.frames) {
      if (seen.has(frame)) throw new Error(`${frame} is listed twice`);
      seen.add(frame);
      const row = rows.get(frame);
      if (!row || !OPEN.includes(row.status)) throw new Error(`${frame} has no open difference in this run`);
      if (item.declared && !announcedBy(declared, frame).some(({ issue }) => issue === item.declared)) throw new Error(`#${item.declared} did not announce a change of ${frame}: the owner decides`);
      if (item.scenario && !['new', 'missing'].includes(row.status)) throw new Error(`${frame}: a scenario explains only a new or a removed frame`);
      if (item.kind === 'noise' && row.status !== 'changed') throw new Error(`${frame}: ${row.status} is not noise`);
    }
  }
}

export function reviewEvidence({ run, root, review, declared = new Map(), execute = false, now = new Date() }) {
  const rows = readRun(run);
  checkReview(review, rows, declared);
  const [accepted, open] = [join(root, 'accepted'), join(root, 'open')];
  const plan = { execute, accepted: [], removed: [], open: {}, closed: [], unreviewed: [] };
  // The frames of a suite are accepted from its own raw/ with its own environment.
  for (const step of execute ? [false, true] : [false]) for (const item of review.items.filter((i) => i.kind === 'expected')) {
    const grounds = item.declared ? `houseplan-card#${item.declared}` : item.owner ?? item.scenario;
    const suites = new Map();
    for (const frame of item.frames) { const { suite } = rows.get(frame); suites.set(suite, [...(suites.get(suite) ?? []), frame]); }
    for (const [suite, frames] of suites) {
      const gone = frames.filter((frame) => rows.get(frame).status === 'missing');
      const result = acceptEvidence({ from: join(suite, 'raw'), root: accepted, frames: frames.filter((frame) => !gone.includes(frame)), remove: gone,
        version: review.version, decision: `${grounds} (${review.by}): ${item.what.trim()}`, execute: step, now });
      if (!step) { plan.accepted.push(...result.accepted); plan.removed.push(...result.removed); }
    }
  }
  const state = readOpen(open);
  const named = new Set(review.items.flatMap((item) => item.frames));
  for (const entry of state.items) for (const frame of Object.keys(entry.frames)) {
    const same = rows.get(frame)?.status === 'same';
    if (same) plan.closed.push(frame);
    if (same || named.has(frame)) delete entry.frames[frame];
  }
  for (const item of review.items.filter((i) => i.kind !== 'expected')) {
    (plan.open[item.kind] ??= []).push(...item.frames);
    state.items.push({ kind: item.kind, what: item.what.trim(), ...(item.issue ? { issue: item.issue } : {}), version: review.version, run: review.run, by: review.by, at: now.toISOString(),
      frames: Object.fromEntries(item.frames.map((frame) => { const { status, ratio } = rows.get(frame); return [frame, { status, ratio }]; })) });
  }
  state.items = state.items.filter((entry) => Object.keys(entry.frames).length);
  const kept = new Set(state.items.flatMap((entry) => Object.keys(entry.frames)));
  // The comparison of the run may be older than the acceptance of its frames.
  const known = readAccepted(accepted).frames;
  plan.unreviewed = [...rows.values()].filter((row) => OPEN.includes(row.status) && known[row.frame]?.sha256 !== row.sha256 && !named.has(row.frame) && !(row.review && kept.has(row.frame))).map((row) => row.frame).sort();
  if (!execute) return plan;
  for (const frame of new Set([...named, ...plan.closed])) for (const place of ['frames', 'diff']) rmSync(join(open, place, frame), { force: true });
  for (const item of review.items) if (['bug', 'disputed'].includes(item.kind)) for (const frame of item.frames) {
    const { suite, current, diff } = rows.get(frame);
    for (const [place, from] of [['frames', current], ['diff', item.kind === 'disputed' && diff]]) if (from) {
      mkdirSync(dirname(join(open, place, frame)), { recursive: true });
      copyFileSync(join(suite, 'diff', from), join(open, place, frame));
    }
  }
  mkdirSync(open, { recursive: true });
  writeFileSync(join(open, 'index.json'), `${JSON.stringify(state, null, 2)}\n`);
  writeFileSync(join(open, 'README.md'), openPage(state));
  return plan;
}

const cell = (text) => String(text).replace(/[|<>`\r\n]/g, ' ');
/** What the owner opens: the disputed frames with pictures, the rest as a list. */
export function openPage(state) {
  const of = (kind) => state.items.filter((item) => item.kind === kind);
  const lines = ['# Отличия кадров E2E', '', 'Собирается разбором кадров ([houseplan-card#1923](https://github.com/Matysh/houseplan-card/issues/1923)), вручную не правится.', '',
    '## Ждут решения владельца', ''];
  if (!of('disputed').length) lines.push('Ничего.', '');
  of('disputed').forEach((item, number) => {
    const row = (frame) => {
      const { status } = item.frames[frame];
      const picture = (place, there) => (there ? `![](${place}/${frame})` : '—');
      return `| \`${cell(frame)}\` | ${picture('../accepted', status !== 'new')} | ${picture('frames', status !== 'missing')} | ${picture('diff', status === 'changed')} |`;
    };
    const head = ['| Кадр | Было | Стало | Разница |', '| --- | --- | --- | --- |'];
    const [first, ...rest] = Object.keys(item.frames);
    lines.push(`### ${number + 1}. ${cell(item.what)}`, '', `С ${item.version}, кадров: ${rest.length + 1}. [Прогон](${item.run}).`, '', ...head, row(first), '');
    if (rest.length) lines.push(`<details><summary>Остальные кадры: ${rest.length}</summary>`, '', ...head, ...rest.map(row), '', '</details>', '');
  });
  const list = (title, kind, tail) => {
    lines.push(`## ${title}`, '');
    if (!of(kind).length) lines.push('Нет.', '');
    for (const item of of(kind)) lines.push(`- ${tail(item)}${cell(item.what)} С ${item.version}: ${Object.keys(item.frames).map((frame) => `\`${cell(frame)}\``).join(', ')}.`);
    if (of(kind).length) lines.push('');
  };
  list('Ошибки', 'bug', (item) => `[#${item.issue}](https://github.com/Matysh/houseplan-card/issues/${item.issue}): `);
  list('Шум съёмки, причину нужно убрать', 'noise', () => '');
  return `${lines.join('\n').trimEnd()}\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? '';
  const plan = reviewEvidence({ run: resolve(arg('run')), root: resolve(arg('root') || 'evidence'), review: JSON.parse(readFileSync(resolve(arg('review')), 'utf8')),
    declared: readDeclarations(arg('declarations') && resolve(arg('declarations'))), execute: process.argv.includes('--execute') });
  console.log(JSON.stringify(plan, null, 2));
}
