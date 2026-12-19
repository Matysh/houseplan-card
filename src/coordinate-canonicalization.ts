/**
 * Stable, allow-listed persisted geometry.
 *
 * Mirrored by custom_components/houseplan/coordinate_canonicalization.py.
 * Keep the precision, lattice formula and field allow-list in lockstep.
 */

import { centimetresPerCell, LEGACY_CELL_CM } from './physical-coordinates';
import { repairMarkerSpacesInPlace } from './marker-placement';
import {
  DECOR_BOX_KINDS,
  type DecorBoxKind,
} from './editors/decor/types';
import { LATTICE_NOISE_STEPS } from './canvas-constants';
import { transportOpeningOrientations } from './opening-orientation';
import { canonicalizeNumber, canonicalizeLatticeCoordinate, LATTICE_GRID_N } from './coordinate-precision';
export { COORDINATE_DECIMALS, COORDINATE_FACTOR, LATTICE_GRID_N,
  canonicalizeNumber, canonicalizeLatticeCoordinate } from './coordinate-precision';

export { DECOR_BOX_KINDS };

export { LATTICE_NOISE_STEPS };

type JsonRecord = Record<string, any>;

export interface LatticeSpaceReport {
  spaceId: string;
  space: string;
  canonicalized: number;
  far: number;
  maxShift: number;
  maxShiftCm: number;
}

export interface LatticeCanonicalizationReport {
  canonicalized: number;
  far: number;
  maxShift: number;
  maxShiftCm: number;
  spaces: LatticeSpaceReport[];
}

interface MutableLatticeReport extends LatticeCanonicalizationReport {
  bySpace: Map<string, LatticeSpaceReport>;
}

function cloneJson<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => cloneJson(item)) as T;
  if (value !== null && typeof value === 'object') {
    const out: JsonRecord = {};
    for (const [key, item] of Object.entries(value as JsonRecord)) out[key] = cloneJson(item);
    return out as T;
  }
  return value;
}

/** Three significant digits without turning a non-zero sub-millimetre shift into zero. */
export function formatLatticeShiftCm(value: number): string {
  if (!Number.isFinite(value) || value === 0) return '0';
  const absolute = Math.abs(value);
  if (absolute < 0.001) return value.toExponential(2);
  return String(Number(value.toPrecision(3)));
}

function record(value: unknown): JsonRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as JsonRecord : null;
}

function records(value: unknown): JsonRecord[] {
  return Array.isArray(value)
    ? value.filter((item): item is JsonRecord => record(item) !== null)
    : [];
}

function isDecorBoxKind(value: unknown): value is DecorBoxKind {
  return typeof value === 'string'
    && (DECOR_BOX_KINDS as readonly string[]).includes(value);
}

// A tiny positive extent is a size, not noise around zero. The report
// and the writer must both skip it, as does the Python canonicalizer.
function decorLatticeFields(item: JsonRecord): string[] {
  const fields = ['x', 'y'];
  for (const key of ['w', 'h']) {
    if (canonicalizeLatticeCoordinate(item[key]) !== 0) fields.push(key);
  }
  return fields;
}

function scalarFields(item: JsonRecord, names: readonly string[]): void {
  for (const name of names) {
    if (Object.prototype.hasOwnProperty.call(item, name)) {
      item[name] = canonicalizeNumber(item[name]);
    }
  }
}

function latticeFields(item: JsonRecord, names: readonly string[]): void {
  for (const name of names) {
    if (Object.prototype.hasOwnProperty.call(item, name)) {
      item[name] = canonicalizeLatticeCoordinate(item[name]);
    }
  }
}

function latticePoint(value: unknown): void {
  if (!Array.isArray(value)) return;
  for (let index = 0; index < Math.min(2, value.length); index++) {
    value[index] = canonicalizeLatticeCoordinate(value[index]);
  }
}

function latticePoints(value: unknown): void {
  if (!Array.isArray(value)) return;
  for (const item of value) latticePoint(item);
}

