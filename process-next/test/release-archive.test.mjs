import test from 'node:test';
import assert from 'node:assert/strict';
import { archivePath, archiveReleases, planReleaseArchive, readReleaseRecord } from '../lib/release-archive.mjs';
import { GitHubClient, GitHubQueueStore } from '../lib/github.mjs';
import { MemoryQueueStore, QueueController, StateConflict } from '../lib/queue.mjs';
import { initialReleaseState, reduceRelease } from '../lib/release.mjs';
import { executeRemoteCommand } from '../remote.mjs';
const A = 'a'.repeat(40), B = 'b'.repeat(40), D = 'd'.repeat(64);

const review = (candidateId, reused = []) => ({ packet: { candidateId, reused: reused.map(requestId => ({ requestId })) }, result: { verdict: 'accepted', markdown: `Ревью ${candidateId}` } });
/** Cycles 1.0.0…: one beta and its stable, two events each; the last cycle has only a beta. */
function history(stables = 4, { recorded = true } = {}) {
  const state = initialReleaseState();
  const add = (id, kind, tag) => {
    state.candidates[id] = { id, kind, tag, sha: A, status: 'published', metrics: { sha: A, primary: [id] },
      ...(recorded ? { createdRevision: state.revision } : {}), shipReview: { requestId: `r:${id.replace('stable', 'beta')}` } };
    if (kind === 'beta') state.shipReviews[`r:${id}`] = review(id);
    for (const name of ['create', 'publish']) { state.events[`${id}:${name}`] = D; state.revision++; }
    state.published[kind] = { id, sha: A, tag };
  };
  for (let n = 1; n <= stables; n++) { add(`beta${n}`, 'beta', `v${n}.0.0-beta.1`); add(`stable${n}`, 'stable', `v${n}.0.0`); }
  add(`beta${stables + 1}`, 'beta', `v${stables + 1}.0.0-beta.1`);
  return state;
}
const whole = (state, files) => Object.fromEntries(['candidates', 'shipReviews', 'events']
  .map(key => [key, Object.assign({}, ...Object.values(files).map(file => file[key]), state[key])]));
const total = (state, files, key) => [state, ...Object.values(files)].reduce((sum, part) => sum + Object.keys(part[key]).length, 0);

test('only the current cycle and the two last stables stay; every record lives in exactly one file', () => {
  for (const recorded of [true, false]) {
    const before = history(4, { recorded }), snapshot = structuredClone(before), { state, files } = planReleaseArchive(before);
    assert.deepEqual(before, snapshot);
    assert.deepEqual(Object.keys(state.candidates), ['beta3', 'stable3', 'beta4', 'stable4', 'beta5']);
    assert.deepEqual(Object.keys(files), ['v1.0.0', 'v2.0.0']);
    assert.deepEqual(Object.keys(files['v2.0.0'].candidates), ['beta2', 'stable2']);
    assert.deepEqual(Object.keys(files['v2.0.0'].shipReviews), ['r:beta2']);
    assert.deepEqual(Object.keys(files['v2.0.0'].events), ['beta2:create', 'beta2:publish', 'stable2:create', 'stable2:publish']);
    assert.deepEqual(state.published, before.published); assert.equal(state.revision, before.revision);
    assert.deepEqual(whole(state, files), whole(before, {}));
    for (const key of ['candidates', 'shipReviews', 'events']) assert.equal(total(state, files, key), Object.keys(before[key]).length);
    assert.equal(planReleaseArchive(state), null);
  }
  assert.equal(planReleaseArchive(history(2)), null);
  assert.equal(planReleaseArchive(initialReleaseState()), null);
});

