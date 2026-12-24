/** Scalar part of config_migrations.py:v1, projected onto View only.
 * The server owns persisted migrations, paired revisions and write validation.
 * Keep cross-runtime selections in agreement with the shared fixtures. */
import { DECOR_TEXT_BASE } from './logic';
import { renderLengthToCm } from './physical-coordinates';
import { currentDisplayToken, currentTrailMode, isGlowFill, RETIRED_RANGES, retiredTextScale } from './retired-forms';
import type { ServerConfig } from './types';
import { isVacTrailMode } from './vacuum-input';

type Data = Record<string, any>;
const own = (value: object, key: string): boolean => Object.prototype.hasOwnProperty.call(value, key);
const record = (value: unknown): value is Data => !!value && typeof value === 'object' && !Array.isArray(value);
const bounded = (value: unknown, [min, max]: readonly [number, number]): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
type SourceFactor = (space: Data) => number | undefined;

/** Rebuild a list lazily; untouched records and unknown fields retain identity. */
function records(value: unknown, project: (row: Data) => Data): unknown {
  if (!Array.isArray(value)) return value;
  let next: unknown[] | undefined;
  for (let index = 0; index < value.length; index++) {
    const old = value[index];
    if (!record(old)) continue;
    const row = project(old);
    if (row === old) continue;
    next ??= value.slice();
    next[index] = row;
  }
  return next ?? value;
}

function marker(source: Data): Data {
  let result = source;
  const display = currentDisplayToken(source.display);
  if (!Object.is(display, source.display)) result = { ...result, display };
  const vacuum = source.vacuum;
  if (!record(vacuum) || !own(vacuum, 'trail')
      || vacuum.trail !== null && typeof vacuum.trail !== 'boolean'
      || vacuum.trail_mode != null && !isVacTrailMode(vacuum.trail_mode)) return result;
  const { trail: _trail, ...values } = vacuum;
  return { ...result, vacuum: { ...values, trail_mode: currentTrailMode(vacuum) } };
}

function room(source: Data): Data {
  const settings = source.settings;
  if (!record(settings) || !isGlowFill(settings.fill_mode)
      || settings.glow != null && typeof settings.glow !== 'boolean') return source;
  const { fill_mode: _mode, ...rest } = settings;
  return { ...source, settings: { ...rest, glow: settings.glow ?? true } };
}

function decor(source: Data, cell: number): Data {
  let result = source;
  if (own(source, 'width') && bounded(source.width, RETIRED_RANGES.width)
      && (!own(source, 'width_cm') || bounded(source.width_cm, RETIRED_RANGES.widthCm))) {
    const width = source.width_cm ?? renderLengthToCm(source.width) * cell;
    if (bounded(width, RETIRED_RANGES.widthCm)) {
      const { width: _width, ...rest } = result;
      result = { ...rest, width_cm: width };
    }
  }
  if (source.kind === 'text' && (own(source, 'scale') || own(source, 'size'))
      && (!own(source, 'scale') || bounded(source.scale, RETIRED_RANGES.textScale))
      && (!own(source, 'size') || ['s', 'm', 'l'].includes(source.size))
      && (!own(source, 'size_cm') || bounded(source.size_cm, RETIRED_RANGES.textSizeCm))) {
    const size = source.size_cm ?? renderLengthToCm(DECOR_TEXT_BASE * retiredTextScale(source)) * cell;
    if (bounded(size, RETIRED_RANGES.textSizeCm)) {
      const { size: _size, scale: _scale, ...rest } = result;
      result = { ...rest, size_cm: size };
    }
  }
  return result;
}

function space(source: Data, sourceFactor: SourceFactor): Data {
  let result = source;
  if (own(source, 'segments')) {
    const { segments: _segments, ...rest } = result;
    result = rest;
  }
  const axes = ['plan_scale_x', 'plan_scale_y'] as const;
  if (own(source, 'plan_scale') && (source.plan_scale === null || bounded(source.plan_scale, RETIRED_RANGES.planScale))
      && axes.every(key => source[key] == null || bounded(source[key], RETIRED_RANGES.planScale))) {
    const { plan_scale: uniform, ...rest } = result;
    result = { ...rest, plan_scale_x: source.plan_scale_x ?? uniform ?? 1, plan_scale_y: source.plan_scale_y ?? uniform ?? 1 };
  }
  const settings = source.settings;
  if (record(settings) && isGlowFill(settings.fill_mode)
      && (!own(settings, 'glow_enabled') || typeof settings.glow_enabled === 'boolean')) {
    result = { ...result, settings: { ...settings, fill_mode: 'none', glow_enabled: settings.glow_enabled ?? true } };
  }
  const rooms = records(source.rooms, room);
  if (rooms !== source.rooms) result = { ...result, rooms };
  if (Array.isArray(source.decor) && source.decor.length && !own(source, 'aspect')) {
    // The existing server decoder owns the older square-canvas migration.
    // Do not convert a width based on the unknown post-square physical scale.
    const cell = sourceFactor(source);
    if (cell !== undefined) {
      const physical = cell;
      const shapes = records(source.decor, shape => decor(shape, physical));
      if (shapes !== source.decor) result = { ...result, decor: shapes };
    }
  }
  return result;
}

/** Both the raw snapshot and the result are safe to reuse; this function
 * changes neither layout, graph version, revisions nor any write authority. */
export function projectViewConfigScalars<C extends ServerConfig | null>(source: C, sourceFactor: SourceFactor): C {
  if (!source || !Array.isArray(source.spaces)) return source;
  const markers = records(source.markers, marker);
  const spaces = records(source.spaces, row => space(row, sourceFactor));
  let settings = source.settings as Data | undefined;
  if (record(settings)) {
    const token = settings.weather_entity;
    // MAX_CONFIG_TEXT is 500 Unicode code points in the Python decoder.
    if (own(settings, 'weather_entity') && (token === null
        || typeof token === 'string' && (token.length <= 500 || token.length <= 1000 && [...token].length <= 500))) {
      const { weather_entity: _weather, ...rest } = settings;
      settings = rest;
    }
    if (settings.filter_seeded === true && typeof settings.show_all === 'boolean') {
      const { show_all: _showAll, ...rest } = settings;
      settings = rest;
    }
  }
  return (markers === source.markers && spaces === source.spaces && settings === source.settings ? source : {
    ...source, ...(markers !== source.markers ? { markers } : {}), spaces,
    ...(settings !== source.settings ? { settings } : {}),
  }) as C;
}
