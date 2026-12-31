import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { USER_STABLE_PATHS, userStableSection } from '../../scripts/user-stable-changelog.mjs';
import { stableHeading } from '../../scripts/release-narrative.mjs';
import { buildCandidateMembership, userChangesQuery } from './release-data.mjs';
import { digest } from './storage.mjs';
import { validateReleaseNoticeOptions } from './release-notice.mjs';

/** User notes of one stable: the text the owner approved and the proof of it.
 * Every channel copies this revision; the changelog sections are its copies. */
export const stableNotesPaths = tag => ({
  ru: `docs/stable-notes/${tag}/ru.md`, en: `docs/stable-notes/${tag}/en.md`,
  approval: `docs/stable-notes/${tag}/approval.json`,
});
const stableTag = /^v\d+\.\d+\.\d+$/;
const eligible = new Set(['major', 'stable-fix']);
const coverage = new Set(['included', 'omitted', 'no-effect']);
const normalized = text => String(text).replace(/\r\n/g, '\n').trim();
const filled = value => typeof value === 'string' && !!value.trim();
const ASK = 'Show the owner the full Russian text and wait for an explicit approval; the release command itself is not one';

/** What a user can notice between the previous stable and this commit.
 * Git alone decides, so approval, preparation and publication count the same
 * commits. Queue records only add merge commits that no author can review here. */
export async function noticeableChanges({ git, candidateSha, baseSha }) {
  const membership = await buildCandidateMembership({ git, candidateSha, baseSha });
  const files = (await git.git(['ls-tree', '-r', '--name-only', candidateSha, 'docs/release-ledger'])).split('\n');
  const changes = [], withoutEntry = [];
  for (const { number, commits } of membership.issues) {
    // A task merged after its cycle was cut keeps the entry of the older base.
    const paths = files.filter(path => path.endsWith(`/${number}.json`));
    if (!paths.length) { withoutEntry.push(number); continue; }
    const entries = await Promise.all(paths.map(async path => JSON.parse(await git.git(['show', `${candidateSha}:${path}`]))));
    const entry = entries.find(item => eligible.has(item.category));
    if (entry) changes.push({ issue: number, commits: [...commits].sort(), category: entry.category, summary: entry.summary ?? null });
  }
  return { changes, withoutEntry };
}

export async function readStableNotes({ read, tag }) {
  if (!stableTag.test(tag ?? '')) throw Error('User notes belong to a stable release tag');
  const paths = stableNotesPaths(tag), value = {};
  for (const language of ['ru', 'en']) {
    let text;
    try { text = normalized(await read(paths[language])); }
    catch { throw Error(`No user notes for ${tag}: write ${paths[language]}. ${ASK}`); }
    if (!text.startsWith(`${stableHeading(tag, language)}\n\n`) || text.includes('<!--'))
      throw Error(`${paths[language]} needs the exact release heading, a blank line and no HTML comments`);
    // The milestone holds the whole period, internal work included (#1994).
    const lists = [...text.matchAll(/\]\((https:\/\/github\.com\/[^)\s]*(?:\/milestones?\/|[?&]q=)[^)\s]*)\)/g)].map(match => decodeURIComponent(match[1]));
    if (lists.some(url => !url.endsWith(userChangesQuery(tag))))
      throw Error(`${paths[language]} must link the full list of changes to …${userChangesQuery(tag)}`);
    value[language] = text;
  }
  let approval = null;
  try { approval = JSON.parse(await read(paths.approval)); }
  catch (error) { if (error instanceof SyntaxError) throw Error(`${paths.approval} is not valid JSON`); }
  return { ...value, approval };
}

/** The state of an approval; it decides nothing about the wording itself. */
export function stableNotesStatus({ notes, tag, baseStable, changes }) {
  const { approval } = notes;
  if (!approval) return { status: 'not-approved', reason: ASK, uncovered: changes };
  const { by, at, source } = approval.approved ?? {};
  if (approval.schema !== 1 || approval.tag !== tag || ![by, source].every(filled) || !Number.isFinite(Date.parse(at))
    || !Array.isArray(approval.issues) || approval.issues.some(row => !Number.isSafeInteger(row.issue) || !coverage.has(row.status)
      || row.status !== 'included' && !filled(row.reason) || !Array.isArray(row.commits)
      || (row.later ?? []).some(item => !filled(item.reason) || !Array.isArray(item.commits))))
    throw Error(`${stableNotesPaths(tag).approval} does not name who approved what, when and where`);
  if (approval.baseStable !== baseStable)
    return { status: 'stale', reason: `Approved against ${approval.baseStable}, the previous stable is ${baseStable}. ${ASK}`, uncovered: changes };
  if (approval.ruSha256 !== digest(notes.ru) || approval.enSha256 !== digest(notes.en))
    return { status: 'stale', reason: `The text differs from the approved revision. ${ASK}`, uncovered: [] };
  validateReleaseNoticeOptions(approval, notes);
  // New commits of an already covered task can change what the notes describe.
  const seen = new Map(approval.issues.map(row => [row.issue, new Set([row, ...row.later ?? []].flatMap(item => item.commits))]));
  const uncovered = changes.filter(({ issue, commits }) => commits.some(commit => !seen.get(issue)?.has(commit)));
  if (uncovered.length) return { status: 'check-changes', uncovered,
    reason: `Changes after the approval: ${uncovered.map(row => '#' + row.issue).join(', ')}. If the notes must mention them or became untrue, update the text. ${ASK}. Otherwise record each one as reviewed with a reason` };
  return { status: 'approved', reason: null, uncovered: [] };
}

