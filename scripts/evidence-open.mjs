/**
 * `evidence/open/`: differences somebody has looked at that are not accepted
 * (houseplan-card#1923). `index.json` says what each one is, `frames/` keeps
 * the reviewed picture, README.md shows the owner what waits for a decision.
 *
 *   bug       a defect with an issue; the accepted frame stays
 *   disputed  the owner decides
 *   noise     the capture itself wavers; the cause is to be removed
 *
 * A review belongs to the picture that was looked at. When the frame changes
 * again it is unreviewed again.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const OPEN_KINDS = ['bug', 'disputed', 'noise'];
/** Runs of the same build differ by single antialiased pixels. */
const SAME_PICTURE = 1e-4;

export function readOpen(root) {
  const file = join(root, 'index.json');
  if (!existsSync(file)) return { schema: 1, items: [] };
  const open = JSON.parse(readFileSync(file, 'utf8'));
  if (open.schema !== 1 || !Array.isArray(open.items)) throw new Error('open differences: unknown schema');
  return open;
}

/** The review that still describes this difference, or null. */
export function knownReview(open, record, { root, current, compare }) {
  if (!['changed', 'size', 'new', 'missing'].includes(record.status)) return null;
  const item = open.items.find((entry) => entry.frames[record.frame]);
  if (!item) return null;
  const seen = item.frames[record.frame];
  if (item.kind === 'noise') {
    // the picture is never twice the same: only a much larger difference is another one
    if (record.status !== seen.status || (record.ratio ?? 0) > Math.max(2 * (seen.ratio ?? 0), SAME_PICTURE)) return null;
  } else if (record.status === 'missing' || seen.status === 'missing') {
    if (record.status !== seen.status) return null;
  } else {
    const result = compare(readFileSync(join(root, 'frames', record.frame)), readFileSync(current));
    if (result.sizeMismatch || result.diffPixels / (result.width * result.height) > SAME_PICTURE) return null;
  }
  return { kind: item.kind, what: item.what, version: item.version, ...(item.issue ? { issue: item.issue } : {}) };
}
