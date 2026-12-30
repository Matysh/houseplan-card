import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { ARCHIVE_BRANCH, commitArchive, rewriteReferences, selectMaterials } from '../scripts/archive-materials.mjs';

test('#2051 only finished, unread task materials go to the archive', () => {
  const files = ['src/a.ts', 'legacy/specs/12-x.md', 'docs/design/1788/note.md', 'docs/testing/issue1234/a.json',
    'docs/testing/issue1234/read.json', 'docs/analysis/2051-now.md', 'docs/SUN.md'];
  const { moved, kept } = selectMaterials(files, [2051, 12], ['docs/testing/issue1234/read.json']);
  assert.deepEqual(moved, ['legacy/specs/12-x.md', 'docs/design/1788/note.md', 'docs/testing/issue1234/a.json']);
  assert.deepEqual(kept, ['docs/testing/issue1234/read.json', 'docs/analysis/2051-now.md']);
});

test('#2051 links and mentions follow the moved files only', () => {
  const moved = ['legacy/specs/1-a.md', 'docs/analysis/1-b.md'];
  const link = 'https://github.com/Matysh/houseplan-card/blob/archive/materials/docs/analysis/1-b.md';
  assert.equal(rewriteReferences('docs/SUN.md', '[b](analysis/1-b.md#x) [c](LIGHT.md)', moved), `[b](${link}#x) [c](LIGHT.md)`);
  assert.equal(rewriteReferences('demo/a.mjs', '// see legacy/specs/1-a.md. pdfjs-dist/legacy/build', moved), '// see archive:legacy/specs/1-a.md. pdfjs-dist/legacy/build');
  assert.equal(rewriteReferences('demo/a.mjs', '// docs/analysis/2-other.md', moved), '// docs/analysis/2-other.md');
  assert.equal(rewriteReferences('docs/specs/README.md', '[old](../../legacy/specs/), `legacy/`', moved),
    '[old](https://github.com/Matysh/houseplan-card/tree/archive/materials/legacy/specs), `legacy/`');
  assert.equal(rewriteReferences('docs/CHANGELOG.md', 'moved to `legacy/`', moved), 'moved to `legacy/`');
});

test('#2051 a second run adds to the archive and keeps the earlier files and their commits', t => {
  const root = mkdtempSync(join(tmpdir(), 'hp-archive-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const write = (path, text) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); };
  git('init', '-q'); git('config', 'user.name', 'test'); git('config', 'user.email', 'test@example.invalid');
  write('legacy/a.md', 'a'); write('src/x.ts', 'x'); git('add', '.'); git('commit', '-qm', 'one');
  const first = git('rev-parse', 'HEAD');
  commitArchive(root, ['legacy/a.md']);
  git('rm', '-q', 'legacy/a.md'); write('docs/design/7/b.md', 'b'); git('add', '.'); git('commit', '-qm', 'two');
  const second = git('rev-parse', 'HEAD');
  commitArchive(root, ['docs/design/7/b.md']);
  assert.deepEqual(git('ls-tree', '-r', '--name-only', ARCHIVE_BRANCH).split('\n'), ['INDEX.json', 'README.md', 'docs/design/7/b.md', 'legacy/a.md']);
  assert.deepEqual(JSON.parse(git('show', ARCHIVE_BRANCH + ':INDEX.json')), { 'docs/design/7/b.md': second, 'legacy/a.md': first });
  assert.equal(git('rev-list', '--count', ARCHIVE_BRANCH), '2');
  assert.equal(git('status', '--porcelain'), '');

  // A move that never reached GitHub is not written over by the next one.
  const pushed = git('rev-parse', ARCHIVE_BRANCH + '~1'), local = git('rev-parse', ARCHIVE_BRANCH);
  git('update-ref', 'refs/remotes/origin/' + ARCHIVE_BRANCH, pushed);
  assert.throws(() => commitArchive(root, ['docs/design/7/b.md']), /not on GitHub/);
  assert.equal(git('rev-parse', ARCHIVE_BRANCH), local);
  git('update-ref', 'refs/remotes/origin/' + ARCHIVE_BRANCH, local);
  commitArchive(root, ['src/x.ts']);
  assert.equal(git('rev-list', '--count', ARCHIVE_BRANCH), '3');
});
