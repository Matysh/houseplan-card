/**
 * Two stored plans compared object by object, in centimetres (houseplan-card#1922).
 * Pure, so that test/actions-matrix.test.mjs can check the oracle itself.
 */
import { FLAT } from './actions-flat.mjs';
import { cm } from './house-journey.mjs';

const LENGTHS = new Set(['x', 'y', 'w', 'h', 'x1', 'y1', 'x2', 'y2', 'length', 'width', 'height', 'radius']);
const POINTS = new Set(['a', 'b', 'center', 'points', 'poly']);
const deepCm = (value) => (Array.isArray(value) ? value.map(deepCm) : typeof value === 'number' ? cm(value) : value);
/** Stored fields that repeat another one: the wall's own ends, the graph, the place on the wall. */
const readable = (object) => Object.fromEntries(Object.entries(object).filter(([key]) => key !== 'id' && key !== 'wall_ids').map(([key, value]) =>
  [key, key === 'host' ? value?.id : LENGTHS.has(key) && typeof value === 'number' ? cm(value) : POINTS.has(key) ? deepCm(value) : value]));

const KINDS = ['rooms', 'wall_segments', 'partitions', 'openings', 'wall_columns', 'roof_windows', 'stairs', 'decor', 'led_strips'];

/** The stored plan as `identity → object in centimetres`; `rest` is everything that is not an object. */
export function objects({ config, layout }, spaceId = FLAT) {
  const space = config.spaces.find((s) => s.id === spaceId);
  const found = {};
  const markers = config.markers.filter((m) => m.space === spaceId);
  for (const kind of KINDS) for (const item of space[kind] ?? []) found[item.id] = readable(item);
  // a node without walls is only a leftover of the drawing: nobody sees it
  const used = new Set((space.plan_graph?.edges ?? []).flatMap((e) => [e.from, e.to]));
  for (const node of space.plan_graph?.nodes ?? []) if (used.has(node.id)) found[node.id] = { at: node.p.slice(1).map(Number) };
  for (const marker of markers) {
    const { x, y, ...place } = layout[marker.id] ?? {};
    found[marker.id] = { ...readable(marker), ...(layout[marker.id] ? { ...place, x: cm(x), y: cm(y) } : {}) };
  }
  const own = new Set(markers.map((m) => m.id));
  const plain = ([key]) => !KINDS.includes(key) && key !== 'plan_graph' && key !== 'walls';
  return { found, rest: {
    space: Object.fromEntries(Object.entries(space).filter(plain)),
    config: { ...config, spaces: config.spaces.filter((s) => s.id !== spaceId), markers: config.markers.filter((m) => !own.has(m.id)) },
    layout: Object.fromEntries(Object.entries(layout).filter(([id]) => !own.has(id))),
  } };
}

export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Paths of the values that differ, with the new ones. */
function differing(before, after, path = '', out = {}) {
  const plain = (v) => v && typeof v === 'object' && !Array.isArray(v);
  if (same(before, after)) return out;
  if (!plain(before) || !plain(after)) { out[path] = after === undefined ? null : after; return out; }
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) differing(before[key], after[key], path ? `${path}.${key}` : key, out);
  return out;
}

/** What an action did: objects changed (only the changed fields), added, removed, and anything else. */
export function difference(before, after, spaceId = FLAT) {
  const [was, now] = [objects(before, spaceId), objects(after, spaceId)];
  const changed = {};
  for (const id of Object.keys(was.found)) {
    if (now.found[id] && !same(was.found[id], now.found[id])) changed[id] = differing(was.found[id], now.found[id]);
  }
  return {
    changed,
    added: Object.keys(now.found).filter((id) => !was.found[id]).map((id) => now.found[id]),
    removed: Object.keys(was.found).filter((id) => !now.found[id]).sort(),
    other: differing(was.rest, now.rest),
  };
}
