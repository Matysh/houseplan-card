#!/usr/bin/env node
import {selectionText} from './lib/task-selection.mjs';
import { readFile, writeFile, mkdtemp, rm, mkdir } from 'node:fs/promises';
import { resolve, join, dirname, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID, createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { GitHubClient, GitHubQueueStore } from './lib/github.mjs';
import { QueueController, StateConflict, ownerShip, queueSummary, pendingReviewPublications, matchingPublishedReturnReview } from './lib/queue.mjs';
import { handleGithubEvent, reconcileQueue, reconcileMergedLabel, reconcileReviewReturnLabel, reconcileSpecReview, inspectTaskMaterial } from './lib/coordinator.mjs';
import { planProfile, planPublishedReturnS6 } from './lib/catalog.mjs';
import { runPlan, reusableS6Steps } from './lib/runner.mjs';
import { defaultStateDir, readJson, writeJson, ResultStore } from './lib/storage.mjs';
import { budgetForS6, EXPANDED_S6_WAIT, s6PlanIdentity, s6StepIdentity } from './lib/s6-budget.mjs';
import { expandedPrerequisite, expandedBrowserPrerequisite, matchingExpandedLocalReport } from './lib/s6-expanded.mjs';
import { runtimeS6Resources } from './lib/s6-resources.mjs';
import { WorkflowFallbackAdapter } from './lib/fallback.mjs';
import { initialReleaseState, reduceRelease, ReleaseGitAdapter, ReleasePublisher,
  HacsClient, HacsDeliveryVerifier, ReleaseDiscoveryVerifier, readRunnerReport, readPublishedMeasurement } from './lib/release.mjs';
import { reconcileTaskCompletions, notifyDevWebhook, canEmbedAcceptedReview } from './lib/task-completion.mjs';
import { publishReviewReceipt } from './lib/review-publication.mjs';
import { publishServiceMessages } from './lib/service-messages.mjs';
import { prepareReleaseData, preparePublicationArtifacts } from './lib/release-preparation.mjs';
import { appendSiteReleaseNotes } from './lib/site-release.mjs';
import { completePublishedRelease } from './lib/release-completion.mjs';
import { completeStableAnnouncement } from './lib/notifications.mjs';
import { returnPublishedHistory } from './lib/return-worker.mjs';
import { ensureShipReview } from './lib/ship-review-host.mjs';
import { preparePublicationShipReviewArtifacts } from './lib/ship-review-artifacts.mjs';
import { publishCiStatus } from './lib/ci-status.mjs';
import { previousEvidence, renderEvidence } from './lib/evidence.mjs';
import { archiveReleases, readReleaseRecord, unknownCandidate } from './lib/release-archive.mjs';
import { frameAnnouncementProblem, missingReleaseEntry, userImpactProblem } from './lib/release-data.mjs';

const sha = value => /^[a-f0-9]{40}$/.test(value ?? '');
const component = encodeURIComponent;
export async function initializeMissingTrack(api, issue, track = 'show') {
  const labels = (issue.labels ?? []).map(label => typeof label === 'string' ? label : label.name);
  if (labels.some(label => /^track:(ship|show|ask)$/.test(label))) return issue;
  if (!['ship', 'show', 'ask'].includes(track)) throw Error('Unknown initial track');
  // Add only the absent track; never replace labels or reinterpret an existing choice.
  await api.request('POST', `${api.root}/issues/${issue.number}/labels`, { labels: [`track:${track}`] });
  return api.getIssue(issue.number);
}
export async function readReleaseMetrics({ root, sha: materialSha, path }) {
  let report;
  try { report = JSON.parse(await readFile(resolve(root, path ?? 'artifacts/process-next/metrics.json'), 'utf8')); }
  catch (error) { if (!path && error.code === 'ENOENT') return null; throw error; }
  if (report.sha !== materialSha) {
    if (path) throw Error('Metrics belong to another candidate');
    return null;
  }
  return report;
}
const commands = new Set(['initialize-queue', 'initialize-release', 'owner-decision', 'label', 'ready', 'enqueue',
  'admit', 'heartbeat', 'synchronized', 's6-complete', 'return', 'expire', 'review-complete', 'reconcile', 'merge',
  'reconcile-merged', 'reconcile-completions', 'dev-webhook', 'release-event', 'review-release', 'publish-prepared', 'complete-release', 'verify-delivery', 'close-included', 'status', 'finish', 'dev-build-complete', 'return-to-dev', 'measurement-baseline', 'ci-status', 'archive-releases', 'release-record']);

export const help = `Houseplan process-next remote (disabled by default)
node process-next/remote.mjs COMMAND --config config.json --event event.json [--plan | --execute]

Queue: initialize-queue, owner-decision, label, ready (alias enqueue), admit,
       heartbeat, synchronized, s6-complete, return, expire, reconcile,
       review-complete, merge, reconcile-merged
Release: initialize-release, release-event, review-release, publish-prepared, complete-release, verify-delivery, close-included, ci-status,
         archive-releases, release-record
Bookkeeping: reconcile-completions, dev-webhook (no tests or model calls)

Default --plan is OFFLINE: no API, Git, environment probes or remote writes.
Execution requires ALL: --execute, config.enabled=true, HP_PROCESS_NEXT_ACTIVATE=1.
Credentials come ONLY from env (github.tokenEnv, default GH_TOKEN; hacs.tokenEnv).
Git authentication uses the configured Git remote/credential helper; tokens are not CLI arguments.

Config: {enabled:false, owner:"Matysh", repo:"houseplan-card", workspace:"/path/to/repo",
  github:{tokenEnv:"GH_TOKEN"}, ownerLogin:"Matysh",
  queue:{branch:"process-state",path:"queue.json"},
  release:{branch:"process-release-state",path:"releases.json"},
  review:{workflow:"process-next-review.yml",ref:"dev",commentAuthor:"github-actions[bot]"}}

Every event needs a stable id reused for delivery retries. Queue events carry issue/token/materialSha
as applicable. ready additionally carries branch/layer; synchronized carries expectedBase.
s6-complete carries outcome and evidence; finish executes the selected local or hosted S6.
review-complete reads the matching trusted workflow report; it never trusts a supplied verdict.
reconcile performs ONE step (admit / await local S6 / request or read review / merge).
initialize-* requires event.confirmed=true and baseSha. release-event takes a reducer event;
published/delivery-verified are accepted only through actual publication/observation commands.
publish-prepared: {id,candidate,tag,reportPath?,packagePath?,expectedMain?}; uses authored candidate notes and completes delivery.
review-release: {id,candidate}; reviews pending ship changes of a beta without tests or publication.
complete-release: {id,candidate,approvedTelegramRuSha256?}; resumes bookkeeping without publishing or testing again.
An explicit approvedTelegramRuSha256 pins the updated Russian text on the published release page.
archive-releases: {id}; moves cycles older than the two last stables out of the release state. Every completed stable does this itself.
release-record: {id,candidate}; reads one candidate with its reviews from the state or its archive.
ci-status: {id}; refreshes public CI evidence for the latest published stable, without running tests.
verify-delivery: {id,candidate,assetName}; close-included: {id,candidate}.
`;

/** Workflow input/result protocol. No test runner is exposed to S7.
 * Dispatch has no API idempotency key: the workflow also needs concurrency by requestId and
 * a preflight report-marker check. This adapter avoids redispatching an observed run/result.
 */
export class WorkflowReviewAdapter {
  constructor({ api, workflow = 'process-next-review.yml', ref = 'dev', commentAuthor = 'github-actions[bot]', maxPages = 20, readArtifact, clock = Date.now } = {}) {
    if (!/^[\w.-]+\.ya?ml$/.test(workflow) || !ref) throw Error('Review workflow/ref required');
    Object.assign(this, { api, workflow, ref, commentAuthor, maxPages, readArtifact, clock });
  }
  validate({ requestId, active, task, kind = 'code' }) {
    if (!/^[A-Za-z0-9:-]+$/.test(requestId ?? '') || !Number.isSafeInteger(active?.issue)
      || !sha(active.materialSha) || !sha(active.expectedBase) || !['code', 'spec'].includes(kind)) throw Error('Pinned review request required');
    if (kind === 'code' && ownerShip(task)) throw Error('Owner ship never requests individual code review');
  }
  async list(path, key, firstPage) {
    const rows = [];
    for (let page = 1; page <= this.maxPages; page++) {
      const response = page === 1 && firstPage ? firstPage : await this.api.request('GET', `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
      const batch = key ? response[key] : response;
      if (!Array.isArray(batch)) throw Error('Invalid review inventory');
      rows.push(...batch);
      if (Number.isSafeInteger(response.total_count) && rows.length >= response.total_count) return rows;
      if (batch.length < 100) {
        if (Number.isSafeInteger(response.total_count) && rows.length < response.total_count) throw Error('Review inventory incomplete; do not dispatch another uncertain request');
        return rows;
      }
    }
    throw Error('Review inventory incomplete; do not dispatch another uncertain request');
  }
  async runs() {
    // Match review.yml retention. GitHub caps each filtered search at 1000 runs;
    // split only crowded intervals rather than loading the lifetime history.
    const end = Math.floor(this.clock() / 1000), start = end - 60 * 24 * 60 * 60;
    const scan = async (from, to) => {
      const date = seconds => new Date(seconds * 1000).toISOString();
      const created = component(`${date(from)}..${date(to)}`);
      const path = `${this.api.root}/actions/workflows/${component(this.workflow)}/runs?event=workflow_dispatch&created=${created}`;
      const first = await this.api.request('GET', `${path}&per_page=100&page=1`);
      if (first.total_count > 1000) {
        if (from === to) throw Error('More than 1000 review runs in one second; inventory cannot establish a missing request');
        const middle = Math.floor((from + to) / 2);
        return [...await scan(middle + 1, to), ...await scan(from, middle)];
      }
      return this.list(path, 'workflow_runs', first);
    };
    return scan(start, end);
  }
  async artifactResult(run) {
    if (!run.id) return null;
    const artifacts = await this.list(`${this.api.root}/actions/runs/${run.id}/artifacts`, 'artifacts');
    const matches = artifacts.filter(row => row.name === 'review-result' && !row.expired);
    if (matches.length > 1) throw Error('Ambiguous review artifacts');
    if (!matches.length) return null;
    const artifact = matches[0];
    let payload;
    if (this.readArtifact) payload = await this.readArtifact(artifact, run);
    else {
      const directory = await mkdtemp(join(tmpdir(), 'hp-review-artifact-'));
      try {
        const archive = join(directory, 'result.zip');
        await writeFile(archive, await this.api.request('GET', `${this.api.root}/actions/artifacts/${artifact.id}/zip`, undefined, { binary: true }));
        const { readZipEntries } = await import('./lib/zip.mjs');
        const entry = readZipEntries(archive, ['result.json']).get('result.json');
        if (!entry) throw Error('Review artifact lacks result.json');
        payload = JSON.parse(entry.toString('utf8'));
      } finally { await rm(directory, { recursive: true, force: true }); }
    }
    return { ...payload, artifactId: artifact.id, runId: run.id, runAttempt: run.run_attempt ?? 1,
      completedAt: run.updated_at, reportUrl: run.html_url };
  }
  checked(result, { requestId, active, kind = 'code' }) {
    if (result.requestId !== requestId || result.issue !== active.issue || result.kind !== kind
      || (result.materialSha !== active.materialSha && (!result.patchId || result.patchId !== active.patchId))
      || !['accepted', 'changes_requested', 'incomplete', 'not-required'].includes(result.verdict)) throw Error('Review report belongs to different material or has invalid verdict');
    return result;
  }
  async readReviewResult(context) {
    this.validate(context);
    const { requestId, active, task } = context;
    const escaped = requestId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const identity = new RegExp(`(?:^|[^A-Za-z0-9:-])${escaped}(?:$|[^A-Za-z0-9:-])`);
    const knownRunId = task.reviewRetry?.requestId === requestId ? task.reviewRetry.runId : null;
    const inventory = knownRunId ? [await this.api.request('GET', `${this.api.root}/actions/runs/${knownRunId}`)] : await this.runs();
    if (knownRunId && !identity.test(inventory[0].display_title ?? inventory[0].name ?? '')) throw Error('Known review run belongs to another request');
    const matches = inventory.filter(run => identity.test(run.display_title ?? run.name ?? ''))
      .sort((a, b) => Number(b.id) - Number(a.id));
    // A saved artifact is authoritative even while its workflow is finishing.
    // Readers never publish: the serialized coordinator owns that side effect.
    let incomplete = null;
    for (const run of matches) {
      const result = await this.artifactResult(run);
      if (result) {
        const checked = this.checked(result, context);
        if (checked.verdict !== 'incomplete') {
          return { ...checked, runId: run.id, runStatus: run.status, publicationPending: true };
        }
        // A failed rerun may have died before overwriting attempt one's artifact.
        if (checked.workflowRunAttempt && checked.workflowRunAttempt !== (run.run_attempt ?? 1)) continue;
        if (!incomplete && run.status === 'completed') incomplete = { ...checked, retryable: true,
          runId: run.id, runAttempt: run.run_attempt ?? 1, runStatus: run.status, publicationPending: true };
      }
    }
    if (matches.some(run => run.status !== 'completed')) return { pending: true, requestId, materialSha: active.materialSha };
    if (incomplete) return incomplete;
    if (matches.length) return { retryable: true, verdict: 'incomplete', requestId, materialSha: active.materialSha, runId: matches[0].id, runAttempt: matches[0].run_attempt ?? 1, reportUrl: matches[0].html_url };
    return { missing: true, requestId, materialSha: active.materialSha };
  }
  /** Called only by the coordinator's existing serialized metadata sweep. */
  async publishCompletedReview(record, { merge } = {}) {
    const requestedAt = Date.parse(record.presentation?.occurredAt ?? '');
    const expired = Number.isFinite(requestedAt) && this.clock() - requestedAt > 60 * 86400_000;
    let result;
    try {
      result = record.receipt ?? await this.readReviewResult({ kind: record.kind, requestId: record.requestId,
        active: { issue: record.issue, materialSha: record.materialSha, expectedBase: record.expectedBase, patchId: record.patchId },
        task: { track: 'show', reviewRetry: { requestId: record.requestId, runId: record.runId } } });
    } catch (error) {
      if (!expired || error.status !== 404) throw error;
      result = { missing: true };
    }
    // A terminal technical failure with no report is explained by its saved service
    // notice. It must not pin later real review rounds behind an empty placeholder.
    if (record.exhausted && !result?.markdown && (result?.missing || result?.retryable))
      return { published: true, reportAbsent: true };
    const unavailable = expired && !result?.markdown && (result?.missing || result?.retryable);
    if (unavailable) result = {
      issue: record.issue, kind: record.kind, requestId: record.requestId, materialSha: record.materialSha,
      base: record.expectedBase, verdict: 'incomplete', runStatus: 'completed',
      markdown: 'Результат этого запроса не получен или больше недоступен: окно хранения артефактов (60 дней) истекло. '
        + 'Это сообщение о недоступном результате, не вердикт модели. Новое ревью не запускалось; текущая работа и её статус не изменены.',
    };
    if (!result?.markdown && record.presentation?.delayed && (result?.missing || result?.pending || result?.retryable))
      return { published: false, pending: true, superseded: true };
    if (!result?.verdict || result.runStatus !== 'completed') return { published: false, pending: true };
    const current = this.api.getIssue ? await this.api.getIssue(record.issue) : null;
    const currentLabels = current?.labels?.map(label => typeof label === 'string' ? label : label.name) ?? [];
    const currentStatus = current?.state === 'closed' ? 'closed' : currentLabels.find(label => /^S[1-8]-/.test(label));
    const changedSpec = record.kind === 'spec' && current && record.requestId !== `spec:${record.issue}:${createHash('sha256').update(JSON.stringify({ body: current.body ?? '' })).digest('hex')}`;
    const sourceStatus = record.kind === 'spec' ? 'S4-spec-review' : 'S7-code-review';
    const delayed = Boolean(record.presentation?.delayed || changedSpec || currentStatus === 'closed'
      || current && (!currentStatus || currentLabels.includes('blocked'))
      || record.outcomeConsumed === false && currentStatus && currentStatus !== sourceStatus
      || (record.presentation?.transition?.to && currentStatus && record.presentation.transition.to !== currentStatus));
    // A request-time placeholder is not an observed verdict. Wait for the existing
    // coordinator to consume the current result and finish its label mutation;
    // otherwise append-only publication would permanently lose that transition.
    // Superseded reports and a manual move away from review remain publishable.
    const currentReview = !delayed && (!currentStatus || currentStatus === sourceStatus);
    const needsLabel = record.kind === 'spec' && ['accepted', 'changes_requested'].includes(result.verdict)
      || record.kind === 'code' && ['changes_requested', 'changes-requested'].includes(result.verdict);
    if (!unavailable && currentReview && (record.outcomeConsumed === false
      || needsLabel && currentStatus === sourceStatus && !record.presentation?.transition?.confirmed))
      return { published: false, pending: true };
    const mergedAfterReview = record.kind === 'code' && result.verdict === 'accepted'
      && currentStatus === 'S8-merged' && !delayed;
    const presentation = { ...record.presentation, ...(currentStatus ? { currentStatus } : {}),
      ...(result.completedAt ? { occurredAt: result.completedAt } : {}),
      ...(mergedAfterReview ? { mergedAfterReview: true } : {}),
      delayed: delayed || currentStatus === 'S8-merged' && !mergedAfterReview };
    return publishReviewReceipt({ api: this.api, receipt: { ...result, presentation }, reportUrl: result.reportUrl,
      // An expired artifact gets an explicit unavailable-result notice, followed
      // by the factual merge summary; it must never masquerade as an acceptance.
      merge: result.verdict === 'accepted' ? merge : undefined });
  }
  async readPreviousReviewResult({ issue, kind = 'code', excludeRequestId }) {
    const identity = new RegExp(`(?:^|[^A-Za-z0-9:-])${kind === 'spec' ? 'spec' : 'review'}:${issue}:`);
    const title = new RegExp(`${kind === 'spec' ? 'Ревью ТЗ' : 'Код-ревью'} задачи #?${issue}(?:\\D|$)`);
    const runs = (await this.runs()).filter(run => run.status === 'completed'
      && (identity.test(run.display_title ?? '') || title.test(run.display_title ?? ''))
      && !(excludeRequestId && (run.display_title ?? '').includes(excludeRequestId)))
      .sort((a, b) => Number(b.id) - Number(a.id));
    for (const run of runs) {
      const result = await this.artifactResult(run);
      if (result?.issue === issue && result.kind === kind && result.requestId !== excludeRequestId && result.report) return result;
    }
    return null;
  }
  async requestReview(context) {
    this.validate(context);
    const observed = await this.readReviewResult(context);
    if (observed.retryable && observed.runId) {
      if (!context.retry || observed.runAttempt >= 2) return { requested: false, observed, needsAttention: true };
      await this.api.request('POST', `${this.api.root}/actions/runs/${observed.runId}/rerun-failed-jobs`);
      return { requested: true, retry: true, requestId: context.requestId, runId: observed.runId };
    }
    if (!observed.missing) return { requested: false, observed };
    const { requestId, active, task, kind = 'code' } = context;
    const original = task.reviewRequest === requestId ? task.reviewMaterial : null;
    const inputs = { issue: String(active.issue), base: original?.expectedBase ?? active.expectedBase, head: original?.materialSha ?? active.materialSha,
      track: task.track, requestId, kind, patchId: original?.patchId ?? active.patchId ?? '',
      receipts: JSON.stringify(task.s6 ? (Array.isArray(task.s6) ? task.s6 : [task.s6]) : []) };
    if (Buffer.byteLength(JSON.stringify(inputs)) > 60_000) throw Error('S6 receipt is too large; supply a compact runner receipt');
    const result = await this.api.request('POST', `${this.api.root}/actions/workflows/${component(this.workflow)}/dispatches`, { ref: this.ref, inputs });
    return { requested: !result?.planned, ...(result?.planned ? { planned: true } : {}), requestId };
  }
}
async function releaseDispatch(store, event) {
  let refusal;
  for (let retry = 0; retry < 8; retry++) {
    const { state, version } = await store.read(), next = reduceRelease(state, event);
    if (next.revision === state.revision) return next;
    try { await store.compareAndSwap(version, next); return next; }
    catch (error) { if (!(error instanceof StateConflict)) throw error; refusal = error; }
  }
  throw new StateConflict(`Release state remained busy; retry the same event ID (${refusal.message})`);
}

function activation(config, execute, env) {
  if (!execute) return false;
  if (config.enabled !== true || env.HP_PROCESS_NEXT_ACTIVATE !== '1')
    throw Error('Remote execution is disabled: require config.enabled=true and HP_PROCESS_NEXT_ACTIVATE=1');
  return true;
}

async function finishBookkeeping({ queue, api, git, review, eventId, issue, publishReviews = false }) {
  // The hosted coordinator already serializes this work. Local finish only observes;
  // it must not race GET→POST against the sole service-comment publisher.
  if (!publishReviews) return { pending: [{ issue, reason: 'Оформление выполняет координатор; завершённое слияние не повторяется.' }] };
  const before = (await queue.store.read()).state;
  for (const task of Object.values(before.tasks).filter(task => (issue === undefined || task.issue === issue)
    && task.status === 'S6-in-progress' && task.notice?.status === 'pending' && task.notice.reason === 'review-findings')) {
    try {
      await reconcileReviewReturnLabel({ queue, api, issue: await api.getIssue(task.issue),
        eventId: `${eventId}:repair-return:${task.issue}`, activated: true });
    } catch { /* Retry this label write next sweep; other bookkeeping remains independent. */ }
  }
  const snapshot = (await queue.store.read()).state;
  const timeline = [
    ...Object.entries(snapshot.events).filter(([, record]) => record.message && !record.message.delivered)
      .map(([id, record]) => ({ id, issue: record.message.issue, at: record.message.at, message: true })),
    ...pendingReviewPublications(snapshot).map(record => ({ issue: record.issue, record,
      at: Date.parse(record.presentation?.occurredAt ?? '') || 0 })),
  ].filter(item => issue === undefined || item.issue === issue)
    .sort((a, b) => a.at - b.at || Number(Boolean(b.record?.resultKey)) - Number(Boolean(a.record?.resultKey)));
  const deferred = new Set();
  for (const item of timeline) {
    if (deferred.has(item.issue)) continue;
    try {
      if (item.message) {
        const delivery = await publishServiceMessages({ queue, api, eventId, onlyMessageIds: [item.id] });
        if (delivery.pending.length) deferred.add(item.issue);
      } else {
        const record = item.record;
        const current = record.kind === 'spec' ? snapshot.specReviews?.[record.issue] : snapshot.tasks[record.issue];
        const latest = record.kind === 'spec' ? current?.requestId : current?.reviewRequest;
        // The current accepted code report belongs to the actual merge summary.
        // Keep it pending without holding back earlier reports or the merge itself.
        // A failed merge returned to S6 is an exception: publish its report normally.
        if (canEmbedAcceptedReview(record, current) || record.kind === 'code' && !record.resultKey
          && latest === record.requestId && current?.status === 'S7-code-review'
          && current.review?.verdict === 'accepted') continue;
        const outcomeConsumed = latest !== record.requestId || Boolean(record.resultKey || record.exhausted)
          || (record.kind === 'spec' ? current.status !== 'pending'
            : current.status !== 'S7-code-review' || current.review?.verdict === 'accepted');
        const result = await review.publishCompletedReview({ ...record, outcomeConsumed, presentation: { ...record.presentation,
          delayed: Boolean(latest && latest !== record.requestId) } });
        if (!result?.published) { if (!result?.superseded) deferred.add(item.issue); continue; }
        const identity = createHash('sha256').update(JSON.stringify([record.kind, record.issue, record.requestId, record.resultKey ?? null])).digest('hex');
        await queue.dispatch({ id: `${eventId}:report:${identity}`, type: 'review-presentation', issue: record.issue,
          kind: record.kind, requestId: record.requestId, ...(record.resultKey ? { resultKey: record.resultKey } : {}), status: 'delivered' });
      }
    } catch { deferred.add(item.issue); }
  }
  try { return await reconcileTaskCompletions({ queue, api, git, activated: true, issue,
    eventId: `${eventId}:metadata:${randomUUID()}`,
    publishMergedReview: (record, options) => review.publishCompletedReview(record, options),
    deferredIssues: [...deferred] }); }
  catch (error) { return { pending: [{ issue, reason: error.message }], warning: 'Metadata remains pending; a completed merge is not repeated' }; }
}

/** Agent-facing route: one invocation owns queue wait, final sync, S6 and reconciliation. */
// Synchronizing the task branch rewrites or merges commits in this checkout,
// so Git must be able to record a committer.
async function requireCommitter(git) {
  try { await git.git(['var', 'GIT_COMMITTER_IDENT']); }
  catch { throw Error('Configure git user.name and user.email in the task checkout before finish'); }
}

export async function finishTask({ config, event, queue, api, git, review, dependencies = {}, signal, onProgress = () => {},
  pollMs = 60000, maxWaitMs = 4 * 60 * 60_000 } = {}) {
  const clock = dependencies.clock ?? Date.now, started = clock(), inspect = dependencies.inspectMaterial ?? inspectTaskMaterial;
  if (!['local', 'github'].includes(event.s6 ?? 'local')) throw Error('S6 executor must be local or github');
  const branch = event.branch ?? await git.git(['symbolic-ref', '--short', 'HEAD']);
  if ([git.dev, 'main', queue.store.branch].includes(branch)) throw Error('Finish requires a separate task branch');
  const workspace = resolve(config.workspace ?? '.');
  const areaTests = event.areaTests ?? event.request?.areaTests ?? [];
  const host = event.s6 === 'github' ? 'github' : 'wsl';
  const stateDir = config.localStateDir ?? defaultStateDir(workspace);
  const routeFile = join(stateDir, 's6-routing', String(event.issue) + '.json');
  const loadRoute = () => readJson(routeFile);
  const results = new ResultStore(stateDir);
  const resources = dependencies.s6Resources;
  const resourceSignal = () => {
    const timeout = AbortSignal.timeout(Math.max(0,Math.ceil(maxWaitMs - (clock() - started))));
    return signal ? AbortSignal.any([signal,timeout]) : timeout;
  };
  let expanded = loadRoute()?.proof ?? null;
  const makePlan = (task, s6Mode = 'standard', s6Host = host) => (dependencies.planProfile ?? planProfile)({
    ...(event.request ?? {}), root: workspace, event: 'task', issue: task.issue, track: task.track,
    ownerAssigned: ownerShip(task), layer: task.layer, changedFiles: task.changedFiles ?? [], areaTests, s6Mode, s6Host,
  });
  const preflight = (plan, s6Host = host) => plan.s6 && budgetForS6(plan, { mode: s6Host,
    reused: s6Host === 'wsl' ? reusableS6Steps(plan, { root: workspace, stateDir }) : new Set() });
  const showPlan = (plan, budget) => {
    if (!plan.selection) return;
    if (budget) plan.selection.budget = budget;
    onProgress({ kind:'selection', text:selectionText(plan.selection) });
  };
  const hosted = async ({ active, task, plan, mode = 'standard', outsideSlot = false, existingOnly = false, limitWait = mode === 'expanded' }) => {
    const fallback = dependencies.fallback ?? new WorkflowFallbackAdapter({ api, ...config.fallback });
    const proof = plan?.s6 ? { plan:s6PlanIdentity(plan), steps:s6StepIdentity(plan.steps) } : null;
    const budgetRequest = proof ? {s6Mode:mode,s6Host:'github',s6Plan:proof.plan,s6Steps:proof.steps} : {};
    const result = await fallback.runS6({ active, task, request: { ...(event.request ?? {}), areaTests, ...budgetRequest },
      signal, existingOnly, maxWaitMs:limitWait ? EXPANDED_S6_WAIT : undefined,
      onProgress: progress => onProgress({ kind:'checks', ...progress, outsideSlot }) });
    return { ...result, evidence: result.receipt };
  };
  const missingCoverage = plan => plan.selection?.uncovered?.length ? {
    outcome:'unavailable', terminal:true, reason:'s6-address-required',
    detail:'Нужны адресные проверки: ' + plan.selection.uncovered.join(', '),
  } : null;
  const localEvidence = report => ({ id:report.id, name:report.name, reportPath:report.reportPath,
    materialSha:report.materialSha, status:report.status, finishedAt:report.finishedAt, execution:'wsl',
    failures:(report.results ?? []).filter(row => ['failed','unavailable','cancelled','blocked','timed-out'].includes(row.status))
      .map(row => (row.name ?? row.id) + ': ' + (row.reason ?? row.error ?? row.status)) });
  const proofHost = proof => proof.execution ?? 'github'; // Legacy expanded reports were hosted.
  const checkProof = async (proof, task, materialSha, plan) => {
    if (!proof || proof.patchId !== task.patchId || proof.track !== task.track || proof.sha !== materialSha
        || proof.plan !== s6PlanIdentity(plan) || proof.steps !== s6StepIdentity(plan.steps)) return null;
    if (proofHost(proof) === 'wsl') {
      try {
        const report = results.report(proof.reportId);
        return report?.id === proof.reportId && matchingExpandedLocalReport(report,plan,materialSha) ? localEvidence(report) : null;
      } catch { return null; }
    }
    if (proofHost(proof) !== 'github') return null;
    const checked = await hosted({active:{issue:task.issue,materialSha},task,plan,mode:'expanded',existingOnly:true});
    return checked.outcome === 'passed' ? checked.evidence : null;
  };
  // Evidence verified in this invocation (including a reloaded local or hosted report).
  let checkedExpanded = null;
  const synchronize = async ({ task }) => {
    if (dependencies.synchronize) return dependencies.synchronize({ task });
    if (await git.git(['status', '--porcelain', '--untracked-files=no'])) throw Error('Commit tracked task changes before finish');
    if (await git.git(['symbolic-ref', '--short', 'HEAD']) !== task.branch) throw Error('Working checkout is not the admitted task branch');
    const expectedBase = await git.remoteHead(git.dev), previousHead = await git.remoteHead(task.branch);
    await git.ensureCommit(expectedBase); await git.ensureCommit(previousHead);
    const localHead = await git.git(['rev-parse', 'HEAD']);
    if (localHead !== previousHead) {
      const beforeBase = await git.git(['merge-base', expectedBase, previousHead]);
      const localBase = await git.git(['merge-base', expectedBase, localHead]);
      if ((await inspect(git, beforeBase, previousHead)).patchId !== (await inspect(git, localBase, localHead)).patchId)
        throw Error('Local branch changed after ready; do not overwrite the remote task');
    }
    await requireCommitter(git);
    try {
      if (task.syncMode === 'merge') {
        await git.assertAncestor(task.mergeSourceSha, localHead);
        if (task.releaseTag) await git.mergeDevReturn({ incoming: expectedBase, dev: expectedBase, source: task.mergeSourceSha, tag: task.releaseTag });
        else await git.git(['merge', '--no-edit', expectedBase]);
      } else await git.git(['rebase', expectedBase]);
    } catch (error) {
      if (await git.git(['diff', '--name-only', '--diff-filter=U'])) return { conflict: true };
      // The same admission retries in this checkout. An unfinished operation
      // would make every retry fail regardless of the original cause.
      await git.git([task.syncMode === 'merge' ? 'merge' : 'rebase', '--abort']).catch(() => {});
      throw error;
    }
    const materialSha = await git.git(['rev-parse', 'HEAD']);
    if (materialSha !== previousHead) try {
      await git.git(['push', `--force-with-lease=refs/heads/${task.branch}:${previousHead}`, git.remote, `${materialSha}:refs/heads/${task.branch}`]);
    } catch (error) { if (await git.remoteHead(task.branch) !== materialSha) throw error; }
    const material = await inspect(git, expectedBase, materialSha);
    return { ...material, review: task.releaseTag ? await git.publishedReturnReview({ task, ...material }) : null };
  };
  let current = (await queue.store.read()).state;
  const prepareReady = async readyEvent => {
    current = (await queue.store.read()).state;
    if (current.tasks[event.issue]?.queued || current.active?.issue === event.issue || current.tasks[event.issue]?.status === 'S8-merged') return;
    // Fail before entering the queue rather than inside the shared slot.
    if (!dependencies.synchronize) await requireCommitter(git);
    const materialSha = await git.remoteHead(branch), dev = await git.remoteHead(git.dev);
    await git.ensureCommit(dev); await git.ensureCommit(materialSha);
    const base = await git.git(['merge-base', dev, materialSha]);
    let material = await inspect(git, base, materialSha);
    const issue = await initializeMissingTrack(api, await api.getIssue(event.issue), event.track ?? event.request?.track);
    const labels = (issue.labels ?? []).map(label => typeof label === 'string' ? label : label.name);
    if (issue.state === 'closed' || labels.includes('blocked')) return {action:'returned',reason:'owner-stopped'};
    if (!labels.includes('S6-in-progress')) throw Error('Ready intent needs current S6');
    const track = labels.find(label => /^track:(ship|show|ask)$/.test(label))?.split(':')[1] ?? 'show';
    const previous = current.tasks[event.issue];
    const releaseReturn = previous?.syncMode === 'merge' && previous.releaseTag;
    const missingEntry = !releaseReturn && await missingReleaseEntry({ git, issue: event.issue, materialSha, changedFiles: material.changedFiles });
    if (missingEntry) onProgress({ kind:'selection', text:`Нет записи о выпуске ${missingEntry}: без неё не решить, нужна ли метка user-affected и упоминание в анонсе. Слияние это не останавливает.` });
    const badImpact = !releaseReturn && await userImpactProblem({ git, issue: event.issue, materialSha });
    if (badImpact) onProgress({ kind:'selection', text:`Запись о выпуске не решает, нужна ли метка user-affected: ${badImpact}. Слияние это не останавливает.` });
    const badFrames = !releaseReturn && await frameAnnouncementProblem({ git, issue: event.issue, materialSha });
    if (badFrames) onProgress({ kind:'selection', text:`Объявление изменений кадров в записи о выпуске не читается: ${badFrames}. Слияние продолжается, но изменённые кадры уйдут владельцу.` });
    if (material.layer === 'product' && !releaseReturn) {
      let task = { ...material, branch, issue:event.issue, track };
      const plan = await makePlan(task), forecast = preflight(plan);
      showPlan(plan, forecast);
      const coverage = missingCoverage(plan);
      if (coverage) return { action:'returned', ...coverage };
      const routing = loadRoute();
      const previouslyExceeded = routing?.patchId === material.patchId && routing.track === track && routing.expanded === true;
      if (!previouslyExceeded) {
        expanded = null; checkedExpanded = null;
        // A subsequent finish can resume after enqueue and never visit this
        // branch again. Persist the new route before that durable transition.
        if (routing) writeJson(routeFile,{patchId:material.patchId,track,expanded:false});
      }
      if (forecast?.reasons.length || previouslyExceeded) {
        const reasons = forecast?.reasons.length ? forecast.reasons.join(', ') : 'предыдущая попытка исчерпала штатный бюджет';
        onProgress({ kind:'transition', action:'s6-expanded-outside-slot', reason:reasons });
        const prepared = await synchronize({ task });
        if (prepared.conflict) return { action:'returned', reason:'rebase-conflict' };
        if (prepared.patchId !== material.patchId) return { action:'returned', reason:'s6-material-changed' };
        material = prepared;
        task = { ...task, ...material };
        const previousProof = routing?.proof;
        const previousHost = previousProof && proofHost(previousProof);
        const previousPlan = (previousHost === 'github' || previousHost === 'wsl' && host === 'wsl')
          ? await makePlan(task,'expanded',previousHost) : null;
        let evidence = previousPlan && !missingCoverage(previousPlan)
          ? await checkProof(previousProof,{...task,changedFiles:previousProof.changedFiles ?? task.changedFiles},task.materialSha,previousPlan) : null;
        let execution = evidence ? previousHost : host;
        let reserveReason = !evidence && host === 'github' ? 'Явно выбран GitHub.' : null, releaseExpansion;
        try {
          if (!evidence && execution === 'wsl') {
            const localPlan = await makePlan(task, 'expanded', 'wsl');
            const missing = missingCoverage(localPlan);
            if (missing) return { action:'returned', ...missing };
            const wait = resourceSignal();
            try {
              reserveReason = await (dependencies.expandedPrerequisite ?? expandedPrerequisite)(localPlan, workspace);
              if (!reserveReason) {
                onProgress({kind:'transition',action:'s6-expanded-local-wait',reason:'Ожидание ресурсов локального S6 вне слота.'});
                releaseExpansion = await resources?.acquireExpansion(wait);
                const releaseProbe = await resources?.acquireWave(wait);
                try { reserveReason = await (dependencies.expandedBrowserPrerequisite ?? expandedBrowserPrerequisite)(localPlan,workspace); }
                finally { await releaseProbe?.(); }
                if (reserveReason) { await releaseExpansion?.(); releaseExpansion = null; }
              }
            } catch (error) {
              if (wait.aborted) {
                onProgress({kind:'transition',action:'s6-local-resources',reason:'Ожидание ресурсов локального S6 остановлено; тесты не запускались.'});
                return {action:signal?.aborted?'interrupted':'waiting',reason:'s6-local-resources'};
              }
              onProgress({kind:'transition',action:'s6-environment-probe-failed',reason:'Не удалось проверить предпосылки локального S6: '+error.message});
              return { action:'returned', reason:'s6-environment-probe-failed', detail:error.message };
            }
            if (reserveReason) execution = 'github';
          }
          if (!evidence) onProgress({kind:'transition',action:'s6-expanded-executor',
            reason:reserveReason ?? 'Подготовленный локальный WSL; слот свободен для очереди.',execution,outsideSlot:true});
          const expandedPlan = evidence ? previousPlan : await makePlan(task,'expanded',execution);
          const missing = missingCoverage(expandedPlan);
          if (missing) return { action:'returned', ...missing };
          if (evidence) {
            onProgress({ kind:'transition',action:'s6-expanded-reused',execution,reason:'Зачтён полный отчёт того же SHA и плана.' });
          } else if (execution === 'github') {
            const receipt = await hosted({active:{issue:event.issue,materialSha:task.materialSha},task,plan:expandedPlan,mode:'expanded',outsideSlot:true});
            if (receipt.outcome !== 'passed') return { action:'returned',reason:receipt.reason ?? 's6-expanded-failed',evidence:receipt.evidence };
            evidence = receipt.evidence;
          } else {
            const report = await (dependencies.runPlan ?? runPlan)(expandedPlan,{root:workspace,stateDir,reuse:true,signal,
              acquireWave:resources?.acquireWave,
              budget:{deadline:performance.now() + EXPANDED_S6_WAIT,ms:EXPANDED_S6_WAIT},
              onProgress:progress => onProgress({kind:'checks',...progress,outsideSlot:true})});
            if (expandedPlan.selection) onProgress({kind:'selection',text:selectionText({...expandedPlan.selection,reasons:{}},report)});
            if (report.status !== 'passed') return { action:'returned',
              reason:report.status === 'budget-exceeded' ? 's6-expanded-timeout' : 's6-expanded-' + report.status,evidence:localEvidence(report) };
            if (!matchingExpandedLocalReport(report,expandedPlan,task.materialSha))
              return {action:'returned',reason:'s6-expanded-invalid-proof',evidence:localEvidence(report)};
            evidence = localEvidence(report);
          }
          if (evidence?.status !== 'passed' || evidence.materialSha !== task.materialSha)
            return {action:'returned',reason:'s6-expanded-invalid-proof',evidence};
          expanded = { patchId:material.patchId, track, sha:material.materialSha, plan:s6PlanIdentity(expandedPlan),
            steps:s6StepIdentity(expandedPlan.steps), changedFiles:task.changedFiles, execution, reportId:evidence.id };
          checkedExpanded = evidence;
          writeJson(routeFile, { patchId:material.patchId, track, expanded:true, proof:expanded });
        } finally { await releaseExpansion?.(); }
      }
    }
    await handleGithubEvent({ queue, api, activated: true, issue,
      event: { ...readyEvent, ...material, branch, kind:'ready', ...(releaseReturn ? {syncMode:'merge',mergeSourceSha:previous.mergeSourceSha} : {}) } });
  };
  const runS6 = async ({ active, task }) => {
    const startedS6 = performance.now();
    const short = matchingPublishedReturnReview(task, active);
    const releaseReturn = task.syncMode === 'merge' && task.releaseTag;
    let mode = releaseReturn ? 'expanded' : 'standard';
    let execution = host;
    if (!short && !releaseReturn && task.layer === 'product' && expanded) {
      if (task.patchId !== expanded.patchId || task.track !== expanded.track)
        return {outcome:'unavailable',terminal:true,reason:'s6-material-changed'};
      execution = proofHost(expanded);
      if (!['wsl','github'].includes(execution)) return {outcome:'unavailable',terminal:true,reason:'s6-expanded-invalid-proof'};
      const proofTask={...task,changedFiles:expanded.changedFiles ?? task.changedFiles};
      const proofPlan = await makePlan(proofTask, 'expanded', execution);
      const evidence = checkedExpanded ?? await checkProof(expanded,proofTask,expanded.sha,proofPlan);
      if (!evidence || expanded.plan !== s6PlanIdentity(proofPlan) || expanded.steps !== s6StepIdentity(proofPlan.steps))
        return {outcome:'unavailable',terminal:true,reason:'s6-expanded-invalid-proof'};
      const currentPlan = await makePlan(task, 'expanded', execution);
      if (active.materialSha === expanded.sha) {
        if (expanded.plan !== s6PlanIdentity(currentPlan)) return {outcome:'unavailable',terminal:true,reason:'s6-expanded-invalid-proof'};
        return { outcome:'passed', evidence };
      }
      const attemptId = event.id + ':expanded-final';
      const attempt = await queue.dispatch({id:attemptId,type:'s6-final-started',issue:task.issue,
        token:active.token,materialSha:active.materialSha,patchId:active.patchId});
      if (attempt.tasks[task.issue]?.s6FinalAttempt?.eventId !== attemptId)
        return {outcome:'unavailable',terminal:true,reason:'s6-expanded-attempt-used'};
      mode = 'expanded';
      onProgress({ kind:'transition', action:'s6-expanded-final', reason:'dev изменился после предварительного прогона. Одна финальная проверка в слоте, до 120 мин.' });
    }
    // Infrastructure, release returns and docs retain their existing routes.
    if (!short && task.layer !== 'product' && event.s6 === 'github') return hosted({ active, task });
    if (!short && dependencies.prepareEnvironment && execution === 'wsl') await dependencies.prepareEnvironment();
    const plan = short ? planPublishedReturnS6({issue:task.issue,layer:task.layer,remote:git.remote ?? 'origin',proof:task.review})
      : await makePlan(task,mode,execution);
    const estimate = releaseReturn || mode === 'expanded' ? null : preflight(plan,execution);
    if (releaseReturn && plan.selection) delete plan.selection.budget;
    showPlan(plan, estimate);
    const coverage = releaseReturn ? null : missingCoverage(plan);
    if (coverage) return coverage;
    const overflow = detail => {
      writeJson(routeFile, { patchId:task.patchId, track:task.track, expanded:true });
      expanded = null;
      return { outcome:'budget-exceeded', terminal:true, reason:'s6-budget-expansion', detail };
    };
    if (mode === 'standard' && estimate?.reasons.length) return overflow(estimate.reasons.join(', '));
    if (!short && execution === 'github') return hosted({active,task,plan,mode,limitWait:!releaseReturn && mode==='expanded'});
    const admittedLocal = !short && task.layer === 'product' && execution === 'wsl' && resources;
    const waitStarted = performance.now();
    if (admittedLocal) onProgress({kind:'transition',action:'s6-slot-local-wait',reason:'Ожидание ресурсов локального S6 вне короткого бюджета.'});
    let releaseAdmitted;
    try { if (admittedLocal) releaseAdmitted = await resources.acquireAdmitted(signal); }
    catch (error) { return {outcome:'unavailable',terminal:true,reason:'s6-local-resources',detail:error.message}; }
    const testedAt = startedS6 + (admittedLocal ? performance.now()-waitStarted : 0);
    const budget = !releaseReturn && mode === 'expanded' ? {deadline:testedAt + EXPANDED_S6_WAIT,ms:EXPANDED_S6_WAIT}
      : estimate ? {deadline:testedAt + estimate.limit.ms,ms:estimate.limit.ms,steps:estimate.limit.steps} : undefined;
    let report;
    try {
      report = await (dependencies.runPlan ?? runPlan)(plan, {root:workspace,stateDir,reuse:!short,signal,
        budget,queueWaitMs:Math.max(0,active.admittedAt-task.readyAt),onProgress:progress=>onProgress({kind:'checks',...progress})});
    } finally { await releaseAdmitted?.(); }
    if (plan.selection) onProgress({ kind:'selection', text:selectionText({...plan.selection,reasons:{}},report) });
    if (report.status === 'budget-exceeded') {
      const detail = 'Исчерпан бюджет S6. Отчёт: ' + (report.reportPath ?? report.id);
      return mode === 'standard' ? overflow(detail) : { outcome:report.status, terminal:true, reason:'s6-expanded-timeout', detail };
    }
    if (!releaseReturn && mode === 'expanded' && report.status === 'passed'
        && !matchingExpandedLocalReport(report,plan,active.materialSha))
      return { outcome:'unavailable', terminal:true, reason:'s6-expanded-invalid-proof' };
    return { outcome:report.status, evidence:{...localEvidence(report),materialSha:active.materialSha} };
  };
  let ownedAdmission = null;
  const heartbeat = setInterval(() => {
    if (ownedAdmission && ['sync', 'testing'].includes(ownedAdmission.phase)) queue.dispatch({ id: `finish:${randomUUID()}`, type: 'heartbeat',
      issue: event.issue, token: ownedAdmission.token }).catch(() => {});
  }, Math.min(60000, Math.max(1000, queue.leaseMs / 3))); heartbeat.unref();
  const completeTask = async task => ({ action: 'merged', task,
    bookkeeping: await finishBookkeeping({ queue, api, git, review, eventId: event.id, issue: event.issue }) });
  let sequence = 0;
  try {
    const prepared = await prepareReady(event);
    if (prepared) return prepared;
    let expandedAfterOverflow = false;
    while (!signal?.aborted && clock() - started < maxWaitMs) {
      current = (await queue.store.read()).state;
      ownedAdmission = current.active?.issue === event.issue ? current.active : null;
      const admittedAt = ownedAdmission?.admittedAt ?? clock();
      const readyAt = current.tasks[event.issue]?.readyAt ?? admittedAt;
      onProgress({ kind: 'queue', issue: event.issue, ...queueSummary(current), elapsedMs:Math.max(0,admittedAt-readyAt) });
      if (current.tasks[event.issue]?.status === 'S8-merged') return completeTask(current.tasks[event.issue]);
      if (!current.tasks[event.issue]?.queued && current.active?.issue !== event.issue) {
        const task=current.tasks[event.issue];
        return {action:'returned',task,reason:task?.reason};
      }
      const own = current.active?.issue === event.issue;
      // Waiting agents observe only; they never reconcile somebody else's task.
      if (current.active && !own) {
        await (dependencies.sleep ?? (ms => new Promise(resolve => setTimeout(resolve, ms))))(pollMs, signal);
        continue;
      }
      const result = await reconcileQueue({ queue, api, git, activated: true, eventId: `${event.id}:finish:${++sequence}`, worker: event.worker ?? 'finish',
        ...(own ? { synchronize, runS6 } : {}), requestReview: context => review.requestReview(context), readReviewResult: context => review.readReviewResult(context) });
      if (result.action === 'admission-lost') {
        // A hosted coordinator may have merged after our snapshot and invalidated our fence.
        current = (await queue.store.read()).state;
        if (current.tasks[event.issue]?.status === 'S8-merged') {
          onProgress({ kind: 'transition', action: 'already-completed', issue: event.issue });
          return completeTask(current.tasks[event.issue]);
        }
      }
      onProgress({ kind: 'transition', action: result.action, reason: result.reason });
      if (own && result.action === 'returned' && result.reason === 's6-budget-expansion' && !expandedAfterOverflow && !signal?.aborted) {
        expandedAfterOverflow = true;
        ownedAdmission = null;
        const resumed = await prepareReady({...event,id:event.id + ':expanded-ready'});
        if (resumed) return resumed;
        continue;
      }
      if (own && result.action === 'returned') return { ...result,
        bookkeeping: await finishBookkeeping({ queue, api, git, review, eventId: event.id, issue: event.issue }) };
      if (['admitted', 'synchronized', 'review', 'ready-to-merge', 'merged', 'expired', 'review-return-already-applied'].includes(result.action)) continue;
      await (dependencies.sleep ?? (milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))))(pollMs, signal);
    }
    return { action: signal?.aborted ? 'interrupted' : 'waiting', summary: queueSummary((await queue.store.read()).state) };
  } finally { clearInterval(heartbeat); }
}

/** The injected dependencies make the exact binding testable without GitHub, HACS or a checkout.
 * All default execution is offline planning; supplying a config file cannot activate it.
 */
export async function executeRemoteCommand({ command, config = {}, event = {}, execute = false, env = process.env, dependencies = {}, signal, onProgress } = {}) {
  if (!commands.has(command)) throw Error('Unknown remote command; use --help');
  if (typeof event.id !== 'string' || !/^[A-Za-z0-9:-]+$/.test(event.id)) throw Error('Stable alphanumeric/colon/hyphen delivery id required');
  const enabled = activation(config, execute, env);
  if (!enabled) return { planned: true, offline: true, command, eventId: event.id,
    issue: event.issue ?? null, candidate: event.candidate ?? null,
    requiredActivation: ['--execute', 'config.enabled=true', 'HP_PROCESS_NEXT_ACTIVATE=1'],
    note: 'No API/Git calls or tests were performed. Execute uses current remote state and immutable identities.' };
  const tokenName = config.github?.tokenEnv ?? 'GH_TOKEN';
  if (!/^[A-Z][A-Z0-9_]*$/.test(tokenName)) throw Error('Use a credential environment-variable name');
  if (!dependencies.api && !env[tokenName]) throw Error(`Missing credential environment variable ${tokenName}`);
  const api = dependencies.api ?? new GitHubClient({ owner: config.owner, repo: config.repo, token: env[tokenName], activated: true });
  const git = dependencies.git ?? new ReleaseGitAdapter({ cwd: config.workspace, remote: config.git?.remote ?? 'origin',
    dev: config.git?.dev ?? 'dev', activated: true });
  const queue = dependencies.queue ?? new QueueController(new GitHubQueueStore(api, {
    branch: config.queue?.branch ?? 'process-state', path: config.queue?.path ?? 'queue.json' }), { backoffMs: 250 });
  const releaseStore = dependencies.releaseStore ?? new GitHubQueueStore(api, {
    branch: config.release?.branch ?? 'process-release-state', path: config.release?.path ?? 'releases.json', initial: initialReleaseState,
    tooLargeAdvice: 'move finished releases out with "release archive"' });
  const review = dependencies.review ?? new WorkflowReviewAdapter({ api, ...config.review });
  const refreshCiStatus = async () => {
    const { state } = await releaseStore.read();
    return (dependencies.publishCiStatus ?? publishCiStatus)({ api, git,
      published: state.published.stable, evidence: previousEvidence(state),
      branch: config.release?.branch ?? 'process-release-state',
      legacyEvidence: JSON.parse(await readFile(new URL('./evidence/ci-v1.83.1.json', import.meta.url), 'utf8')) });
  };
  const owner = config.ownerLogin ?? config.owner;
  if (command === 'ci-status') return refreshCiStatus();
  if (command === 'archive-releases') return archiveReleases(releaseStore);
  if (command === 'release-record') return readReleaseRecord(releaseStore, event.candidate);
  if (command === 'status') { const state = (await queue.store.read()).state; return { summary: queueSummary(state), task: event.issue ? state.tasks[event.issue] ?? null : undefined }; }
  if (command === 'finish') return finishTask({ config, event, queue, api, git, review, dependencies, signal, onProgress });
  if (command === 'reconcile-completions') return finishBookkeeping({ queue, api, git, review, eventId: event.id, issue: event.issue, publishReviews: true });
  if (command === 'dev-webhook') return notifyDevWebhook({ queue, activated: true, url: env.HP_HA_DEV_WEBHOOK,
    eventId: `${event.id}:${randomUUID()}`, fetchImpl: dependencies.fetchImpl });
  if (command === 'initialize-queue' || command === 'initialize-release')
    return (command === 'initialize-queue' ? queue.store : releaseStore).initialize({ baseSha: event.baseSha, confirmed: event.confirmed });
  if (['owner-decision', 'label', 'ready', 'enqueue'].includes(command)) {
    let issue = await api.getIssue(event.issue);
    const ready = ['ready', 'enqueue'].includes(command);
    if (ready && await git.remoteHead(event.branch) !== event.materialSha)
      throw Error('Ready material differs from the current task branch');
    if (ready) issue = await initializeMissingTrack(api, issue, event.track ?? event.ownerDecision?.track);
    if (command === 'owner-decision' && !event.ownerDecision) throw Error('Explicit attributed owner decision required');
    const result = await handleGithubEvent({ event: { ...event, kind: ['ready', 'enqueue'].includes(command) ? 'ready' : 'label' },
      issue, queue, owner, ownerDecision: event.ownerDecision, activated: true });
    if (result.action === 'spec-review-required') return reconcileSpecReview({ queue, api, git, issue, eventId: event.id, activated: true,
      requestReview: context => review.requestReview(context), readReviewResult: context => review.readReviewResult(context) });
    return result;
  }
  if (['admit', 'heartbeat', 'synchronized', 's6-complete', 'return', 'expire'].includes(command)) {
    if (command === 'synchronized') {
      const state = (await queue.store.read()).state, task = state.tasks[event.issue];
      if (!task || await git.remoteHead(git.dev) !== event.expectedBase || await git.remoteHead(task.branch) !== event.materialSha)
        throw Error('Synchronization differs from current dev/task heads');
      const material = await (dependencies.inspectMaterial ?? inspectTaskMaterial)(git, event.expectedBase, event.materialSha);
      event = { ...event, ...material, review: task.releaseTag ? await git.publishedReturnReview({ task, ...material }) : null };
    }
    if (command === 's6-complete' && event.outcome === 'passed' && !event.evidence) throw Error('Attach the actual S6 runner receipt');
    return { state: await queue.dispatch({ ...event, type: command }) };
  }
  if (command === 'reconcile-merged') return reconcileMergedLabel({ queue, api, issue: await api.getIssue(event.issue), activated: true });
  if (command === 'dev-build-complete') {
    const source = await git.remoteHead('dev-build'); await git.ensureCommit(source);
    const marker = JSON.parse(await git.git(['show', `${source}:DEV-BUILD.json`]));
    const snapshot = (await queue.store.read()).state, task = snapshot.tasks[event.issue];
    if (task?.status !== 'S8-merged' || !sha(marker.source)) throw Error('Actual dev-build publication required');
    await git.ensureCommit(marker.source);
    await git.assertAncestor(task.mergedSha, marker.source);
    let state = snapshot;
    if ((env.HP_HA_DEV_WEBHOOK || event.webhookPending) && snapshot.devWebhook?.integrationTree !== marker.integrationTree)
      state = await queue.dispatch({ id: `${event.id}:webhook`, type: 'dev-webhook',
        sourceSha: marker.source, integrationTree: marker.integrationTree, status: 'pending' });
    for (const covered of Object.values(snapshot.tasks).filter(item => item.status === 'S8-merged' && item.devBuild?.status === 'pending')) {
      try { await git.assertAncestor(covered.mergedSha, marker.source); } catch { continue; }
      state = await queue.dispatch({ id: `${event.id}:${covered.issue}`, type: 'dev-build', issue: covered.issue, materialSha: covered.mergedSha, status: 'published', notify: covered.issue === event.issue });
    }
    return { state };
  }
  if (['reconcile', 'merge', 'review-complete'].includes(command)) {
    const active = (await queue.store.read()).state.active;
    if (command === 'merge' && active?.phase !== 'ready-to-merge') throw Error('Only an accepted admission can merge');
    if (command === 'review-complete' && active?.phase !== 'review') throw Error('No matching active review');
    if (command !== 'reconcile' && (event.issue !== active.issue || event.token !== active.token)) throw Error('Admission identity differs');
    return reconcileQueue({ queue, api, git, activated: true, worker: event.worker ?? 'github-coordinator', eventId: event.id,
      requestReview: context => review.requestReview(context), readReviewResult: context => review.readReviewResult(context) });
  }
  if (command === 'release-event') {
    if (['published', 'delivery-verified', 'publication-started', 'publication-failed', 'release-prepared', 'completion-step', 'announcement', 'ship-review-prepared', 'ship-review-result'].includes(event.type))
      throw Error('Use the publication/observation command for actual delivery evidence');
    if (event.type === 'create') {
      const { state } = await releaseStore.read(), source = await git.resolveSource({ kind: event.kind, published: state.published });
      if (source.sourceSha !== event.sourceSha) throw Error('Candidate source differs from the selected release source');
      const data = await (dependencies.prepareReleaseData ?? prepareReleaseData)({ git, candidateSha: source.sourceSha,
        baseSha: state.published.stable?.sha ?? null, kind: event.kind, tag: event.tag, texts: false,
        previousMembership: event.kind !== 'hotfix' ? state.candidates[state.published.beta?.id]?.membership : undefined,
        tasks: Object.values((await queue.store.read()).state.tasks) });
      event = { ...event, ...data };
      // Worktree creation is explicit, separate from state delivery retries.
    }
    if (event.type === 'fix') {
      const { state } = await releaseStore.read(), candidate = state.candidates[event.candidate];
      if (!candidate) throw Error(unknownCandidate(state, event.candidate));
      const data = await (dependencies.prepareReleaseData ?? prepareReleaseData)({ git, candidateSha: event.sha,
        baseSha: candidate.membership?.base ?? state.published.stable?.sha ?? null, kind: candidate.kind, texts: false,
        previousMembership: candidate.membership,
        tasks: Object.values((await queue.store.read()).state.tasks) });
      event = { ...event, ...data };
    }
    return { state: await releaseDispatch(releaseStore, event) };
  }
  if (command === 'measurement-baseline') {
    const stable = (await releaseStore.read()).state.published.stable;
    if (!stable) return { status: 'absent', diagnostic: true, reason: 'No published stable measurement source recorded' };
    const path = resolve(config.workspace, event.path ?? `process-next/.state/baselines/${stable.tag}.json`);
    const outputTree = resolve(config.workspace, 'artifacts/process-next');
    if (!relative(outputTree, path).startsWith('..')) throw Error('Baseline must be stored outside the current measurement outputs');
    let measurement;
    try { measurement = await readPublishedMeasurement(api, { tag: stable.tag, sha: stable.sha }); }
    catch (error) { return { status: 'absent', diagnostic: true, reason: error.message }; }
    await mkdir(dirname(path), { recursive: true }); await writeFile(path, JSON.stringify(measurement, null, 2) + '\n');
    return { status: 'downloaded', tag: stable.tag, sha: stable.sha, path };
  }
  let state = (await releaseStore.read()).state, candidate = state.candidates[event.candidate];
  if (!candidate) throw Error(unknownCandidate(state, event.candidate));
  const observeDelivery = async ({ candidate: item, assetName = 'houseplan.zip' }) => {
    let verifier = dependencies.verifier;
    if (!verifier && config.hacs?.mode === 'instance') {
      const tokenEnv = config.hacs?.tokenEnv, url = config.hacs?.url || env.HA_URL;
      if (!tokenEnv || !/^[A-Z][A-Z0-9_]*$/.test(tokenEnv) || !url || !env[tokenEnv])
        throw Error('Explicit HACS instance observation requires its URL and token environment variable');
      verifier = new HacsDeliveryVerifier({ github: api, hacs: new HacsClient({ url, token: env[tokenEnv] }) });
    }
    verifier ??= new ReleaseDiscoveryVerifier({ github: api });
    const request = { repository: `${config.owner}/${config.repo}`, tag: item.tag, kind: item.kind,
      assetName, expectedDigest: item.publication.artifactDigest, signal, onProgress };
    return verifier.wait ? verifier.wait(request) : verifier.verify(request);
  };
  const complete = async item => {
    const update = async change => {
      state = await releaseDispatch(releaseStore, { ...change, id: `${event.id}:completion:${randomUUID()}` });
      return state.candidates[item.id];
    };
    const completion = await completePublishedRelease({ candidate: item, api, git, verifyDelivery: observeDelivery,
      onUpdate: update, onProgress,
      returnToDev: dependencies.returnToDev ?? (async ({ candidate: released, previous }) => returnPublishedHistory({
        candidate: released, previous, api, git, queue, config: { ...config, returnIssue: event.returnIssue ?? config.returnIssue },
        onUpdate: update, onProgress, signal,
        finish: async ({ config: localConfig, event: returnEvent, prepareEnvironment }) => {
          const localGit = new ReleaseGitAdapter({ cwd: localConfig.workspace, remote: git.remote, dev: git.dev, activated: true });
          return finishTask({ config: localConfig, event: returnEvent, queue, api, git: localGit, review, signal, onProgress,
            dependencies: { prepareEnvironment, s6Resources: dependencies.s6Resources } });
        } })),
      announce: dependencies.announce ?? (({ candidate: released, persist }) => {
        const tokenEnv = config.telegram?.tokenEnv ?? 'TELEGRAM_BOT_TOKEN', chatEnv = config.telegram?.chatEnv ?? 'TELEGRAM_CHAT_ID';
        if (![tokenEnv, chatEnv].every(name => /^[A-Z][A-Z0-9_]*$/.test(name))) throw Error('Use Telegram credential environment-variable names');
        return completeStableAnnouncement({ candidate: released, github: api, git,
          approvedTelegramRuSha256: command === 'complete-release' ? event.approvedTelegramRuSha256 : undefined,
          token: env[tokenEnv], chat: env[chatEnv], persist, retryAmbiguous: event.retryAmbiguousAnnouncement === true,
          fetchImpl: dependencies.fetchImpl });
      }) });
    let ciStatus;
    if (['stable', 'hotfix'].includes(item.kind) || item.evidence) {
      try { ciStatus = await refreshCiStatus(); }
      catch (error) { ciStatus = { status: 'unavailable', diagnostic: true, reason: String(error?.message ?? error).slice(0, 1200) }; }
    }
    let archive;
    if (item.kind === 'stable' && completion.status === 'completed') {
      // The release is already complete: a refused move waits for the next stable or for "release archive".
      try { archive = await archiveReleases(releaseStore); }
      catch (error) { archive = { status: 'unavailable', diagnostic: true, reason: String(error?.message ?? error).slice(0, 1200) }; }
      onProgress?.({ phase: 'archive', status: archive.status, tag: item.tag });
    }
    return { published: true, completion, ...(archive ? { archive } : {}), ...(ciStatus ? { ciStatus } : {}),
      ...(item.evidence ? { evidence: renderEvidence(item.evidence) } : {}), state: (await releaseStore.read()).state };
  };
  if (command === 'complete-release' || command === 'close-included'
    || command === 'publish-prepared' && candidate.status === 'published') return complete(candidate);
  const shipReview = async () => {
    if (candidate.kind !== 'beta') throw Error('Batch ship review belongs to the beta candidate');
    state = await ensureShipReview({ candidate: { ...candidate, tag: candidate.tag ?? event.tag }, store: releaseStore, dispatch: change => releaseDispatch(releaseStore, change),
      queue, git, api, review, config, dependencies, signal, onProgress });
    candidate = state.candidates[candidate.id];
  };
  if (command === 'review-release') {
    await shipReview();
    return { reviewed: true, candidate: candidate.id, result: state.shipReviews[candidate.shipReview.requestId].result };
  }
  if (command === 'return-to-dev') {
    const prepared = await git.prepareDevReturn({ candidate, issue: event.issue, branch: event.branch, worktree: event.worktree });
    if (prepared.alreadyIncluded) {
      const verified = await git.verifyDevReturn(candidate.sha);
      return { ...prepared, state: await releaseDispatch(releaseStore, { id: event.id, type: 'port-completed', candidate: candidate.id, fixSha: candidate.sha, devSha: verified.devSha }) };
    }
    const issue = await initializeMissingTrack(api, await api.getIssue(event.issue), 'show');
    const tracks = (issue.labels ?? []).map(label => typeof label === 'string' ? label : label.name).filter(label => /^track:(ship|show|ask)$/.test(label));
    if (tracks.length !== 1) throw Error('Resolve conflicting track labels');
    prepared.task.track = tracks[0].slice(6);
    return { ...prepared, queue: await queue.dispatch({ id: event.id, type: 'enqueue', task: prepared.task }) };
  }
  if (command === 'publish-prepared') {
    const resumingPublication = ['publishing', 'publication-retry'].includes(candidate.status);
    if (!resumingPublication && event.reportPath) {
      const report = await readRunnerReport(resolve(config.workspace ?? '.', event.reportPath));
      state = await releaseDispatch(releaseStore, { id: `${event.id}:runner-report`, type: 'runner-report', candidate: candidate.id, report });
      candidate = state.candidates[candidate.id];
    }
    if (!resumingPublication && ['beta', 'stable'].includes(candidate.kind) && (event.reportPath || event.metricsPath)) {
      const metrics = await readReleaseMetrics({ root: config.workspace ?? '.', sha: candidate.sha, path: event.metricsPath });
      if (metrics) {
        state = await releaseDispatch(releaseStore, { id: `${event.id}:metrics`, type: 'metrics', candidate: candidate.id, sha: candidate.sha, report: metrics });
        candidate = state.candidates[candidate.id];
      }
    }
    const tag = candidate.tag ?? event.tag;
    const data = candidate.releaseData ?? await (dependencies.prepareReleaseData ?? prepareReleaseData)({ git, candidateSha: candidate.sha,
      baseSha: candidate.membership?.base ?? state.published.stable?.sha ?? null, kind: candidate.kind, tag,
      previousMembership: candidate.membership,
      tasks: Object.values((await queue.store.read()).state.tasks) });
    state = await releaseDispatch(releaseStore, { id: `${event.id}:prepared:${randomUUID()}`, type: 'release-prepared',
      candidate: candidate.id, sha: candidate.sha, data });
    candidate = state.candidates[candidate.id];
    if (candidate.kind === 'beta' && !resumingPublication) await shipReview();
    const reviewArtifacts = await (dependencies.prepareShipReviewArtifacts ?? preparePublicationShipReviewArtifacts)({
      root: config.workspace, candidate: { ...candidate, tag }, records: state.shipReviews,
      github: api, resuming: resumingPublication });
    if (candidate.kind === 'stable' && event.artifacts)
      throw Error('Stable publication uses the checked release asset set, not custom asset overrides');
    const artifacts = [...(event.artifacts ?? preparePublicationArtifacts({ root: config.workspace,
      packageResult: JSON.parse(await readFile(resolve(config.workspace, event.packagePath ?? 'artifacts/process-next/package.json'), 'utf8')),
      candidate: { ...candidate, tag } })).filter(item => !reviewArtifacts.some(reviewArtifact => reviewArtifact.name === item.name)), ...reviewArtifacts];
    const body = candidate.kind === 'stable'
      ? appendSiteReleaseNotes(candidate.releaseData.body, JSON.parse(await readFile(
          artifacts.find(asset => asset.name === 'houseplan-site-' + tag.slice(1) + '.json').path, 'utf8')))
      : candidate.releaseData.body;
    const expectedMain = event.expectedMain ?? (candidate.kind === 'beta' ? undefined : await git.remoteHead('main'));
    if (candidate.status !== 'published' && candidate.status !== 'publishing') {
      state = await releaseDispatch(releaseStore, { id: `${event.id}:started:${state.revision}`, type: 'publication-started',
        candidate: candidate.id, sha: candidate.sha, tag });
      candidate = state.candidates[candidate.id];
    }
    if (event.tag && candidate.tag !== event.tag) throw Error('Publication retry cannot change the tag');
    const publisher = dependencies.publisher ?? new ReleasePublisher({ github: api, git, activated: true });
    try {
      const result = await publisher.publish({ candidate, tag: candidate.tag, artifacts, body, expectedMain,
        measurementPath: event.measurementPath ?? (candidate.kind === 'stable' ? resolve(config.workspace, 'artifacts/process-next/measurement.json') : undefined) });
      if (!result.published) throw Error('Publication has no actual evidence');
      if (candidate.status !== 'published') state = await releaseDispatch(releaseStore, {
        id: `${event.id}:published`, type: 'published', candidate: candidate.id, sha: candidate.sha, evidence: result.evidence });
      return { ...result, ...await complete(state.candidates[candidate.id]) };
    } catch (error) {
      // If the final state write lost its response, preserve observed publication rather than reverting it.
      const latestState = (await releaseStore.read()).state, latest = latestState.candidates[candidate.id];
      if (latest.status === 'publishing') await releaseDispatch(releaseStore, { id: `${event.id}:failed:${latestState.revision}`, type: 'publication-failed',
        candidate: candidate.id, sha: candidate.sha, reason: error.message });
      throw error;
    }
  }
  if (command === 'verify-delivery') {
    if (candidate.status !== 'published') throw Error('Publish the candidate before observing release delivery');
    const evidence = await observeDelivery({ candidate, assetName: event.assetName });
    if (evidence.status === 'waiting') return evidence;
    return { evidence, state: await releaseDispatch(releaseStore, { id: event.id, type: 'delivery-verified', candidate: candidate.id, evidence }) };
  }
  throw Error('Unsupported release operation');
}

export async function main(args = process.argv.slice(2)) {
  if (args.includes('--help') || !args.length) { process.stdout.write(help); return; }
  const [command, ...flags] = args, options = {};
  for (let index = 0; index < flags.length; index++) {
    const flag = flags[index];
    if (['--plan', '--execute'].includes(flag)) options[flag.slice(2)] = true;
    else if (['--config', '--event'].includes(flag) && flags[index + 1] && !flags[index + 1].startsWith('--')) options[flag.slice(2)] = flags[++index];
    else throw Error('Unknown/incomplete argument; credentials belong in environment variables');
  }
  if (options.plan && options.execute) throw Error('Choose --plan or --execute');
  if (!options.config || !options.event) throw Error('--config and --event JSON files required');
  const [config, event] = await Promise.all([options.config, options.event].map(async path => JSON.parse(await readFile(path, 'utf8'))));
  const result = await executeRemoteCommand({command,config,event,execute:options.execute === true,
    dependencies:{s6Resources:runtimeS6Resources()}});
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  main().catch(error => { process.stderr.write(error.message + '\n'); process.exitCode = 1; });

