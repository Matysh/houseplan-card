import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { executeRemoteCommand, WorkflowReviewAdapter, finishTask, initializeMissingTrack } from '../remote.mjs';
import { MemoryQueueStore, QueueController, StateConflict, reduceQueue } from '../lib/queue.mjs';
import { initialReleaseState, reduceRelease, ReleasePublisher } from '../lib/release.mjs';
import { prepareShipReviewArtifacts } from '../lib/ship-review-artifacts.mjs';
import { reconcileQueue } from '../lib/coordinator.mjs';
import { GitHubClient } from '../lib/github.mjs';
import { siteReleasePaths, SITE_RELEASE_NOTES } from '../lib/site-release.mjs';
import { digest, outputIdentity, ResultStore, writeJson } from '../lib/storage.mjs';
import { runnerEnvironment } from '../lib/runner.mjs';
import { s6PlanIdentity, s6StepIdentity } from '../lib/s6-budget.mjs';
import { expandedBrowserPrerequisite } from '../lib/s6-expanded.mjs';
import { ENVIRONMENT_FAILURE } from '../../scripts/browser-attestation.mjs';

const A = 'a'.repeat(40), B = 'b'.repeat(40), C = 'c'.repeat(40), D = 'd'.repeat(64);
const config = { enabled: true, owner: 'owner', repo: 'repo' }, env = { HP_PROCESS_NEXT_ACTIVATE: '1' };
const ownerDecision = { decisionId: 'owner1', source: 'chat', sourceRef: 'chat:test#owner1', decisionText: 'Use ship', track: 'ship' };
const context = { requestId: 'review:1:tick-admit', active: { issue: 1, expectedBase: A, materialSha: B }, task: { track: 'show', ownerAssigned: true, s6: { results: ['passed'] } } };
function reviewApi({ comments = [], runs = [], artifact = null } = {}) {
  const writes = [], reads = [];
  return { root: '/repos/owner/repo', writes, reads, request: async (method, path, body) => {
    if (method !== 'GET') { writes.push({ path, body }); return null; }
    reads.push(path);
    return path.includes('/comments') ? comments : path.includes('/artifacts') ? { artifacts: artifact ? [{ id: 41, name: 'review-result' }] : [] } : { workflow_runs: runs };
  } };
}
function trustedReport(verdict = 'accepted', extra = {}) {
  return { user: { login: 'github-actions[bot]' }, html_url: 'https://example.test/report',
    body: '<!-- process-next-review:review:1:tick-admit -->\n```json\n' + JSON.stringify({ requestId: context.requestId, materialSha: B, verdict, ...extra }) + '\n```\nReview text' };
}

test('default remote planning is offline even with enabled config and credentials', async () => {
  let calls = 0;
  const result = await executeRemoteCommand({ command: 'merge', config, event: { id: 'plan', issue: 1 },
    env: { ...env, GH_TOKEN: 'secret-value' }, dependencies: { api: { getIssue: () => { calls++; } } } });
  assert.equal(result.offline, true); assert.equal(calls, 0); assert.ok(!JSON.stringify(result).includes('secret-value'));
});

test('execution needs both explicit activations and credentials come only from env', async () => {
  for (const [conf, environment] of [[{ ...config, enabled: false }, env], [config, {}]])
    await assert.rejects(executeRemoteCommand({ command: 'admit', config: conf, env: environment, event: { id: 'a' }, execute: true }), /disabled/);
  await assert.rejects(executeRemoteCommand({ command: 'admit', config, env, event: { id: 'a' }, execute: true }), /Missing credential/);
});

test('ci-status uses the latest stable evidence without requiring a candidate or running a test plan', async () => {
  const stable = { id: 'published-stable', sha: B, tag: 'v1.99.0', runner: { id: 'real-run' } };
  const releaseStore = new MemoryQueueStore(initialReleaseState({ stable })), api = {}, git = {};
  let received;
  const result = await executeRemoteCommand({ command: 'ci-status', config: { ...config, release: { branch: 'public-release-state' } },
    event: { id: 'ci-refresh' }, env, execute: true,
    dependencies: { api, git, releaseStore,
      queue: { store: { read: () => { throw Error('CI status does not need the task queue'); } } },
      runPlan: () => { throw Error('CI status must not run tests'); },
      publishCiStatus: async value => { received = value; return { status: 'published', tag: value.published.tag }; } } });
  assert.deepEqual(result, { status: 'published', tag: 'v1.99.0' });
  assert.deepEqual(received.published, stable); assert.equal(received.api, api); assert.equal(received.git, git);
  assert.equal(received.branch, 'public-release-state');
  assert.match(JSON.stringify(received.legacyEvidence), /v1\.83\.1/);
  await assert.rejects(executeRemoteCommand({ command: 'ci-status', config, event: { id: 'ci-failed' }, env, execute: true,
    dependencies: { api, git, releaseStore, publishCiStatus: async () => { throw Error('Metadata transport failed'); } } }), /Metadata transport failed/);
});

test('stable and hotfix completion stay completed when public CI metadata cannot be refreshed', async () => {
  for (const kind of ['stable', 'hotfix']) {
    const initial = readyRelease(), item = initial.candidates.beta1;
    item.kind = kind; item.runner.event = kind; item.status = 'published'; item.tag = 'v1.99.0';
    item.membership = { schema: 1, candidate: B, base: A, issues: [] };
    item.publication = { sha: B, tag: item.tag, artifactDigest: D };
    item.delivery = { hacsAvailable: true, tag: item.tag, artifactDigest: D };
    item.completion = { issues: { status: 'completed' }, 'retire-beta': { status: 'not-required' },
      'return-to-dev': { status: 'completed', devSha: C } };
    initial.active = null;
    // Resuming older bookkeeping must advertise the latest published stable.
    initial.published.stable = { id: 'newer', tag: 'v1.99.1', sha: C, runner: { id: 'latest-run' } };
    const releaseStore = new MemoryQueueStore(initial); let refreshes = 0;
    const result = await executeRemoteCommand({ command: 'complete-release', config, env, execute: true,
      event: { id: `finish-${kind}`, candidate: 'beta1' }, dependencies: { api: {}, git: {}, releaseStore,
        announce: async () => ({ status: 'not-required' }),
        runPlan: () => { throw Error('No tests during metadata refresh'); },
        publishCiStatus: async ({ published }) => {
          refreshes++; assert.equal(published.sha, C); assert.equal(published.runner.id, 'latest-run');
          throw Error('Public status temporarily unavailable');
        } } });
    assert.equal(refreshes, 1); assert.equal(result.published, true); assert.equal(result.completion.status, 'completed');
    assert.deepEqual(result.completion.pending, []);
    assert.deepEqual(result.ciStatus, { status: 'unavailable', diagnostic: true, reason: 'Public status temporarily unavailable' });
    assert.equal(result.state.candidates.beta1.status, 'published'); assert.equal(result.state.candidates.beta1.runner.ready, true);
    assert.deepEqual(result.state.candidates.beta1.diagnostics, initial.candidates.beta1.diagnostics);
  }
});

test('durable exact-material artifact is read without writes and prevents another model run', async () => {
  const artifact = { issue: 1, kind: 'code', requestId: context.requestId, materialSha: B, verdict: 'accepted', report: { summary: 'accepted' } };
  const runs = [{ id: 11, display_title: `Code ${context.requestId}`, status: 'completed', conclusion: 'failure' }];
  const api = reviewApi({ runs, artifact }), review = new WorkflowReviewAdapter({ api, readArtifact: async () => artifact });
  assert.equal((await review.readReviewResult(context)).verdict, 'accepted');
  assert.equal((await review.requestReview(context)).requested, false); assert.equal(api.writes.length, 0);
  const wrong = new WorkflowReviewAdapter({ api, readArtifact: async () => ({ ...artifact, materialSha: C }) });
  await assert.rejects(wrong.readReviewResult(context), /different material/);
});

test('concurrent readers never publish; the completed coordinator publisher creates one report and one outside issue', async () => {
  const comments = [], issues = [], writes = [], run = { id: 11, display_title: `Code ${context.requestId}`, status: 'in_progress', html_url: 'https://example.test/run/11' };
  const receipt = { issue: 1, kind: 'code', requestId: context.requestId, materialSha: B, base: A, verdict: 'accepted',
    markdown: 'Detailed independent review', report: { outsideFindings: [{ title: 'Separate defect', problem: 'Another operation can lose data', evidence: 'other.mjs:10', suggestedFix: 'Keep both updates' }] } };
  const api = { root: '/repos/owner/repo', owner: 'owner', request: async (method, path, body) => {
    if (method !== 'GET') writes.push({ method, path, body });
    if (path.includes('/artifacts')) return { artifacts: [{ id: 41, name: 'review-result' }] };
    if (path.includes('/actions/runs/11')) return { ...run };
    if (path.includes('/actions/workflows/')) return { workflow_runs: [{ ...run }] };
    if (path.includes('/comments')) return structuredClone(comments);
    if (method === 'GET') return structuredClone(issues);
    if (method === 'POST' && path.endsWith('/issues')) {
      const issue = { number: issues.length + 100, ...body }; issues.push(issue); return issue;
    }
    throw Error(`Unexpected ${method} ${path}`);
  }, comment: async (_issue, body) => {
    const comment = { id: comments.length + 1, body, user: { login: 'github-actions[bot]' } };
    comments.push(comment); return comment;
  } };
  const adapter = new WorkflowReviewAdapter({ api, readArtifact: async () => receipt });
  const record = { issue: 1, kind: 'code', requestId: context.requestId, materialSha: B, expectedBase: A, runId: 11 };
  await Promise.all([adapter.readReviewResult(context), adapter.readReviewResult(context), adapter.publishCompletedReview(record)]);
  assert.equal(comments.length, 0); assert.equal(issues.length, 0); assert.equal(writes.length, 0);
  run.status = 'completed';
  await Promise.all([adapter.readReviewResult(context), adapter.publishCompletedReview(record), adapter.readReviewResult(context)]);
  assert.equal(comments.length, 1); assert.equal(issues.length, 1); // report includes confirmed links to separately filed defects
  const firstBodies = comments.map(comment => comment.body);
  await adapter.publishCompletedReview(record);
  assert.deepEqual(comments.map(comment => comment.body), firstBodies); assert.equal(issues.length, 1);
  assert.ok(writes.every(write => !write.path.includes('/dispatches') && !write.path.includes('/rerun')));
});

test('pending workflow prevents redispatch, missing workflow gets pinned inputs and S6 receipt', async () => {
  const pending = reviewApi({ runs: [{ display_title: `Код-ревью задачи #1 · ${context.requestId}`, status: 'in_progress' }] });
  assert.equal((await new WorkflowReviewAdapter({ api: pending }).requestReview(context)).observed.pending, true);
  assert.equal(pending.writes.length, 0);
  const api = reviewApi(); await new WorkflowReviewAdapter({ api }).requestReview(context);
  assert.deepEqual(api.writes[0].body.inputs, { issue: '1', base: A, head: B, track: 'show', requestId: context.requestId,
    kind: 'code', patchId: '', receipts: JSON.stringify([context.task.s6]) });
});

test('completed workflow without report is incomplete; owner ship cannot dispatch', async () => {
  const api = reviewApi({ runs: [{ display_title: `Code ${context.requestId}`, status: 'completed' }] });
  assert.equal((await new WorkflowReviewAdapter({ api }).readReviewResult(context)).verdict, 'incomplete');
  await assert.rejects(new WorkflowReviewAdapter({ api }).requestReview({ ...context, task: { track: 'ship', ownerAssigned: true, ownerDecision } }), /never requests/);
});

