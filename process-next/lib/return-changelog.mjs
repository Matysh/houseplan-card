import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const changelogs = ['docs/CHANGELOG.md', 'docs/CHANGELOG.ru.md'];
const boundary = '<!-- process-next: published changelog boundary -->\n';

function headings(text) {
  return [...text.matchAll(/^## ([^\r\n]+)$/gm)];
}

function section(text, tag) {
  const sections = headings(text);
  const index = sections.findIndex(([, title]) => title.split(/\s/, 1)[0] === tag);
  return index < 0 ? null : text.slice(sections[index].index, sections[index + 1]?.index).trimEnd();
}

async function blob(git, commit, path) {
  return (await git.run(['show', `${commit}:${path}`], { cwd: git.cwd })).stdout;
}

async function publishedSections(git, source, tag) {
  const tree = await git.git(['ls-tree', '--name-only', source, '--', ...changelogs]);
  const entries = await Promise.all(tree.split('\n').filter(Boolean).map(async path => {
    const text = await blob(git, source, path);
    return { path, expected: section(text, tag) };
  }));
  return entries.filter(({ expected }) => expected !== null);
}

export async function publishedChangelogsMatch(git, source, material, tag) {
  for (const { path, expected } of await publishedSections(git, source, tag)) {
    if (section(await blob(git, material, path), tag) !== expected) return false;
  }
  return true;
}

function separateHistory(text) {
  const sections = headings(text);
  const unreleased = sections.findIndex(([, title]) => /^(?:Unreleased|Не выпущено)$/.test(title.trim()));
  if (unreleased < 0 || text.includes(boundary)) throw Error('Cannot locate a unique changelog history boundary');
  const start = sections[unreleased + 1]?.index ?? text.length;
  const before = text.slice(0, start);
  return before + (before.endsWith('\n') ? '' : '\n') + boundary + text.slice(start);
}

async function mergeWithHistoryBoundary(git, texts, worktree) {
  const dir = await mkdtemp(join(tmpdir(), 'hp-return-changelog-'));
  try {
    const paths = ['left', 'base', 'right'].map(name => join(dir, name));
    await Promise.all(paths.map((path, index) => writeFile(path, separateHistory(texts[index]))));
    const { stdout } = await git.run(['merge-file', '-p', '--union', ...paths], { cwd: worktree });
    const parts = stdout.split(boundary);
    if (parts.length !== 2) throw Error('Git did not preserve the changelog history boundary');
    return parts[0].trimEnd() + '\n\n' + parts[1];
  } finally { await rm(dir, { recursive: true, force: true }); }
}

/** Redo only a changelog where the ordinary union mixed the two sections. */
export async function repairReturnChangelogs(git, { worktree, dev, returnHead, source, tag }) {
  for (const { path, expected } of await publishedSections(git, source, tag)) {
    const file = join(worktree, path);
    if (section(await readFile(file, 'utf8'), tag) === expected) continue;
    const base = await git.git(['merge-base', '--all', dev, returnHead]);
    if (base.includes('\n')) throw Error(`Cannot resolve ${path} automatically with multiple merge bases`);
    // A beta may add its heading at the same spot as new dev entries.
    // Union keeps the first side's insertion first, so dev must lead here too.
    const texts = await Promise.all([dev, base, returnHead].map(commit => blob(git, commit, path)));
    const repaired = await mergeWithHistoryBoundary(git, texts, worktree);
    if (section(repaired, tag) !== expected) throw Error(`Resolve ${path} against published ${tag} before returning the release`);
    await writeFile(file, repaired);
    await git.git(['-C', worktree, 'add', '--', path]);
  }
}
