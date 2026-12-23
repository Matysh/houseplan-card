import test from 'node:test';
import assert from 'node:assert/strict';
import { QueueController, MemoryQueueStore } from '../lib/queue.mjs';
import { missingReleaseEntry } from '../lib/release-data.mjs';
import { reconcileTaskCompletions, notifyDevWebhook } from '../lib/task-completion.mjs';
import { publishReviewReceipt } from '../lib/review-publication.mjs';
import { runDevBuildDelivery } from '../templates/coordinator-dev-build.mjs';

const A = 'a'.repeat(40), B = 'b'.repeat(40), C = 'c'.repeat(40);
async function fixture({ category = 'major', missing = false, currentMilestone = null, releaseTag, layer = 'product' } = {}) {
  const queue = new QueueController(new MemoryQueueStore(), { clock: () => 100 });
  await queue.dispatch({ id: 'ready', type: 'enqueue', task: { issue: 9, track: 'ship', layer, branch: 'task/9', materialSha: B,
    ...(releaseTag ? { releaseTag } : {}) } });
  let state = await queue.dispatch({ id: 'admit', type: 'admit' });
  const token = state.active.token;
  const dispatch = (id, type, extra = {}) => queue.dispatch({ id, type, issue: 9, token, materialSha: B, ...extra });
  await dispatch('sync', 'synchronized', { expectedBase: A });
  await dispatch('s6', 's6-complete', { outcome: layer === 'docs' ? 'not-required' : 'passed' });
  await dispatch('merged', 'merged', { actualDevSha: B });
  const issue = { number: 9, state: 'open', labels: ['track:ship', 'S6-in-progress', 'to_release', 'bug'],
    milestone: currentMilestone ? { number: currentMilestone } : null };
  const comments = new Map(), writes = { labels: 0, milestone: 0, comment: 0 }; let labelFail = false, commentFail = false;
  const api = { owner: 'owner', repo: 'repo', getIssue: async () => structuredClone(issue),
    getMilestone: async number => ({ number, title: '1.1.0', state: 'open' }),
    moveStatus: async (_number, to) => {
      if (labelFail) throw Error('labels unavailable');
      writes.labels++; issue.labels = issue.labels.filter(label => !/^S[1-8]-/.test(label) && label !== 'to_release').concat(to);
    },
    removeLabel: async (_number, name) => { writes.labels++; issue.labels = issue.labels.filter(label => label !== name); },
    updateIssue: async (_number, change) => { writes.milestone++; issue.milestone = change.milestone ? { number: change.milestone } : null; },
    upsertComment: async (_number, { marker, body }) => {
      if (!comments.has(marker)) { writes.comment++; comments.set(marker, body); }
      if (commentFail) { commentFail = false; throw Error('response lost after comment write'); }
    },
  };
  const git = { git: async args => {
    if (missing) throw Error('classification is absent');
    assert.equal(args[0], 'show'); assert.ok(args[1].startsWith(`${B}:docs/release-ledger/`));
    return JSON.stringify(args[1].endsWith('cycle.json')
      ? { baseStable: 'v1.0.0', targetStable: 'v1.1.0', milestone: { number: 7 } }
      : { issue: 9, baseStable: 'v1.0.0', category });
  } };
  return { queue, issue, api, git, comments, writes, labelFailure(value) { labelFail = value; },
    loseCommentResponse() { commentFail = true; }, complete: eventId => reconcileTaskCompletions({ queue, api, git, eventId, activated: true }) };
}

test('post-merge retry repairs S8 and to_release without a second merge, test or review', async () => {
  const f = await fixture(); f.labelFailure(true);
  const failed = await f.complete('tick1');
  const originalComment = [...f.comments.values()][0];
  assert.equal(failed.pending.length, 1); assert.equal((await f.queue.store.read()).state.active, null);
  assert.equal((await f.queue.store.read()).state.tasks[9].status, 'S8-merged');
  assert.equal(f.issue.milestone.number, 7); f.labelFailure(false);
  assert.equal((await f.complete('tick2')).completed.length, 1);
  assert.deepEqual(f.issue.labels.sort(), ['S8-merged', 'bug', 'track:ship']);
  const writes = { ...f.writes }; await f.complete('tick3'); assert.deepEqual(f.writes, writes);
  assert.equal(f.comments.size, 2);
  assert.equal([...f.comments.values()][0], originalComment);
  assert.match([...f.comments.values()][1], /S6 → S8/);
});

test('missing classification is visible and nonblocking; another milestone is never stolen', async () => {
  const missing = await fixture({ missing: true }); const result = await missing.complete('missing');
  assert.equal(result.pending.length, 1); assert.match(result.pending[0].errors.milestone, /classification is absent/);
  assert.ok(missing.issue.labels.includes('S8-merged')); assert.equal(missing.writes.milestone, 0);
  assert.match([...missing.comments.values()][0], /milestone ожидает/);
  const foreign = await fixture({ currentMilestone: 88 }); await foreign.complete('foreign');
  assert.equal(foreign.issue.milestone.number, 88); assert.equal(foreign.writes.milestone, 0);
  const infra = await fixture({ category: 'infra', currentMilestone: 7 }); await infra.complete('infra');
  assert.equal(infra.issue.milestone, null);
  const unrelated = await fixture({ category: 'infra', currentMilestone: 88 }); await unrelated.complete('unrelated');
  assert.equal(unrelated.issue.milestone.number, 88);
});