/** Visit exactly the persisted coordinate allow-list, without cloning. */
function visitLatticeCoordinates(
  config: unknown,
  layout: unknown,
  visit: (value: number, space: JsonRecord | null) => void,
): void {
  const root = record(config);
  if (root) {
    for (const space of records(root.spaces)) {
      const fieldValues = (item: JsonRecord, names: readonly string[]): void => {
        for (const name of names) {
          const value = item[name];
          if (typeof value === 'number' && Number.isFinite(value)) visit(value, space);
        }
      };
      const pointValues = (value: unknown): void => {
        if (!Array.isArray(value)) return;
        for (let index = 0; index < Math.min(2, value.length); index++) {
          const coordinate = value[index];
          if (typeof coordinate === 'number' && Number.isFinite(coordinate)) {
            visit(coordinate, space);
          }
        }
      };
      const pointsValues = (value: unknown): void => {
        if (Array.isArray(value)) for (const point of value) pointValues(point);
      };

      for (const room of records(space.rooms)) {
        fieldValues(room, ['x', 'y', 'w', 'h']);
        pointsValues(room.poly);
      }
      for (const wall of records(space.walls)) {
        pointValues(wall.a);
        pointValues(wall.b);
      }
      for (const segment of records(space.wall_segments)) {
        pointValues(segment.a);
        pointValues(segment.b);
      }
      for (const opening of records(space.openings)) fieldValues(opening, ['x', 'y']);
      for (const decor of records(space.decor)) {
        if (decor.kind === 'line') fieldValues(decor, ['x1', 'y1', 'x2', 'y2']);
        else if (isDecorBoxKind(decor.kind)) {
          fieldValues(decor, decorLatticeFields(decor));
        } else if (decor.kind === 'text') fieldValues(decor, ['x', 'y']);
      }
      // Legacy-only read boundary: v9 drafts are canonicalized before the
      // wall-model migration turns their edges into current partitions.
      for (const draft of records(space.room_drafts)) pointsValues(draft.points);
      for (const partition of records(space.partitions)) {
        pointValues(partition.a);
        pointValues(partition.b);
      }
      for (const column of records(space.wall_columns)) pointValues(column.center);
      for (const span of records(space.open_spans)) {
        pointValues(span.a);
        pointValues(span.b);
      }
    }
  }

  const layoutRoot = record(layout);
  if (!layoutRoot) return;
  const spacesById = new Map<string, JsonRecord>();
  if (root) {
    for (const space of records(root.spaces)) {
      if (space.id != null) spacesById.set(String(space.id), space);
    }
  }
  for (const value of Object.values(layoutRoot)) {
    const item = record(value);
    if (!item) continue;
    const owner = item.s != null ? spacesById.get(String(item.s)) || null : null;
    for (const name of ['x', 'y']) {
      const coordinate = item[name];
      if (typeof coordinate === 'number' && Number.isFinite(coordinate)) visit(coordinate, owner);
    }
  }
}

function emptyReport(): MutableLatticeReport {
  return {
    canonicalized: 0,
    far: 0,
    maxShift: 0,
    maxShiftCm: 0,
    spaces: [],
    bySpace: new Map(),
  };
}

