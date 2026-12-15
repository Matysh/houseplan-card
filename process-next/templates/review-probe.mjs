// Manual connectivity check. No candidate checkout, issue input, report artifact or queue access.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';
import { runClaudeReview } from '../lib/claude-review.mjs';
import { RESERVE_MODEL, validateReport } from '../lib/review.mjs';

export async function checkReserve(invoke = runClaudeReview) {
  const root = mkdtempSync(join(tmpdir(), 'houseplan-probe-'));
  try {
    const { report, turns } = await invoke({
      context: { repoRoot: root }, model: RESERVE_MODEL, maxTurns: 5, onProgress() {},
      prepared: {
        system: 'Review only the synthetic example. Immediately call submit_review once with a valid report. Do not read files.',
        packet: { requirement: 'Return the sum of two numbers.', implementation: 'const add = (a, b) => a + b;' },
      },
    });
    const { verdict } = validateReport(report);
    if (verdict !== 'accept') throw Error('Проверочный пример не принят');
    return { probe: 'synthetic', model: RESERVE_MODEL, verdict, turns };
  } finally { rmSync(root, { force: true, recursive: true }); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  console.log(JSON.stringify(await checkReserve()));