test('closed or unavailable milestones never receive new tasks, including cached-target retries', async () => {
  const f = await fixture(); let open = false, reads = 0;
  f.api.getMilestone = async number => { reads++; return { number, title: '1.1.0', state: open ? 'open' : 'closed' }; };
  for (const tick of ['closed', 'cached-retry']) {
    const result = await f.complete(tick);
    assert.equal(result.pending.length, 1); assert.match(result.pending[0].errors.milestone, /not open/);
    assert.equal(f.issue.milestone, null); assert.equal(f.writes.milestone, 0);
    assert.ok(f.issue.labels.includes('S8-merged'));
  }
  assert.equal(reads, 2); assert.equal(f.comments.size, 1);
  f.api.getMilestone = async () => { throw Error('GitHub unavailable'); };
  assert.equal((await f.complete('unavailable')).pending.length, 1);
  assert.equal(f.writes.milestone, 0);
  f.api.getMilestone = async number => ({ number, title: '1.1.0', state: 'open' });
  assert.equal((await f.complete('opened')).completed.length, 1);
  assert.equal(f.issue.milestone.number, 7); assert.equal(f.writes.milestone, 1);
});

test('existing owner milestones are preserved without reopening or replacing them', async () => {
  for (const currentMilestone of [7, 88]) {
    const f = await fixture({ currentMilestone });
    f.api.getMilestone = async () => { throw Error('must not inspect an existing owner assignment'); };
    await f.complete('owner-assigned');
    assert.equal(f.issue.milestone.number, currentMilestone); assert.equal(f.writes.milestone, 0);
  }
});

test('a lost comment response retries its marker, and a released closed issue never regains S8', async () => {
  const f = await fixture(); f.loseCommentResponse();
  assert.equal((await f.complete('first')).pending.length, 1); assert.equal(f.comments.size, 1);
  f.issue.state = 'closed'; f.issue.labels = ['track:ship', 'bug'];
  await f.complete('retry'); assert.equal(f.comments.size, 1);
  assert.ok(!f.issue.labels.includes('S8-merged'));
  const closed = await fixture(); closed.issue.state = 'closed'; closed.issue.labels = ['track:ship', 'to_release'];
  await closed.complete('closed'); assert.deepEqual(closed.issue.labels, ['track:ship']);
});

test('lost merge notice response preserves its original pending snapshot before a later recovery notice', async () => {
  const f = await fixture(); f.labelFailure(true); f.loseCommentResponse();
  await f.complete('failed-publication');
  const original = [...f.comments.values()][0];
  assert.match(original, /Обновление меток пока не удалось/);
  f.labelFailure(false);
  assert.equal((await f.complete('restore-publication')).pending.length, 1);
  assert.equal(f.comments.size, 1); assert.equal([...f.comments.values()][0], original);
  assert.equal((await f.complete('publish-recovery')).completed.length, 1);
  assert.equal(f.comments.size, 2); assert.equal([...f.comments.values()][0], original);
  assert.match([...f.comments.values()][1], /S6 → S8/);
});

test('different failed entries stay distinct and name their actual check without invented status transitions', async () => {
  const f = await fixture();
  for (const entry of [1, 2]) {
    const snapshot = await f.queue.store.read();
    Object.assign(snapshot.state.tasks[9], { status: 'S6-in-progress', reviewEntry: entry,
      notice: { key: `${entry}:checks-failed`, reason: 'checks-failed', status: 'pending', entry,
        fromStatus: 'S6-in-progress', detail: `storage-case-${entry}: expected saved revision`, reportUrl: `https://example.test/run/${entry}` } });
    await f.queue.store.compareAndSwap(snapshot.version, snapshot.state);
    await f.complete(`return-${entry}`);
  }
  const messages = [...f.comments.values()];
  assert.equal(messages.length, 2);
  assert.match(messages[0], /вход 1/); assert.match(messages[1], /вход 2/);
  assert.match(messages[1], /storage-case-2/); assert.match(messages[1], /Статус остаётся \*\*S6\*\*/);
  assert.doesNotMatch(messages.join('\n'), /S7 → S6/);
  await f.complete('same-return-delivery'); assert.equal(f.comments.size, 2);
});
test('a queued published-tag return completes without classification or changing its milestone', async () => {
  const f = await fixture({ releaseTag: 'v1.1.0', missing: true, currentMilestone: 88 });
  f.git.git = async () => assert.fail('service return does not require a new product classification');
  const result = await f.complete('service-return');
  assert.equal(result.completed.length, 1); assert.equal(result.completed[0].milestone, 'not-required');
  assert.equal((await f.queue.store.read()).state.tasks[9].releaseTag, 'v1.1.0');
  assert.equal(f.issue.milestone.number, 88); assert.equal(f.writes.milestone, 0);
});

test('documentation and infrastructure finish without a release ledger and preserve an owner milestone', async () => {
  for (const layer of ['docs', 'infra']) {
    const f = await fixture({ layer, missing: true, currentMilestone: 88 });
    f.git.git = f.git.remoteHead = async () => assert.fail('non-product tasks do not read release classification');
    const result = await f.complete(layer);
    assert.equal(result.completed.length, 1); assert.equal(result.completed[0].milestone, 'not-required');
    assert.equal(f.issue.milestone.number, 88); assert.equal(f.writes.milestone, 0);
    assert.ok(!f.issue.labels.includes('to_release')); assert.ok(f.issue.labels.includes('S8-merged'));
  }
});

