/** The same current-model envelope for browser and CLI, not a second writer. */
import { COORDINATE_FACTOR, canonicalizeNumber, commitWallSegmentModel, WALL_SEGMENT_MODEL_VERSION, CONVERTER_LIMITS as LIMITS } from './geometry-runtime.generated.mjs';

export const CURRENT_MODEL_VERSION = WALL_SEGMENT_MODEL_VERSION;
export const MAX_OUTPUT_BYTES = 32 * 1024 * 1024;
export const MAX_CONFIG_BYTES = 16 * 1024 * 1024;
export const MIN_CURRENT_HOUSEPLAN = '1.84.0';
// v1.84.0 accepts model 11 but predates the coordinate marker. Its normalized
// geometry range predates the expanded physical frame too.
const COMPATIBLE_COORDINATE_LIMIT = 5000;
export const DOWNLOAD_TARGETS = ['compatible', 'current'];
export const DEFAULT_DOWNLOAD_TARGET = 'compatible';
const clone = (value) => JSON.parse(JSON.stringify(value));

export class OutputError extends Error {
  constructor(code, detail) { super(detail || code); this.name = 'OutputError'; this.code = code; }
}

function finiteTree(value) {
  if (typeof value === 'number' && !Number.isFinite(value)) throw new OutputError('non_finite_output');
  if (value && typeof value === 'object') for (const item of Object.values(value)) finiteTree(item);
}

function targetLimits(space, markers, layout, limit = LIMITS.CANVAS_LIMIT) {
  const check = (count, maximum) => { if (count > maximum) throw new OutputError('output_too_complex'); };
  for (const [key, maximum] of [['rooms', LIMITS.MAX_ROOMS], ['openings', LIMITS.MAX_OPENINGS],
    ['decor', LIMITS.MAX_DECOR], ['partitions', LIMITS.MAX_PARTITIONS], ['wall_segments', LIMITS.MAX_WALL_SEGMENTS],
    ['led_strips', LIMITS.MAX_LED_STRIPS]]) check(space[key]?.length || 0, maximum);
  check(markers.length, LIMITS.MAX_MARKERS); check(Object.keys(layout).length, LIMITS.MAX_LAYOUT);
  const point = p => {
    if (p.some(value => !Number.isFinite(value) || Math.abs(value) > limit))
      throw new OutputError('output_invalid_geometry');
  };
  if (space.view_box) point(space.view_box);
  for (const room of space.rooms || []) {
    check(room.poly.length, LIMITS.MAX_POLY_POINTS); room.poly.forEach(point);
  }
  for (const wall of [...(space.wall_segments || []), ...(space.partitions || [])]) { point(wall.a); point(wall.b); }
  for (const opening of space.openings || []) point([opening.x, opening.y, opening.length]);
  for (const strip of space.led_strips || []) { check(strip.points.length, LIMITS.MAX_LED_POINTS); strip.points.forEach(point); }
  if (space.plan_x !== undefined) point([space.plan_x]);
  if (space.plan_y !== undefined) point([space.plan_y]);
  for (const item of space.decor || []) {
    point([item.x, item.y]);
    if (item.w !== undefined && (!(item.w > 0) || !(item.h > 0)
        || Math.max(item.w, item.h) > limit)) throw new OutputError('output_invalid_geometry');
  }
  for (const position of Object.values(layout)) point([position.x, position.y]);
}

export function placementManifest(config, layout) {
  const markers = new Map(config.markers.map((marker) => [marker.id, marker]));
  return Object.entries(layout).map(([key, position]) => {
    const marker = markers.get(key);
    if (!marker) throw new OutputError('invalid_layout_owner', key);
    return {
      layout_id: key, space_id: position.s ?? null, owner: 'marker', owner_id: key,
      binding: marker.binding ?? null, label: marker.name ?? null, icon: marker.icon ?? null,
    };
  });
}

/** Our readers never produce internal HP files or invent their availability. */
export function contentManifest(config) {
  return config.spaces.filter((space) => typeof space.plan_url === 'string' && space.plan_url)
    .map((space) => ({
      kind: 'plan', owner: 'space', owner_id: space.id, field: 'plan_url',
      url: space.plan_url, storage: 'external', exists_at_export: null,
    }));
}

