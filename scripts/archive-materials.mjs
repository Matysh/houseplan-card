#!/usr/bin/env node
// #2051: move finished task materials out of dev into the archive branch.
//   node scripts/archive-materials.mjs                      plan only
//   node scripts/archive-materials.mjs --execute            commit to the local archive branch, remove from the working tree
// Run it again at the monthly cleanup: the archive only grows, the paths stay the same.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { isMainModule } from './spawn-portable.mjs';

export const ARCHIVE_BRANCH = 'archive/materials';
const REPOSITORY = 'https://github.com/Matysh/houseplan-card/';
const SOURCES = ['legacy/', 'docs/design/', 'docs/analysis/', 'docs/testing/', 'docs/evidence/', 'docs/reviews/'];
/** Read by tests or scripts. A path that ends with "/" keeps the whole directory. */
export const KEEP = [
  'docs/design/settings-dialogs-944/',
  'docs/design/931-properties-panel/approved-2026-10-18/',
  'docs/design/963-ui-polish/approved-2026-10-19/',
  'docs/reviews/evidence-1066/',
  'docs/testing/beta5-wall-passports/',
  'docs/testing/issue1226/repros/845-historical-inputs.json.gz',
  'docs/testing/issue1281-split-before-1279.json',
  'docs/testing/issue1344/analyze-presented.mjs',
];
// Frozen records and product sources keep their text; AGENTS.md says where such paths lead.
const FROZEN = /^AGENTS\.md$|^(src|custom_components|docs\/release-ledger|docs\/ci|test\/data|process-next\/(decisions|evidence|lib|test))\/|\.generated\.mjs$|^scripts\/archive-materials\.mjs$|^test\/archive-materials\.test\.mjs$/;
// Release history: links must open, the wording stays.
const HISTORY = /^docs\/CHANGELOG(\.ru)?\.md$/;
const TEXT = /\.(md|mjs|js|ts|py|sh|yml|yaml|html)$/;
const MENTION = /(?<![\w:/.-])((?:\.\.?\/)*)((?:legacy|docs\/(?:design|analysis|testing|evidence|reviews))\/[\w./@+-]*)/g;

/** Issue numbers in the first two levels below a source directory. */
const issuesOf = file => {
  const source = SOURCES.find(dir => file.startsWith(dir));
  const head = file.slice(source.length).split('/').slice(0, 2).join('/');
  return [...head.matchAll(/(?<!\d)(\d{2,5})(?!\d)/g)].map(match => Number(match[1]));
};

export function selectMaterials(files, openIssues, keep = KEEP) {
  const open = new Set(openIssues), moved = [], kept = [];
  for (const file of files) {
    if (!SOURCES.some(dir => file.startsWith(dir))) continue;
    const read = keep.some(path => path.endsWith('/') ? file.startsWith(path) : file === path);
    // legacy/ is retired as a whole; an open issue holds only its own current materials.
    const active = !file.startsWith('legacy/') && issuesOf(file).some(number => open.has(number));
    (read || active ? kept : moved).push(file);
  }
  return { moved, kept };
}

/** Point links and mentions of moved files at the archive. */
export function rewriteReferences(file, text, moved) {
  const files = new Set(moved);
  const holds = path => files.has(path) || moved.some(item => item.startsWith(path.replace(/\/?$/, '/')));
  let result = text;
  if (file.endsWith('.md')) {
    result = result.replace(/\]\(([^)\s#:]+)(#[^)]*)?\)/g, (whole, target, hash = '') => {
      const path = posix.normalize(posix.join(posix.dirname(file), target));
      return holds(path) ? `](${REPOSITORY}${files.has(path) ? 'blob' : 'tree'}/${ARCHIVE_BRANCH}/${path.replace(/\/$/, '')}${hash})` : whole;
    });
  }
  if (HISTORY.test(file)) return result;
  return result.replace(MENTION, (whole, _up, path, offset) => {
    const clean = path.replace(/[./]+$/, '');
    // "legacy/" or "docs/reviews/" alone speaks of the directory, not of a moved file.
    return !SOURCES.includes(clean + '/') && holds(clean) && result.slice(offset - 2, offset) !== '](' ? `archive:${path}` : whole;
  });
}

const git = (root, args, options = {}) => execFileSync('git', args,
  { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, ...options });