test('six unchanged missing-ledger ticks write once and retry classification only when dev changes', async () => {
  const f = await fixture(); let head = B, reads = 0, issueReads = 0, stateWrites = 0, commentCalls = 0, now = 0;
  f.queue.clock = () => now;
  const write = f.queue.store.compareAndSwap.bind(f.queue.store);
  f.queue.store.compareAndSwap = (...args) => { stateWrites++; return write(...args); };
  const getIssue = f.api.getIssue; f.api.getIssue = async (...args) => { issueReads++; return getIssue(...args); };
  const comment = f.api.upsertComment; f.api.upsertComment = async (...args) => { commentCalls++; return comment(...args); };
  f.git.remoteHead = async () => head;
  f.git.git = async args => {
    if (args[0] === 'diff') return 'src/card.ts\0';
    reads++;
    if (args[1].endsWith('cycle.json')) return JSON.stringify({ baseStable: 'v1.0.0', milestone: { number: 7 } });
    if (args[1].startsWith(`${C}:`)) return JSON.stringify({ issue: 9, baseStable: 'v1.0.0', category: 'major' });
    throw Error('classification is absent');
  };
  for (let tick = 0; tick < 6; tick++) {
    now = tick * 600_000; const result = await f.complete(`tick-${tick}`);
    assert.equal(result.pending.length, 1); assert.match(result.pending[0].errors.milestone, /classification is absent/);
  }
  assert.deepEqual({ stateWrites, issueReads, reads, commentCalls }, { stateWrites: 1, issueReads: 1, reads: 2, commentCalls: 1 });
  assert.equal((await f.queue.store.read()).state.tasks[9].completion.lastAttemptAt, undefined);
  head = C; await f.complete('classification-repaired');
  assert.equal(stateWrites, 2); assert.equal(issueReads, 2); assert.equal(commentCalls, 2);
  assert.equal(f.issue.milestone.number, 7); assert.equal((await f.queue.store.read()).state.tasks[9].completion.status, 'complete');
  assert.match([...f.comments.values()][1], /Статус остаётся \*\*S8\*\*/);
  assert.doesNotMatch([...f.comments.values()][1], /S6 → S8|Снята личная метка/);
});

test('another assigned milestone is the owner\'s answer: it stays and the bookkeeping is finished', async () => {
  const f = await fixture({ currentMilestone: 88 }); let writes = 0, commentCalls = 0;
  const write = f.queue.store.compareAndSwap.bind(f.queue.store), comment = f.api.upsertComment;
  f.queue.store.compareAndSwap = (...args) => { writes++; return write(...args); };
  f.api.upsertComment = async (...args) => { commentCalls++; return comment(...args); };
  const first = await f.complete('first');
  assert.equal(first.completed.length, 1); assert.equal(first.completed[0].milestone, 'kept'); assert.deepEqual(first.completed[0].errors, {});
  for (let tick = 0; tick < 4; tick++) await f.complete(`later-${tick}`);
  assert.deepEqual({ writes, commentCalls, milestone: f.issue.milestone.number, changes: f.writes.milestone }, { writes: 1, commentCalls: 1, milestone: 88, changes: 0 });
  assert.match([...f.comments.values()][0], /Сохранён назначенный milestone/);
});

const ledgerGit = ({ files = 'src/card.ts', mergedBase = 'v1.0.0', devBase = mergedBase, entry = null } = {}) => ({
  remoteHead: async () => C,
  git: async args => {
    if (args[0] === 'diff') { if (files instanceof Error) throw files; return files + '\0'; }
    if (args[0] === 'ls-tree') return '';
    if (args[1].endsWith('cycle.json')) return JSON.stringify({ baseStable: args[1].startsWith(C) ? devBase : mergedBase, milestone: { number: 7 } });
    if (entry && args[1].startsWith(C)) return JSON.stringify(entry);
    throw Error('entry is absent');
  } });
const stored = async f => (await f.queue.store.read()).state.tasks[9].completion;

test('a merge that ships nothing needs no release entry; an unknown diff does not pretend so', async () => {
  for (const files of ['test/a.test.mjs', 'demo/smoke_a.mjs\0docs/CHANGELOG.md\0process-next/catalog/selections.mjs', 'custom_components/houseplan/frontend/houseplan-card.js']) {
    const f = await fixture(); f.git = ledgerGit({ files });
    const result = await reconcileTaskCompletions({ queue: f.queue, api: f.api, git: f.git, eventId: 'tick', activated: true });
    assert.equal(result.completed.length, 1, files); assert.equal(result.completed[0].milestone, 'not-required'); assert.equal(f.writes.milestone, 0);
  }
  for (const [files, pinned] of [['test/a.test.mjs\0src/card.ts', C], ['custom_components/houseplan/manifest.json', C], ['package-lock.json', C], [Error('no object'), undefined]]) {
    const f = await fixture();
    const result = await reconcileTaskCompletions({ queue: f.queue, api: f.api, git: ledgerGit({ files }), eventId: 'tick', activated: true });
    assert.equal(result.pending.length, 1); assert.match(result.pending[0].errors.milestone, /entry is absent/);
    assert.equal((await stored(f)).classificationAt, pinned, 'a failed read is retried without waiting for dev');
  }
});

