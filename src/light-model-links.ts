/**
 * The stored link between a catalog lamp and its device (#1778): pure plan edits
 * shared by every writer. The server applies the same rules in
 * `core/light_models.py`; a client that forgot one is corrected there.
 */
import type { DevItem, Marker, ServerConfig } from './types';

export interface LightLink { marker: string; active: boolean }
interface LinkedItem { id: string; kind: string; light?: LightLink }
interface LinkedSpace {
  id?: string;
  decor?: readonly LinkedItem[] | null;
  led_strips?: readonly ({ id: string; marker: string | null; active?: boolean } | null)[] | null;
}
type LinkedConfig = { spaces?: readonly (LinkedSpace | null)[] | null; markers?: readonly { id: string }[] | null };

export const lightLinkOf = (item: { kind: string } | null | undefined): LightLink | undefined =>
  item?.kind === 'furniture' ? (item as LinkedItem).light : undefined;

function* linked(config: LinkedConfig | null | undefined): Generator<{ space: LinkedSpace; item: LinkedItem; link: LightLink }> {
  for (const space of config?.spaces ?? []) for (const item of space?.decor ?? []) {
    const link = lightLinkOf(item);
    if (link) yield { space: space!, item, link };
  }
}

/** The lamp of a device in any space, shown or hidden. */
export function lightModelOf<S = LinkedSpace, I = LinkedItem>(config: unknown, marker: string): { space: S; item: I } | null {
  for (const row of linked(config as LinkedConfig)) if (row.link.marker === marker) return { space: row.space as S, item: row.item as I };
  return null;
}

/** The limit the background editor and the server use for the height of an item. */
export const LAMP_HEIGHT_MAX_CM = 10000;

/** The lamp a device is shown as now. */
export function shownLamp(config: unknown, marker: string): (LinkedItem & { elevation_cm?: number }) | undefined {
  const found = lightModelOf<LinkedSpace, LinkedItem & { elevation_cm?: number }>(config, marker);
  return found?.item.light?.active && !found.space.led_strips?.some(strip => strip?.marker === marker && strip.active !== false) ? found.item : undefined;
}

/** Deleted devices leave ordinary items. Their height rule belongs to the item, so nothing moves. */
export function unlinkLightModels(config: unknown, removed: ReadonlySet<string>): void {
  for (const { item, link } of linked(config as LinkedConfig)) if (removed.has(link.marker)) delete item.light;
}

/** A rebound device keeps its lamp, shown or hidden. */
export function relinkLightModel(config: unknown, from: string, to: string): void {
  if (from === to) return;
  for (const { item, link } of linked(config as LinkedConfig)) if (link.marker === from) item.light = { ...link, marker: to };
}

/** Exactly one form of a device is shown; the others keep everything they store. */
export function showLightForm(space: unknown, marker: string, form: 'icon' | 'strip' | 'model'): void {
  const owner = space as LinkedSpace;
  for (const strip of owner.led_strips ?? []) if (strip?.marker === marker) strip.active = form === 'strip';
  for (const { item, link } of linked({ spaces: [owner] })) if (link.marker === marker) item.light = { marker, active: form === 'model' };
}

/** A strip takes the device over: its lamp stays stored and hidden. */
export function hideLightModel(space: unknown, marker: string): void {
  for (const { item, link } of linked({ spaces: [space as LinkedSpace] })) if (link.marker === marker && link.active) item.light = { marker, active: false };
}

/**
 * The one height field of the device dialog belongs to the appearance shown.
 * For a lamp it is the height of the item; the icon keeps its own for the way back.
 */
export function moveLampHeight(config: ServerConfig, id: string, iconHeight: number | null | undefined): void {
  const marker = config.markers.find(item => item.id === id), lamp = shownLamp(config, id);
  if (!marker || !lamp) return;
  if (marker.height_cm != null) lamp.elevation_cm = marker.height_cm; else delete lamp.elevation_cm;
  if (iconHeight != null) marker.height_cm = iconHeight; else delete marker.height_cm;
}

/** A form belongs to its space, so its device needs a stored marker with an explicit space. */
export function pinDeviceMarker(config: ServerConfig, device: DevItem | undefined, id: string, spaceId: string): void {
  let marker = config.markers?.find(item => item.id === id && !item.removed);
  if (!marker && device?.bindingKind) {
    const binding = device.bindingKind === 'virtual' ? 'virtual' : `${device.bindingKind}:${device.bindingRef}`;
    config.markers = (config.markers || []).filter(item => item.id !== id && (binding === 'virtual' || item.binding !== binding));
    config.markers.push(marker = { id, binding } as Marker);
  }
  if (marker && !marker.space) marker.space = spaceId;
}

/**
 * One undo step over every record a change of form touched. A record that existed
 * before and after keeps only its changed fields, so a later move of the lamp
 * neither blocks the step nor is lost by it.
 */
