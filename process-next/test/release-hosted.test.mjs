import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { completeHostedRelease } from '../templates/release-complete-job.mjs';
import { executeRemoteCommand } from '../remote.mjs';
import { initialReleaseState } from '../lib/release.mjs';
import { MemoryQueueStore, QueueController } from '../lib/queue.mjs';
import { russianReleaseNotesSha256 } from '../lib/notifications.mjs';

test('hosted completion uses stored HACS observation and its Telegram credentials without HA access or republishing', async () => {
  const sha = 'a'.repeat(40), digest = 'd'.repeat(64), tag = 'v2.0.0';
  const candidate = { id: 'stable-2', kind: 'stable', status: 'published', sha, tag,
    membership: { schema: 1, candidate: sha, base: 'b'.repeat(40), issues: [] },
    publication: { artifactDigest: digest },
    delivery: { hacsAvailable: true, tag, artifactDigest: digest },
    completion: { 'return-to-dev': { status: 'completed' } },
    releaseData: { userChangelog: { ru: '<!-- release: v2.0.0 -->\n<!-- base: v1.0.0 -->\n## Релиз Houseplan 2.0.0\n\nСохранённое пользовательское изменение.\n' } } };
  const releaseStore = new MemoryQueueStore({ ...initialReleaseState(), candidates: { [candidate.id]: candidate } });
  const env = { PROCESS_NEXT_ENABLED: 'true', HP_PROCESS_NEXT_ACTIVATE: '1', HP_RELEASE_CANDIDATE: candidate.id,
    GITHUB_RUN_ID: '41', GITHUB_RUN_ATTEMPT: '1', TELEGRAM_BOT_TOKEN: '12345:hosted-token', TELEGRAM_CHAT_ID: 'channel' };
  const config = { enabled: true, owner: 'owner', repo: 'repo', hacs: { url: '', tokenEnv: 'HA_TOKEN' } };
  let sends = 0;
  const execute = options => {
    assert.equal(options.command, 'complete-release');
    assert.equal(options.event.candidate, candidate.id);
    assert.equal(options.config.release.returnS6, 'github');
    return executeRemoteCommand({ ...options, dependencies: { api: {}, git: {}, releaseStore,
      queue: new QueueController(new MemoryQueueStore()),
      fetchImpl: async (url, init) => {
        sends++;
        assert.equal(url, 'https://api.telegram.org/bot12345:hosted-token/sendMessage');
        const payload = JSON.parse(init.body);
        assert.equal(payload.chat_id, 'channel');
        assert.match(payload.text, /Сохранённое пользовательское изменение/);
        return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 12 } }) };
      } } });
  };
  const first = await completeHostedRelease({ env, config, execute });
  assert.equal(first.completion.status, 'completed');
  assert.equal(first.state.candidates[candidate.id].announcement.status, 'sent');
  const repeated = await completeHostedRelease({ env: { ...env, GITHUB_RUN_ATTEMPT: '2' }, config, execute });
  assert.equal(repeated.completion.status, 'completed');
  assert.equal(sends, 1);
});

function revisedNotesFixture({ sent = false, reject = false } = {}) {
  const sha = 'a'.repeat(40), digest = 'd'.repeat(64), tag = 'v2.2.0';
  const old = '<!-- release: v2.2.0 -->\n<!-- base: v2.1.3 -->\n## Релиз Houseplan 2.2.0\n\nСтарый текст.\n';
  const approvedRu = '## Houseplan 2.2.0 — что нового\n\n- **Свет.** Лента вдоль перил.\n\n[Изменения](https://github.com/owner/repo)';
  const notes = '<!-- release: v2.2.0 -->\n<!-- stable-notes: 1 -->\n<!-- base: v2.1.3 -->\n<!-- language: ru -->\n'
    + approvedRu + '\n<!-- language: en -->\nEnglish notes\n\n<!-- houseplan-site-distribution:v1 -->\nTechnical appendix.';
  const approval = createHash('sha256').update(approvedRu).digest('hex');
  assert.equal(russianReleaseNotesSha256(notes, tag), approval);
  const candidate = { id: 'stable-220', kind: 'stable', status: 'published', sha, tag,
    membership: { schema: 1, candidate: sha, base: 'b'.repeat(40), issues: [] },
    publication: { artifactDigest: digest },
    delivery: { hacsAvailable: true, tag, artifactDigest: digest },
    completion: { 'return-to-dev': { status: 'completed' } },
    releaseData: { userChangelog: { ru: old } },
    ...(sent ? { announcement: { status: 'sent', tag, messageId: 7 } } : {}) };
  const releaseStore = new MemoryQueueStore({ ...initialReleaseState(), candidates: { [candidate.id]: candidate } });
  const release = { draft: false, prerelease: false, tag_name: tag, target_commitish: sha, body: notes };
  const gitTag = { object: 'e'.repeat(40), commit: sha };
  const calls = [];
  let reads = 0, attempt = 0;
  const env = { PROCESS_NEXT_ENABLED: 'true', HP_PROCESS_NEXT_ACTIVATE: '1', HP_RELEASE_CANDIDATE: candidate.id,
    GITHUB_RUN_ID: '52', TELEGRAM_BOT_TOKEN: '12345:hosted-token', TELEGRAM_CHAT_ID: 'channel' };
  const config = { enabled: true, owner: 'owner', repo: 'repo' };
  const execute = options => executeRemoteCommand({ ...options, dependencies: {
    api: { getRelease: async actualTag => { assert.equal(actualTag, tag); reads++; return release; } },
    git: { remote: 'origin', git: async args => {
      assert.deepEqual(args, ['ls-remote', '--tags', 'origin', `refs/tags/${tag}`, `refs/tags/${tag}^{}`]);
      return `${gitTag.object}\trefs/tags/${tag}\n${gitTag.commit}\trefs/tags/${tag}^{}\n`;
    } },
    releaseStore, queue: new QueueController(new MemoryQueueStore()),
    fetchImpl: async (url, init) => {
      assert.equal(url, 'https://api.telegram.org/bot12345:hosted-token/sendMessage');
      calls.push(JSON.parse(init.body));
      if (reject) throw Error('Transport lost the response');
      return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 23 } }) };
    } } });
  return { candidate, calls, release, gitTag, approval, get reads() { return reads; },
    run: approved => completeHostedRelease({ config, execute,
      env: { ...env, HP_RELEASE_APPROVED_TELEGRAM_RU_SHA256: approved, GITHUB_RUN_ATTEMPT: String(++attempt) } }) };
}

