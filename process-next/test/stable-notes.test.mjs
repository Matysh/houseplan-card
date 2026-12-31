import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { prepareReleaseData } from '../lib/release-preparation.mjs';
import { completeStableAnnouncement } from '../lib/notifications.mjs';
import { narrativeLanguages } from '../../scripts/release-narrative.mjs';
import { markdownToTelegram } from '../../scripts/telegram-release.mjs';

const RU = '## Релиз Houseplan 2.0.1\n\n**Новая функция.** Описание. ✨\n\n[Полный список изменений](https://github.com/Matysh/houseplan-card/issues?q=is:issue+is:closed+milestone:2.0.1+label:user-affected)';
const EN = '## Houseplan 2.0.1 release\n\n**New feature.** Description. ✨\n\n[All changes](https://github.com/Matysh/houseplan-card/issues?q=is:issue+is:closed+milestone:2.0.1+label:user-affected)';
const CLI = fileURLToPath(new URL('../cli.mjs', import.meta.url));
const approved = { by: 'owner', at: '2026-12-24T10:00:00Z', source: 'chat message 42' };

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'hp-stable-notes-')); t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (path, body) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), typeof body === 'string' ? body : JSON.stringify(body)); };
  const read = path => readFileSync(join(root, path), 'utf8');
  const run = args => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const commit = message => { run(['add', '.']); run(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', message]); return run(['rev-parse', 'HEAD']); };
  const task = (issue, category, extra = '') => {
    write(`docs/release-ledger/v2.0.0/${issue}.json`, { schema: 1, issue, baseStable: 'v2.0.0', category });
    write(`src/${issue}.ts`, `${issue}${extra}`); return commit(`task\n\nIssue: #${issue}`);
  };
  run(['init', '-q', '-b', 'release/2.0.1']);
  write('package.json', { version: '2.0.0' }); write('package-lock.json', { version: '2.0.0', packages: { '': { version: '2.0.0' } } });
  write('custom_components/houseplan/manifest.json', { version: '2.0.0' }); write('custom_components/houseplan/const.py', 'VERSION = "2.0.0"\n');
  for (const file of ['card', 'editor-runtime']) write(`src/houseplan-${file}.ts`, "const CARD_VERSION = '2.0.0';\n");
  write('docs/CHANGELOG.md', '## v2.0.1 — date\n\n- Change.\n'); write('docs/CHANGELOG.ru.md', '## v2.0.1 — date\n\n- Изменение.\n');
  write('docs/changelog_user_stable_ru.md', '# История\n\n<!-- release: v2.0.0 -->\n<!-- base: v1.0.0 -->\n## Релиз Houseplan 2.0.0\n\nПрежний.\n');
  write('docs/changelog_user_stable_en.md', '# History\n\n<!-- release: v2.0.0 -->\n<!-- base: v1.0.0 -->\n## Houseplan 2.0.0 release\n\nEarlier.\n');
  write('docs/release-ledger/cycle.json', { baseStable: 'v2.0.0', milestone: { number: 7 } });
  const baseSha = commit('base'); run(['tag', 'v2.0.0']);
  const requests = mkdtempSync(join(tmpdir(), 'hp-stable-notes-request-')); t.after(() => rmSync(requests, { recursive: true, force: true }));
  const cli = async (action, request, execute = false) => {
    const path = join(requests, 'request.json'); writeFileSync(path, JSON.stringify({ version: '2.0.1', ...request }));
    const result = spawnSync(process.execPath, [CLI, 'release', action, '--root', root, '--request', path, ...(execute ? ['--execute'] : [])], { encoding: 'utf8' });
    if (result.status !== 0) throw Error(result.stderr || result.stdout);
    return JSON.parse(result.stdout);
  };
  const notes = (ru = RU, en = EN) => { write('docs/stable-notes/v2.0.1/ru.md', ru + '\n'); write('docs/stable-notes/v2.0.1/en.md', en + '\n'); };
  return { root, write, read, run, commit, task, cli, notes, baseSha, git: { git: async args => run(args) } };
}

test('#1983 a stable cannot be prepared before the owner approves the text, and nothing is changed', async t => {
  const f = fixture(t); f.task(1, 'major');
  await assert.rejects(f.cli('prepare', {}, true), /No user notes for v2\.0\.1.*wait for an explicit approval/s);
  f.notes(); f.commit('draft');
  const state = await f.cli('notes', {});
  assert.equal(state.status, 'not-approved'); assert.equal(state.ru, RU, 'the whole Russian draft is shown'); assert.deepEqual(state.uncovered.map(row => row.issue), [1]);
  await assert.rejects(f.cli('prepare', {}, true), /not ready \(not-approved\)/);
  assert.equal(f.run(['status', '--porcelain']), ''); assert.equal(existsSync(join(f.root, 'docs/RELEASE-NOTES.md')), false);
});

test('#1983 saving an early approval changes only its record and names every noticeable change', async t => {
  const f = fixture(t); f.task(1, 'major'); f.task(2, 'stable-fix'); f.task(3, 'infra'); f.notes(); f.commit('draft');
  await assert.rejects(f.cli('notes', { approved, issues: [{ issue: 1, status: 'included' }] }, true), /#2/);
  await assert.rejects(f.cli('notes', { approved, issues: [{ issue: 1, status: 'included' }, { issue: 2, status: 'omitted' }] }, true), /#2 needs .* a reason/);
  await assert.rejects(f.cli('notes', { approved: { ...approved, source: '' }, issues: [1, 2].map(issue => ({ issue, status: 'included' })) }, true), /who approved what, when and where/);
  const saved = await f.cli('notes', { approved, issues: [{ issue: 1, status: 'included' }, { issue: 2, status: 'omitted', reason: 'rare case' }] }, true);
  assert.equal(saved.status, 'approved'); assert.deepEqual(saved.omitted, [{ issue: 2, status: 'omitted', reason: 'rare case' }]);
  assert.equal(f.run(['status', '--porcelain']), '?? docs/stable-notes/v2.0.1/approval.json');
  assert.doesNotMatch(f.read('docs/changelog_user_stable_ru.md'), /2\.0\.1/, 'no public history before the release');
});

test('#1983 later work keeps, asks about or retires the approval by what changed', async t => {
  const f = fixture(t); f.task(1, 'major'); f.notes(); f.commit('draft');
  await f.cli('notes', { approved, issues: [{ issue: 1, status: 'included' }] }, true); f.commit('approval');
  f.task(3, 'infra'); assert.equal((await f.cli('notes', {})).status, 'approved', 'technical work asks nothing');
  f.task(4, 'major');
  const grown = await f.cli('notes', {}); assert.equal(grown.status, 'check-changes'); assert.deepEqual(grown.uncovered.map(row => row.issue), [4]);
  await assert.rejects(f.cli('prepare', {}), /#4/);
  await assert.rejects(f.cli('notes', { reviewed: [{ issue: 4 }] }, true), /reason/);
  assert.equal((await f.cli('notes', { reviewed: [{ issue: 4, reason: 'speeds up what the notes already describe' }] }, true)).status, 'approved'); f.commit('reviewed');
  // A second delivery of a described feature can make its description untrue.
  f.task(1, 'major', ' changed'); assert.deepEqual((await f.cli('notes', {})).uncovered.map(row => row.issue), [1]);
  const kept = await f.cli('notes', { reviewed: [{ issue: 1, reason: 'the description stays true' }] }, true);
  assert.deepEqual(kept.omitted.map(row => row.issue), [4], 'a reviewed change that the text describes is not reported as left out');
  const record = JSON.parse(f.read('docs/stable-notes/v2.0.1/approval.json')).issues.find(row => row.issue === 1);
  assert.equal(record.status, 'included'); assert.deepEqual(record.later.map(row => row.reason), ['the description stays true']);
  f.notes(RU.replace('Описание', 'Другое описание')); const edited = await f.cli('notes', {});
  assert.equal(edited.status, 'stale'); assert.match(edited.reason, /differs from the approved revision/);
  await assert.rejects(f.cli('notes', { reviewed: [{ issue: 1, reason: 'no' }] }, true), /stale/, 'a review cannot replace an approval of another text');
  f.notes(); f.run(['tag', 'v2.0.0-x']);
  assert.equal((await f.cli('notes', { baseStable: 'v2.0.0' })).status, 'approved');
  f.run(['tag', 'v1.9.9', f.baseSha]); assert.equal((await f.cli('notes', { baseStable: 'v1.9.9' })).status, 'stale');
});

test('#1983 one approved revision reaches the changelogs, the tag, GitHub and Telegram', async t => {
  const f = fixture(t); f.task(1, 'major'); f.notes(); const draft = f.commit('draft');
  await f.cli('notes', { approved, issues: [{ issue: 1, status: 'included' }] }, true); f.commit('approval');
  const plan = await f.cli('prepare', {}); assert.equal(f.run(['status', '--porcelain']), '', 'a plan writes nothing');
  assert.ok(plan.files.includes('docs/changelog_user_stable_ru.md'));
  await f.cli('prepare', {}, true); const candidateSha = f.commit('release\n\nRelease: v2.0.1');
  for (const [language, text] of [['ru', RU], ['en', EN]]) assert.ok(f.read(`docs/changelog_user_stable_${language}.md`).includes(text));
  assert.match(f.read('docs/changelog_user_stable_ru.md'), /2\.0\.1 -->[\s\S]*2\.0\.0 -->/, 'newest first, the old entry stays');
  const input = { git: f.git, candidateSha, baseSha: f.baseSha, kind: 'stable', tag: 'v2.0.1' };
  const data = await prepareReleaseData(input);
  assert.deepEqual({ by: data.notesApproval.by, source: data.notesApproval.source }, { by: 'owner', source: 'chat message 42' });
  assert.deepEqual(narrativeLanguages(data.body, { tag: 'v2.0.1' }), { ru: RU, en: EN });
  const receipts = []; let sent;
  await completeStableAnnouncement({ candidate: { kind: 'stable', status: 'published', tag: 'v2.0.1', sha: candidateSha, releaseData: data },
    chat: '1', token: '1:a', persist: async value => receipts.push(value), fetchImpl: async (_, options) => {
      sent = JSON.parse(options.body); return { ok: true, json: async () => ({ ok: true, result: { message_id: 5 } }) }; } });
  assert.equal(receipts.at(-1).status, 'sent'); assert.match(sent.text, /Новая функция/);

  // Publication also knows queue records: a synchronisation merge without a
  // trailer is not a change that the author could have approved or reviewed.
  f.run(['checkout', '-q', '-b', 'sync']); f.write('sync.txt', 'x'); const merged = f.commit('Merge dev into the task branch');
  const queued = { git: f.git, candidateSha: merged, baseSha: f.baseSha, kind: 'stable', tag: 'v2.0.1' };
  const enriched = await prepareReleaseData({ ...queued, tasks: [{ issue: 1, status: 'S8-merged', mergedSha: merged }],
    previousMembership: { issues: [{ number: 1, commits: [merged] }] } });
  assert.ok(enriched.membership.issues.find(row => row.number === 1).commits.includes(merged)); assert.equal(enriched.body, data.body);
  await assert.rejects(prepareReleaseData({ ...queued, baseSha: draft }), /counted from another commit/);
  f.run(['checkout', '-q', 'release/2.0.1']);

  // The candidate is checked again before publication.
  const late = f.task(5, 'major'); await assert.rejects(prepareReleaseData({ ...input, candidateSha: late }), /#5/);
  f.run(['reset', '-q', '--hard', candidateSha]);
  f.write('docs/changelog_user_stable_en.md', f.read('docs/changelog_user_stable_en.md').replace('New feature', 'Another feature'));
  await assert.rejects(prepareReleaseData({ ...input, candidateSha: f.commit('drift') }), /differs from the approved notes/);
});

test('#1994 the full list links to the closed user changes of this version in both languages and in Telegram', async t => {
  const f = fixture(t); f.task(1, 'major'); f.notes(); f.commit('draft');
  assert.equal((await f.cli('notes', {})).status, 'not-approved');
  const link = /https:[^)]*user-affected/, repo = 'https://github.com/Matysh/houseplan-card';
  for (const wrong of [`${repo}/milestone/7?closed=1`, RU.match(link)[0].replace('2.0.1', '2.0.0'), `${repo}/issues?q=is:issue+milestone:2.0.1`]) {
    f.notes(RU.replace(link, wrong)); await assert.rejects(f.cli('notes', {}), /ru\.md must link the full list/);
    f.notes(RU, EN.replace(link, wrong)); await assert.rejects(f.cli('prepare', {}), /en\.md must link the full list/);
  }
  f.notes(RU.replace(link, encodeURI(RU.match(link)[0]).replaceAll(':', '%3A').replace('https%3A', 'https:'))); await f.cli('notes', {});
  assert.ok(markdownToTelegram(RU).html.includes(`<a href="${RU.match(link)[0]}">`));
});

test('#1983 a hotfix keeps the barrier and names its base; a beta has no announcement', async t => {
  const f = fixture(t); f.task(1, 'stable-fix');
  await assert.rejects(f.cli('prepare', { kind: 'hotfix' }, true), /previous stable tag/);
  await assert.rejects(f.cli('prepare', { kind: 'hotfix', baseStable: 'v2.0.0' }, true), /No user notes/);
  await assert.rejects(f.cli('notes', { version: '2.0.1-beta.1' }), /beta has no user announcement/);
});

test('#1984 approval controls exactly what the installed stable can announce', async t => {
  const f = fixture(t);
  const shipped = 'custom_components/houseplan/release_notice.json';
  f.write('custom_components/houseplan/release_notice.py', '# installed notice handler');
  f.write(shipped, {});
  f.notes();
  f.commit('draft');
  const whatsNewActions = [{ paragraph: 1, action: 'editor:paint' }];
  await assert.rejects(f.cli('notes', { approved, showWhatsNew: 'true' }, true), /must be a boolean/);
  await assert.rejects(f.cli('notes', { approved, whatsNewActions: [{ paragraph: 2, action: 'editor:paint' }] }, true), /unique paragraph/);
  await assert.rejects(f.cli('notes', { approved, whatsNewActions: [{ paragraph: 1, action: 'javascript:unsafe' }] }, true), /supported destination/);
  const original = await f.cli('notes', { approved, showWhatsNew: true, whatsNewActions }, true);
  assert.equal(original.showWhatsNew, true);
  f.commit('approval');
  await f.cli('prepare', {}, true);
  const data = JSON.parse(f.read(shipped));
  assert.deepEqual(data, { version: '2.0.1', showWhatsNew: true, ru: RU, en: EN, actions: whatsNewActions });
  const candidateSha = f.commit('prepared');
  await prepareReleaseData({ git: f.git, candidateSha, baseSha: f.baseSha, kind: 'stable', tag: 'v2.0.1' });
  f.write(shipped, { ...data, showWhatsNew: false });
  await assert.rejects(prepareReleaseData({
    git: f.git, candidateSha: f.commit('drift'), baseSha: f.baseSha, kind: 'stable', tag: 'v2.0.1',
  }), /Installed What’s new notice differs/);
  for (const decision of [false, undefined]) {
    const next = await f.cli('notes', { approved, showWhatsNew: decision }, true);
    assert.equal(next.showWhatsNew, decision ?? null);
    await f.cli('prepare', {}, true);
    assert.equal(JSON.parse(f.read(shipped)).showWhatsNew, false);
  }
  f.write('docs/RELEASE-NOTES.md', '<!-- release: v2.0.1-beta.1 -->\n\nBeta');
  for (const path of ['docs/CHANGELOG.md', 'docs/CHANGELOG.ru.md'])
    f.write(path, '## v2.0.1-beta.1 — date\n\n- Beta.');
  await f.cli('prepare', { version: '2.0.1-beta.1' }, true);
  assert.deepEqual(JSON.parse(f.read(shipped)), {});
});
