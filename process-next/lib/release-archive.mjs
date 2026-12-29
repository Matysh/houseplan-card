import { StateConflict } from './queue.mjs';

/** Finished release cycles leave the working state file (#2050). A cycle is the
 * candidates up to and including one published stable, in creation order; its
 * archive is named after that stable. Every candidate, review record and event
 * lives in exactly one file, and `state.archived` says in which. */
const KEPT_STABLES = 2;
const closesCycle = item => item.kind === 'stable' && item.status === 'published';
const pick = (source, keys) => Object.fromEntries(keys.map(key => [key, source[key]]));

export function archivePath(statePath, version) {
  if (!/^v\d+\.\d+\.\d+$/.test(version ?? '')) throw Error('A release archive is named after a stable version');
  return [...statePath.split('/').slice(0, -1), 'release-archive', `${version}.json`].join('/');
}

/** The version whose archive holds this candidate or review record, or null. */
export const archivedIn = (state, id, kind = 'candidates') =>
  Object.entries(state.archived ?? {}).find(([, row]) => row[kind].includes(id))?.[0] ?? null;

export const unknownCandidate = (state, id) => {
  const version = archivedIn(state, id);
  return version ? `Release candidate ${id} is finished and archived with ${version}; read it with "release show"` : 'Unknown release candidate';
};

const inventory = state => ({ candidates: Object.keys(state.candidates).length,
  shipReviews: Object.keys(state.shipReviews ?? {}).length, events: Object.keys(state.events).length });

/** Reviews that the remaining candidates point to, directly or as reused results. */
function referencedReviews(state, kept) {
  const found = new Set(), open = [...Object.values(state.published), ...kept.map(id => state.candidates[id])]
    .map(item => item?.shipReview?.requestId);
  while (open.length) {
    const id = open.pop();
    if (!id || found.has(id)) continue;
    found.add(id);
    open.push(...(state.shipReviews[id]?.packet?.reused ?? []).map(row => row.requestId));
  }
  return found;
}

/** Position in the current event list where this candidate was created. Older
 * candidates did not record it: their creation event is recognized by its name.
 * null keeps the events in the working file until a later cycle has a boundary. */
function creationPosition(state, id, names, moved) {
  const recorded = state.candidates[id].createdRevision;
  if (Number.isSafeInteger(recorded)) return recorded - moved;
  const stem = id.replace(/-\d{8}.*$/, '');
  const at = names.findIndex(name => name.includes(stem));
  return at >= 0 && /create/.test(names[at]) ? at : null;
}

/** Split the state without losing or copying a record. null: nothing to move. */
export function planReleaseArchive(state) {
  if (state?.schema !== 1) throw Error('Unknown release state');
  const cycles = [];
  let current = [];
  for (const [id, item] of Object.entries(state.candidates)) {
    current.push(id);
    if (closesCycle(item)) { cycles.push({ version: item.tag, ids: current }); current = []; }
  }
  const leaving = cycles.slice(0, -KEPT_STABLES);
  if (!leaving.length) return null;
  const gone = new Set(leaving.flatMap(cycle => cycle.ids)), kept = Object.keys(state.candidates).filter(id => !gone.has(id));
  if (gone.has(state.active) || [state.published.beta, state.published.stable].some(item => gone.has(item?.id)))
    throw Error('A current release cannot be archived');
  const names = Object.keys(state.events), moved = Object.values(state.archived ?? {}).reduce((sum, row) => sum + row.events, 0);
  const next = [...leaving.slice(1).map(cycle => cycle.ids[0]), kept[0]];
  const referenced = referencedReviews({ shipReviews: {}, ...state }, kept), archived = { ...state.archived }, files = {};
  const reviews = Object.entries(state.shipReviews ?? {}).filter(([id]) => !referenced.has(id));
  let start = 0;
  leaving.forEach(({ version, ids }, index) => {
    if (archived[version]) throw Error(`Release archive ${version} already exists`);
    const position = creationPosition(state, next[index], names, moved);
    const end = position === null ? start : Math.min(Math.max(position, start), names.length);
    // A review kept earlier for a reference leaves with the first cycle that can take it.
    const requests = reviews.filter(([, record]) => ids.includes(record.packet?.candidateId)
      || index === 0 && archivedIn(state, record.packet?.candidateId)).map(([id]) => id);
    files[version] = { schema: 1, version, candidates: pick(state.candidates, ids),
      shipReviews: pick(state.shipReviews ?? {}, requests), events: pick(state.events, names.slice(start, end)) };
    archived[version] = { candidates: ids, shipReviews: requests, events: end - start };
    start = end;
  });
  const left = new Set(Object.values(files).flatMap(file => Object.keys(file.shipReviews)));
  return { files, state: { ...state, archived, candidates: pick(state.candidates, kept),
    shipReviews: pick(state.shipReviews ?? {}, Object.keys(state.shipReviews ?? {}).filter(id => !left.has(id))),
    events: pick(state.events, names.slice(start)) } };
}

/** Move finished cycles in one commit. Safe to repeat: a second call finds nothing. */
export async function archiveReleases(store, { retries = 8 } = {}) {
  let refusal;
  for (let attempt = 0; attempt < retries; attempt++) {
    const { state, version } = await store.read(), plan = planReleaseArchive(state);
    if (!plan) return { status: 'not-required', kept: inventory(state) };
    const files = Object.fromEntries(Object.entries(plan.files).map(([name, content]) => [archivePath(store.path, name), content]));
    try { await store.compareAndSwap(version, plan.state, files); }
    catch (error) { if (!(error instanceof StateConflict)) throw error; refusal = error; continue; }
    const size = value => Buffer.byteLength(JSON.stringify(value) + '\n');
    return { status: 'completed', bytes: { before: size(state), after: size(plan.state) },
      before: inventory(state), kept: inventory(plan.state),
      archived: Object.fromEntries(Object.entries(plan.files).map(([name, file]) => [name, { path: archivePath(store.path, name), ...inventory(file) }])) };
  }
  throw new StateConflict(`Release state remained busy; repeat the archiving (${refusal.message})`);
}

/** One candidate with its metrics and every review it relies on, wherever they are kept. */
export async function readReleaseRecord(store, id) {
  const { state, headSha } = await store.read(), opened = new Map();
  const open = async version => {
    if (!opened.has(version)) opened.set(version, await store.readFile(archivePath(store.path, version), headSha));
    return opened.get(version);
  };
  const find = async (key, kind) => {
    if (state[kind]?.[key]) return { value: state[kind][key], archive: null };
    const version = archivedIn(state, key, kind), value = version && (await open(version))[kind][key];
    return value ? { value, archive: version } : null;
  };
  const found = await find(id, 'candidates');
  if (!found) throw Error(unknownCandidate(state, id));
  const shipReviews = {}, requests = [found.value.shipReview?.requestId];
  while (requests.length) {
    const request = requests.pop();
    if (!request || shipReviews[request]) continue;
    const record = await find(request, 'shipReviews');
    if (!record) throw Error(`Release review ${request} is missing`);
    shipReviews[request] = record.value;
    requests.push(...(record.value.packet?.reused ?? []).map(row => row.requestId));
  }
  return { archive: found.archive, candidate: found.value, shipReviews };
}