function assertApproved(state) {
  if (state.status !== 'approved') throw Error(`Stable notes are not ready (${state.status}). ${state.reason}`);
}

/** Read-only gate of prepare and publication. */
export async function requireApprovedStableNotes({ read, tag, baseStable, changes }) {
  const notes = await readStableNotes({ read, tag });
  assertApproved(stableNotesStatus({ notes, tag, baseStable, changes }));
  const { ruSha256, enSha256, approved } = notes.approval;
  return { ...notes, record: { ruSha256, enSha256, ...approved, showWhatsNew: notes.approval.showWhatsNew ?? null } };
}

/** The published history must carry the approved revision word for word. */
export function assertApprovedSections({ notes, userChangelog, tag, baseStable }) {
  for (const language of ['ru', 'en']) if (userStableSection(userChangelog[language], { tag, language, baseStable }).body !== notes[language])
    throw Error(`${USER_STABLE_PATHS[language]} differs from the approved notes of ${tag}`);
}

/** `release notes`: show the state, save an approval, or record harmless later changes. */
export async function manageStableNotes({ root, git, tag, baseStable, request = {}, write = false }) {
  const read = async path => readFileSync(join(root, path), 'utf8');
  const candidateSha = await git.git(['rev-parse', 'HEAD']);
  const { changes, withoutEntry } = await noticeableChanges({ git, candidateSha, baseSha: await stableBaseCommit(git, baseStable) });
  const notes = await readStableNotes({ read, tag }), path = stableNotesPaths(tag).approval;
  const known = new Map(changes.map(row => [row.issue, row]));
  const rows = (list, statuses) => list.map(({ issue, status, reason }) => {
    if (!known.has(issue)) throw Error(`#${issue} is not a user-visible change of this release`);
    if (!statuses.has(status) || status !== 'included' && !filled(reason)) throw Error(`#${issue} needs a status and, unless included, a reason`);
    return { issue, status, ...(reason ? { reason } : {}), commits: known.get(issue).commits };
  });
  if (!request.approved && (request.showWhatsNew !== undefined || request.whatsNewActions !== undefined))
    throw Error('Save the What’s new decision together with the owner’s approval');
  if (request.approved && request.reviewed) throw Error('Save an approval or review later changes, not both at once');
  if (request.approved) {
    const issues = rows(request.issues ?? [], new Set(['included', 'omitted']));
    notes.approval = { schema: 1, tag, baseStable, ruSha256: digest(notes.ru), enSha256: digest(notes.en),
      approved: { by: request.approved.by, at: request.approved.at, source: request.approved.source }, issues,
      ...(request.showWhatsNew === undefined ? {} : { showWhatsNew: request.showWhatsNew }),
      ...(request.whatsNewActions === undefined ? {} : { whatsNewActions: request.whatsNewActions }) };
    // Every change is either in the text or deliberately left out before the approval is stored.
    assertApproved(stableNotesStatus({ notes, tag, baseStable, changes }));
  } else if (request.reviewed) {
    const before = stableNotesStatus({ notes, tag, baseStable, changes });
    if (!['approved', 'check-changes'].includes(before.status)) assertApproved(before);
    // What the owner approved stays as it was; a review only adds to it.
    const issues = structuredClone(notes.approval.issues);
    for (const row of rows(request.reviewed.map(item => ({ ...item, status: 'no-effect' })), new Set(['no-effect']))) {
      const known = issues.find(item => item.issue === row.issue);
      if (known) (known.later ??= []).push({ reason: row.reason, commits: row.commits });
      else issues.push(row);
    }
    notes.approval = { ...notes.approval, issues };
    assertApproved(stableNotesStatus({ notes, tag, baseStable, changes }));
  }
  const saved = write && !!(request.approved || request.reviewed);
  if (saved) writeFileSync(join(root, path), JSON.stringify(notes.approval, null, 2) + '\n');
  return { tag, baseStable, ...stableNotesStatus({ notes, tag, baseStable, changes }), saved, ru: notes.ru,
    showWhatsNew: notes.approval?.showWhatsNew ?? null, whatsNewActions: notes.approval?.whatsNewActions ?? [],
    omitted: (notes.approval?.issues ?? []).filter(row => row.status !== 'included').map(({ issue, status, reason }) => ({ issue, status, reason })),
    withoutEntry };
}

/** The changelog history with the approved revision copied in. Nothing is written here. */
export function withStableSections({ root, notes, tag, baseStable }) {
  const texts = {};
  for (const language of ['ru', 'en']) {
    const path = USER_STABLE_PATHS[language], text = readFileSync(join(root, path), 'utf8').replace(/\r\n/g, '\n');
    if (text.includes(`<!-- release: ${tag} -->`)) {
      if (userStableSection(text, { tag, language, baseStable }).body !== notes[language])
        throw Error(`${path} already holds another text for ${tag}`);
      continue;
    }
    const at = text.search(/^<!-- release: v/m), section = `<!-- release: ${tag} -->\n<!-- base: ${baseStable} -->\n${notes[language]}\n\n`;
    texts[path] = at < 0 ? `${text.trimEnd()}\n\n${section}` : text.slice(0, at) + section + text.slice(at);
  }
  return texts;
}

export async function stableBaseCommit(git, baseStable) {
  if (!stableTag.test(baseStable ?? '')) throw Error('Name the previous stable tag (request.baseStable)');
  try { return await git.git(['rev-parse', '--verify', '--quiet', `${baseStable}^{commit}`]); }
  catch { throw Error(`Tag ${baseStable} is not available locally; fetch the tags first`); }
}