function queueHarness() {
  const store = new MemoryQueueStore(), queue = new QueueController(store, { clock: () => 100 });
  const originalRead = store.read.bind(store); store.read = async () => ({ ...await originalRead(), headSha: C });
  store.branch = 'process-state'; store.path = 'queue.json';
  const issue = { number: 1, state: 'open', labels: ['S6-in-progress', 'track:show'] }, actions = [];
  const api = { root: '/repos/owner/repo', getIssue: async () => structuredClone(issue),
    moveStatus: async (_number, status) => { issue.labels = issue.labels.filter(label => !/^S\d-/.test(label)).concat(status); } };
  const git = { dev: 'dev', remoteHead: async branch => branch === 'dev' ? A : B,
    ensureCommit: async () => {}, assertAncestor: async () => {}, merge: async ({ fence, materialSha }) => {
      actions.push('merge'); const before = await store.read();
      const state = reduceQueue(before.state, { id: fence.eventId, type: 'merged', issue: 1, token: fence.token, materialSha, actualDevSha: materialSha }, { now: 100 });
      await store.compareAndSwap(before.version, state); return { merged: true, statePersisted: true, state };
    } };
  const dependencies = { queue, api, git, inspectMaterial: async (_git, expectedBase, materialSha) => ({ expectedBase, materialSha, patchId: 'patch', layer: issue.testLayer ?? 'product', changedFiles: issue.testLayer === 'docs' ? ['README.md'] : ['src/logic.ts'] }), review: { requestReview: async () => { actions.push('review'); },
    readReviewResult: async ({ requestId }) => ({ requestId, materialSha: B, verdict: 'accepted' }) } };
  const acquireTestLock=async()=>async()=>{};
  dependencies.s6Resources={acquireAdmitted:acquireTestLock,acquireExpansion:acquireTestLock,acquireWave:acquireTestLock};
  let count = 0;
  const command = (name, extra = {}) => executeRemoteCommand({ command: name, config, env, execute: true,
    dependencies, event: { id: `event${++count}`, issue: 1, ...extra } });
  return { store, queue, dependencies, actions, issue, command };
}

test('remote show flow binds local S6 to workflow review and atomic merge without a test runner', async () => {
  const h = queueHarness();
  await h.command('ready', { branch: 'issue/1', materialSha: B, layer: 'product' });
  await h.command('admit'); const token = (await h.store.read()).state.active.token;
  await h.command('synchronized', { token, expectedBase: A, materialSha: B });
  assert.equal((await h.command('reconcile')).action, 's6-required');
  await h.command('s6-complete', { token, materialSha: B, outcome: 'passed', evidence: { sha: B, result: 'passed' } });
  assert.equal((await h.command('reconcile')).action, 'review-requested');
  assert.equal((await h.command('review-complete', { token, verdict: 'rejected-untrusted-input' })).action, 'ready-to-merge');
  assert.equal((await h.command('merge', { token })).action, 'merged');
  assert.deepEqual(h.actions, ['review', 'merge']); assert.ok(h.issue.labels.includes('S8-merged'));
});

test('installed ship label needs no provenance and does not use individual review', async () => {
  const h = queueHarness();
  h.issue.labels = ['S6-in-progress', 'track:ship']; h.issue.testLayer = 'docs';
  await h.command('ready', { branch: 'issue/1', materialSha: B, layer: 'docs' });
  await h.command('admit'); const token = (await h.store.read()).state.active.token;
  await h.command('synchronized', { token, expectedBase: A, materialSha: B });
  assert.equal((await h.command('reconcile')).action, 'ready-to-merge');
  await h.command('merge', { token }); assert.deepEqual(h.actions, ['merge']);
});

test('queue metadata race retries the same merge without returning to S6 or rerunning review', async () => {
  const h = queueHarness();
  h.issue.labels = ['S6-in-progress', 'track:ship']; h.issue.testLayer = 'docs';
  await h.command('ready', { branch: 'issue/1', materialSha: B, layer: 'docs' }); await h.command('admit');
  const token = (await h.store.read()).state.active.token;
  await h.command('synchronized', { token, expectedBase: A, materialSha: B }); await h.command('reconcile');
  const merge = h.dependencies.git.merge; let attempts = 0;
  h.dependencies.git.merge = async args => { if (++attempts === 1) throw new StateConflict(); return merge(args); };
  assert.equal((await h.command('merge', { token })).action, 'merged'); assert.equal(attempts, 2);
  assert.deepEqual(h.actions, ['merge']);
});

test('repeated queue metadata races leave accepted material ready, not failed', async () => {
  const h = queueHarness();
  h.issue.labels = ['S6-in-progress', 'track:ship']; h.issue.testLayer = 'docs';
  await h.command('ready', { branch: 'issue/1', materialSha: B, layer: 'docs' }); await h.command('admit');
  const token = (await h.store.read()).state.active.token;
  await h.command('synchronized', { token, expectedBase: A, materialSha: B }); await h.command('reconcile');
  h.dependencies.git.merge = async () => { throw new StateConflict(); };
  assert.equal((await h.command('merge', { token })).action, 'automation-pending');
  assert.equal((await h.store.read()).state.active.phase, 'ready-to-merge');
});

function readyRelease() {
  let state = initialReleaseState();
  for (const event of [
    { type: 'create', candidate: 'beta1', kind: 'beta', branch: 'release/beta1', sourceSha: B },
    { type: 'run-started', candidate: 'beta1', sha: B },
    { type: 'runner-report', candidate: 'beta1', report: { schema: 1, id: 'r', event: 'beta', materialSha: B, materialClean: true, status: 'passed', finishedAt: '2026-11-01T00:00:00Z', reportPath: '/report.json', results: [{ id: 'test', status: 'passed' }] } },
    { type: 'metrics', candidate: 'beta1', sha: B, report: { requiresDecision: false, needsMeasurement: false } }
  ]) state = reduceRelease(state, { id: event.type, ...event });
  state = reduceRelease(state, { id: 'ship-selection', type: 'ship-review-prepared', candidate: 'beta1', packet: emptyShipPacket() });
  state = reduceRelease(state, { id: 'ship-result', type: 'ship-review-result', candidate: 'beta1', requestId: 'ship-review:empty',
    result: { kind: 'ship-batch', candidateId: 'beta1', requestId: 'ship-review:empty', materialSha: B, base: A,
      selectionDigest: 'empty', verdict: 'not-required', markdown: 'Ship-задач нет.' } });
  return state;
}
const emptyShipPacket = () => ({ schema: 1, candidateId: 'beta1', head: B, base: A, version: 'v1-beta.1',
  requestId: 'ship-review:empty', selectionDigest: 'empty', tasks: [], pending: [], reused: [] });
const authoredRelease = () => ({ membership: { schema: 1, candidate: B, base: A, tag: 'v1-beta.1', issues: [] },
  includedIssues: [], body: 'Author-written release notes', technical: { ru: 'RU', en: 'EN' }, userChangelog: null });

test('publication retry reuses checked candidate and actual evidence, including repeated transient failures', async () => {
  const store = new MemoryQueueStore(readyRelease()); let publishes = 0;
  const dependencies = { api: { root: '/repos/owner/repo' }, git: {}, releaseStore: store,
    queue: new QueueController(new MemoryQueueStore()), prepareReleaseData: async () => authoredRelease(),
    prepareShipReviewArtifacts: () => [],
    publisher: { publish: async ({ candidate }) => {
      assert.equal(candidate.runner.status, 'passed');
      if (++publishes < 3) throw Error(`Transient ${publishes}`);
      return { published: true, evidence: { sha: B, tag: 'v1-beta.1', artifactDigest: D } };
    } } };
  const call = () => executeRemoteCommand({ command: 'publish-prepared', config, env, execute: true, dependencies,
    event: { id: 'publish1', candidate: 'beta1', tag: 'v1-beta.1', artifacts: [] } });
  await assert.rejects(call(), /Transient 1/); await assert.rejects(call(), /Transient 2/);
  assert.equal((await call()).state.candidates.beta1.status, 'published');
  assert.equal(publishes, 3); assert.equal((await store.read()).state.candidates.beta1.runner.id, 'r');
});