export interface LightFormHistory { kind: 'light-form'; spaceId: string; rows: Record<string, LightFormRow> }
export interface LightFormRow {
  /** Devices the record belonged to before or after the step. */
  devices: string[];
  /** The changed fields; without them `value` is the whole record. */
  fields?: string[];
  /** `null` is an absent record. A changed field that is missing here was absent. */
  value: Record<string, unknown> | null;
  /** A whole record: the one before it in its list, `null` for the first. The order of the list is the order of drawing. */
  after?: string | null;
}
type Row = Record<string, unknown> & { id: string };
const LISTS = { decor: 'decor', strip: 'led_strips', marker: 'markers' } as const;
const owners = (key: string, ...rows: (Row | undefined)[]) => [...new Set(rows.flatMap(row => {
  const id = key.startsWith('marker:') ? row?.id : (row?.light as LightLink | undefined)?.marker ?? row?.marker;
  return typeof id === 'string' ? [id] : [];
}))];
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

type ListOwner = Record<string, unknown> & { id: string };
function listOf(config: unknown, spaceId: string, key: string) {
  const root = config as Record<string, unknown> & { spaces: ListOwner[] }, at = key.indexOf(':');
  return { root, space: root.spaces.find(item => item?.id === spaceId), id: key.slice(at + 1), field: LISTS[key.slice(0, at) as keyof typeof LISTS] };
}
function rowsOf(config: unknown, spaceId: string): Record<string, Row> {
  const { spaces, markers } = config as LinkedConfig, space = spaces?.find(item => item?.id === spaceId);
  const out: Record<string, unknown> = {};
  for (const item of space?.decor ?? []) if (item.kind === 'furniture') out['decor:' + item.id] = item;
  for (const strip of space?.led_strips ?? []) if (strip) out['strip:' + strip.id] = strip;
  for (const marker of markers ?? []) out['marker:' + marker.id] = marker;
  return out as Record<string, Row>;
}

function previousId(config: unknown, spaceId: string, key: string): string | null {
  const { root, space, id, field } = listOf(config, spaceId, key), list = (field === 'markers' ? root : space!)[field] as Row[];
  return list[list.findIndex(item => item?.id === id) - 1]?.id ?? null;
}

export function lightFormChange(before: unknown, after: unknown, spaceId: string):
{ before: LightFormHistory; after: LightFormHistory } | null {
  const old = rowsOf(before, spaceId), now = rowsOf(after, spaceId);
  const keys = [...new Set([...Object.keys(old), ...Object.keys(now)])].filter(key => !same(old[key], now[key]));
  if (!keys.length) return null;
  const pick = (from: Record<string, Row>, config: unknown): LightFormHistory => ({ kind: 'light-form', spaceId, rows: Object.fromEntries(keys.map(key => {
    const a = old[key], b = now[key], row = from[key];
    const devices = owners(key, a, b);
    if (!a || !b) return [key, { devices, value: row ? structuredClone(row) : null, ...(row ? { after: previousId(config, spaceId, key) } : {}) }];
    const fields = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(field => !same(a[field], b[field]));
    return [key, { devices, fields, value: structuredClone(Object.fromEntries(fields.filter(field => row[field] !== undefined).map(field => [field, row[field]]))) }];
  })) });
  return { before: pick(old, before), after: pick(now, after) };
}

/** A newer change of the same fields, by anyone, makes the step stale. */
export function lightFormCurrent(config: unknown, state: LightFormHistory): boolean {
  const live = rowsOf(config, state.spaceId);
  return Object.entries(state.rows).every(([key, { fields, value }]) => !fields ? same(live[key], value)
    : !!live[key] && fields.every(field => same(live[key][field], value![field])));
}

/** Put the recorded values back; a deleted record returns behind its old neighbour, or to the end without one. */
export function restoreLightForm(config: unknown, state: LightFormHistory): void {
  for (const [key, { fields, value, after }] of Object.entries(state.rows)) {
    const { root, space, id, field } = listOf(config, state.spaceId, key);
    if (!space) return;
    const owner = field === 'markers' ? root : space;
    const list = [...(owner[field] as Row[] | undefined ?? [])], index = list.findIndex(item => item.id === id);
    if (!fields) {
      if (!value) { if (index >= 0) list.splice(index, 1); }
      else if (index >= 0) list[index] = structuredClone(value) as Row;
      else {
        const neighbour = after === null ? -1 : list.findIndex(item => item.id === after);
        list.splice(after !== null && neighbour < 0 ? list.length : neighbour + 1, 0, structuredClone(value) as Row);
      }
    } else if (index >= 0) {
      const row = { ...list[index] };
      for (const name of fields) if (name in value!) row[name] = structuredClone(value![name]); else delete row[name];
      list[index] = row;
    }
    owner[field] = list;
  }
}