const ref = (root, name) => { try { return git(root, ['rev-parse', '-q', '--verify', name + '^{commit}'], { stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };

function indexText(rows) {
  const lines = Object.keys(rows).sort().map(path => `| ${path} | ${rows[path].slice(0, 12)} |`);
  return `# Архив материалов houseplan-card\n\nФайлы закрытых задач и прежнего процесса. Пути совпадают с прежними путями в \`dev\`;\nв колонке коммит \`dev\`, в котором файл лежал последний раз.\nВетку пополняет \`scripts/archive-materials.mjs\`, вручную её не меняют.\n\n| Файл | Коммит dev |\n|---|---|\n${lines.join('\n')}\n`;
}

/** Add the files of HEAD to the archive branch without touching the checkout. */
export function commitArchive(root, moved) {
  const head = ref(root, 'HEAD'), remote = ref(root, `refs/remotes/origin/${ARCHIVE_BRANCH}`), local = ref(root, `refs/heads/${ARCHIVE_BRANCH}`);
  // Files of an earlier move live only here until it is pushed.
  if (remote && local && git(root, ['rev-list', '--count', `${remote}..${local}`]).trim() !== '0')
    throw Error(`The local ${ARCHIVE_BRANCH} has commits that are not on GitHub. Push it first: git push origin ${ARCHIVE_BRANCH}`);
  const parent = remote ?? local;
  const dir = mkdtempSync(join(tmpdir(), 'hp-archive-')), env = { ...process.env, GIT_INDEX_FILE: join(dir, 'index') };
  try {
    if (parent) git(root, ['read-tree', parent], { env });
    const rows = parent ? JSON.parse(git(root, ['show', `${parent}:INDEX.json`])) : {};
    // The index names a commit of dev, not of the cleanup branch.
    const dev = ref(root, 'refs/remotes/origin/dev');
    const base = dev ? git(root, ['merge-base', head, dev]).trim() : head;
    for (const path of moved) rows[path] = base;
    const wanted = new Set(moved);
    const entries = git(root, ['ls-tree', '-r', '-z', head]).split('\0')
      .filter(line => wanted.has(line.slice(line.indexOf('\t') + 1)));
    for (const [name, text] of [['INDEX.json', JSON.stringify(rows, Object.keys(rows).sort(), 1) + '\n'], ['README.md', indexText(rows)]]) {
      const blob = git(root, ['hash-object', '-w', '--stdin'], { input: text }).trim();
      entries.push(`100644 blob ${blob}\t${name}`);
    }
    git(root, ['update-index', '-z', '--index-info'], { env, input: entries.join('\0') + '\0' });
    const tree = git(root, ['write-tree'], { env }).trim();
    const message = `Archive ${moved.length} files of finished tasks from ${base.slice(0, 12)}\n\nIssue: #2051`;
    const commit = git(root, ['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', message]).trim();
    git(root, ['update-ref', `refs/heads/${ARCHIVE_BRANCH}`, commit]);
    return commit;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

const size = (root, files) => {
  const wanted = files && new Set(files);
  let bytes = 0, count = 0;
  for (const line of git(root, ['ls-tree', '-r', '-l', '-z', 'HEAD']).split('\0')) {
    const [meta, path] = line.split('\t');
    if (!path || wanted && !wanted.has(path)) continue;
    bytes += Number(meta.trim().split(/\s+/)[3]) || 0; count++;
  }
  return `${count} files, ${(bytes / 1e6).toFixed(1)} MB`;
};

function openIssues() {
  const all = [];
  for (let page = 1; ; page++) {
    const rows = JSON.parse(execFileSync('gh', ['api', `repos/Matysh/houseplan-card/issues?state=open&per_page=100&page=${page}`], { encoding: 'utf8', maxBuffer: 1 << 28 }));
    all.push(...rows.map(row => row.number));
    if (rows.length < 100) return all;
  }
}

if (isMainModule(import.meta.url)) {
  const root = git(process.cwd(), ['rev-parse', '--show-toplevel']).trim();
  const option = process.argv.find(arg => arg.startsWith('--open-issues='));
  const open = option ? option.slice(14).split(',').filter(Boolean).map(Number) : openIssues();
  const files = git(root, ['ls-files', '-z']).split('\0').filter(Boolean);
  const { moved, kept } = selectMaterials(files, open);
  console.log(`Tree: ${size(root)}. To archive: ${size(root, moved)}. Kept: ${kept.length} files.`);
  if (process.argv.includes('--list')) console.log(moved.join('\n'));
  if (process.argv.includes('--execute') && moved.length) {
    if (git(root, ['status', '--porcelain', '--untracked-files=no']).trim()) throw Error('Commit or put aside local changes first');
    const commit = commitArchive(root, moved);
    git(root, ['rm', '-q', '--pathspec-from-file=-', '--pathspec-file-nul'], { input: moved.join('\0') });
    let changed = 0;
    for (const file of files) {
      if (!TEXT.test(file) || FROZEN.test(file) || !existsSync(join(root, file))) continue;
      const text = readFileSync(join(root, file), 'utf8'), next = rewriteReferences(file, text, moved);
      if (next !== text) { writeFileSync(join(root, file), next); changed++; }
    }
    console.log(`${ARCHIVE_BRANCH} is now ${commit}; references updated in ${changed} files.`);
    console.log(`Next: git push origin ${ARCHIVE_BRANCH}, then review and commit the working tree.`);
  }
}
