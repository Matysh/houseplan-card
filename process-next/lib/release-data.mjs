import { declarationProblems } from './evidence.mjs';

/** Small readers for existing release facts. Missing bookkeeping never rejects a task merge. */
const sha = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const categories = new Set(['major', 'stable-fix', 'infra', 'line-fix']);

// What reaches the user in the release ZIP: sources, the integration and the
// bundle recipe. S6 has its own, wider idea of a product change (tests, demo).
const SHIPPED = /^(?:src\/|assets\/|custom_components\/houseplan\/(?!frontend\/)|(?:rollup\.config\.mjs|tsconfig\.json|package-lock\.json|hacs\.json|scripts\/(?:bundle-manifest|css-template-minifier|source-fingerprint)\.mjs)$)/;
export const shippedFiles = files => files.filter(file => SHIPPED.test(file));

/** Did this merge change the shipped product? null when Git cannot tell. */
export async function taskChangesProduct({ git, task }) {
  if (!sha(task.expectedBase) || !sha(task.mergedSha)) return null;
  try {
    if (git.ensureCommit) for (const commit of [task.expectedBase, task.mergedSha]) await git.ensureCommit(commit);
    const files = await git.git(['diff', '--no-renames', '--name-only', '-z', task.expectedBase, task.mergedSha]);
    return shippedFiles(files.split('\0').filter(Boolean)).length > 0;
  } catch { return null; }
}

const baseStableAt = async (git, commit) => JSON.parse(await git.git(['show', `${commit}:docs/release-ledger/cycle.json`])).baseStable;

/** The stable that this task was merged for is out: dev already counts from a later one. */
export async function taskCycleIsReleased({ git, task, devSha }) {
  if (!sha(task.mergedSha) || !sha(devSha)) return false;
  try {
    const [merged, current] = [await baseStableAt(git, task.mergedSha), await baseStableAt(git, devSha)];
    return /^v\d/.test(merged ?? '') && /^v\d/.test(current ?? '') && merged !== current;
  } catch { return false; }
}

/** Issues that have any release entry in this commit; an unreadable list orders nothing. */
export async function releaseEntryIssues({ git, commit }) {
  try {
    const rows = await git.git(['ls-tree', '-r', '--name-only', commit, 'docs/release-ledger']);
    return new Set([...rows.matchAll(/\/(\d+)\.json$/gm)].map(match => Number(match[1])));
  } catch { return new Set(); }
}

/** A reminder before the merge. Never a refusal: the entry can follow later in the same cycle. */
export async function missingReleaseEntry({ git, issue, materialSha, changedFiles }) {
  if (!shippedFiles(changedFiles ?? []).length) return null;
  try {
    const path = `docs/release-ledger/${await baseStableAt(git, materialSha)}/${issue}.json`;
    return await git.git(['ls-tree', '--name-only', materialSha, path]) ? null : path;
  } catch { return null; }
}

/** What is wrong with the announced frame changes of this task (#1923), or null.
 * Having none is fine: a task that does not change the picture says nothing. */
export async function frameAnnouncementProblem({ git, issue, materialSha }) {
  try {
    const path = `docs/release-ledger/${await baseStableAt(git, materialSha)}/${issue}.json`;
    return declarationProblems(JSON.parse(await git.git(['show', `${materialSha}:${path}`]))).join('; ') || null;
  } catch { return null; }
}

/** Put on tasks whose result a user of the previous stable can notice (#1994). */
export const USER_AFFECTED = 'user-affected';

/** JSON of one commit. null only when Git confirms that the file is not there. */
async function jsonAt(git, commit, path) {
  let text;
  try { text = await git.git(['show', `${commit}:${path}`]); }
  catch (error) {
    if (await git.git(['ls-tree', '--name-only', commit, path])) throw error;
    return null;
  }
  return JSON.parse(text);
}
const planned = cycle => Number.isSafeInteger(cycle?.milestone?.number) && cycle.milestone.number > 0;

/** The milestone of the version period in which this task was merged. It needs no
 * release entry: every finished task belongs to its period. `settled` marks an
 * answer that only a new dev commit can change. */