test('a closed issue of a published release is finished with a reason; an open one or the current cycle still waits', async () => {
  const run = async ({ state, ...git }) => {
    const f = await fixture(); f.issue.state = state;
    const result = await reconcileTaskCompletions({ queue: f.queue, api: f.api, git: ledgerGit(git), eventId: 'tick', activated: true });
    return { f, result };
  };
  const released = await run({ state: 'closed', devBase: 'v1.1.0' });
  assert.equal(released.result.completed[0].milestone, 'cycle-released'); assert.equal(released.f.writes.milestone, 0);
  assert.match([...released.f.comments.values()][0], /Выпуск этой задачи уже вышел/);
  assert.equal((await run({ state: 'closed' })).result.pending.length, 1);
  assert.equal((await run({ state: 'open', devBase: 'v1.1.0' })).result.pending.length, 1);
  // A closed target milestone of that release is the same finished story.
  const f = await fixture(); f.issue.state = 'closed'; const git = ledgerGit({ devBase: 'v1.1.0' }), read = git.git;
  git.git = async args => args[1].startsWith(`${B}:`) && !args[1].endsWith('cycle.json') ? JSON.stringify({ issue: 9, baseStable: 'v1.0.0', category: 'major' }) : read(args);
  f.api.getMilestone = async number => ({ number, state: 'closed' });
  assert.equal((await reconcileTaskCompletions({ queue: f.queue, api: f.api, git, eventId: 'tick', activated: true })).completed[0].milestone, 'cycle-released');
});

test('repairing a closed issue adds no comment and does not take away its milestone', async () => {
  const f = await fixture({ currentMilestone: 7 }), complete = (id, git) => reconcileTaskCompletions({ queue: f.queue, api: f.api, git, eventId: id, activated: true });
  assert.equal((await complete('waiting', ledgerGit())).pending.length, 1); assert.equal(f.writes.comment, 1);
  f.issue.state = 'closed';
  const git = ledgerGit({ entry: { issue: 9, baseStable: 'v1.0.0', category: 'infra' } }); git.remoteHead = async () => 'd'.repeat(40);
  const read = git.git; git.git = async args => args[1]?.startsWith('d'.repeat(40)) ? read([args[0], args[1].replace('d'.repeat(40), C)]) : read(args);
  assert.equal((await complete('repaired', git)).completed.length, 1);
  assert.equal(f.writes.comment, 1); assert.equal(f.writes.milestone, 0); assert.equal(f.issue.milestone.number, 7);
});

test('a repaired entry is handled in the next pass ahead of a backlog that cannot move', async () => {
  const f = await fixture(), snapshot = await f.queue.store.read(), base = snapshot.state.tasks[9];
  const pending = { status: 'pending', labels: true, milestone: false, comment: true, commentCurrent: true, commentDigest: 'old', errors: { milestone: 'entry is absent' } };
  for (let issue = 100; issue < 200; issue++) snapshot.state.tasks[issue] = { ...structuredClone(base), issue,
    completion: { ...pending, ...(issue % 2 ? { classificationAt: C } : {}) } };
  Object.assign(snapshot.state.tasks[9], { completion: { ...pending, comment: true } });
  await f.queue.store.compareAndSwap(snapshot.version, snapshot.state);
  const git = ledgerGit(), read = git.git;
  git.git = async args => args[0] === 'ls-tree' ? 'docs/release-ledger/cycle.json\ndocs/release-ledger/v1.0.0/9.json\ndocs/release-ledger/v1.0.0/5000.json'
    : args[1] === `${C}:docs/release-ledger/v1.0.0/9.json` ? JSON.stringify({ issue: 9, baseStable: 'v1.0.0', category: 'major' }) : read(args);
  for (const clock of [0, 600_000, 7 * 600_000]) {
    f.queue.clock = () => clock; const seen = [];
    await reconcileTaskCompletions({ queue: f.queue, git, eventId: `t${clock}`, activated: true, limit: 5,
      api: { ...f.api, getIssue: async number => { seen.push(number); throw Error('stop'); } } });
    assert.equal(seen[0], 9); assert.equal(seen.length, 5); assert.ok(seen.slice(1).every(number => number % 2 === 0), 'rows checked against this dev give way');
  }
});

test('finish names a missing entry only for shipped changes', async () => {
  const git = { git: async args => args[0] === 'show' ? '{"baseStable":"v1.0.0"}' : args.at(-1).endsWith('/9.json') ? args.at(-1) : '' };
  const ask = (issue, changedFiles) => missingReleaseEntry({ git, issue, materialSha: B, changedFiles });
  assert.equal(await ask(8, ['src/card.ts']), 'docs/release-ledger/v1.0.0/8.json');
  assert.equal(await ask(9, ['src/card.ts']), null); assert.equal(await ask(8, ['test/a.test.mjs']), null);
  assert.equal(await missingReleaseEntry({ git: { git: async () => { throw Error('offline'); } }, issue: 8, materialSha: B, changedFiles: ['src/card.ts'] }), null);
});

