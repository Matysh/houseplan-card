import { releaseNoticeFile, releaseNoticePath } from './release-notice.mjs';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { composeUserStableNotes, userStableSection } from '../../scripts/user-stable-changelog.mjs';
import { buildCandidateMembership, membershipIssueNumbers } from './release-data.mjs';
import { digest, within } from './storage.mjs';
import { siteReleasePublication } from './site-release.mjs';
import { assertApprovedSections, noticeableChanges, requireApprovedStableNotes, stableBaseCommit } from './stable-notes.mjs';

const versionPattern = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const catalogPinPath = 'custom_components/houseplan/furniture_catalog_recommendation.json';
const hash = /^[a-f0-9]{64}$/;

function catalogPointer(value) {
  const { format, version, sha256, archive } = value ?? {};
  const match = typeof version === 'string' && /^(\d{4})\.(\d{2})\.(\d{2})\.(\d{1,9})$/.exec(version);
  const date = match ? new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00Z`) : new Date(NaN);
  if (format !== 1 || !match || match[1] === '0000' || !Number.isFinite(date.valueOf())
    || date.toISOString().slice(0, 10) !== `${match[1]}-${match[2]}-${match[3]}`
    || typeof sha256 !== 'string' || !hash.test(sha256)
    || !Number.isSafeInteger(archive?.bytes) || archive.bytes < 1 || archive.bytes > 24 * 1024 ** 2
    || typeof archive.sha256 !== 'string' || !hash.test(archive.sha256)) throw Error('Invalid official furniture catalog pointer');
  return { format, version, sha256, archive: { bytes: archive.bytes, sha256: archive.sha256 } };
}

/** Offline by default: only the operator can replace the committed release pin. */
export function prepareFurnitureCatalogPin({ root, pointer, manifest, write = false }) {
  const destination = join(root, catalogPinPath);
  if (!pointer && !manifest) {
    const recommended = existsSync(destination)
      ? catalogPointer(JSON.parse(readFileSync(destination, 'utf8'))).version : null;
    return { files: [], recommended };
  }
  if (typeof pointer !== 'string' || !pointer || typeof manifest !== 'string' || !manifest)
    throw Error('Supply both the verified furniture catalog pointer and its published manifest');
  const pinned = catalogPointer(JSON.parse(readFileSync(within(root, resolve(root, pointer)), 'utf8')));
  const raw = readFileSync(within(root, resolve(root, manifest)));
  const detail = JSON.parse(raw);
  if (digest(raw) !== pinned.sha256 || detail.format !== pinned.format || detail.version !== pinned.version)
    throw Error('Furniture catalog pointer does not identify this manifest');
  const after = JSON.stringify(pinned, null, 2) + '\n';
  const changed = !existsSync(destination) || readFileSync(destination, 'utf8').replace(/\r\n/g, '\n') !== after;
  if (changed && write) writeFileSync(destination, after);
  return { files: changed ? [catalogPinPath] : [], recommended: pinned.version };
}
const jsonFiles = ['package.json', 'package-lock.json', 'custom_components/houseplan/manifest.json'];
const sourceFiles = [
  ['custom_components/houseplan/const.py', /^(VERSION\s*=\s*)["'][^"']+["']/m],
  ['src/houseplan-card.ts', /(\bCARD_VERSION\s*=\s*)["'][^"']+["']/],
  ['src/houseplan-editor-runtime.ts', /(\bCARD_VERSION\s*=\s*)["'][^"']+["']/],
];
/** Files whose version every release rewrites, and its return brings to dev. */
export const releaseVersionFiles = [...jsonFiles, ...sourceFiles.map(([file]) => file)];

/** Is the version number all that differs between two texts of a file? Only
 * files whose version a release rewrites can answer yes. */
export function onlyVersionDiffers(path, before, after) {
  const pattern = sourceFiles.find(([file]) => file === path)?.[1];
  const bare = text => text.replace(/\r\n/g, '\n').replace(pattern, '$1');
  return !!pattern && pattern.test(before) && bare(before) === bare(after);
}

/** Explicit author preparation before committing/testing a release; no Git, tests or publication. */
export function prepareReleaseVersions({ root, version, write = false }) {
  if (!versionPattern.test(version ?? '')) throw Error('A release version X.Y.Z[-beta.N] is required');
  const changes = [];
  for (const path of jsonFiles) {
    const before = readFileSync(join(root, path), 'utf8'), value = JSON.parse(before);
    value.version = version;
    if (path === 'package-lock.json') {
      if (!value.packages?.['']) throw Error('package-lock.json has no root package');
      value.packages[''].version = version;
    }
    const after = JSON.stringify(value, null, 2) + '\n';
    if (after !== before.replace(/\r\n/g, '\n')) changes.push({ path, before, after });
  }
  for (const [path, pattern] of sourceFiles) {
    const before = readFileSync(join(root, path), 'utf8');
    if (!pattern.test(before)) throw Error(`Version declaration missing in ${path}`);
    const after = before.replace(pattern, (_, prefix) => `${prefix}'${version}'`);
    if (after !== before) changes.push({ path, before, after });
  }
  // Read every source before changing any file; malformed input cannot leave a partial bump.
  if (write) for (const change of changes) writeFileSync(join(root, change.path), change.after);
  return { version, written: write, files: changes.map(({ path }) => path) };
}

export function technicalChangelogSection(text, tag) {
  const lines = String(text).split(/\r?\n/);
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const start = lines.findIndex(line => new RegExp(`^## ${escaped}(?:\\s|$)`).test(line));
  if (start < 0) throw Error(`Author the technical changelog section for ${tag}`);
  const next = lines.findIndex((line, index) => index > start && /^## /.test(line));
  const section = lines.slice(start, next < 0 ? undefined : next).join('\n').trim();
  if (!section.split('\n').slice(1).join('\n').trim()) throw Error(`The technical changelog section for ${tag} is empty`);
  return section;
}

/** Read author-written prose from the candidate. Never draft, classify or summarize it. */
export async function readAuthoredReleaseTexts({ read, kind, tag }) {
  if (!['beta', 'stable', 'hotfix'].includes(kind) || !versionPattern.test(String(tag ?? '').replace(/^v/, '')))
    throw Error('Release kind and tag are required');
  const technical = {
    ru: technicalChangelogSection(await read('docs/CHANGELOG.ru.md'), tag),
    en: technicalChangelogSection(await read('docs/CHANGELOG.md'), tag),
  };
  if (kind === 'beta') {
    const body = String(await read('docs/RELEASE-NOTES.md')).trim();
    if (!body || !body.includes(`<!-- release: ${tag} -->`)) throw Error(`Author the beta RELEASE-NOTES for ${tag} before publication`);
    return { body: body + '\n', technical, userChangelog: null };
  }
  const userChangelog = {};
  for (const [language, path] of [['ru', 'docs/changelog_user_stable_ru.md'], ['en', 'docs/changelog_user_stable_en.md']]) {
    const section = userStableSection(await read(path), { tag, language });
    userChangelog[language] = `<!-- release: ${tag} -->\n<!-- base: ${section.baseStable} -->\n${section.body}\n`;
  }
  return { body: composeUserStableNotes({ changelogRu: userChangelog.ru, changelogEn: userChangelog.en, tag }), technical, userChangelog };
}

/** Collect exact source facts for creation/fix and publication. No remote mutations. */
export async function prepareReleaseData({ git, candidateSha, baseSha = null, kind, tag, texts = true, tasks = [], previousMembership }) {
  const membership = await buildCandidateMembership({ git, candidateSha, baseSha, tag, tasks, previousMembership });
  const includedIssues = membershipIssueNumbers(membership, candidateSha);
  const result = { membership, includedIssues };
  if (texts) {
    const version = JSON.parse(await git.git(['show', `${candidateSha}:package.json`])).version;
    if (version !== String(tag).replace(/^v/, '')) throw Error('Release tag differs from the prepared candidate version');
    const read = path => git.git(['show', `${candidateSha}:${path}`]);
    Object.assign(result, { version }, await readAuthoredReleaseTexts({ kind, tag, read }));
    let notice = releaseNoticeFile(tag, null);
    if (kind !== 'beta') {
      // The candidate may have grown after the approval: check it again before publication.
      const { baseStable } = userStableSection(result.userChangelog.ru, { tag, language: 'ru' });
      // The named base must be the stable this candidate is really counted from.
      if (await stableBaseCommit(git, baseStable) !== membership.base)
        throw Error(`The notes of ${tag} are based on ${baseStable}, but the release is counted from another commit`);
      const { changes } = await noticeableChanges({ git, candidateSha, baseSha: membership.base });
      const notes = await requireApprovedStableNotes({ read, tag, baseStable, changes });
      assertApprovedSections({ notes, userChangelog: result.userChangelog, tag, baseStable });
      result.notesApproval = notes.record;
      notice = releaseNoticeFile(tag, notes);
    }
    // Older candidates were produced before the installed notice existed.
    if (await git.git(['ls-tree', '-r', '--name-only', candidateSha, 'custom_components/houseplan/release_notice.py'])) {
      if ((await read(releaseNoticePath)).trim() !== notice.trim())
        throw Error('Installed What’s new notice differs from the prepared release notes');
    }
  }
  return result;
}

/** The stable release body is a copy of authored RU/EN sections, not generated prose. */
export async function prepareReleaseNotes({ root, kind, tag, write = false, texts = {} }) {
  const result = await readAuthoredReleaseTexts({ kind, tag, read: path => texts[path] ?? readFileSync(join(root, path), 'utf8') });
  if (write) for (const [path, text] of Object.entries(texts)) writeFileSync(join(root, path), text);
  if (write && kind !== 'beta') writeFileSync(join(root, 'docs/RELEASE-NOTES.md'), result.body);
  return { ...result, written: write && kind !== 'beta' };
}

/** Prepare the public files from the already-tested package, without rebuilding it. */
export function preparePublicationArtifacts({ root, packageResult, candidate, output = join(root, 'artifacts/process-next/publication') }) {
  root = resolve(root); output = within(root, resolve(output));
  if (packageResult.sourceSha !== candidate.sha) throw Error('Prepared package belongs to another candidate');
  membershipIssueNumbers(candidate.membership, candidate.sha);
  if (!candidate.tag || candidate.membership.tag && candidate.membership.tag !== candidate.tag)
    throw Error('Membership tag differs from the publication');
  mkdirSync(output, { recursive: true });
  const assets = [
    { name: 'houseplan.zip', path: within(root, resolve(root, packageResult.zip)) },
    { name: 'houseplan-card.js', path: within(root, resolve(root, packageResult.standalone ?? join(packageResult.candidateRoot, 'custom_components/houseplan/frontend/houseplan-card.js'))) },
  ];
  const membershipPath = join(output, 'RELEASE-MEMBERSHIP.json');
  writeFileSync(membershipPath, JSON.stringify({ ...candidate.membership, tag: candidate.tag }, null, 2) + '\n');
  assets.push({ name: 'RELEASE-MEMBERSHIP.json', path: membershipPath });
  for (const asset of assets) asset.expectedDigest = digest(readFileSync(asset.path));
  if (assets[0].expectedDigest !== packageResult.artifactDigest) throw Error('Prepared ZIP changed after testing');
  const expectedStandalone = packageResult.standaloneDigest
    ?? packageResult.files?.find(file => file.path === 'custom_components/houseplan/frontend/houseplan-card.js')?.digest;
  if (!expectedStandalone || assets[1].expectedDigest !== expectedStandalone) throw Error('Prepared public JS changed after packaging');
  if (candidate.kind === 'stable') assets.push(...siteReleasePublication(root, candidate, packageResult).assets);
  const sums = assets.map(asset => `${asset.expectedDigest}  ${asset.name}`).sort().join('\n') + '\n';
  const sumsPath = join(output, 'SHA256SUMS'); writeFileSync(sumsPath, sums);
  assets.push({ name: 'SHA256SUMS', path: sumsPath, expectedDigest: digest(sums) });
  return assets;
}