test('events without a known boundary wait in the working file and leave with a later cycle', () => {
  const before = history(3, { recorded: false });
  const rename = state => { state.events = Object.fromEntries(Object.entries(state.events).map(([id, value]) => [id.replace(/^beta2:create/, 'release:next'), value])); };
  rename(before);
  // The first event naming beta2 is not its creation, so nothing proves where the cycle ends.
  const { state, files } = planReleaseArchive(before);
  assert.deepEqual(files['v1.0.0'].events, {}); assert.equal(state.archived['v1.0.0'].events, 0);
  assert.equal(Object.keys(state.events).length, before.revision);
  const later = history(4, { recorded: false }); rename(later);
  const second = planReleaseArchive({ ...later, archived: state.archived,
    candidates: Object.fromEntries(Object.entries(later.candidates).filter(([id]) => !/1$/.test(id))),
    shipReviews: Object.fromEntries(Object.entries(later.shipReviews).filter(([id]) => id !== 'r:beta1')) });
  assert.equal(Object.keys(second.files['v2.0.0'].events).length, 8);
  assert.equal(Object.keys(second.state.events)[0], 'beta3:create');
});

test('a review reused by a kept candidate stays until nothing refers to it', async () => {
  const before = history(4);
  before.shipReviews['r:beta3'].packet.reused = [{ requestId: 'r:beta1' }];
  const store = new MemoryQueueStore(before, 'releases.json');
  assert.equal((await archiveReleases(store)).status, 'completed');
  let { state, version } = await store.read();
  assert.ok(state.shipReviews['r:beta1']); assert.ok(!state.shipReviews['r:beta2']);
  assert.deepEqual(Object.keys((await readReleaseRecord(store, 'beta3')).shipReviews), ['r:beta3', 'r:beta1']);
  // The next stable moves beta3; the review of beta1 follows it although beta1 left earlier.
  state.candidates.stable5 = { id: 'stable5', kind: 'stable', status: 'published', tag: 'v5.0.0', sha: A, createdRevision: state.revision };
  await store.compareAndSwap(version, state);
  assert.deepEqual(Object.keys((await archiveReleases(store)).archived), ['v3.0.0']);
  state = (await store.read()).state;
  assert.ok(!state.shipReviews['r:beta1']);
  assert.deepEqual(state.archived['v3.0.0'].shipReviews.sort(), ['r:beta1', 'r:beta3']);
  assert.deepEqual(Object.keys((await readReleaseRecord(store, 'beta3')).shipReviews), ['r:beta3', 'r:beta1']);
  assert.deepEqual(Object.keys((await readReleaseRecord(store, 'beta1')).shipReviews), ['r:beta1']);
});

test('an archived candidate is read by its ID, cannot be created again and names its archive', async () => {
  const before = history(4), store = new MemoryQueueStore(before, 'releases.json');
  await archiveReleases(store);
  const record = await readReleaseRecord(store, 'beta1');
  assert.deepEqual(record, { archive: 'v1.0.0', candidate: before.candidates.beta1, shipReviews: { 'r:beta1': before.shipReviews['r:beta1'] } });
  assert.equal((await readReleaseRecord(store, 'beta5')).archive, null);
  await assert.rejects(readReleaseRecord(store, 'nobody'), /^Error: Unknown release candidate$/);
  const { state } = await store.read();
  assert.throws(() => reduceRelease(state, { id: 'again', type: 'create', kind: 'beta', candidate: 'beta1', branch: 'release/again', sourceSha: A }), /Invalid candidate/);
  assert.throws(() => reduceRelease(state, { id: 'late', type: 'diagnostic', candidate: 'beta1', result: {} }), /archived with v1\.0\.0/);
  assert.equal(archivePath('state/releases.json', 'v1.0.0'), 'state/release-archive/v1.0.0.json');
  assert.throws(() => archivePath('releases.json', '../queue'), /stable version/);
});

test('a new candidate records where its events begin', () => {
  const state = reduceRelease({ ...initialReleaseState(), revision: 7 }, { id: 'c', type: 'create', kind: 'beta', candidate: 'beta', branch: 'release/b', sourceSha: A });
  assert.equal(state.candidates.beta.createdRevision, 7);
});