test('unchanged presentation errors cause no queue churn and later rounds wait for their earlier report', async () => {
  const queue = new QueueController(new MemoryQueueStore(), { clock: () => 0 });
  await queue.dispatch({ id: 'ready', type: 'enqueue', task: { issue: 9, track: 'show', layer: 'infra', branch: 'task/9', materialSha: B } });
  for (const round of [1, 2]) await queue.dispatch({ id: `presentation-${round}`, type: 'review-presentation', issue: 9, kind: 'code',
    record: { issue: 9, kind: 'code', requestId: `review:9:${round}`, materialSha: B, expectedBase: A, runId: round } });
  let writes = 0, now = 0, calls = [];
  const write = queue.store.compareAndSwap.bind(queue.store);
  queue.store.compareAndSwap = (...args) => { writes++; return write(...args); }; queue.clock = () => now;
  const args = { queue, api: {}, git: {}, activated: true, limit: 1 };
  await reconcileTaskCompletions({ ...args, eventId: 'ordinary-finish' }); assert.equal(writes, 0);
  await reconcileTaskCompletions({ ...args, eventId: 'still-running', publishReview: async () => ({ pending: true }) }); assert.equal(writes, 0);
  for (let tick = 0; tick < 6; tick++) {
    now = tick * 600_000;
    await reconcileTaskCompletions({ ...args, eventId: `failed-${tick}`, publishReview: async record => {
      calls.push(record.requestId); throw Error('comment endpoint unavailable');
    } });
  }
  assert.equal(writes, 1); assert.deepEqual(calls, Array(6).fill('review:9:1'));
});

test('a review return is explained by its full report, without a second generic notice', async () => {
  const f = await fixture(), snapshot = await f.queue.store.read();
  snapshot.state.tasks[9].notice = { key: '1:review-findings', reason: 'review-findings', status: 'pending' };
  snapshot.state.tasks[9].reviewPublication = { issue: 9, kind: 'code', requestId: 'review:9', materialSha: B, expectedBase: A, status: 'pending' };
  snapshot.state.specReviews[10] = { requestId: 'spec:10', status: 'accepted', base: A,
    reviewPublication: { issue: 10, kind: 'spec', requestId: 'spec:10', materialSha: A, expectedBase: A, status: 'pending' } };
  await f.queue.store.compareAndSwap(snapshot.version, snapshot.state);
  let calls = 0;
  const args = { queue: f.queue, api: f.api, git: f.git, activated: true, publishReview: async record => {
    calls++; assert.ok(['review:9', 'spec:10'].includes(record.requestId));
    if (calls <= 2) throw Error('comment endpoint unavailable'); return { published: true };
  } };
  await reconcileTaskCompletions({ ...args, eventId: 'failed' });
  assert.equal((await f.queue.store.read()).state.tasks[9].notice.status, 'pending');
  await reconcileTaskCompletions({ ...args, eventId: 'retry' });
  const repaired = (await f.queue.store.read()).state;
  assert.equal(repaired.tasks[9].status, 'S8-merged'); assert.equal(repaired.specReviews[10].status, 'accepted');
  assert.deepEqual(repaired.reviewPublications, {});
  assert.equal(repaired.tasks[9].reviewPublication, undefined);
  assert.equal(repaired.specReviews[10].reviewPublication, undefined);
  assert.equal(repaired.tasks[9].notice.status, 'delivered');
  assert.equal([...f.comments.keys()].filter(marker => marker.includes('task-return')).length, 0);
  await reconcileTaskCompletions({ ...args, eventId: 'done' }); assert.equal(calls, 4);
});

test('new spec and code rounds retain every undelivered paid report until its own publication succeeds', async () => {
  const queue = new QueueController(new MemoryQueueStore(), { clock: () => 100 });
  const task = { issue: 9, track: 'show', layer: 'infra', branch: 'task/9', materialSha: B };
  const presentation = (kind, number, round) => ({ issue: number, kind, requestId: `${kind}:${number}:${round}`,
    materialSha: B, expectedBase: A, runId: round });
  for (const round of [1, 2]) {
    await queue.dispatch({ id: `ready${round}`, type: 'enqueue', task });
    await queue.dispatch({ id: `spec${round}`, type: 'spec-requested', issue: 10,
      request: { requestId: `spec:10:${round}`, base: A } });
    for (const [kind, number] of [['code', 9], ['spec', 10]]) await queue.dispatch({ id: `presentation-${kind}${round}`,
      type: 'review-presentation', issue: number, kind, record: presentation(kind, number, round) });
  }
  const before = (await queue.store.read()).state;
  assert.equal(Object.keys(before.reviewPublications).length, 4);
  const calls = [], args = { queue, api: {}, git: {}, activated: true, publishReview: async record => {
    calls.push(record.requestId);
    assert.deepEqual({ issue: record.issue, kind: record.kind, runId: record.runId },
      { issue: record.kind === 'code' ? 9 : 10, kind: record.kind, runId: Number(record.requestId.split(':').at(-1)) });
    if (record.requestId === 'spec:10:1' && calls.filter(id => id === record.requestId).length === 1) throw Error('old comment unavailable');
    return { published: true };
  } };
  await reconcileTaskCompletions({ ...args, eventId: 'first-sweep' });
  assert.deepEqual(Object.values((await queue.store.read()).state.reviewPublications).map(record => record.requestId), ['spec:10:1', 'spec:10:2']);
  await reconcileTaskCompletions({ ...args, eventId: 'second-sweep' });
  const after = (await queue.store.read()).state;
  assert.deepEqual(after.reviewPublications, {});
  assert.deepEqual(after.tasks, before.tasks); assert.deepEqual(after.specReviews, before.specReviews);
  assert.equal(calls.length, 5);
  await reconcileTaskCompletions({ ...args, eventId: 'third-sweep' }); assert.equal(calls.length, 5);
});

