import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ProviderFailure } from './claude-review.mjs';
import { REVIEW_MODEL, RESERVE_MODEL } from './review.mjs';

const unavailable = new Set([401, 429, 500, 502, 503, 504, 529]);
export function eligibleOutage(receipt, runId) {
  return Number.isSafeInteger(runId) && runId > 0 && receipt?.workflowRunId === runId
    && receipt.workflowRunAttempt === 1 && receipt.model === REVIEW_MODEL
    && receipt.verdict === 'incomplete' && receipt.report === null
    && receipt.reserveAvailable === true && !receipt.opusStatus && unavailable.has(receipt.providerStatus)
    && /^[a-f0-9]{64}$/.test(receipt.materialDigest);
}

// The second Actions attempt has the same inputs and run ID. Its run is
// already in_progress, so an inventory of completed runs cannot authorize it.
export async function reviewSession({ env, identity, context, reviewAdapter, runReviewImpl, reportDir, onProgress }) {
  const workflowRunId = Number(env.GITHUB_RUN_ID) || null;
  const workflowRunAttempt = Number(env.GITHUB_RUN_ATTEMPT) || null;
  const { task } = context;
  // Service comments can be published between attempts. Other changes to
  // requirements or discussion invalidate the paid handoff.
  const material = task ? { title: task.title, body: task.body,
    comments: task.comments?.filter(c => c.author !== 'github-actions[bot]'),
    receipts: context.receipts, track: context.track } : context.batch;
  const materialDigest = createHash('sha256').update(JSON.stringify(material)).digest('hex');
  const reserveAvailable = Boolean(env.DEEPSEEK_API_KEY?.trim());
  let opusStatus;
  if (workflowRunAttempt === 2 && workflowRunId && reserveAvailable) {
    const first = await reviewAdapter.artifactResult({ id: workflowRunId, run_attempt: 2 });
    if (eligibleOutage(first, workflowRunId) && first.runId === workflowRunId) {
      const same = first.materialDigest === materialDigest && Object.entries(identity).every(([key, value]) => first[key] === value);
      if (same) opusStatus = first.providerStatus;
      else if (identity.kind === 'ship-batch') throw Error('Frozen batch changed between review attempts');
    }
  }
  const model = opusStatus ? RESERVE_MODEL : REVIEW_MODEL;
  const metadata = { version: 1, ...identity, workflowRunId, workflowRunAttempt, materialDigest,
    ...(opusStatus ? { opusStatus } : {}) };
  const notice = opusStatus ? `После отказа ${REVIEW_MODEL} (HTTP ${opusStatus}) повторное ревью выполняет ${model}.\n\n` : '';
  try {
    const result = await runReviewImpl({ context, reportDir, model, env, onProgress });
    const text = result.file ? readFileSync(result.file, 'utf8') : result.reason;
    return { ...metadata, verdict: result.status === 'accept' ? 'accepted' : result.status,
      model: result.model ?? model, report: result.report ?? null, usage: result.usage ?? null,
      markdown: text ? notice + text : text, createdAt: new Date().toISOString() };
  } catch (error) {
    const providerStatus = error instanceof ProviderFailure ? error.status : null;
    if (!providerStatus && !opusStatus) throw error;
    const reason = providerStatus ? `Провайдер вернул HTTP ${providerStatus}.` : 'Проверенного отчёта нет.';
    return { ...metadata, verdict: 'incomplete', model, report: null, providerStatus,
      reserveAvailable: !opusStatus && reserveAvailable,
      markdown: notice + `Ревью не завершено. Модель ${model}. ${reason}`, createdAt: new Date().toISOString() };
  }
}

export const reviewExitCode = receipt => typeof receipt?.markdown === 'string' && receipt.markdown.trim()
  && ['accepted','changes_requested','not-required'].includes(receipt.verdict) ? 0 : 1;