/** Measure the exact work the boundary will do, without cloning or writing. */
export function latticeCanonicalizationReport(
  config: unknown,
  layout: unknown = {},
): LatticeCanonicalizationReport {
  const report = emptyReport();
  const spaces = records(record(config)?.spaces);
  let worstCellCm = spaces.length ? 0 : LEGACY_CELL_CM;
  for (const space of spaces) worstCellCm = Math.max(worstCellCm, centimetresPerCell(space));

  visitLatticeCoordinates(config, layout, (value, space) => {
    const scaled = value * LATTICE_GRID_N;
    const deviation = Math.abs(scaled - Math.round(scaled));
    const canonical = canonicalizeLatticeCoordinate(value);
    const isNoise = deviation > 0 && deviation < LATTICE_NOISE_STEPS;
    const isFar = deviation >= LATTICE_NOISE_STEPS;
    if (!isNoise && !isFar) return;

    const shift = isNoise && typeof canonical === 'number' ? Math.abs(canonical - value) : 0;
    if (isNoise) report.canonicalized++;
    else report.far++;
    report.maxShift = Math.max(report.maxShift, shift);
    report.maxShiftCm = Math.max(
      report.maxShiftCm,
      shift * LATTICE_GRID_N * (space ? centimetresPerCell(space) : worstCellCm),
    );

    if (!space?.id || !isNoise) return;
    const id = String(space.id);
    let item = report.bySpace.get(id);
    if (!item) {
      item = {
        spaceId: id,
        space: String(space.title || id),
        canonicalized: 0,
        far: 0,
        maxShift: 0,
        maxShiftCm: 0,
      };
      report.bySpace.set(id, item);
    }
    item.canonicalized++;
    item.maxShift = Math.max(item.maxShift, shift);
    item.maxShiftCm = Math.max(item.maxShiftCm, shift * LATTICE_GRID_N * centimetresPerCell(space));
  });

  // Far values are useful only next to a space that the barrier actually
  // touched. Count them in a second allocation-free pass into those rows.
  if (report.bySpace.size) {
    visitLatticeCoordinates(config, layout, (value, space) => {
      if (!space?.id) return;
      const item = report.bySpace.get(String(space.id));
      if (!item) return;
      const scaled = value * LATTICE_GRID_N;
      if (Math.abs(scaled - Math.round(scaled)) >= LATTICE_NOISE_STEPS) item.far++;
    });
  }
  report.spaces = [...report.bySpace.values()];
  const { bySpace: _bySpace, ...publicReport } = report;
  return publicReport;
}

export function canonicalizePosition<T>(position: T): T {
  const result = cloneJson(position);
  return canonicalizePositionInPlace(result);
}

export function canonicalizePositionInPlace<T>(position: T): T {
  const result = position;
  const item = record(result);
  if (item) latticeFields(item, ['x', 'y']);
  return result;
}

export function canonicalizeLayoutGeometry<T>(layout: T): T {
  const result = cloneJson(layout);
  return canonicalizeLayoutGeometryInPlace(result);
}

export function canonicalizeLayoutGeometryInPlace<T>(layout: T): T {
  const result = layout;
  const root = record(result);
  if (!root) return result;
  for (const value of Object.values(root)) {
    const item = record(value);
    if (item) latticeFields(item, ['x', 'y']);
  }
  return result;
}

export function canonicalizeConfigGeometry<T>(config: T): T {
  const result = cloneJson(config);
  return canonicalizeConfigGeometryInPlace(result);
}

/** An ordinary legacy metadata save must not look like an authored structural
 * gesture merely because the historical scalar canonicalizer snapped it. */
export function canonicalizeConfigWrite<T>(config: T): T {
  const result = canonicalizeConfigGeometry(config);
  const source = record(config), target = record(result);
  if (target) repairMarkerSpacesInPlace(target as import('./marker-placement').MarkerPlacementConfig);
  if (!source || !target || Number(source.model_version || 0) >= 11) return result;
  const copy = (from: JsonRecord, to: JsonRecord, fields: readonly string[]) => {
    for (const field of fields) {
      if (Object.prototype.hasOwnProperty.call(from,field)) to[field] = cloneJson(from[field]);
      else delete to[field];
    }
  };
  const sources = new Map(records(source.spaces).map(space => [space.id,space]));
  for (const space of records(target.spaces)) {
    const raw = sources.get(space.id); if (!raw) continue;
    copy(raw,space,['wall_segments','walls','partitions','room_drafts','open_spans']);
    for (const [collection,fields] of [
      ['rooms',['poly','wall_ids','x','y','w','h','open_to']],
      ['openings',['x','y','angle','length','host']],
    ] as const) {
      const rows = new Map(records(raw[collection]).map(row => [row.id,row]));
      for (const row of records(space[collection])) {
        const previous = rows.get(row.id); if (previous) copy(previous,row,fields);
      }
    }
  }
  return result;
}