test('HA wakeup retries only HTTP and does not expose its URL or response', async () => {
  const f = await fixture(), secret = 'https://ha.example/api/webhook/SECRET';
  await f.queue.dispatch({ id: 'published', type: 'dev-webhook', sourceSha: B, integrationTree: C, status: 'pending' });
  let calls = 0;
  const fetchImpl = async (url, request) => { calls++; assert.equal(String(url), secret); assert.deepEqual(JSON.parse(request.body), { source: B });
    if (calls === 1) throw Error(`failed secret ${secret}`); return { ok: true }; };
  const args = { queue: f.queue, activated: true, url: secret, fetchImpl };
  const failed = await notifyDevWebhook({ ...args, eventId: 'first' });
  assert.equal(failed.status, 'pending'); assert.ok(!JSON.stringify(failed).includes('SECRET'));
  assert.equal((await notifyDevWebhook({ ...args, eventId: 'retry' })).status, 'delivered');
  await f.queue.dispatch({ id: 'duplicate-publish', type: 'dev-webhook', sourceSha: B, status: 'pending' });
  await notifyDevWebhook({ ...args, eventId: 'again' }); assert.equal(calls, 2);
});

test('old HA response cannot acknowledge a newer pending source', async () => {
  const f = await fixture();
  await f.queue.dispatch({ id: 'old', type: 'dev-webhook', sourceSha: A, status: 'pending' });
  await notifyDevWebhook({ queue: f.queue, activated: true, url: 'https://ha.example/hook', eventId: 'send-old',
    fetchImpl: async () => { await f.queue.dispatch({ id: 'new', type: 'dev-webhook', sourceSha: B, status: 'pending' }); return { ok: true }; } });
  assert.deepEqual((await f.queue.store.read()).state.devWebhook, { sourceSha: B, status: 'pending' });
});

test('dev-build binding persists changed wakeup before sending and does not repeat the build for HTTP retry', async () => {
  const calls = [], env = { PROCESS_NEXT_ENABLED: 'true', DEV_BUILD_SHA: B, DEV_BUILD_ISSUE: '9', GITHUB_RUN_ID: '22', HP_HA_DEV_WEBHOOK: 'secret' };
  const result = await runDevBuildDelivery({ env, config: {}, log: () => {},
    publish: async () => { calls.push('build'); return { published: true, changed: true }; },
    execute: async request => { calls.push(request.command); if (request.command === 'dev-build-complete') assert.equal(request.event.webhookPending, true);
      return { status: 'pending' }; } });
  assert.deepEqual(calls, ['build', 'dev-build-complete', 'dev-webhook']); assert.equal(result.published, true);
  let pending;
  await runDevBuildDelivery({ env, config: {}, log: () => {}, publish: async () => ({ published: true, changed: false }),
    execute: async request => { if (request.command === 'dev-build-complete') pending = request.event.webhookPending; return {}; } });
  assert.equal(pending, false);
});

test('disabled preparation performs no completion writes, publication or webhook calls', async () => {
  const f = await fixture();
  assert.equal((await reconcileTaskCompletions({ queue: f.queue, api: f.api, git: f.git, eventId: 'dry' })).planned, true);
  assert.deepEqual(f.writes, { labels: 0, milestone: 0, comment: 0 });
  const noFetch = async () => assert.fail('network must remain disabled');
  assert.equal((await notifyDevWebhook({ queue: f.queue, fetchImpl: noFetch, eventId: 'dry' })).planned, true);
  await assert.rejects(runDevBuildDelivery({ env: {}, config: {}, publish: () => assert.fail('no publication') }), /not activated/);
});

test('failed preceding messages defer comments, while S8, to_release and milestone repair remain independent', async () => {
  const f = await fixture();
  const { state, version } = await f.queue.store.read();
  state.reviewPublications = {
    old: { issue: 9, kind: 'code', requestId: 'review:9', status: 'pending', presentation: { occurredAt: '2026-11-01T10:00:00Z' } },
    other: { issue: 10, kind: 'spec', requestId: 'spec:10', status: 'pending', presentation: { occurredAt: '2026-11-01T10:01:00Z' } },
  };
  await f.queue.store.compareAndSwap(version, state);
  const published = [];
  await reconcileTaskCompletions({ queue: f.queue, api: f.api, git: f.git, eventId: 'deferred', activated: true,
    deferredIssues: [9], publishReview: async record => { published.push(record.issue); return { published: true }; } });
  assert.deepEqual(published, [10]); assert.deepEqual(f.writes, { labels: 1, milestone: 1, comment: 0 });
  assert.ok(f.issue.labels.includes('S8-merged')); assert.ok(!f.issue.labels.includes('to_release'));
  assert.equal(f.issue.milestone.number, 7);
  assert.ok(Object.values((await f.queue.store.read()).state.reviewPublications).some(record => record.issue === 9));
  await reconcileTaskCompletions({ queue: f.queue, api: f.api, git: f.git, eventId: 'service-message-recovered-report-still-pending', activated: true,
    publishReview: async () => ({ pending: true }) });
  assert.equal(f.comments.size, 0, 'merge notice must not overtake the pending review even without deferredIssues');
  await reconcileTaskCompletions({ queue: f.queue, api: f.api, git: f.git, eventId: 'report-delivered', activated: true,
    publishReview: async record => { published.push(record.issue); assert.equal(f.comments.size, 0); return { published: true }; } });
  assert.deepEqual(published, [10, 9]); assert.equal(f.comments.size, 1);
  assert.deepEqual(f.writes, { labels: 1, milestone: 1, comment: 1 });
});