function hostCandidate(opening, carrier, kind) {
  if (!(carrier.cm > 0)) return null;
  const [ax, ay] = carrier.a, [bx, by] = carrier.b;
  const dx = bx - ax, dy = by - ay, length = Math.hypot(dx, dy);
  if (!(length > 0) || !(opening.length > 0)) return null;
  const t = ((opening.x - ax) * dx + (opening.y - ay) * dy) / (length * length);
  const x = ax + t * dx, y = ay + t * dy;
  const distance = Math.hypot(opening.x - x, opening.y - y);
  const direction = opening.angle * Math.PI / 180;
  const sine = Math.abs((Math.cos(direction) * dy - Math.sin(direction) * dx) / length);
  const half = opening.length / (2 * length);
  if (distance > 1e-7 || sine > Math.sin(8 * Math.PI / 180) + 1e-9
      || t < half - 1e-8 || t > 1 - half + 1e-8) return null;
  const sameDirection = Math.cos(direction) * dx + Math.sin(direction) * dy >= 0;
  let angle = Math.atan2(dy, dx) * 180 / Math.PI + (sameDirection ? 0 : 180);
  angle = ((angle + 180) % 360 + 360) % 360 - 180;
  // The backend rejects even a sub-nanounit overshoot of the exact host.
  // Near-full-width openings must round inwards at the persistence boundary.
  const maximum = Math.floor(length * (1 - 4 * Number.EPSILON) * COORDINATE_FACTOR) / COORDINATE_FACTOR;
  const storedLength = Math.min(canonicalizeNumber(opening.length), maximum);
  if (storedLength < 0.001) return null;
  const storedHalf = storedLength / (2 * length);
  const storedT = Math.max(storedHalf, Math.min(1 - storedHalf, t));
  return { kind, id: carrier.id, t: storedT, length: storedLength,
    x: ax + storedT * dx, y: ay + storedT * dy, angle, distance };
}

function currentCoordinateSpace(space) {
  // The number survives for old readers; current geometry never derives
  // anything from it.
  return { ...space, coordinate_version: 1, cell_cm: 1 };
}

export function modernDocument(space, options = {}) {
  finiteTree({ space, markers: options.markers, layout: options.layout });
  if (options.planOnly && (options.markers?.length || Object.keys(options.layout || {}).length || space.plan_url))
    throw new OutputError('invalid_plan_only');
  const raw = currentCoordinateSpace(clone(space));
  const isCurrent = !!raw.plan_graph;
  const openings = isCurrent ? [] : raw.openings || [];
  if (!isCurrent) delete raw.openings;
  targetLimits(raw, options.markers || [], options.layout || {});
  let config = commitWallSegmentModel({ ...(isCurrent ? { model_version: CURRENT_MODEL_VERSION } : {}),
    spaces: [raw], markers: clone(options.markers || []) }).config;
  const current = config.spaces[0];
  const notes = [];
  const carriers = [
    ...(current.wall_segments || []).map((item) => [item, 'wall']),
    ...(current.partitions || []).map((item) => [item, 'partition']),
  ];
  if (!isCurrent) current.openings = [];
  for (const opening of openings) {
    if (!(opening.length >= 0.001 && opening.length <= LIMITS.CANVAS_LIMIT)) {
      notes.push({ code: 'opening_size_unsupported', id: opening.id }); continue;
    }
    let candidates = carriers.map(([item, kind]) => hostCandidate(opening, item, kind)).filter(Boolean);
    if (opening.host) candidates = candidates.filter((candidate) =>
      candidate.id === opening.host.id && candidate.kind === opening.host.kind);
    candidates.sort((a, b) => a.distance - b.distance);
    const host = candidates[0];
    if (!host || (candidates[1] && Math.abs(candidates[1].distance - host.distance) <= 1e-9)) {
      notes.push({ code: host ? 'opening_ambiguous' : 'opening_unhosted', id: opening.id });
      continue;
    }
    current.openings.push({ ...opening,
      x: host.x, y: host.y, angle: canonicalizeNumber(host.angle), length: host.length,
      host: { kind: host.kind, id: host.id, t: host.t } });
  }
  if (!current.openings?.length) delete current.openings;
  config = commitWallSegmentModel(config).config;
  delete config.model_version;
  const layout = clone(options.layout || {});
  targetLimits(config.spaces[0], config.markers, layout);
  const document = {
    format: 'houseplan-export', export_version: 2, kind: 'space',
    created_at: options.now || new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
    card_version: options.toolVersion || 'plan-convert 0.2',
    integration_version: options.toolVersion || 'plan-convert 0.2',
    model_version: CURRENT_MODEL_VERSION, payload: { config, layout },
    placement_manifest: placementManifest(config, layout), content_manifest: contentManifest(config),
    ...(options.planOnly ? { transfer: { plan_only: true } } : {}),
  };
  checkSize(document);
  return { document, notes };
}

function checkSize(document) {
  const encoder = new TextEncoder();
  if (encoder.encode(JSON.stringify(document.payload.config)).length > MAX_CONFIG_BYTES
      || encoder.encode(JSON.stringify(document)).length > MAX_OUTPUT_BYTES)
    throw new OutputError('output_too_large');
}

/** Project only wire metadata. The 1.84.0 plan-only allow-list does not
 * recognize coordinate_version; its cell=1 already means 240 cm per unit. */
export function documentForDownload(document, target = DEFAULT_DOWNLOAD_TARGET) {
  if (target === 'current') return document;
  if (target !== 'compatible') throw new OutputError('output_target_invalid');
  const { config, layout } = document.payload;
  const [space] = config.spaces;
  try { targetLimits(space, config.markers, layout, COMPATIBLE_COORDINATE_LIMIT); }
  catch { throw new OutputError('output_compatible_bounds'); }
  const { coordinate_version: version, ...geometry } = space;
  if (version !== 1) throw new OutputError('output_target_invalid');
  const result = { ...document, payload: { config: { ...config, spaces: [geometry] }, layout } };
  checkSize(result);
  return result;
}
