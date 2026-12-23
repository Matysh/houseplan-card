/**
 * Accept explicitly listed evidence frames after somebody looked at them
 * (houseplan-card#1920). Only these PNGs and their index rows change; `remove`
 * accepts that a frame is gone. Called by scripts/evidence-review.mjs, which
 * knows on what grounds: there is no other way to accept a frame.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PNG } from 'pngjs';
import { readAccepted, sha256 } from './evidence-diff.mjs';
import { EXCLUDED } from './evidence-policy.mjs';

const FRAME = /^[A-Za-z0-9-]+\/[A-Za-z0-9-]+\/[a-z0-9][a-z0-9-]*\.png$/;

export function acceptEvidence({ from, root, frames = [], remove = [], version = '', decision = '', execute = false, excluded = EXCLUDED, now = new Date() }) {
  const names = [...frames, ...remove];
  if (!names.length) throw new Error('name the frames to accept; there is no "all"');
  for (const name of names) if (!FRAME.test(name)) throw new Error(`not a frame name: ${name}`);
  if (new Set(names).size !== names.length) throw new Error('a frame is listed twice');
  if (!/^v\d+\.\d+\.\d+(-[A-Za-z0-9.]+)?$/.test(version)) throw new Error('version: the House Plan tag shown in the frames');
  if (!decision.trim() || /[\x00-\x1f]/.test(decision)) throw new Error('decision: a reference to the review');
  const index = readAccepted(root);
  // Read and check everything before the first write.
  const environment = frames.length ? JSON.parse(readFileSync(join(from, 'environment.json'), 'utf8')) : null;
  const selected = frames.map((frame) => {
    const body = readFileSync(join(from, frame));
    PNG.sync.read(body);
    const meta = JSON.parse(readFileSync(join(from, frame.replace(/\.png$/, '.json')), 'utf8'));
    if (meta.viewOnly || excluded[frame]) throw new Error(`${frame} is not compared: ${meta.viewOnly ?? excluded[frame]}`);
    if (meta.settled !== true) throw new Error(`${frame}: the picture kept changing while it was captured`);
    if (!meta.test) throw new Error(`${frame}: no test name`);
    return { frame, body, row: { sha256: sha256(body), test: meta.test, version, decision: decision.trim(), acceptedAt: now.toISOString(), environment } };
  });
  for (const frame of remove) if (!index.frames[frame]) throw new Error(`${frame} is not accepted, nothing to remove`);
  const plan = { execute, accepted: selected.map(({ frame }) => frame), removed: remove };
  if (!execute) return plan;
  for (const { frame, body, row } of selected) {
    mkdirSync(dirname(join(root, frame)), { recursive: true });
    writeFileSync(join(root, frame), body);
    index.frames[frame] = row;
  }
  for (const frame of remove) { rmSync(join(root, frame), { force: true }); delete index.frames[frame]; }
  index.frames = Object.fromEntries(Object.entries(index.frames).sort(([a], [b]) => a.localeCompare(b)));
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
  return plan;
}