test('external publisher controls deferral so a superseded unavailable report cannot pin merge presentation', async () => {
  const f = await fixture(), snapshot = await f.queue.store.read();
  snapshot.state.reviewPublications = { old: { issue: 9, kind: 'code', requestId: 'review:9:superseded', status: 'pending' } };
  await f.queue.store.compareAndSwap(snapshot.version, snapshot.state);
  const result = await f.complete('external-publisher-skipped-superseded');
  assert.equal(result.completed.length, 1); assert.equal(f.comments.size, 1);
  assert.equal(Object.values((await f.queue.store.read()).state.reviewPublications).length, 1);
});

test('event-owned return and spec attention notices are left to the existing service publisher', async () => {
  const f = await fixture(), snapshot = await f.queue.store.read();
  Object.assign(snapshot.state.tasks[9], { status: 'S6-in-progress', notice: {
    key: 'return1', eventId: 'return-event1', reason: 'checks-failed', status: 'pending' } });
  snapshot.state.specReviews[10] = { requestId: 'spec:10', status: 'attention', notice: {
    key: 'spec:10', eventId: 'spec-attention1', status: 'pending' } };
  await f.queue.store.compareAndSwap(snapshot.version, snapshot.state);
  await reconcileTaskCompletions({ queue: f.queue, api: {}, git: {}, activated: true, eventId: 'legacy-loop' });
  const state = (await f.queue.store.read()).state;
  assert.equal(state.tasks[9].notice.status, 'pending'); assert.equal(state.specReviews[10].notice.status, 'pending');
});

test('legacy notice reports a transition only when its label operation was confirmed', async () => {
  const f = await fixture(), snapshot = await f.queue.store.read();
  Object.assign(snapshot.state.tasks[9], { status: 'S6-in-progress', notice: {
    key: 'failed-label-write', reason: 'checks-failed', status: 'pending', fromStatus: 'S7-code-review', transitionConfirmed: false } });
  await f.queue.store.compareAndSwap(snapshot.version, snapshot.state);
  await f.complete('later-manual-s6');
  const message = [...f.comments.values()][0];
  assert.match(message, /Статус остаётся \*\*S6\*\*/); assert.doesNotMatch(message, /S7 → S6/);
});

test('partial attempt and final report of one request receive independent publication acknowledgements', async () => {
  const f = await fixture(), snapshot = await f.queue.store.read();
  snapshot.state.tasks[9].status = 'S6-in-progress';
  const record = { issue: 9, kind: 'code', requestId: 'review:9:same-round', status: 'pending' };
  snapshot.state.reviewPublications = { partial: { ...record, resultKey: 'attempt-1' }, final: { ...record } };
  await f.queue.store.compareAndSwap(snapshot.version, snapshot.state);
  const published = [];
  await reconcileTaskCompletions({ queue: f.queue, api: {}, git: {}, activated: true, eventId: 'same-pass',
    publishReview: async value => { published.push(value.resultKey ?? 'final'); return { published: true }; } });
  assert.deepEqual(published, ['attempt-1', 'final']);
  assert.deepEqual((await f.queue.store.read()).state.reviewPublications, {});
});

async function acceptedFixture() {
  const f = await fixture(), snapshot = await f.queue.store.read();
  const requestId = 'review:9:accepted';
  Object.assign(snapshot.state.tasks[9], { track: 'show', reviewRequest: requestId, mergedFromStatus: 'S7-code-review' });
  snapshot.state.reviewPublications = { accepted: { issue: 9, kind: 'code', requestId, materialSha: B, status: 'pending' } };
  await f.queue.store.compareAndSwap(snapshot.version, snapshot.state);
  f.issue.labels = ['track:show', 'S7-code-review', 'to_release'];
  f.api.root = '/repos/owner/repo';
  const rows = () => [...f.comments.entries()].map(([marker, body], index) => ({ id: index + 1,
    body: body.startsWith(marker) ? body : `${marker}\n${body}`, user: { login: 'github-actions[bot]' } }));
  f.api.request = async (method, path) => {
    assert.equal(method, 'GET'); assert.match(path, /\/comments\?/); return rows();
  };
  const append = f.api.upsertComment;
  f.api.upsertComment = async (...args) => { await append(...args); return rows().find(row => row.body.startsWith(args[1].marker)); };
  const receipt = { requestId, issue: 9, kind: 'code', materialSha: B, verdict: 'accepted',
    markdown: 'Полный принятый разбор.\n\nПроверены логика, границы и предложенные альтернативы.' };
  let calls = 0;
  const publish = async (record, options = {}) => {
    calls++; assert.equal(record.requestId, requestId);
    return publishReviewReceipt({ api: f.api, receipt, ...options });
  };
  return { ...f, receipt, publish, calls: () => calls };
}