export async function readTaskCycle({ git, materialSha, fallbackSha }) {
  if (!sha(materialSha)) return { milestone: null, reason: 'Release bookkeeping needs the actual task commit' };
  const path = 'docs/release-ledger/cycle.json';
  try {
    let cycle = await jsonAt(git, materialSha, path);
    if (!/^v\d+\.\d+\.\d+$/.test(cycle?.baseStable ?? ''))
      return { milestone: null, settled: true, reason: 'Release cycle of the merged commit has no explicit base' };
    if (!planned(cycle) && sha(fallbackSha) && fallbackSha !== materialSha) {
      // The same period may get its target later. A newer period never takes the task.
      const later = await jsonAt(git, fallbackSha, path);
      if (later?.baseStable === cycle.baseStable && planned(later)) cycle = later;
    }
    return planned(cycle) ? { milestone: cycle.milestone.number, title: cycle.milestone.title ?? null }
      : { milestone: null, settled: true, reason: `Release cycle after ${cycle.baseStable} has no planned milestone` };
  } catch (error) { return { milestone: null, reason: `Release cycle is not available: ${error.message}` }; }
}

/** What an entry says about the user, or why it does not say it yet. */
function entryImpact(entry, { issue, baseStable }) {
  if (entry.issue !== issue || entry.baseStable !== baseStable || !categories.has(entry.category))
    return { problem: 'Release classification does not describe this issue and cycle' };
  if (!['major', 'stable-fix'].includes(entry.category)) return entry.userAffected === true
    ? { problem: `${entry.category} cannot have userAffected: true; correct the category or the field` }
    : { affected: false, why: entry.category };
  // The category alone does not decide: a new Home Assistant minimum is major too.
  return typeof entry.userAffected === 'boolean' ? { affected: entry.userAffected, why: entry.category }
    : { problem: `${entry.category} needs userAffected: true or false` };
}

/** Did this task change what users of the previous stable get? `affected` is
 * undefined while nobody can tell; `settled` as in readTaskCycle. The entry is read
 * for every layer: S6 may treat a shipped change as infrastructure. */
export async function readTaskUserImpact({ git, task, fallbackSha }) {
  const issue = task.issue, reasons = [];
  if (!sha(task.mergedSha)) return { reason: 'Release bookkeeping needs the actual task commit' };
  try {
    const baseStable = (await jsonAt(git, task.mergedSha, 'docs/release-ledger/cycle.json'))?.baseStable;
    if (!/^v\d/.test(baseStable ?? '')) return { settled: true, reason: 'Release cycle of the merged commit has no explicit base' };
    const path = `docs/release-ledger/${baseStable}/${issue}.json`;
    // A later repair counts only in the cycle of the original merge.
    for (const commit of new Set([task.mergedSha, fallbackSha].filter(sha))) {
      const entry = await jsonAt(git, commit, path);
      const impact = entry ? entryImpact(entry, { issue, baseStable }) : null;
      if (typeof impact?.affected === 'boolean') return impact;
      if (impact) reasons.push(impact.problem);
    }
    if (!reasons.length) {
      if (task.releaseTag) return { affected: false, why: 'release-return' };
      const changesProduct = task.layer === 'docs' ? false : await taskChangesProduct({ git, task });
      if (changesProduct === false) return { affected: false, why: 'not-shipped' };
      if (changesProduct === null) return { reason: 'Git cannot tell whether the task changed the shipped product' };
      reasons.push(`Release entry ${path} is missing`);
    }
    return { settled: true, reason: reasons.at(-1) };
  } catch (error) { return { reason: `Release classification is not available: ${error.message}` }; }
}

/** A reminder before the merge about an entry that cannot decide the label. */
export async function userImpactProblem({ git, issue, materialSha }) {
  try {
    const baseStable = await baseStableAt(git, materialSha);
    const entry = await jsonAt(git, materialSha, `docs/release-ledger/${baseStable}/${issue}.json`);
    return entry && (entryImpact(entry, { issue, baseStable }).problem ?? null);
  } catch { return null; }
}