for (const legacy of [false, true]) test(`#1415 two real publication passes preserve frozen report bytes after a lost state response (legacy=${legacy})`, async t => {
  const root = await mkdtemp(join(tmpdir(), 'hp-publication-report-retry-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const packet = { ...emptyShipPacket(), requestId: 'ship:accepted', pending: [15],
    tasks: [{ issue: 15, track: 'ship', fingerprint: D, commits: [B] }] };
  let initial = reduceRelease(readyRelease(), { id: 'accepted-selection', type: 'ship-review-prepared', candidate: 'beta1', packet });
  initial = reduceRelease(initial, { id: 'accepted-result', type: 'ship-review-result', candidate: 'beta1', requestId: packet.requestId,
    result: { kind: 'ship-batch', candidateId: 'beta1', requestId: packet.requestId, materialSha: B, base: A,
      selectionDigest: packet.selectionDigest, verdict: 'accepted', markdown: 'Принятый неизменный отчёт.' } });
  const receipt = structuredClone(initial.shipReviews[packet.requestId]);
  const store = new MemoryQueueStore(initial), cas = store.compareAndSwap.bind(store);
  let loseState = true, release = null, uploads = 0, refs = 0;
  store.compareAndSwap = async (version, state) => {
    if (loseState && state.candidates.beta1.status === 'published') {
      loseState = false; throw Error('publication state response lost');
    }
    return cas(version, state);
  };
  const bytes = new Map(), digest = value => createHash('sha256').update(value).digest('hex');
  const api = { activated: true, root: '/repos/owner/repo',
    findRelease: async () => structuredClone(release),
    createDraftRelease: async ({ tag, body }) => {
      assert.equal(release, null); release = { id: 1, tag_name: tag, body, draft: true, assets: [] }; return structuredClone(release);
    },
    uploadReleaseAsset: async (_id, artifact) => {
      assert.equal(release.draft, true); uploads++;
      const id = uploads + 1; bytes.set(id, Buffer.from(artifact.bytes)); release.assets.push({ id, name: artifact.name });
    },
    downloadAsset: async id => Buffer.from(bytes.get(id)),
    updateRelease: async (_id, patch) => { Object.assign(release, patch); return structuredClone(release); },
    verifyPublication: async ({ tag, expectedSha, assetName, expectedDigest }) => {
      assert.equal(release.draft, false); assert.equal(tag, release.tag_name); assert.equal(expectedSha, B); assert.ok(refs > 0);
      assert.equal(digest(bytes.get(release.assets.find(a => a.name === assetName).id)), expectedDigest);
      return { sha: expectedSha, tag, artifactDigest: expectedDigest };
    } };
  const git = { activated: true, publishCandidateRefs: async ({ materialSha, tag, checkOnly }) => {
    assert.equal(materialSha, B); assert.equal(tag, 'v1-beta.1'); if (!checkOnly) refs++;
  } };
  const zip = Buffer.from('unchanged checked ZIP'), zipPath = join(root, 'houseplan.zip'); await writeFile(zipPath, zip);
  const dependencies = { api, git, releaseStore: store, queue: new QueueController(new MemoryQueueStore()),
    prepareReleaseData: async () => authoredRelease(), buildShipReviewPacket: async () => structuredClone(packet),
    review: { requestReview: () => { throw Error('No paid review on publication retry'); } },
    runPlan: () => { throw Error('No product tests on publication retry'); },
    publisher: new ReleasePublisher({ github: api, git, activated: true }),
    verifier: { verify: async () => ({ discoveryAvailable: true, tag: 'v1-beta.1', artifactDigest: digest(zip) }) },
    returnToDev: async () => ({ status: 'completed', devSha: B }),
  };
  if (legacy) dependencies.prepareShipReviewArtifacts = input => prepareShipReviewArtifacts({
    ...input, candidate: { ...input.candidate, tag: null } });
  const call = id => executeRemoteCommand({ command: 'publish-prepared', config: { ...config, workspace: root }, env,
    execute: true, dependencies, event: { id, candidate: 'beta1', tag: 'v1-beta.1',
      artifacts: [{ name: 'houseplan.zip', path: zipPath, expectedDigest: digest(zip) }] } });
  await assert.rejects(call('first-publication'), /publication state response lost/);
  assert.equal(release.draft, false); assert.equal((await store.read()).state.candidates.beta1.status, 'publication-retry');
  const publishedHashes = release.assets.map(a => [a.name, digest(bytes.get(a.id))]);
  const json = JSON.parse(bytes.get(release.assets.find(a => a.name === 'SHIP-REVIEW.json').id));
  assert.equal(json.candidate.tag, legacy ? null : 'v1-beta.1');
  assert.deepEqual(json.current, receipt);
  delete dependencies.prepareShipReviewArtifacts;
  const result = await call('retry-publication');
  assert.equal(result.published, true); assert.equal(result.state.candidates.beta1.status, 'published');
  assert.equal(uploads, 3, 'the retry never uploads replacements');
  assert.deepEqual(release.assets.map(a => [a.name, digest(bytes.get(a.id))]), publishedHashes);
  assert.deepEqual((await store.read()).state.shipReviews[packet.requestId], receipt);
  for (const asset of release.assets) if (asset.name.startsWith('SHIP-REVIEW.'))
    assert.equal(digest(await readFile(join(root, 'artifacts/process-next/publication', asset.name))), digest(bytes.get(asset.id)));
});

test('release raw events cannot manufacture publication, HACS or batch review evidence', async () => {
  for (const type of ['published', 'ship-review-prepared', 'ship-review-result'])
  await assert.rejects(executeRemoteCommand({ command: 'release-event', config, env, execute: true,
    event: { id: 'fake', type }, dependencies: { api: { root: '/repos/owner/repo' }, git: {} } }), /actual delivery evidence/);
});
test('one finish invocation waits, synchronizes, runs S6 once and survives a lost review dispatch response', async () => {
  const h = queueHarness(); let checks = 0, requests = 0;
  h.dependencies.git.git = async () => A;
  h.dependencies.synchronize = async () => ({ expectedBase: A, materialSha: B, patchId: 'samepatch', layer: 'product', changedFiles: ['src/logic.ts'] });
  h.dependencies.planProfile = async options => { assert.equal(options.layer, 'product'); return { name: 'task', steps: [] }; };
  h.dependencies.runPlan = async () => { checks++; return { id: 'real-local-receipt', status: 'passed', reportPath: '/receipt.json' }; };
  h.dependencies.sleep = async () => {};
  h.dependencies.review.requestReview = async () => { requests++; throw Error('response lost after workflow dispatch'); };
  const result = await finishTask({ config: { ...config, workspace: '/prepared' }, event: { id: 'finish-one', issue: 1, branch: 'issue/1', request: { layer: 'docs' } },
    queue: h.queue, api: h.dependencies.api, git: h.dependencies.git, review: h.dependencies.review, dependencies: h.dependencies, maxWaitMs: 1000 });
  assert.equal(result.action, 'merged'); assert.equal(checks, 1); assert.equal(requests, 1);
  assert.equal((await h.store.read()).state.tasks[1].devBuild.status, 'pending');
});
test('finish recognizes a competing coordinator completion without hiding a real admission loss', async () => {
  for (const completed of [true, false]) {
    const h = queueHarness(), progress = []; let sleeps = 0;
    await h.command('ready', { branch: 'issue/1', materialSha: B, layer: 'product' });
    await h.command('admit'); const token = (await h.store.read()).state.active.token;
    await h.command('synchronized', { token, expectedBase: A, materialSha: B });
    await h.command('s6-complete', { token, materialSha: B, outcome: 'passed', evidence: { status: 'passed' } });
    await h.command('reconcile'); await h.command('review-complete', { token });
    h.actions.length = 0;
    const assertAdmission = h.queue.assertAdmission.bind(h.queue);
    h.queue.assertAdmission = async options => {
      h.queue.assertAdmission = assertAdmission;
      // Another worker completes or returns the task after our snapshot but before the fence check.
      if (completed) await h.command('merge', { token });
      else await h.queue.dispatch({ id: 'other-return', type: 'return', issue: 1, token, reason: 'lease-expired' });
      return assertAdmission(options);
    };
    h.dependencies.sleep = async () => { sleeps++; };
    h.dependencies.runPlan = () => { throw Error('S6 must not run again'); };
    h.dependencies.review.requestReview = () => { throw Error('Review must not run again'); };
    const result = await finishTask({ config, event: { id: 'finish-race', issue: 1, branch: 'issue/1' },
      queue: h.queue, api: h.dependencies.api, git: h.dependencies.git, review: h.dependencies.review,
      dependencies: h.dependencies, onProgress: item => progress.push(item), maxWaitMs: 1000 });
    const transitions = progress.filter(item => item.kind === 'transition');
    assert.equal(result.action, completed ? 'merged' : 'returned');
    assert.deepEqual(transitions.map(item => item.action), [completed ? 'already-completed' : 'admission-lost']);
    assert.deepEqual(h.actions, completed ? ['merge'] : []);
    if (completed) {
      assert.equal(sleeps, 0);
      assert.equal(transitions[0].issue, 1);
      assert.equal(result.task.mergedSha, B);
    }
  }
});
test('completed review transport failure reruns the same workflow instead of another paid request identity', async () => {
  const api = reviewApi({ runs: [{ id: 12, display_title: `Code ${context.requestId}`, status: 'completed', conclusion: 'failure' }] });
  const result = await new WorkflowReviewAdapter({ api }).requestReview({ ...context, retry: true });
  assert.equal(result.retry, true); assert.equal(result.requestId, context.requestId);
  assert.match(api.writes[0].path, /\/actions\/runs\/12\/rerun-failed-jobs$/);
});

test('a retry needs an explicit durable grant and cannot exceed GitHub attempt two', async () => {
  const run = { id: 12, display_title: `Code ${context.requestId}`, status: 'completed', run_attempt: 1 };
  const api = reviewApi({ runs: [run] }), adapter = new WorkflowReviewAdapter({ api });
  assert.equal((await adapter.requestReview(context)).needsAttention, true);
  run.run_attempt = 2;
  assert.equal((await adapter.requestReview({ ...context, retry: true })).needsAttention, true);
  assert.equal(api.writes.length, 0);
});

test('previous review lookup downloads only artifacts belonging to this issue and kind', async () => {
  const runs = [
    { id: 1, display_title: 'Код-ревью задачи #2 · review:2:old' },
    { id: 2, display_title: 'Ревью ТЗ задачи #1 · spec:1:old' },
    { id: 3, display_title: `Код-ревью задачи #1 · ${context.requestId}` },
    { id: 4, display_title: 'Код-ревью задачи #1 · review:1:old' },
  ].map(row => ({ ...row, status: 'completed' }));
  const artifact = { issue: 1, kind: 'code', requestId: 'review:1:old', report: { summary: 'previous' } };
  const api = reviewApi({ runs, artifact });
  const result = await new WorkflowReviewAdapter({ api, readArtifact: async () => artifact })
    .readPreviousReviewResult({ issue: 1, excludeRequestId: context.requestId });
  assert.equal(result.runId, 4);
  assert.equal(api.reads.filter(path => path.includes('/artifacts')).length, 1);
});

test('track initialization adds only a missing label and never changes an installed track', async () => {
  let issue = { number: 1, labels: ['S6-in-progress', 'track:ask'] }; const writes = [];
  const api = { root: '/repos/test/repo', getIssue: async () => issue,
    request: async (...args) => { writes.push(args); issue.labels.push(...args[2].labels); } };
  assert.equal((await initializeMissingTrack(api, issue, 'ship')).labels.at(-1), 'track:ask');
  assert.equal(writes.length, 0);
  issue = { number: 1, labels: ['S6-in-progress'] };
  await initializeMissingTrack(api, issue, 'ship');
  assert.deepEqual(writes[0], ['POST', '/repos/test/repo/issues/1/labels', { labels: ['track:ship'] }]);
  await initializeMissingTrack(api, issue, 'show'); assert.equal(writes.length, 1);
});

test('coordinator label events never assign a missing track; S4 still requests spec review', async () => {
  for (const status of ['S4-spec-review', 'S8-merged']) {
    const h = queueHarness(); h.issue.labels = [status];
    h.dependencies.api.request = async () => { throw Error('Coordinator must not write a track label'); };
    h.dependencies.review.readReviewResult = async () => ({ missing: true });
    const result = await h.command('label', { track: 'ship' });
    assert.equal(result.action, status === 'S4-spec-review' ? 'spec-review-requested' : 'reconcile');
    assert.deepEqual(h.issue.labels, [status]);
    assert.deepEqual(h.actions, status === 'S4-spec-review' ? ['review'] : []);
  }
});

test('executor ready may initialize the missing ship label explicitly', async () => {
  const h = queueHarness(); h.issue.labels = ['S6-in-progress']; const writes = [];
  h.dependencies.api.request = async (method, url, body) => { writes.push({ method, url, body }); h.issue.labels.push(...body.labels); };
  await h.command('ready', { branch: 'issue/1', materialSha: B, layer: 'product', track: 'ship' });
  assert.deepEqual(writes.map(write => write.body), [{ labels: ['track:ship'] }]);
  assert.equal((await h.store.read()).state.tasks[1].track, 'ship');
});

test('release return binds computed Git proof, never a caller-supplied review exemption', async () => {
  for (const clean of [true, false]) {
    const h = queueHarness();
    await h.queue.dispatch({ id: 'return-release', type: 'enqueue', task: { issue: 1, branch: 'issue/1', materialSha: B,
      layer: 'product', track: 'show', syncMode: 'merge', mergeSourceSha: C, releaseTag: 'v1.0.1' } });
    await h.command('admit'); const token = (await h.store.read()).state.active.token;
    let proofs = 0;
    h.dependencies.git.publishedReturnReview = async ({ task, expectedBase, materialSha, patchId }) => {
      proofs++; assert.equal(task.releaseTag, 'v1.0.1'); assert.equal(expectedBase, A); assert.equal(materialSha, B);
      return clean ? { source: 'published-release', sourceSha: C, tag: 'v1.0.1', expectedBase, materialSha, patchId, verdict: 'accepted' } : null;
    };
    await h.command('synchronized', { token, expectedBase: A, materialSha: B, review: { source: 'published-release', verdict: 'accepted', patchId: 'patch' } });
    await h.command('s6-complete', { token, materialSha: B, outcome: 'passed', evidence: { status: 'passed' } });
    assert.equal((await h.store.read()).state.active.phase, clean ? 'ready-to-merge' : 'review');
    assert.equal(proofs, 1);
  }
});

test('finish selects one Git check for a proven return, never from caller options', async () => {
  const proof = { source: 'published-release', sourceSha: C, tag: 'v1.0.1', expectedBase: A, materialSha: B, patchId: 'same', verdict: 'accepted' };
  for (const [kind, s6, review] of [
    ['clean', 'local', proof], ['clean', 'github', proof], ['ordinary', 'local', proof],
    ['manual', 'local', null], ['manual', 'github', null], ['stale', 'local', { ...proof, expectedBase: C }],
  ]) {
    const h = queueHarness(), calls = [];
    const short = kind === 'clean';
    await h.queue.dispatch({ id: 'return', type: 'enqueue', task: { issue: 1, branch: 'issue/1', materialSha: B, layer: 'product', track: 'show',
      ...(kind !== 'ordinary' ? { syncMode: 'merge', mergeSourceSha: C, releaseTag: 'v1.0.1' } : {}) } });
    const dependencies = { sleep: async () => {},
      synchronize: async () => ({ expectedBase: A, materialSha: B, patchId: 'same', layer: 'product', review }),
      prepareEnvironment: async () => calls.push('prepare'),
      planProfile: async () => { calls.push('plan'); return { steps: [{ id: 'ordinary' }] }; },
      runPlan: async (plan, options) => {
        calls.push(...plan.steps.map(item => item.id)); assert.equal(options.reuse, !short);
        assert.equal(plan.steps.length, 1);
        if (short) assert.deepEqual(plan.steps[0].command.slice(2), ['origin', 'v1.0.1', A, C, B, 'same']);
        return { status: 'passed', results: [], id: 'receipt', name: 'report' };
      },
      fallback: { runS6: async () => { calls.push('fallback'); return { outcome: 'passed', receipt: { status: 'passed' } }; } },
    };
    const result = await finishTask({ config, event: { id: 'finish', issue: 1, branch: 'issue/1', s6,
      request: { proof, profile: 'published-return' } }, queue: h.queue, api: h.dependencies.api, git: h.dependencies.git,
      review: h.dependencies.review, dependencies, maxWaitMs: 1000 });
    assert.equal(result.action, 'merged');
    assert.deepEqual(calls, short ? ['published-return:git'] : s6 === 'github' ? ['plan','fallback'] : ['prepare', 'plan', 'ordinary']);
    assert.equal(h.actions.includes('review'), !short);
  }
});

test('#1737 finish refuses a checkout without a committer before entering the queue', async () => {
  const h = queueHarness(), calls = [];
  h.dependencies.git.git = async args => {
    calls.push(args.join(' '));
    if (args[0] === 'var') throw Error('Author identity unknown');
    return A;
  };
  await assert.rejects(finishTask({ config, event: { id: 'no-ident', issue: 1, branch: 'issue/1' }, queue: h.queue,
    api: h.dependencies.api, git: h.dependencies.git, review: h.dependencies.review, dependencies: h.dependencies, maxWaitMs: 1000 }),
  /Configure git user\.name and user\.email/);
  assert.deepEqual(calls, ['var GIT_COMMITTER_IDENT']);
  assert.equal((await h.store.read()).state.tasks[1], undefined);
});

test('#1737 a failed rebase without conflicts is aborted so the admitted retry starts clean', async () => {
  const h = queueHarness(), calls = [];
  await h.queue.dispatch({ id: 'queued', type: 'enqueue', task: { issue: 1, branch: 'issue/1', materialSha: B, layer: 'product', track: 'show' } });
  h.dependencies.git.git = async args => {
    const command = args.join(' '); calls.push(command);
    if (args[0] === 'status' || args[0] === 'diff') return '';
    if (args[0] === 'symbolic-ref') return 'issue/1';
    if (args[0] === 'rev-parse') return B;
    if (command === `rebase ${A}`) throw Error('rebase exited 128');
    return A;
  };
  h.dependencies.sleep = async () => {};
  h.dependencies.runPlan = () => { throw Error('S6 must not run without a synchronized branch'); };
  await finishTask({ config, event: { id: 'stuck-rebase', issue: 1, branch: 'issue/1' }, queue: h.queue,
    api: h.dependencies.api, git: h.dependencies.git, review: h.dependencies.review, dependencies: h.dependencies, maxWaitMs: 50 })
    .catch(() => {});
  const rebases = calls.filter(command => command.startsWith('rebase'));
  assert.ok(rebases.length >= 2, rebases.join(', '));
  for (let index = 0; index < rebases.length; index += 2) assert.deepEqual(rebases.slice(index, index + 2), [`rebase ${A}`, 'rebase --abort']);
  assert.ok(calls.indexOf('var GIT_COMMITTER_IDENT') < calls.indexOf(`rebase ${A}`));
  assert.ok(!(await h.store.read()).state.tasks[1].status?.startsWith('S8'));
});

test('finish uses hosted S6 on the admitted SHA and frees the slot on terminal transport failure', async () => {
  for (const terminal of [false, true]) {
    const h = queueHarness(); let calls = 0;
    h.dependencies.git.git = async () => A;
    h.dependencies.synchronize = async () => ({ expectedBase: A, materialSha: B, patchId: 'same', layer: 'product' });
    h.dependencies.planProfile = async () => ({name:'hosted',steps:[]});
    h.dependencies.runPlan = () => { throw Error('Local tests must not run in fallback'); };
    h.dependencies.sleep = async () => {};
    h.dependencies.fallback = { runS6: async ({ active }) => {
      calls++; assert.equal(active.materialSha, B);
      return terminal ? { outcome: 'unavailable', terminal: true, reason: 'permissions' }
        : { outcome: 'passed', receipt: { runId: 42, materialSha: B, status: 'passed' } };
    } };
    const result = await finishTask({ config, event: { id: 'hosted', issue: 1, branch: 'issue/1', s6: 'github' },
      queue: h.queue, api: h.dependencies.api, git: h.dependencies.git, review: h.dependencies.review,
      dependencies: h.dependencies, maxWaitMs: 1000 });
    assert.equal(result.action, terminal ? 'returned' : 'merged'); assert.equal(calls, 1);
    assert.equal((await h.store.read()).state.active, null);
  }
});

async function expandedHarness(t, count=40) {
  const root=await mkdtemp(join(tmpdir(),'hp-s6-expanded-')), stateDir=join(root,'state');
  t.after(()=>rm(root,{recursive:true,force:true}));
  const h=queueHarness(), progress=[];
  Object.assign(h.dependencies,{
    expandedPrerequisite:async()=>null,
    synchronize:async()=>({expectedBase:A,materialSha:B,patchId:'patch',layer:'product',changedFiles:['src/logic.ts']}),
    planProfile:async({issue,layer,track,s6Mode,s6Host})=>({event:'task',issue,layer,scope:{track},s6:{mode:s6Mode,host:s6Host},
      steps:Array.from({length:count},(_,i)=>({id:'node:'+i,command:['node','-e',''],inputs:[]}))}),
    fallback:{runS6:async()=>assert.fail('unexpected hosted reserve')}, sleep:async()=>{},
  });
  h.dependencies.git.git=async()=>A;
  h.dependencies.review.readReviewResult=async({requestId,active})=>({requestId,materialSha:active.materialSha,verdict:'accepted'});
  const run=(id,extra={},signal)=>finishTask({config:{...config,workspace:root,localStateDir:stateDir},
    event:{id,issue:1,branch:'issue/1',...extra},queue:h.queue,api:h.dependencies.api,git:h.dependencies.git,
    review:h.dependencies.review,dependencies:h.dependencies,signal,onProgress:x=>progress.push(x),maxWaitMs:2000});
  return {...h,run,root,stateDir,progress,results:new ResultStore(stateDir)};
}

function expandedReport(plan, sha, extra={}) {
  return {schema:1,id:'expanded-'+sha[0],issue:plan.issue,event:plan.event,status:'passed',materialClean:true,materialSha:sha,
    environment:runnerEnvironment({}),finishedAt:'2026-11-01T00:00:00Z',s6Plan:s6PlanIdentity(plan),
    results:plan.steps.map(step=>({id:step.id,status:'passed'})),...extra};
}

for (const scenario of ['same-sha','dev-advanced','task-changed']) test('expanded S6 proves the correct candidate: '+scenario, async t=>{
  const h=await expandedHarness(t), other='e'.repeat(40);
  let synced=0, local=0, dev=A;
  h.dependencies.git.remoteHead=async ref=>ref==='dev' ? dev : synced>=2&&scenario!=='same-sha' ? C : B;
  h.dependencies.synchronize=async()=>{
    synced++;
    const update=synced===2 && scenario!=='same-sha';
    return {expectedBase:dev,materialSha:update?C:B,patchId:update&&scenario==='task-changed'?'another-patch':'patch',
      layer:'product',changedFiles:['src/logic.ts']};
  };
  h.dependencies.runPlan=async(plan,options)=>{
    local++;
    assert.deepEqual(plan.s6,{mode:'expanded',host:'wsl'});
    assert.equal(plan.steps.length,40);
    assert.equal(options.budget.ms,120*60_000);
    assert.equal(options.reuse,true);
    const {state}=await h.store.read();
    if (local===1) {
      assert.equal(state.active,null);
      assert.equal(state.tasks[1],undefined);
      if (scenario!=='same-sha') {
        await h.queue.dispatch({id:'other-ready',type:'enqueue',task:{issue:2,track:'ship',layer:'docs',branch:'issue/2',materialSha:other}});
        const admitted=await h.queue.dispatch({id:'other-admit',type:'admit',worker:'another executor'});
        const token=admitted.active.token;
        await h.queue.dispatch({id:'other-sync',type:'synchronized',issue:2,token,materialSha:other,expectedBase:A,patchId:'other'});
        await h.queue.dispatch({id:'other-s6',type:'s6-complete',issue:2,token,materialSha:other,outcome:'not-required'});
        await h.queue.dispatch({id:'other-merge',type:'merged',issue:2,token,materialSha:other,actualDevSha:other});
        dev=other;
      }
    } else {
      assert.equal(scenario,'dev-advanced');
      assert.equal(state.active.materialSha,C);
      assert.equal(state.tasks[2].status,'S8-merged');
    }
    const report=expandedReport(plan,local===1?B:C);
    h.results.save(report);
    return report;
  };
  const result=await h.run('expanded-'+scenario);
  assert.equal(synced,2);
  assert.equal(local,scenario==='dev-advanced'?2:1);
  assert.equal(result.action,scenario==='task-changed'?'returned':'merged');
  if (scenario==='task-changed') assert.equal(result.reason,'s6-material-changed');
  assert.equal((await h.store.read()).state.active,null);
  assert.equal(h.progress.filter(x=>x.action==='s6-expanded-final').length,scenario==='dev-advanced'?1:0);
});

test('actual S6 deadline releases the slot and expands the same diff in the same finish',async t=>{
  const h=await expandedHarness(t,2), runs=[];
  h.dependencies.runPlan=async(plan,options)=>{
    runs.push(plan.s6.mode);
    const {state}=await h.store.read();
    assert.equal(options.reuse,true);
    assert.equal(plan.steps.length,2);
    if (runs.length===1) {
      assert.equal(state.active.issue,1);
      return {id:'actual-stop',status:'budget-exceeded'};
    }
    assert.equal(state.active,null);
    assert.equal(state.tasks[1].queued,false);
    return expandedReport(plan,B,{results:[{id:'node:0',status:'reused'},{id:'node:1',status:'passed'}]});
  };
  assert.equal((await h.run('over-budget')).action,'merged');
  assert.equal((await h.store.read()).state.active,null);
  assert.deepEqual(runs,['standard','expanded']);
});

for (const reason of ['explicit','missing-dependency']) test('expanded S6 hosted reserve: '+reason,async t=>{
  const h=await expandedHarness(t), missing='Локально нет обязательной зависимости';
  h.dependencies.expandedPrerequisite=async()=>{assert.equal(reason,'missing-dependency');return missing;};
  let dispatches=0;
  h.dependencies.runPlan=async()=>assert.fail('wrong runner');
  h.dependencies.fallback={runS6:async({active,maxWaitMs,request})=>{
    dispatches++;
    assert.equal((await h.store.read()).state.active,null);
    assert.equal(request.s6Mode,'expanded');
    assert.equal(request.s6Host,'github');
    assert.equal(maxWaitMs,120*60_000);
    return {outcome:'passed',receipt:{id:'hosted',materialSha:active.materialSha,status:'passed'}};
  }};
  assert.equal((await h.run('hosted-ed',reason==='explicit'?{s6:'github'}:{})).action,'merged');
  assert.equal(dispatches,1);
  assert.ok(h.progress.some(x=>x.action==='s6-expanded-executor' && x.execution==='github'
    && x.reason===(reason==='explicit'?'Явно выбран GitHub.':missing)));
});

for (const status of ['failed','cancelled','budget-exceeded','incomplete','unavailable']) test('started local expansion never retries in GitHub: '+status,async t=>{
  const h=await expandedHarness(t);
  h.dependencies.runPlan=async plan=>expandedReport(plan,B,{status});
  const result=await h.run('non-pass');
  assert.equal(result.action,'returned');
  assert.equal(result.reason,'s6-expanded-'+(status==='budget-exceeded'?'timeout':status));
  assert.equal((await h.store.read()).state.active,null);
  assert.deepEqual(h.actions,[]);
});

test('expanded S6 does not confuse a broken prerequisite probe with a missing prerequisite',async t=>{
  const h=await expandedHarness(t);
  h.dependencies.expandedPrerequisite=async()=>{throw Error('probe broken');};
  assert.equal((await h.run('broken-probe')).reason,'s6-environment-probe-failed');
  assert.deepEqual(h.actions,[]);
});

test('only the actual recognized Chromium failure selects the expanded hosted reserve',async t=>{
  const h=await expandedHarness(t), pkg=join(h.root,'node_modules','playwright');
  await mkdir(pkg,{recursive:true});
  await writeFile(join(pkg,'package.json'),'{}');
  const plan={steps:[{id:'smoke:fixture'}]};
  const commandError=stderr=>()=>{throw Object.assign(Error('probe command failed'),{stderr});};
  assert.throws(()=>expandedBrowserPrerequisite(plan,h.root,{execute:commandError('unexpected script error')}),/probe command failed/);
  h.dependencies.expandedBrowserPrerequisite=()=>expandedBrowserPrerequisite(plan,h.root,{
    execute:commandError('browser-attestation FAIL\n'+ENVIRONMENT_FAILURE+': Chromium headless shell is missing'),
  });
  let hosted=0;
  h.dependencies.runPlan=async()=>assert.fail('preflight should select reserve');
  h.dependencies.fallback={runS6:async({active})=>{
    hosted++;
    return {outcome:'passed',receipt:{id:'hosted',materialSha:active.materialSha,status:'passed'}};
  }};
  assert.equal((await h.run('browser-reserve')).action,'merged');
  assert.equal(hosted,1);
  assert.ok(h.progress.some(x=>x.execution==='github' && /браузер не прошёл аттестацию/.test(x.reason)));
});

test('after standard enqueue a restart cannot pick up the previous patch expanded proof',async t=>{
  const h=await expandedHarness(t,1), stop=new AbortController();
  const file=join(h.stateDir,'s6-routing','1.json');
  writeJson(file,{patchId:'previous-patch',track:'show',expanded:true,
    proof:{patchId:'previous-patch',track:'show',sha:C,execution:'wsl',reportId:'old-report'}});
  const dispatch=h.queue.dispatch.bind(h.queue);
  h.queue.dispatch=async event=>{
    const state=await dispatch(event);
    if (event.type==='enqueue' && event.id==='new-patch') stop.abort();
    return state;
  };
  h.dependencies.runPlan=async plan=>{
    assert.equal(plan.s6.mode,'standard');
    return expandedReport(plan,B);
  };
  assert.equal((await h.run('new-patch',{},stop.signal)).action,'interrupted');
  const state=(await h.store.read()).state;
  assert.equal(state.tasks[1].queued,true);
  assert.equal(state.active,null);
  assert.deepEqual(JSON.parse(await readFile(file,'utf8')),{patchId:'patch',track:'show',expanded:false});
  assert.equal((await h.run('resume-corrected-patch')).action,'merged');
});

test('resumed hosted proof verifies the original request rather than the current file list',async t=>{
  const h=await expandedHarness(t), savedFiles=['src/original.ts'];
  const plan=await h.dependencies.planProfile({issue:1,layer:'product',track:'show',s6Mode:'expanded',s6Host:'github'});
  writeJson(join(h.stateDir,'s6-routing','1.json'),{patchId:'patch',track:'show',expanded:true,
    proof:{patchId:'patch',track:'show',sha:B,plan:s6PlanIdentity(plan),steps:s6StepIdentity(plan.steps),changedFiles:savedFiles}});
  await h.queue.dispatch({id:'already-ready',type:'enqueue',
    task:{issue:1,track:'show',layer:'product',branch:'issue/1',materialSha:B}});
  let read=0;
  h.dependencies.fallback={runS6:async({active,task,existingOnly})=>{
    assert.equal(existingOnly,true);
    assert.equal(active.materialSha,B);
    assert.deepEqual(task.changedFiles,savedFiles);
    read++;
    return {outcome:'passed',receipt:{id:'legacy',materialSha:B,status:'passed',execution:'github'}};
  }};
  h.dependencies.runPlan=async()=>assert.fail('complete hosted proof is already verified');
  assert.equal((await h.run('resume-hosted')).action,'merged');
  assert.equal(read,1);
});

test('a fresh expanded result with a skipped mandatory step cannot take the slot',async t=>{
  const h=await expandedHarness(t);
  h.dependencies.runPlan=async plan=>{
    const report=expandedReport(plan,B);
    report.results[0].status='not-required';
    return report;
  };
  assert.equal((await h.run('bad-proof')).reason,'s6-expanded-invalid-proof');
  assert.equal((await h.store.read()).state.tasks[1],undefined);
  assert.deepEqual(h.actions,[]);
});

test('waiting for local S6 resources does not spend the admitted short budget',async t=>{
  const h=await expandedHarness(t,1);
  const controller=new AbortController();
  let waited=false, released=false;
  h.dependencies.s6Resources={acquireAdmitted:async signal=>{
    assert.equal(signal,controller.signal,'slot wait is cancellable, not limited by the queue wait clock');
    assert.equal((await h.store.read()).state.active.issue,1);
    await new Promise(resolve=>setTimeout(resolve,80));
    waited=true;
    return async()=>{released=true;};
  }};
  h.dependencies.runPlan=async(plan,options)=>{
    assert.equal(waited,true);
    assert.equal(plan.s6.mode,'standard');
    assert.ok(options.budget.deadline-performance.now()>options.budget.ms-70);
    return expandedReport(plan,B);
  };
  assert.equal((await h.run('wait-local-slot',{},controller.signal)).action,'merged');
  assert.equal(released,true);
});

test('cancelling while waiting for the local slot resource releases queue admission',async t=>{
  const h=await expandedHarness(t,1);
  const controller=new AbortController();
  h.dependencies.s6Resources={acquireAdmitted:async signal=>{
    assert.equal(signal,controller.signal);
    controller.abort();
    signal.throwIfAborted();
  }};
  h.dependencies.runPlan=async()=>assert.fail('cancelled worker must not start a check');
  assert.equal((await h.run('cancel-local-slot',{},controller.signal)).reason,'s6-local-resources');
  assert.equal((await h.store.read()).state.active,null);
  assert.deepEqual(h.actions,[]);
});

for (const variant of ['unchanged','missing','other-sha','other-plan','other-environment','missing-step','skipped-mandatory']) {
  test('restarting finish checks its persisted local expanded evidence: '+variant,async t=>{
    const h=await expandedHarness(t);
    let runs=0, saved;
    h.dependencies.runPlan=async plan=>{
      runs++;
      saved=expandedReport(plan,B);
      h.results.save(saved);
      return saved;
    };
    const dispatch=h.queue.dispatch.bind(h.queue);
    h.queue.dispatch=async event=>{
      if (event.type==='enqueue' && event.id==='interrupt') throw Error('stopped after saving proof');
      return dispatch(event);
    };
    await assert.rejects(h.run('interrupt'),/stopped after saving proof/);
    assert.equal(runs,1);
    if (variant==='missing') await rm(join(h.stateDir,'runs',saved.id,'report.json'));
    if (variant==='other-sha') h.results.save({...saved,materialSha:C});
    if (variant==='other-plan') h.results.save({...saved,s6Plan:D});
    if (variant==='other-environment') h.results.save({...saved,environment:{...saved.environment,node:'not-current'}});
    if (variant==='missing-step') h.results.save({...saved,results:saved.results.slice(1)});
    if (variant==='skipped-mandatory') h.results.save({...saved,results:[{...saved.results[0],status:'not-required'},...saved.results.slice(1)]});
    assert.equal((await h.run('resume')).action,'merged');
    assert.equal(runs,variant==='unchanged'?1:2);
    assert.equal(h.progress.filter(x=>x.action==='s6-expanded-reused').length,variant==='unchanged'?1:0);
  });
}

test('waiting finish observes once per minute without reconciling another admitted task', async () => {
  const h = queueHarness();
  await h.command('ready', { branch: 'issue/1', materialSha: B, layer: 'product' }); await h.command('admit');
  await h.queue.dispatch({ id: 'ready2', type: 'enqueue', task: { issue: 2, branch: 'issue/2', materialSha: C, layer: 'product', track: 'show' } });
  let now = 0; const sleeps = [], before = (await h.store.read()).state;
  const result = await finishTask({ config, event: { id: 'wait2', issue: 2, branch: 'issue/2' }, queue: h.queue,
    api: h.dependencies.api, git: h.dependencies.git, review: h.dependencies.review, maxWaitMs: 120000,
    dependencies: { clock: () => now, sleep: async ms => { sleeps.push(ms); now += ms; } } });
  assert.equal(result.action, 'waiting'); assert.deepEqual(sleeps, [60000, 60000]);
  assert.deepEqual((await h.store.read()).state, before); assert.deepEqual(h.actions, []);
});

test('publication reads the completed runner JSON and exact-SHA metrics without manual per-step events', async t => {
  const root = await mkdtemp(join(tmpdir(), 'process-next-publication-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const report = { schema: 1, id: 'actual-file', event: 'beta', materialSha: B, materialClean: true,
    status: 'passed', finishedAt: '2026-11-01T00:00:00Z', results: [{ id: 'behavior', status: 'passed' }] };
  await writeFile(join(root, 'report.json'), JSON.stringify(report));
  await mkdir(join(root, 'artifacts/process-next'), { recursive: true });
  await writeFile(join(root, 'artifacts/process-next/metrics.json'), JSON.stringify({ sha: B, requiresDecision: false, needsMeasurement: false }));
  const initial = reduceRelease(initialReleaseState(), { id: 'create', type: 'create', candidate: 'beta1', kind: 'beta', branch: 'release/beta1', sourceSha: B });
  const store = new MemoryQueueStore(initial);
  const dependencies = { api: { root: '/repos/owner/repo' }, git: {}, releaseStore: store,
    queue: new QueueController(new MemoryQueueStore()), prepareReleaseData: async () => authoredRelease(),
    buildShipReviewPacket: async ({ candidate }) => { assert.equal(candidate.membership.candidate, B); return emptyShipPacket(); },
    publisher: { publish: async ({ candidate, artifacts }) => {
      assert.equal(candidate.runner.id, 'actual-file'); assert.equal(candidate.metrics.sha, B);
      assert.equal(candidate.shipReview.status, 'not-required');
      assert.deepEqual(artifacts.map(row => row.name), ['SHIP-REVIEW.json', 'SHIP-REVIEW.md']);
      return { published: true, evidence: { sha: B, tag: 'v1-beta.1', artifactDigest: D } };
    } } };
  const result = await executeRemoteCommand({ command: 'publish-prepared', config: { ...config, workspace: root }, env, execute: true, dependencies,
    event: { id: 'publish-file', candidate: 'beta1', tag: 'v1-beta.1', reportPath: 'report.json', artifacts: [] } });
  assert.equal(result.state.candidates.beta1.status, 'published');
});

test('observed current dev-build covers every older pending product ancestor', async () => {
  const h = queueHarness();
  await h.command('ready', { branch: 'issue/1', materialSha: B, layer: 'product' }); await h.command('admit');
  const token = (await h.store.read()).state.active.token;
  await h.command('synchronized', { token, expectedBase: A, materialSha: B });
  await h.command('s6-complete', { token, materialSha: B, outcome: 'passed', evidence: { result: 'passed' } });
  await h.command('reconcile'); await h.command('reconcile'); await h.command('merge', { token });
  h.dependencies.git.remoteHead = async () => C;
  h.dependencies.git.git = async () => JSON.stringify({ source: C });
  const ancestors = []; h.dependencies.git.assertAncestor = async (older, newer) => ancestors.push([older, newer]);
  const delivered = await h.command('dev-build-complete');
  assert.equal(delivered.state.tasks[1].devBuild.status, 'published'); assert.ok(ancestors.some(([older, newer]) => older === B && newer === C));
});

function issueTransport(issue, { failClose = false, failComment = false } = {}) {
  const comments = [], writes = [], api = new GitHubClient({ owner: 'owner', repo: 'repo', activated: true });
  api.request = async (method, path, body) => {
    if (method !== 'GET') writes.push({ method, path, body });
    if (path.includes('/comments')) {
      if (method === 'GET') return structuredClone(comments);
      if (method === 'POST') {
        if (failComment) { failComment = false; throw Error('Comment transport unavailable'); }
        const result = { id: comments.length + 1, body: body.body, user: { login: 'github-actions[bot]' } }; comments.push(result); return result;
      }
      const id = Number(path.split('/').at(-1)); Object.assign(comments.find(row => row.id === id), body); return body;
    }
    if (path.includes('/milestones/')) return { number: Number(path.split('/').at(-1)), title: '1.1.0', state: 'open' };
    if (path.includes('/labels')) {
      if (method === 'POST') issue.labels = [...new Set([...issue.labels, ...body.labels])];
      if (method === 'DELETE') issue.labels = issue.labels.filter(name => name !== decodeURIComponent(path.split('/').at(-1)));
      return issue.labels;
    }
    if (method === 'GET') return structuredClone(issue);
    if (method === 'PATCH') {
      if (body.state === 'closed' && failClose) { failClose = false; throw Error('Close transport unavailable'); }
      Object.assign(issue, body, body.milestone ? { milestone: { number: body.milestone } } : {}); return structuredClone(issue);
    }
    throw Error(`Unexpected ${method} ${path}`);
  };
  return { api, comments, writes };
}

// The version cycle exists in every commit; a release entry does not.
const cycleOnly = files => async args => {
  if (args[0] === 'ls-tree') return '';
  if (args[0] === 'diff') return files + '\0';
  if (args[0] !== 'show') return A;
  if (args[1].endsWith('cycle.json')) return JSON.stringify({ baseStable: 'v1.0.0', milestone: { number: 7, title: '1.1.0' } });
  throw Error('no such path');
};

test('documentation finish removes personal label and joins the milestone without a release entry; metadata retry never repeats merge or checks', async () => {
  const h = queueHarness(); h.issue.labels = ['S6-in-progress', 'track:ship', 'to_release', 'personal'];
  h.issue.testLayer = 'docs';
  const transport = issueTransport(h.issue, { failComment: true }); h.dependencies.api = transport.api;
  h.dependencies.synchronize = async () => ({ expectedBase: A, materialSha: B, patchId: 'docs', layer: 'docs', changedFiles: ['README.md'] });
  h.dependencies.git.git = cycleOnly('README.md');
  h.dependencies.sleep = async () => {};
  h.dependencies.planProfile = () => { throw Error('Documentation must never start a test plan'); };
  const result = await finishTask({ config, event: { id: 'finish-doc', issue: 1, branch: 'issue/1' }, queue: h.queue,
    api: transport.api, git: h.dependencies.git, review: h.dependencies.review, dependencies: h.dependencies, maxWaitMs: 1000 });
  assert.equal(result.action, 'merged'); assert.deepEqual(h.issue.labels.sort(), ['S8-merged', 'personal', 'track:ship']);
  assert.equal(result.bookkeeping.pending.length, 1);
  await h.command('reconcile-completions'); await h.command('reconcile-completions');
  assert.equal((await h.store.read()).state.tasks[1].completion.status, 'complete');
  assert.equal(h.issue.milestone.number, 7); assert.ok(!h.issue.labels.includes('user-affected'));
  assert.deepEqual(h.actions, ['merge']);
  assert.equal(transport.comments.filter(comment => comment.body.includes('process-next-task-merged:')).length, 1);
  const history = transport.comments.map(comment => comment.body);
  await h.command('reconcile-completions');
  assert.deepEqual(transport.comments.map(comment => comment.body), history);
  assert.ok(transport.writes.every(write => !write.body?.labels?.includes('to_release')));
});

test('finish leaves paid reports for the single coordinator publisher', async () => {
  const h = queueHarness(); let publications = 0;
  h.issue.labels = ['S8-merged', 'track:show'];
  h.store.state.tasks[1] = { issue: 1, branch: 'issue/1', status: 'S8-merged', mergedSha: B, completion: { status: 'complete' } };
  await h.queue.dispatch({ id: 'saved-report', type: 'review-presentation', issue: 1, kind: 'code',
    record: { issue: 1, kind: 'code', requestId: 'review:1:paid', materialSha: B, expectedBase: A, runId: 11 } });
  h.dependencies.review.publishCompletedReview = async () => { publications++; return { published: true }; };
  const finished = await finishTask({ config, event: { id: 'finish-again', issue: 1, branch: 'issue/1' },
    queue: h.queue, api: h.dependencies.api, git: h.dependencies.git, review: h.dependencies.review });
  assert.equal(finished.action, 'merged'); assert.equal(publications, 0);
  assert.equal(Object.keys((await h.store.read()).state.reviewPublications).length, 1);
  await h.command('reconcile-completions'); await h.command('reconcile-completions');
  assert.equal(publications, 1); assert.equal(Object.keys((await h.store.read()).state.reviewPublications).length, 0);
});

test('hosted publication keeps review order and silently consumes queue entries after a failed delivery', async () => {
  const h = queueHarness(), delivered = [];
  h.issue.labels = ['S6-in-progress', 'track:ask'];
  const transport = issueTransport(h.issue);
  h.dependencies.api = transport.api;
  const append = transport.api.upsertComment.bind(transport.api);
  transport.api.upsertComment = async (issue, message) => { delivered.push('entry'); return append(issue, message); };
  h.store.state.specReviews[1] = { requestId: 'spec:1:new', round: 2, status: 'accepted' };
  for (const [requestId, at] of [['spec:1:old', 1000], ['spec:1:new', 2000]]) {
    await h.queue.dispatch({ id: requestId, type: 'review-presentation', issue: 1, kind: 'spec', record: {
      issue: 1, kind: 'spec', requestId, materialSha: B, expectedBase: A,
      presentation: { occurredAt: new Date(at).toISOString() },
    } });
  }
  h.store.state.events.between = { digest: 'saved', issue: 1, message: {
    kind: 'queued', issue: 1, at: 1500, entry: 2, layer: 'infra', track: 'ask',
  } };
  let fail = true;
  h.dependencies.review.publishCompletedReview = async record => {
    if (fail) throw Error('Lost transport before publication');
    delivered.push(record.requestId); return { published: true };
  };
  await h.command('reconcile-completions');
  assert.deepEqual(delivered, []);
  fail = false;
  await h.command('reconcile-completions');
  assert.deepEqual(delivered, ['spec:1:old', 'spec:1:new']);
  await h.command('reconcile-completions');
  assert.deepEqual(delivered, ['spec:1:old', 'spec:1:new']);
});

test('a completed old specification report is published after the body changed without moving current labels', async () => {
  const comments = [], run = { id: 11, status: 'completed', run_attempt: 1, display_title: 'Ревью ТЗ spec:1:old',
    html_url: 'https://example.test/run', updated_at: '2026-11-01T10:00:00Z' };
  const receipt = { issue: 1, kind: 'spec', requestId: 'spec:1:old', materialSha: B, base: A,
    verdict: 'changes_requested', markdown: 'Подробное замечание первого раунда' };
  const current = { number: 1, state: 'open', labels: ['S5-ready'], body: 'Новая принятая редакция' };
  const api = { root: '/repos/owner/repo', owner: 'owner', getIssue: async () => current,
    request: async (method, path) => {
      assert.equal(method, 'GET', 'publication may not mutate labels or dispatch another review');
      if (path.includes('/artifacts')) return { artifacts: [{ id: 41, name: 'review-result' }] };
      if (path.includes('/actions/runs/11')) return run;
      if (path.includes('/comments')) return comments;
      return [];
    }, comment: async (_issue, body) => { const comment = { id: 1, body, user: { login: 'owner' } }; comments.push(comment); return comment; } };
  const adapter = new WorkflowReviewAdapter({ api, readArtifact: async () => receipt });
  await adapter.publishCompletedReview({ issue: 1, kind: 'spec', requestId: 'spec:1:old', runId: 11,
    materialSha: B, expectedBase: A, presentation: { round: 1 } });
  assert.equal(comments.length, 1); assert.match(comments[0].body, /доставлен с задержкой/);
  assert.match(comments[0].body, /Подробное замечание первого раунда/);
  assert.deepEqual(current.labels, ['S5-ready']);
});

test('one specification and code return produce eight substantive comments, with full accept inside actual merge', async () => {
  const h = queueHarness(), transport = issueTransport(h.issue), receipts = new Map();
  const adapter = new WorkflowReviewAdapter({ api: transport.api });
  h.dependencies.api = transport.api; h.dependencies.review = adapter;
  h.dependencies.git.git = cycleOnly('process-next/lib/service-messages.mjs');
  h.dependencies.inspectMaterial = async (_git, expectedBase, materialSha) => ({ expectedBase, materialSha,
    patchId: 'infra-patch', layer: 'infra', changedFiles: ['process-next/lib/service-messages.mjs'] });
  h.issue.labels = ['S4-spec-review', 'track:ask']; h.issue.body = 'Исходное ТЗ';
  let verdict = 'changes_requested', text = 'Полный отрицательный отчёт ТЗ: уточнить отмену.';
  adapter.requestReview = async () => ({ requested: true });
  adapter.readReviewResult = async ({ kind = 'code', requestId, active }) => {
    if (!receipts.has(requestId)) receipts.set(requestId, { issue: 1, kind, requestId,
      materialSha: active.materialSha, base: active.expectedBase, verdict, markdown: text,
      runStatus: 'completed', publicationPending: true });
    return receipts.get(requestId);
  };
  const publish = () => h.command('reconcile-completions');
  await h.command('label'); await publish();
  assert.equal(transport.comments.length, 1);
  h.issue.body += '\n\n## Контекст исполнителя для ревью\n### Исправления по предыдущему ревью\nУточнена отмена и сохранение данных.';
  h.issue.labels = ['S4-spec-review', 'track:ask'];
  verdict = 'accepted'; text = 'Полный положительный отчёт ТЗ: проверены отмена и сохранение.';
  await h.command('label'); await publish();
  assert.equal(transport.comments.length, 3);
  await transport.api.comment(1, 'Взял в работу. S5 → S6. План и область реализации.');
  await transport.api.moveStatus(1, 'S6-in-progress', h.issue.labels);
  const prepare = async correction => {
    await h.command('ready', { branch: 'issue/1', materialSha: B, layer: 'infra' });
    await h.command('admit'); const token = h.store.state.active.token;
    await h.command('synchronized', { token, expectedBase: A, materialSha: B });
    await h.command('s6-complete', { token, materialSha: B, outcome: 'passed',
      reviewChanges: correction, evidence: { sha: B, result: 'passed' } });
    await h.command('reconcile'); await publish();
    return token;
  };
  verdict = 'changes_requested'; text = 'Полный отрицательный отчёт кода: потеря данных при отмене.';
  await prepare('Реализована отмена.');
  assert.equal(transport.comments.length, 5);
  await h.command('reconcile'); await publish();
  assert.equal(transport.comments.length, 6);
  verdict = 'accepted'; text = 'Полный положительный отчёт кода: проверены все ветви отмены и альтернативы.';
  const token = await prepare('Исправлена потеря данных, добавлен адресный сценарий отмены.');
  assert.equal(transport.comments.length, 7);
  await h.command('reconcile'); await publish();
  assert.equal(transport.comments.length, 7, 'accept waits for actual merge without another routine comment');
  assert.equal(h.store.state.active.phase, 'ready-to-merge');
  await h.command('merge', { token });
  // GitHub may commit a comment and then lose its response. Recover its marker,
  // retaining the whole report without another model request or actual merge.
  const comment = transport.api.comment.bind(transport.api); let loseResponse = true;
  transport.api.comment = async (...args) => {
    const result = await comment(...args);
    if (loseResponse) { loseResponse = false; throw Error('Lost POST response'); }
    return result;
  };
  await publish(); await publish(); await publish();
  assert.equal(transport.comments.length, 8);
  const bodies = transport.comments.map(row => row.body);
  assert.match(bodies[0], /Полный отрицательный отчёт ТЗ/);
  assert.match(bodies[1], /Уточнена отмена и сохранение данных/);
  assert.match(bodies[2], /Полный положительный отчёт ТЗ/);
  assert.match(bodies[5], /Полный отрицательный отчёт кода/);
  assert.match(bodies[6], /Исправлена потеря данных/);
  assert.match(bodies[7], /слита в dev/);
  assert.match(bodies[7], /<details>[\s\S]*Полный положительный отчёт кода/);
  assert.equal(h.actions.filter(action => action === 'merge').length, 1);
  assert.equal(h.store.state.tasks[1].completion.status, 'complete');
  assert.ok(transport.writes.every(write => !/\/issues\/comments\//.test(write.path)), 'old comments are never edited');
});

test('current specification report waits for its verdict and label repair, then publishes one S4 to S3 report', async () => {
  const h = queueHarness(); h.issue.labels = ['S4-spec-review', 'track:ask']; h.issue.body = 'ТЗ текущего раунда';
  const transport = issueTransport(h.issue), adapter = new WorkflowReviewAdapter({ api: transport.api });
  h.dependencies.api = transport.api; h.dependencies.review = adapter;
  let completed = false;
  adapter.readReviewResult = async ({ requestId, active }) => completed ? {
    issue: 1, kind: 'spec', requestId, materialSha: active.materialSha, base: active.expectedBase,
    verdict: 'changes_requested', markdown: 'Нужно уточнить поведение отмены.', runId: 11,
    runStatus: 'completed', publicationPending: true,
  } : { pending: true };
  await h.command('label');
  completed = true;
  await h.command('reconcile-completions');
  assert.equal(transport.comments.length, 0, 'a completed artifact alone is not the processed verdict');
  const moveStatus = transport.api.moveStatus.bind(transport.api);
  transport.api.moveStatus = async () => { throw Error('Label transport unavailable'); };
  await assert.rejects(h.command('label'), /Label transport/);
  assert.equal(h.store.state.specReviews[1].status, 'changes_requested');
  await h.command('reconcile-completions');
  assert.equal(transport.comments.length, 0, 'saved verdict must also wait for the failed label mutation');
  transport.api.moveStatus = moveStatus;
  await h.command('label');
  await h.command('reconcile-completions');
  await h.command('reconcile-completions');
  assert.equal(transport.comments.length, 1);
  assert.match(transport.comments[0].body, /S4 «Ревью ТЗ» → S3 «Подготовка ТЗ»/);
  assert.match(transport.comments[0].body, /Нужно уточнить поведение отмены/);
  assert.doesNotMatch(transport.comments[0].body, /Статус остаётся.*S4/);
});

test('code return repairs a failed S7 to S6 label write before publishing its single full report', async () => {
  const h = queueHarness(), transport = issueTransport(h.issue);
  const adapter = new WorkflowReviewAdapter({ api: transport.api });
  h.dependencies.api = transport.api; h.dependencies.review = adapter;
  adapter.requestReview = async () => ({ requested: true });
  adapter.readReviewResult = async ({ requestId, active }) => ({
    issue: 1, kind: 'code', requestId, materialSha: active.materialSha, base: active.expectedBase,
    verdict: 'changes_requested', markdown: 'Исправить потерю отменённого изменения.', runId: 12,
    runStatus: 'completed', publicationPending: true,
  });
  await h.command('ready', { branch: 'issue/1', materialSha: B, layer: 'infra' });
  await h.command('admit'); const token = h.store.state.active.token;
  await h.command('synchronized', { token, expectedBase: A, materialSha: B });
  await h.command('s6-complete', { token, materialSha: B, outcome: 'passed', evidence: { sha: B, result: 'passed' } });
  await h.command('reconcile');
  await h.command('reconcile-completions');
  const reports = () => transport.comments.filter(comment => comment.body.startsWith('<!-- process-next-review:'));
  assert.equal(reports().length, 0);
  let failReturn = true, labelAttempts = 0;
  const moveStatus = transport.api.moveStatus.bind(transport.api);
  transport.api.moveStatus = async (...args) => {
    labelAttempts++;
    if (failReturn) throw Error('Label transport unavailable');
    return moveStatus(...args);
  };
  const returned = await h.command('reconcile');
  assert.equal(returned.action, 'returned'); assert.match(returned.warning, /label needs reconciliation/);
  assert.equal(h.store.state.tasks[1].status, 'S6-in-progress'); assert.equal(h.store.state.active, null);
  assert.ok(h.issue.labels.includes('S7-code-review'));
  await h.command('reconcile-completions');
  assert.equal(reports().length, 0); assert.equal(labelAttempts, 2);
  failReturn = false;
  await h.command('reconcile-completions');
  await h.command('reconcile-completions');
  assert.equal(reports().length, 1);
  assert.match(reports()[0].body, /S7 «Код-ревью» → S6 «Реализация и проверки»/);
  assert.match(reports()[0].body, /Исправить потерю отменённого изменения/);
  assert.ok(h.issue.labels.includes('S6-in-progress')); assert.equal(labelAttempts, 3);
});

test('a manual move away from the current review publishes its unconsumed result as history', async () => {
  for (const kind of ['code', 'spec']) for (const labels of [[], ['S6-in-progress'], [kind === 'spec' ? 'S4-spec-review' : 'S7-code-review', 'blocked']]) {
    const current = { number: 1, state: 'open', labels, body: 'ТЗ текущего раунда' };
    const { api, comments, writes } = issueTransport(current), adapter = new WorkflowReviewAdapter({ api });
    const requestId = kind === 'spec'
      ? `spec:1:${createHash('sha256').update(JSON.stringify({ body: current.body })).digest('hex')}` : context.requestId;
    await adapter.publishCompletedReview({ issue: 1, kind, requestId, outcomeConsumed: false,
      receipt: { issue: 1, kind, requestId, materialSha: B,
        verdict: 'changes_requested', runStatus: 'completed', markdown: 'Сохранённый результат.' } });
    assert.equal(comments.length, 1, `${kind}: ${labels.join(',')}`);
    assert.match(comments[0].body, /доставлен с задержкой/);
    assert.deepEqual(current.labels, labels);
    assert.ok(writes.every(write => write.path.includes('/comments')), 'historical publication cannot change labels');
  }
});

test('accepted code already merged in the same round is distinguished from a superseded report', async () => {
  for (const delayed of [false, true]) {
    const { api, comments } = issueTransport({ number: 1, state: 'open', labels: ['S8-merged'] });
    const adapter = new WorkflowReviewAdapter({ api });
    await adapter.publishCompletedReview({ issue: 1, kind: 'code', requestId: context.requestId, outcomeConsumed: true,
      presentation: { delayed }, receipt: { issue: 1, kind: 'code', requestId: context.requestId, materialSha: B,
        verdict: 'accepted', runStatus: 'completed', markdown: 'Код принят.' } });
    assert.equal(comments.length, 1);
    if (delayed) assert.match(comments[0].body, /доставлен с задержкой/);
    else {
      assert.match(comments[0].body, /Код-ревью принято; после этого изменение уже слито в dev/);
      assert.doesNotMatch(comments[0].body, /доставлен с задержкой|Следующий шаг/);
    }
  }
});

test('accepted review remains visible when merge failed and returned the task to S6', async () => {
  const h = queueHarness(), transport = issueTransport(h.issue);
  const adapter = new WorkflowReviewAdapter({ api: transport.api });
  h.dependencies.api = transport.api; h.dependencies.review = adapter;
  const requestId = 'review:1:merge-failed';
  h.store.state.tasks[1] = { issue: 1, track: 'show', status: 'S6-in-progress', reviewRequest: requestId,
    review: { verdict: 'accepted' } };
  await h.queue.dispatch({ id: 'accepted-before-failure', type: 'review-presentation', issue: 1, kind: 'code',
    record: { issue: 1, kind: 'code', requestId, materialSha: B, expectedBase: A } });
  adapter.readReviewResult = async () => ({ issue: 1, kind: 'code', requestId, materialSha: B, base: A,
    verdict: 'accepted', runStatus: 'completed', markdown: 'Полный принятый отчёт, хотя merge ещё не состоялся.' });
  await h.command('reconcile-completions'); await h.command('reconcile-completions');
  assert.equal(transport.comments.length, 1);
  assert.match(transport.comments[0].body, /Полный принятый отчёт/);
  assert.doesNotMatch(transport.comments[0].body, /process-next-task-merged:|слита в dev/);
  assert.deepEqual(h.issue.labels, ['S6-in-progress', 'track:show']);
  assert.deepEqual(h.actions, []);
});

test('superseded empty requests do not block later history and expire with an explicit unavailable report', async () => {
  const comments = [], now = Date.parse('2026-11-01T12:00:00Z');
  const current = { state: 'open', labels: ['S5-ready'], body: 'updated specification' };
  const api = { root: '/repos/owner/repo', owner: 'owner',
    getIssue: async () => current,
    request: async (_method, path) => path.includes('/comments') ? comments : { workflow_runs: [], total_count: 0 },
    comment: async (_issue, body) => { const item = { id: comments.length + 1, body, user: { login: 'owner' } }; comments.push(item); return item; } };
  const adapter = new WorkflowReviewAdapter({ api, clock: () => now });
  const record = { issue: 1, kind: 'spec', requestId: 'spec:1:old', materialSha: B, expectedBase: A,
    presentation: { delayed: true, occurredAt: new Date(now - 1000).toISOString() } };
  assert.equal((await adapter.publishCompletedReview(record)).superseded, true);
  assert.equal(comments.length, 0);
  assert.equal((await adapter.publishCompletedReview({ ...record, exhausted: true })).reportAbsent, true);
  record.presentation.occurredAt = new Date(now - 61 * 86400_000).toISOString();
  await adapter.publishCompletedReview(record);
  assert.equal(comments.length, 1); assert.match(comments[0].body, /окно хранения артефактов/);
  await adapter.publishCompletedReview(record);
  assert.equal(comments.length, 1);
  current.labels = ['S4-spec-review'];
  const requestId = `spec:1:${createHash('sha256').update(JSON.stringify({ body: current.body })).digest('hex')}`;
  const unavailable = await adapter.publishCompletedReview({ ...record, requestId, outcomeConsumed: false,
    presentation: { ...record.presentation, delayed: false } });
  assert.equal(unavailable.published, true, 'terminal unavailability is not a model verdict awaiting consumption');
  assert.equal(comments.length, 2); assert.match(comments[1].body, /окно хранения артефактов/);
});

test('published stable completes only missing bookkeeping and Telegram on retry, without local reports or republishing', async t => {
  const initial = readyRelease(), item = initial.candidates.beta1;
  delete item.shipReview; // This published-source fixture predates batch review.
  item.kind = 'stable'; item.runner.event = 'stable';
  const root = await mkdtemp(join(tmpdir(), 'hp-stable-completion-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const site = siteReleasePaths(B, '1.0.0');
  await mkdir(join(root, site.directory), { recursive:true });
  const evidenceAsset = async (path, bytes) => {
    await writeFile(join(root, path), bytes);
    return { name:path.split('/').at(-1), bytes:Buffer.byteLength(bytes), sha256:digest(bytes) };
  };
  const zipBytes = files => execFileSync('python3', ['-c',
    'import io,json,sys,zipfile; b=io.BytesIO(); z=zipfile.ZipFile(b,"w"); [z.writestr(n,v) for n,v in json.load(sys.stdin).items()]; z.close(); sys.stdout.buffer.write(b.getvalue())'],
    { input: JSON.stringify(files) });
  const hacs = await evidenceAsset('houseplan.zip', zipBytes({
    'manifest.json': JSON.stringify({version:'1.0.0'}),
    'frontend/houseplan-assets.json': JSON.stringify({fingerprint:D}) }));
  const js = await evidenceAsset('houseplan-card.js', 'checked HACS entry');
  const wheel = await evidenceAsset(site.outputs[0], zipBytes({
    'houseplan_core/distribution.json': JSON.stringify({version:'1.0.0',product_version:'1.0.0'}),
    'houseplan_core-1.0.0.dist-info/METADATA': 'Name: houseplan-core\nVersion: 1.0.0\n' }));
  const editor = await evidenceAsset(site.outputs[1], zipBytes({
    'houseplan-standalone-manifest.json': JSON.stringify({version:'1.0.0',product:'houseplan-standalone',
      schema:1,source:{commit:B,fingerprint:D,dirty:false}}) }));
  await writeFile(join(root, 'package.json'), JSON.stringify({ version:'1.0.0', sourceSha:B, zip:hacs.name,
    artifactDigest:hacs.sha256, standalone:js.name, standaloneDigest:js.sha256 }));
  await writeFile(join(root, site.outputs[2]), JSON.stringify({ schema:1, version:'1.0.0', tag:'v1.0.0',
    sourceSha:B, sourceFingerprint:D, assets:[wheel,editor,hacs],
    compatibility:{ modelVersion:11, spaceExportVersion:3, houseExportVersion:4, python:'>=3.14',
      firstStableWithHouseImport:'1.0.0', houseRequiredApi:{house_transfer_api:1},
      houseOptionalApi:{furniture_workstation_api:1} } }));
  item.runner.siteReleaseOutputHash = outputIdentity(root, site.outputs).hash;
  const issue = { number: 1, state: 'open', labels: ['S8-merged', 'track:show', 'personal'] };
  const { api, comments } = issueTransport(issue, { failClose: true });
  const store = new MemoryQueueStore(initial); let publishes = 0, observations = 0, returns = 0, sends = 0, preparations = 0, ciRefreshes = 0;
  const data = { ...authoredRelease(), membership: { schema: 1, candidate: B, base: A, tag: 'v1.0.0', issues: [{ number: 1, commits: [B] }] },
    includedIssues: [1], userChangelog: { ru: '<!-- release: v1.0.0 -->\n<!-- base: v0.9.0 -->\n## Релиз Houseplan 1.0.0\n\nПользовательское изменение.\n', en: 'User change' } };
  const dependencies = { api, git: { remoteHead: async () => A }, releaseStore: store,
    queue: new QueueController(new MemoryQueueStore()), prepareReleaseData: async () => { preparations++; return data; },
    publisher: { publish: async ({ body, artifacts }) => { publishes++;
      assert.ok(body.startsWith(data.body + '\n\n' + SITE_RELEASE_NOTES));
      assert.ok(artifacts.some(asset => asset.name === site.manifest));
      return { published: true, evidence: { sha: B, tag: 'v1.0.0', artifactDigest: hacs.sha256 } }; } },
    verifier: { verify: async () => { observations++; return { hacsAvailable: true, tag: 'v1.0.0', artifactDigest: hacs.sha256 }; } },
    returnToDev: async () => { returns++; return { status: 'completed', devSha: C }; },
    publishCiStatus: async ({ published }) => {
      ciRefreshes++; assert.equal(published.tag, 'v1.0.0'); assert.equal(published.sha, B);
      if (ciRefreshes === 1) throw Error('CI metadata temporarily unavailable');
      return { status: 'published', tag: published.tag };
    },
    fetchImpl: async (_url, options) => { sends++; assert.match(options.body, /Пользовательское изменение/);
      return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 42 } }) }; },
  };
  const call = (command, event) => executeRemoteCommand({ command, config: { ...config, workspace: root },
    env: { ...env, TELEGRAM_BOT_TOKEN: '12345:test-token', TELEGRAM_CHAT_ID: 'test-chat' }, execute: true, dependencies,
    event: { id: 'publish-complete', candidate: 'beta1', tag: 'v1.0.0', ...event } });
  const first = await call('publish-prepared', { packagePath: 'package.json' });
  assert.equal(first.published, true); assert.equal(first.ciStatus.diagnostic, true);
  assert.equal(first.completion.status, 'pending'); assert.equal(issue.state, 'open');
  assert.deepEqual(issue.labels, ['track:show', 'personal']); assert.equal(comments.length, 1);
  const second = await call('publish-prepared', { reportPath: 'deleted/report.json', packagePath: 'deleted/package.json' });
  assert.equal(second.completion.status, 'completed', JSON.stringify(second.completion.pending)); assert.equal(issue.state, 'closed');
  assert.equal(second.ciStatus.status, 'published');
  await call('complete-release');
  assert.deepEqual({ publishes, preparations, observations, returns, sends }, { publishes: 1, preparations: 1, observations: 1, returns: 1, sends: 1 });
  assert.equal(ciRefreshes, 3);
  assert.equal(comments.length, 2); // failure notice followed by confirmed closure, neither rewritten
  assert.equal(second.state.candidates.beta1.announcement.status, 'sent');
});

test('interrupted publication resumes persisted inputs even after report files disappeared', async () => {
  let initial = readyRelease();
  initial = reduceRelease(initial, { id: 'data', type: 'release-prepared', candidate: 'beta1', sha: B, data: authoredRelease() });
  initial = reduceRelease(initial, { id: 'start', type: 'publication-started', candidate: 'beta1', sha: B, tag: 'v1-beta.1' });
  delete initial.candidates.beta1.shipReview; // Publication already started before batch review was restored.
  const store = new MemoryQueueStore(initial); let calls = 0;
  const result = await executeRemoteCommand({ command: 'publish-prepared', config: { ...config, workspace: '/missing' }, env, execute: true,
    event: { id: 'resume-after-restart', candidate: 'beta1', reportPath: 'deleted.json', metricsPath: 'deleted-metrics.json', artifacts: [] },
    dependencies: { api: {}, git: {}, releaseStore: store, queue: new QueueController(new MemoryQueueStore()),
      prepareShipReviewArtifacts: () => [],
      buildShipReviewPacket: async () => { throw Error('Do not start retroactive batch review'); },
      prepareReleaseData: async () => { throw Error('Previously prepared release data must be reused'); },
      publisher: { publish: async ({ candidate }) => { calls++; assert.equal(candidate.runner.id, 'r');
        return { published: true, evidence: { sha: B, tag: 'v1-beta.1', artifactDigest: D } }; } } } });
  assert.equal(result.state.candidates.beta1.status, 'published'); assert.equal(calls, 1);
});

test('candidate creation uses computed history membership, not a caller-provided issue list', async () => {
  const queue = new QueueController(new MemoryQueueStore());
  const releaseStore = new MemoryQueueStore(initialReleaseState());
  const result = await executeRemoteCommand({ command: 'release-event', config, env, execute: true,
    event: { id: 'create-real', type: 'create', candidate: 'beta', kind: 'beta', sourceSha: B, branch: 'release/beta', includedIssues: [999] },
    dependencies: { api: {}, queue, releaseStore, git: { resolveSource: async () => ({ sourceSha: B }) },
      prepareReleaseData: async options => { assert.equal(options.texts, false); return {
        membership: { schema: 1, candidate: B, base: A, issues: [{ number: 1, commits: [B] }] }, includedIssues: [1] }; } } });
  assert.deepEqual(result.state.candidates.beta.includedIssues, [1]);
});

test('dev wakeup survives a lost publication response even when resumed publisher says unchanged', async () => {
  const h = queueHarness(); h.issue.labels = ['S6-in-progress', 'track:ship'];
  await h.command('ready', { branch: 'issue/1', materialSha: B, layer: 'product' }); await h.command('admit');
  const token = (await h.store.read()).state.active.token;
  await h.command('synchronized', { token, expectedBase: A, materialSha: B });
  await h.command('s6-complete', { token, materialSha: B, outcome: 'passed', evidence: { status: 'passed' } });
  await h.command('merge', { token });
  h.dependencies.git.remoteHead = async () => C;
  h.dependencies.git.git = async () => JSON.stringify({ source: B, integrationTree: C });
  const delivered = await h.command('dev-build-complete', { changed: false, webhookPending: true });
  assert.equal(delivered.state.devWebhook.status, 'pending'); assert.equal(delivered.state.tasks[1].devBuild.status, 'published');
  let wakeups = 0; h.dependencies.fetchImpl = async () => { wakeups++; return { ok: true }; };
  const call = () => executeRemoteCommand({ command: 'dev-webhook', config, env: { ...env, HP_HA_DEV_WEBHOOK: 'https://example.test/hook' },
    execute: true, dependencies: h.dependencies, event: { id: 'wakeup' } });
  await call(); await call(); assert.equal(wakeups, 1);
});

for (const s6 of ['local','github']) {
  test('published return without a clean proof retains ordinary verification over the task budget: '+s6,async()=>{
    const h=queueHarness(), calls=[];
    await h.queue.dispatch({id:'released',type:'enqueue',task:{issue:1,branch:'issue/1',materialSha:B,layer:'product',track:'show',
      syncMode:'merge',mergeSourceSha:C,releaseTag:'v1.0.1'}});
    const dependencies={sleep:async()=>{},
      synchronize:async({task})=>{
        assert.equal(task.syncMode,'merge');assert.equal(task.mergeSourceSha,C);
        return {expectedBase:A,materialSha:B,patchId:'return-patch',layer:'product',changedFiles:['src/logic.ts']};
      },
      planProfile:async ({layer,track,s6Mode,s6Host})=>({
        event:'task',layer,scope:{track},s6:{mode:s6Mode,host:s6Host},
        steps:Array.from({length:80},(_,i)=>({id:'node:'+i,command:['node','-e',''],inputs:[]})),
      }),
      runPlan:async (plan,options)=>{
        calls.push('local');assert.equal(plan.steps.length,80);assert.equal(options.budget,undefined);
        return {id:'ordinary-return',status:'passed',results:[]};
      },
      fallback:{runS6:async({request,maxWaitMs})=>{
        calls.push('github');assert.equal(maxWaitMs,undefined);assert.equal(request.s6Mode,'expanded');
        assert.match(request.s6Steps,/^[a-f0-9]{64}$/);
        return {outcome:'passed',receipt:{status:'passed',materialSha:B}};
      }},
    };
    const result=await finishTask({config,event:{id:'verify-release-return',issue:1,branch:'issue/1',s6},
      queue:h.queue,api:h.dependencies.api,git:h.dependencies.git,review:h.dependencies.review,dependencies,maxWaitMs:1000});
    assert.equal(result.action,'merged');
    assert.deepEqual(calls,[s6]);
  });
}