test('current accepted report is published once inside actual merge and acknowledged after the full text', async () => {
  const f = await acceptedFixture();
  const complete = eventId => reconcileTaskCompletions({ ...f, issue: 9, eventId, activated: true, publishReview: f.publish });
  const result = await complete('accepted-merge');
  assert.equal(result.completed.length, 1); assert.equal(f.calls(), 1); assert.equal(f.comments.size, 1);
  const body = [...f.comments.values()][0];
  assert.match(body, /Задача #9 слита в dev/); assert.match(body, /S7 → S8/);
  assert.match(body, /Код-ревью.*принято/); assert.ok(body.includes(f.receipt.markdown));
  assert.deepEqual((await f.queue.store.read()).state.reviewPublications, {});
  const writes = { ...f.writes }; await complete('completed-replay');
  assert.deepEqual(f.writes, writes); assert.equal(f.calls(), 1);
});

test('first merge comment is delivered before old milestone retries fill the batch', async () => {
  const f = await acceptedFixture();
  const snapshot = await f.queue.store.read();
  for (let issue = 100; issue < 217; issue++) {
    snapshot.state.tasks[issue] = {
      issue, layer: 'product', track: 'ship', status: 'S8-merged', mergedSha: B,
      completion: {
        status: 'pending', labels: true, milestone: false, comment: true, commentCurrent: true,
        classificationAt: B, errors: { milestone: 'classification is absent' },
      },
    };
  }
  await f.queue.store.compareAndSwap(snapshot.version, snapshot.state);
  f.queue.clock = () => 600_000;
  f.git.remoteHead = async () => B;
  const complete = eventId => reconcileTaskCompletions({
    queue: f.queue, api: f.api, git: f.git, eventId, activated: true, publishMergedReview: f.publish,
  });

  const first = await complete('with-milestone-backlog');
  assert.deepEqual(first.completed.map(result => result.issue), [9]);
  assert.equal(first.pending.length, 19);
  assert.equal(f.calls(), 1);
  assert.equal(f.comments.size, 1);
  const body = [...f.comments.values()][0];
  assert.match(body, /Задача #9 слита в dev/);
  assert.ok(body.includes(f.receipt.markdown));

  const repeated = await complete('retry-with-milestone-backlog');
  assert.deepEqual(repeated.completed, []);
  assert.equal(repeated.pending.length, 20);
  assert.equal(f.calls(), 1);
  assert.equal(f.comments.size, 1);
});

test('lost combined comment response retries only delivery and preserves its original metadata snapshot', async () => {
  const f = await acceptedFixture(); f.loseCommentResponse();
  const complete = eventId => reconcileTaskCompletions({ ...f, issue: 9, eventId, activated: true, publishMergedReview: f.publish });
  const first = await complete('combined-lost-response');
  assert.equal(first.pending.length, 1); assert.equal(f.comments.size, 1);
  assert.equal(Object.values((await f.queue.store.read()).state.reviewPublications).length, 1);
  const original = [...f.comments.values()][0], writes = { ...f.writes };
  assert.equal((await complete('combined-retry')).completed.length, 1);
  assert.equal([...f.comments.values()][0], original); assert.deepEqual(f.writes, writes);
  assert.deepEqual((await f.queue.store.read()).state.reviewPublications, {});
  assert.equal((await f.queue.store.read()).state.active, null);
});

test('existing standalone accepted report stays unchanged and receives only the actual merge summary', async () => {
  const f = await acceptedFixture(); await publishReviewReceipt({ api: f.api, receipt: f.receipt });
  const original = [...f.comments.values()][0];
  const result = await reconcileTaskCompletions({ ...f, issue: 9, eventId: 'legacy-accepted', activated: true, publishMergedReview: f.publish });
  assert.equal(result.completed.length, 1); assert.equal(f.comments.size, 2);
  assert.equal([...f.comments.values()][0], original);
  assert.match([...f.comments.values()][1], /Задача #9 слита в dev/);
  assert.equal([...f.comments.values()].filter(body => body.includes(f.receipt.markdown)).length, 1);
});

test('external timeline can skip superseded missing reports while publishing the current merged report', async () => {
  const f = await acceptedFixture(), snapshot = await f.queue.store.read();
  snapshot.state.reviewPublications.old = { issue: 9, kind: 'code', requestId: 'review:9:old', status: 'pending' };
  await f.queue.store.compareAndSwap(snapshot.version, snapshot.state);
  const result = await reconcileTaskCompletions({ ...f, issue: 9, eventId: 'superseded-and-current', activated: true, publishMergedReview: f.publish });
  assert.equal(result.completed.length, 1); assert.equal(f.calls(), 1); assert.equal(f.comments.size, 1);
  assert.deepEqual(Object.values((await f.queue.store.read()).state.reviewPublications).map(record => record.requestId), ['review:9:old']);
});

test('failed older publication defers the combined report without preventing S8 bookkeeping', async () => {
  const f = await acceptedFixture();
  const blocked = await reconcileTaskCompletions({ ...f, issue: 9, eventId: 'older-pending', activated: true,
    publishMergedReview: f.publish, deferredIssues: [9] });
  assert.equal(blocked.pending.length, 1); assert.equal(f.calls(), 0); assert.equal(f.comments.size, 0);
  assert.ok(f.issue.labels.includes('S8-merged')); assert.equal(f.issue.milestone.number, 7);
  const result = await reconcileTaskCompletions({ ...f, issue: 9, eventId: 'older-delivered', activated: true, publishMergedReview: f.publish });
  assert.equal(result.completed.length, 1); assert.equal(f.comments.size, 1);
});