/** Closed tasks of a version that users can notice: the "full list" of an announcement. */
export const userChangesQuery = tag => `/issues?q=is:issue+is:closed+milestone:${tag.replace(/^v/, '')}+label:${USER_AFFECTED}`;

/** Membership is derived from the immutable candidate history, never from a live S8 query. */
export async function buildCandidateMembership({ git, candidateSha, baseSha = null, tag, tasks = [], previousMembership }) {
  if (!sha(candidateSha) || baseSha !== null && !sha(baseSha)) throw Error('Membership needs exact candidate/base commits');
  if (baseSha) await git.git(['merge-base', '--is-ancestor', baseSha, candidateSha]);
  const range = baseSha ? `${baseSha}..${candidateSha}` : candidateSha;
  const history = await git.git(['log', '--topo-order', '--format=%H%x00%B%x00%x1e', range]);
  const found = new Map(), rangeCommits = new Set();
  for (const raw of history.split('\x1e')) {
    const [commit, message = ''] = raw.trim().split('\0');
    if (!commit) continue;
    if (!sha(commit)) throw Error('Invalid Git membership record');
    rangeCommits.add(commit);
    if (/^Release:\s*\S/m.test(message) || /^Delivery-Phase:\s*spec-review\/v1\s*$/m.test(message)) continue;
    const issues = [...message.matchAll(/^Issue:\s*#([1-9]\d*)\s*$/gm)].map(match => Number(match[1]));
    if (!issues.length) continue;
    // Historical spec publishers predate the explicit phase trailer. A spec report
    // plus its index is not an implementation delivery; ordinary docs tasks still are.
    const paths = (await git.git(['diff-tree', '--root', '--no-commit-id', '--name-only', '-r', commit])).trim().split('\n').filter(Boolean);
    if (paths.length && paths.some(path => /^docs\/reviews\/SPEC-REVIEW[^/]*\.md$/i.test(path))
      && paths.every(path => /^docs\/reviews\/SPEC-REVIEW[^/]*\.md$/i.test(path) || path === 'docs/reviews/INDEX.md')) continue;
    for (const issue of issues) {
      const commits = found.get(issue) ?? new Set(); commits.add(commit); found.set(issue, commits);
    }
  }
  // Recent queue records also name real merges when an author's commit had no trailer.
  // A live label alone is never membership; both range boundaries are checked in Git.
  for (const task of tasks) {
    if (task.releaseTag || task.status !== 'S8-merged' || !sha(task.mergedSha) || !Number.isSafeInteger(task.issue) || task.issue < 1) continue;
    if (!rangeCommits.has(task.mergedSha)) continue;
    const commits = found.get(task.issue) ?? new Set(); commits.add(task.mergedSha); found.set(task.issue, commits);
  }
  // The candidate may outlive the queue's retained completed entries. Preserve its
  // already-recorded facts only while their commits remain in this exact Git range.
  for (const row of previousMembership?.issues ?? []) {
    if (!Number.isSafeInteger(row.number) || row.number < 1) continue;
    const present = (row.commits ?? []).filter(commit => rangeCommits.has(commit));
    if (!present.length) continue;
    const commits = found.get(row.number) ?? new Set(); present.forEach(commit => commits.add(commit)); found.set(row.number, commits);
  }
  return { schema: 1, tag: tag ?? null, candidate: candidateSha, base: baseSha,
    issues: [...found].sort(([a], [b]) => a - b).map(([number, commits]) => ({ number, commits: [...commits].sort() })) };
}

export function membershipIssueNumbers(membership, candidateSha) {
  if (!membership || membership.schema !== 1 || membership.candidate !== candidateSha
    || !Array.isArray(membership.issues) || membership.issues.some(row => !Number.isSafeInteger(row.number) || row.number < 1
      || !Array.isArray(row.commits) || !row.commits.length || row.commits.some(commit => !sha(commit))))
    throw Error('Release membership must name this immutable candidate and its issue commits');
  return [...new Set(membership.issues.map(row => row.number))].sort((a, b) => a - b);
}