export function canonicalizeConfigGeometryInPlace<T>(config: T): T {
  const result = config;
  const root = record(result);
  if (!root) return result;

  for (const space of records(root.spaces)) {
    scalarFields(space, [
      'plan_x', 'plan_y', 'plan_scale', 'plan_scale_x', 'plan_scale_y', 'plan_angle',
    ]);

    // Current structural carriers are correctly rounded projections of exact
    // graph points. Applying the legacy nine-decimal/lattice policy here would
    // move a point away from its canonical owner on an unrelated metadata Save.
    const exactGraph = Number(root.model_version) >= 11 && record(space.plan_graph);
    if (!exactGraph) {
      for (const room of records(space.rooms)) {
        latticeFields(room, ['x', 'y', 'w', 'h']);
        latticePoints(room.poly);
      }
      for (const wall of records(space.walls)) {
        latticePoint(wall.a);
        latticePoint(wall.b);
      }
      for (const segment of records(space.wall_segments)) {
        latticePoint(segment.a);
        latticePoint(segment.b);
      }
    }

    const openingBasis = records(space.openings).some(opening => opening.opening_features?.version === 1
      || opening.opening_features?.version === 2
      || opening.type === 'door' && (opening.swing_position === 'negative' || opening.swing_position === 'positive'))
      ? cloneJson(space) : null;
    let openingAngleChanged = false;
    for (const opening of records(space.openings)) {
      const previousAngle = opening.angle;
      if (!exactGraph) latticeFields(opening, ['x', 'y']);
      // The persisted normalized length is the physical width of a v2
      // layout. Rounding it can invalidate an exact all-manual allocation.
      if (opening.type === 'window' && opening.opening_features?.version === 2) scalarFields(opening, ['angle']);
      else scalarFields(opening, ['angle', 'length']);
      openingAngleChanged ||= previousAngle !== opening.angle;
      const host = record(opening.host);
      if (host && !exactGraph) scalarFields(host, ['t']);
    }
    if (openingBasis && openingAngleChanged) transportOpeningOrientations(openingBasis, space);

    for (const decor of records(space.decor)) {
      if (decor.kind === 'line') latticeFields(decor, ['x1', 'y1', 'x2', 'y2']);
      else if (isDecorBoxKind(decor.kind)) {
        latticeFields(decor, decorLatticeFields(decor));
        scalarFields(decor, ['angle']);
      } else if (decor.kind === 'text') {
        latticeFields(decor, ['x', 'y']);
        scalarFields(decor, ['scale', 'angle']);
      }
    }
    for (const stair of records(space.stairs)) {
      // #663 stairs inherit furniture's continuous transform contract. A wall
      // face may be an arbitrary half-thickness away from the grid, so only
      // remove insignificant JSON noise; never pull the magnet result onto a
      // lattice node.
      scalarFields(stair, ['x', 'y', 'length', 'width', 'radius', 'angle']);
    }

    // Legacy-only read boundary; current v10 documents reject this field.
    for (const draft of records(space.room_drafts)) latticePoints(draft.points);

    if (!exactGraph) for (const partition of records(space.partitions)) {
      latticePoint(partition.a);
      latticePoint(partition.b);
    }

    for (const column of records(space.wall_columns)) {
      latticePoint(column.center);
      if (column.shape === 'square') scalarFields(column, ['angle']);
    }

    for (const span of records(space.open_spans)) {
      latticePoint(span.a);
      latticePoint(span.b);
    }

    // #780: LED strips snap to physical wall faces like stairs: JSON noise
    // only, a face contact never moves onto a lattice node.
    for (const strip of records(space.led_strips)) {
      for (const point of Array.isArray(strip.points) ? strip.points : []) {
        if (Array.isArray(point)) scalarFields(point as unknown as JsonRecord, ['0', '1']);
      }
    }
  }

  for (const marker of records(root.markers)) scalarFields(marker, ['angle']);
  return result;
}