test('hosted completion sends only explicitly approved published RU prose and keeps the frozen release data', async () => {
  const f = revisedNotesFixture();
  const first = await f.run(f.approval);
  assert.equal(first.completion.status, 'completed');
  assert.equal(first.completion.candidate.announcement.status, 'sent');
  assert.equal(first.completion.candidate.announcement.messageId, 23);
  assert.equal(first.completion.candidate.announcement.publicNotesSha256, f.approval);
  assert.deepEqual(first.state.candidates[f.candidate.id].releaseData, f.candidate.releaseData);
  assert.equal(f.calls[0].text, '<b>Houseplan 2.2.0 — что нового</b>\n\n- <b>Свет.</b> Лента вдоль перил.\n\n<a href="https://github.com/owner/repo">Изменения</a>');
  f.release.body = 'Edited again after the send';
  assert.equal((await f.run()).completion.status, 'completed');
  assert.equal((await f.run(f.approval)).completion.status, 'completed');
  assert.equal(f.calls.length, 1);
  assert.equal(f.reads, 1);
});

test('an unapproved change or mismatched release commit can never send or fall back to frozen prose', async () => {
  const f = revisedNotesFixture();
  const incoming = f.release.body;
  f.release.body = incoming.replace('Лента вдоль перил.', 'Другой текст.');
  const changed = await f.run(f.approval);
  assert.match(changed.completion.pending[0].reason, /do not match the approved/);
  assert.equal(changed.completion.candidate.announcement, undefined);
  f.release.body = incoming;
  f.release.target_commitish = 'c'.repeat(40);
  const other = await f.run(f.approval);
  assert.match(other.completion.pending[0].reason, /exact published release/);
  f.release.target_commitish = f.candidate.sha;
  f.gitTag.commit = 'c'.repeat(40);
  const movedTag = await f.run(f.approval);
  assert.match(movedTag.completion.pending[0].reason, /Published tag no longer identifies/);
  await assert.rejects(f.run('invalid'), /64 lowercase hex/);
  assert.equal(f.calls.length, 0);
});

test('approved notes do not replace an already sent or possibly delivered announcement', async () => {
  const sent = revisedNotesFixture({ sent: true });
  const already = await sent.run(sent.approval);
  assert.match(already.completion.pending[0].reason, /already announced/);
  assert.equal(sent.calls.length, 0);
  const f = revisedNotesFixture({ reject: true });
  const first = await f.run(f.approval);
  assert.equal(first.completion.candidate.announcement.status, 'uncertain');
  assert.equal(first.completion.candidate.announcement.publicNotesSha256, f.approval);
  assert.match((await f.run()).completion.pending[0].reason, /may already have accepted/);
  assert.equal(f.calls.length, 1);
});

test('beta completion verifies public discovery and ZIP bytes without HA or Telegram credentials', async () => {
  const bytes = Buffer.from('published beta ZIP');
  const candidate = { id: 'beta', kind: 'beta', status: 'published', sha: 'a'.repeat(40), tag: 'v2.0.0-beta.1',
    membership: { schema: 1, candidate: 'a'.repeat(40), base: 'b'.repeat(40), issues: [] },
    publication: { artifactDigest: createHash('sha256').update(bytes).digest('hex') } };
  const releaseStore = new MemoryQueueStore({ ...initialReleaseState(), candidates: { beta: candidate } });
  const release = { draft: false, prerelease: true, tag_name: candidate.tag, assets: [{ id: 1, name: 'houseplan.zip' }] };
  const api = { owner: 'owner', repo: 'repo', root: '/repos/owner/repo',
    request: async (method, path) => { assert.equal(method, 'GET'); assert.match(path, /\/releases\?/); return [release]; },
    getRelease: async () => release, downloadAsset: async () => bytes };
  const result = await executeRemoteCommand({ command: 'complete-release', execute: true,
    config: { enabled: true, owner: 'owner', repo: 'repo' }, env: { HP_PROCESS_NEXT_ACTIVATE: '1' },
    event: { id: 'public-discovery', candidate: 'beta' },
    dependencies: { api, git: {}, releaseStore, queue: new QueueController(new MemoryQueueStore()) } });
  assert.equal(result.completion.status, 'completed');
  const recorded = (await releaseStore.read()).state.candidates.beta;
  assert.equal(recorded.delivery.discoveryAvailable, true);
  assert.equal(recorded.delivery.hacsAvailable, undefined);
  assert.equal(recorded.announcement, undefined);
});