/** GitHub's Git data API over one branch. `race` advances the branch before the ref update. */
function remote(state, { race = false, refuse } = {}) {
  const blobs = new Map(), trees = new Map(), commits = new Map(), writes = [];
  let count = 0, head;
  const id = () => String(++count).padStart(40, '0');
  const put = content => { const sha = id(); blobs.set(sha, content); return sha; };
  const commit = tree => { const sha = id(), treeSha = id(); trees.set(treeSha, tree); commits.set(sha, treeSha); return sha; };
  head = commit({ 'ci.json': put('{}'), 'releases.json': put(JSON.stringify(state)) });
  const reply = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });
  const fetchImpl = async (url, { method, body }) => {
    const path = url.replace('https://api.github.com/repos/o/r', ''), data = body && JSON.parse(body);
    if (method !== 'GET') { writes.push(`${method} ${path}`); const refused = refuse?.(method, path); if (refused) return reply(...refused); }
    if (path.startsWith('/git/ref/heads/')) return reply({ object: { sha: head } });
    if (path.startsWith('/contents/')) {
      const [, name, ref] = path.match(/^\/contents\/(.+)\?ref=(.+)$/), sha = trees.get(commits.get(ref))[name];
      return reply({ sha, encoding: 'base64', content: Buffer.from(blobs.get(sha)).toString('base64') });
    }
    if (method === 'GET' && path.startsWith('/git/commits/')) return reply({ tree: { sha: commits.get(path.slice(13)) } });
    if (path === '/git/blobs') return reply({ sha: put(data.content) });
    if (path === '/git/trees') { const sha = id(); trees.set(sha, { ...trees.get(data.base_tree), ...Object.fromEntries(data.tree.map(row => [row.path, row.sha])) }); return reply({ sha }); }
    if (path === '/git/commits') { const sha = id(); commits.set(sha, data.tree); commits.set(`parent:${sha}`, data.parents[0]); return reply({ sha }); }
    if (method === 'PATCH') {
      if (race) { race = false; head = commit({ ...trees.get(commits.get(head)), 'CI.md': put('concurrent') }); }
      assert.equal(data.force, false);
      if (commits.get(`parent:${data.sha}`) !== head) return reply({ message: 'Update is not a fast forward' }, 422);
      head = data.sha; return reply({});
    }
    throw Error(`Unexpected ${method} ${path}`);
  };
  const store = new GitHubQueueStore(new GitHubClient({ owner: 'o', repo: 'r', token: 't', activated: true, fetchImpl }),
    { branch: 'process-release-state', path: 'releases.json', initial: initialReleaseState });
  return { store, writes, files: () => Object.fromEntries(Object.entries(trees.get(commits.get(head))).map(([name, sha]) => [name, blobs.get(sha)])) };
}

test('state and archives reach GitHub in one commit and survive a concurrent write', async () => {
  const before = history(4), github = remote(before, { race: true });
  const result = await archiveReleases(github.store), files = github.files();
  assert.equal(result.status, 'completed'); assert.ok(result.bytes.after < result.bytes.before);
  assert.deepEqual(Object.keys(files).sort(), ['CI.md', 'ci.json', 'release-archive/v1.0.0.json', 'release-archive/v2.0.0.json', 'releases.json']);
  assert.equal(files['CI.md'], 'concurrent');
  assert.equal(github.writes.filter(row => row.startsWith('PATCH')).length, 2);
  assert.ok(!github.writes.some(row => row.startsWith('PUT')));
  assert.equal((await readReleaseRecord(github.store, 'stable2')).archive, 'v2.0.0');
  github.writes.length = 0;
  assert.equal((await archiveReleases(github.store)).status, 'not-required'); assert.deepEqual(github.writes, []);
});

test('a size refusal is reported as size at once; another refusal keeps its reason through the retries', async () => {
  const large = [{ message: 'Sorry, your input was too large to process.', errors: [{ code: 'too_large' }] }, 422];
  for (const answer of [large, [{ message: 'Validation Failed', errors: [{ code: 'too_large' }] }, 422], [null, 413]]) {
    const github = remote(history(4), { refuse: () => answer }), { state, version } = await github.store.read();
    github.store.tooLargeAdvice = 'move finished releases out';
    for (const [files, refused, advice] of [[{}, 'releases.json', true], [{ 'release-archive/v1.0.0.json': {} }, 'release-archive/v1.0.0.json', false]]) {
      github.writes.length = 0;
      await assert.rejects(github.store.compareAndSwap(version, state, files), error => {
        assert.ok(!(error instanceof StateConflict)); assert.equal(error.code, 'STATE_TOO_LARGE');
        assert.match(error.message, /^GitHub refused to store (\S+): \d+\.\d MB is too large for one write\./);
        assert.equal(error.message.split(/ store |: /)[1], refused);
        assert.equal(error.message.endsWith('; move finished releases out'), advice); return true;
      });
      assert.equal(github.writes.length, 1);
    }
  }
  // The state itself, refused as the last file of a move, is named too; a queue gets no advice about releases.
  let blobs = 0;
  const last = remote(history(4), { refuse: () => ++blobs === 2 ? large : null }), snapshot = await last.store.read();
  await assert.rejects(last.store.compareAndSwap(snapshot.version, { ...snapshot.state, padding: 'x'.repeat(2e6) }, { 'release-archive/v1.0.0.json': {} }),
    /refused to store releases\.json: 2\.0 MB .* cannot help$/);
  const queue = remote(history(4), { refuse: () => large }), queued = await queue.store.read();
  await assert.rejects(queue.store.compareAndSwap(queued.version, queued.state), /cannot help$/);
  const command = refuse => executeRemoteCommand({ command: 'release-event', execute: true, env: { HP_PROCESS_NEXT_ACTIVATE: '1' },
    config: { enabled: true, owner: 'o', repo: 'r' }, event: { id: 'note', type: 'diagnostic', candidate: 'beta5', result: {} },
    dependencies: { api: {}, git: {}, queue: {}, releaseStore: Object.assign(remote({ ...history(4),
      candidates: { ...history(4).candidates, beta5: { id: 'beta5', diagnostics: [] } } }, { refuse }).store) } });
  await assert.rejects(command(() => large), /too large for one write/);
  await assert.rejects(command(() => [{ message: 'releases.json does not match' }, 409]), /remained busy.*releases\.json does not match/);
});

function completion({ completed = true, broken = false } = {}) {
  const state = history(3);
  Object.assign(state.candidates.stable3, { membership: { schema: 1, candidate: A, base: B, issues: [] },
    publication: { artifactDigest: D }, delivery: { hacsAvailable: true, tag: 'v3.0.0', artifactDigest: D },
    completion: { issues: { status: 'completed' }, 'retire-beta': { status: 'not-required' }, 'return-to-dev': { status: completed ? 'completed' : 'pending' } } });
  const releaseStore = new MemoryQueueStore(state, 'releases.json');
  if (broken) { const write = releaseStore.compareAndSwap.bind(releaseStore);
    releaseStore.compareAndSwap = async (version, next, files) => { if (files) throw Error('GitHub is unavailable'); return write(version, next); }; }
  return { releaseStore, run: () => executeRemoteCommand({ command: 'complete-release', execute: true, env: { HP_PROCESS_NEXT_ACTIVATE: '1' },
    config: { enabled: true, owner: 'o', repo: 'r' }, event: { id: 'complete', candidate: 'stable3' },
    dependencies: { api: {}, git: {}, releaseStore, queue: new QueueController(new MemoryQueueStore()),
      announce: async () => ({ status: 'sent' }), returnToDev: async () => ({ status: 'pending', reason: 'still queued' }),
      publishCiStatus: async () => ({ updated: false }) } }) };
}

test('a completed stable archives the older cycle by itself; an unfinished one does not', async () => {
  const done = completion(), result = await done.run();
  assert.equal(result.completion.status, 'completed'); assert.equal(result.archive.status, 'completed');
  assert.deepEqual(Object.keys(result.state.archived), ['v1.0.0']); assert.ok(!result.state.candidates.stable1);
  assert.equal((await done.run()).archive.status, 'not-required');
  const waiting = completion({ completed: false }), pending = await waiting.run();
  assert.equal(pending.completion.status, 'pending'); assert.equal(pending.archive, undefined);
  assert.ok(pending.state.candidates.stable1);
});

test('a failed move does not undo the completed release', async () => {
  const result = await completion({ broken: true }).run();
  assert.equal(result.completion.status, 'completed');
  assert.deepEqual(result.archive, { status: 'unavailable', diagnostic: true, reason: 'GitHub is unavailable' });
  assert.ok(result.state.candidates.stable1);
});
