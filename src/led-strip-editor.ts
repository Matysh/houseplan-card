import { captureToast } from './toast-presentation';
import { planHostOf } from './ha-plan-host';
/**
 * The LED strip tool of the Devices editor (#780, ТЗ §4, §5) — its own lazy
 * chunk, loaded by the editor runtime only on entry into the tool, when the
 * shown space has an editable strip, or for the device dialog's
 * representation section (ТЗ §13.1). Nothing here reaches the initial View
 * graph or the editor runtime graph.
 *
 * Owns: drawing a chain (clean clicks only — pan, pinch, a second finger,
 * cancel or a synthetic click never add a point), the selection of one strip
 * with its vertex handles and its tray, the device picker, the
 * "icon ↔ LED strip" switch and the LED commands of the device history.
 * Writes go through the editor's optimistic transaction
 * (`_prepareConfigCandidate` → `beginOptimistic` → `_saveConfigNow`): a failed
 * write rolls back, a conflict follows the shared policy.
 *
 * Stored points are normalised (render units / NORM_W), like the layout.
 */
import { html, nothing, svg, type TemplateResult } from 'lit';
import { helpLabel, unitInput } from './editors/form-kit';
import { sceneHeightInput, sceneHeightText } from './editors/scene-height-input';
import { setLedNodeHeight, withLedStripPoints } from './led-node-height';
import { dialogPresence } from './dialog-presence';
import { NORM_W } from './space-geometry';
import { RENDER_UNITS_PER_CM } from './physical-coordinates';
import { roomPoly } from './logic';
import {
  geometryAllRings, physicalBodyParts, pointInPhysicalGeometry,
} from './physical-geometry';
import { wallBodiesGeometry } from './wall-thickness';
import { physicalBodiesKey } from './floor-geometry-key';
import {
  LED_MAX_POINTS, LED_MAX_STRIPS, clampToBodies, clampVertexMove, compactPoints,
  isClosedStrip, pathD, validStripPoints, type PlacementBodies, type Pt,
} from './led-strip-geometry';
import { LED_LANGUAGE_RUNTIME, ledT, type LedI18nKey } from './i18n/led';
import { markerHeightLimitCm } from './marker-height';
import { langOf } from './i18n';
import type { DevItem, LedStripModel, Marker, OpeningCfg, ServerConfig, SpaceModel } from './types';
import type { EditorSecondaryModel } from './editor-secondary';
import type { OptimisticAttempt } from './serialized-write-queue';
import { isGeometryCleanupRefusal, supersedeDeferredWrite, type DeferredConfigWrite } from './config-adoption';
import type { ConfigWriteContext } from './config-write-context';

export const LED_EDITOR_FINGERPRINT = '__HOUSEPLAN_SOURCE_FINGERPRINT__';

/** The LED command of the device history: one strip record before/after (ТЗ §4 п.9). */
export interface LedHistoryState {
  kind: 'led';
  spaceId: string;
  stripId: string;
  strip: LedStripModel | null;
}

type Opening = OpeningCfg & { rx: number; ry: number; rlen: number };

/** What the tool reads from the card (structurally; the card is passed in). */
export interface LedEditorHost {
  hass: { states: Record<string, unknown>; connection?: unknown; callWS?: unknown; user?: { id?: string } } & Record<string, unknown>;
  _config?: { language?: string } | null;
  _serverCfg: ServerConfig | null;
  _configWriteContext?: ConfigWriteContext;
  _curSpaceCfg: { walls?: unknown } | null | undefined;
  _space: string;
  _mode: string;
  _tool?: string;
  _imperial?: boolean;
  _devices: DevItem[];
  _suppressClick: boolean;
  _markerDialog: { devId?: string } | null;
  _dangerConfirm: unknown;
  renderRoot: ParentNode;
  _editorRuntime: LedEditorRuntime | null;
  _gridPitch: number;
  _wallKeyPitch: number;
  _spaceWalls: unknown[];
  _openingsR: Opening[];
  _devicePositionHistory: { push(command: { name: string; before: unknown; after: unknown }): void };
  _adoption: {
    beginOptimistic(base: ServerConfig, candidate: ServerConfig): OptimisticAttempt<ServerConfig>;
    stageLocalConfig(config: ServerConfig): void;
  };
  _saveConfigDebounced: DeferredConfigWrite;
  _regSignature: string;
  _spaceModel(): SpaceModel | undefined;
  _floorKey(spaceId: string): string;
  _screenToVb(sx: number, sy: number): number[];
  _openCuts(): number[][];
  _roomWallOpeningInputs(openings: Opening[], space: SpaceModel): Array<{ x: number; y: number; angle: number; length: number }>;
  _partitionOpeningCuts(space: SpaceModel, accept: (opening: OpeningCfg) => boolean): unknown[];
  _checkSpacePhysicalGeometry(config: ServerConfig, spaceId: string,
    capture: (geometry: { geom: unknown; components: ReadonlyArray<{ geom: unknown }> }) => void): unknown;
  _rollbackOptimistic(attempt: OptimisticAttempt<ServerConfig>): boolean;
  _maybeRebuildDevices(): void;
  _showToast(message: string, id?: string): void;
  _errText(error: unknown): string;
  requestUpdate(): void;
}

/** The editor runtime methods the tool calls. */
export interface LedEditorRuntime {
  stairs?: { select(id: string | null): void };
  properties?: { wide?: boolean; select(kind: string, id: string, binding?: string): boolean };
  _visualCommand?<T>(command: () => Promise<T>): Promise<T>;
  deviceCopy?: { open(event: MouseEvent, device: DevItem): void };
  _svgPoint(ev: MouseEvent): number[];
  _snap(p: number[]): number[];
  _prepareConfigCandidate(config: ServerConfig): ServerConfig;
  _saveConfigNow(attempt?: OptimisticAttempt<ServerConfig> | null): Promise<void>;
  _openMarkerDialog(d?: DevItem): void;
}

type Strips = { id: string; led_strips?: LedStripModel[]; settings?: Record<string, unknown> };

const CLICK_SLOP_PX = 6;
const MAGNET_PX = 12;
const HANDLE_PX = 7;
const HIT_PX = 22;

const scaleOut = (p: Pt): [number, number] => [p[0] / NORM_W, p[1] / NORM_W];
const scaleIn = (p: readonly number[]): Pt => [p[0] * NORM_W, p[1] * NORM_W];
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function spacesOf(cfg: ServerConfig | null | undefined): Strips[] {
  return (cfg?.spaces || []) as Strips[];
}

function stripsOf(cfg: ServerConfig | null | undefined, spaceId: string): LedStripModel[] {
  return spacesOf(cfg).find((space) => space.id === spaceId)?.led_strips || [];
}

/** The strip (any space) that holds this marker, active or hidden. */
function ownerOf(cfg: ServerConfig | null | undefined, markerId: string) {
  for (const space of spacesOf(cfg)) {
    const strip = space.led_strips?.find((item) => item.marker === markerId);
    if (strip) return { spaceId: space.id, strip };
  }
  return null;
}

/** Opaque bodies from polygon geometries; a point on a face is outside (touching and sliding work). */
function bodiesOf(geoms: unknown[], eps: number): PlacementBodies {
  const rings = geoms.flatMap((geom) => geometryAllRings(geom)).map((ring) => ring.map((p) => [p[0], p[1]] as Pt));
  const nearFace = (p: Pt) => rings.some((ring) => ring.some((a, i) => {
    const q = nearestOnSegment(p, a, ring[(i + 1) % ring.length]);
    return Math.hypot(p[0] - q[0], p[1] - q[1]) <= eps;
  }));
  return {
    rings,
    inside: (p) => geoms.some((geom) => pointInPhysicalGeometry([p[0], p[1]], geom)) && !nearFace(p),
  };
}

/** A stored strip passes through a body: a point inside, or a segment that enters one. */
export function stripCrossesBodies(points: readonly number[][], bodies: PlacementBodies): boolean {
  const pts = points.map(scaleIn);
  return pts.some((p) => bodies.inside(p))
    || pts.slice(1).some((p, i) => !!clampToBodies(pts[i], p, bodies)?.stopped);
}

function snap45(from: Pt, to: Pt): Pt {
  const dx = to[0] - from[0], dy = to[1] - from[1];
  const len = Math.hypot(dx, dy);
  if (!len) return to;
  const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  return [from[0] + Math.cos(angle) * len, from[1] + Math.sin(angle) * len];
}

function nearestOnSegment(p: Pt, a: Pt, b: Pt): Pt {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
  return [a[0] + t * dx, a[1] + t * dy];
}

export class LedStripEditor {
  /** The tool is armed: clean clicks add points. */
  tool = false;
  /** The unfinished chain and the space it is drawn in (r1 M3: it is written there, never elsewhere). */
  chain: { points: Pt[]; convert: string | null; space: string } | null = null;
  hover: Pt | null = null;
  stopped = false;
  nodeIndex = 0;
  private heightInvalid = false;
  sel: string | null = null;
  picker: string | null = null;
  /** A strip waiting for "New device…" (bound in that dialog's write). */
  pendingBind: { stripId: string; spaceId: string } | null = null;
  private drag: { id: string; index: number; pointerId: number; points: Pt[]; moved: boolean } | null = null;
  private down = new Map<number, { x: number; y: number }>();
  private gesture = false;
  private busy = false;
  private spaceId = '';
  private bodyCache: { key: string; bodies: PlacementBodies; guides: Pt[][] } | null = null;

  public get dragging(): boolean { return this.drag !== null; }

  constructor(private readonly host: LedEditorHost) {
    void LED_LANGUAGE_RUNTIME.ensure(this.lang).then(() => host.requestUpdate());
  }

  /** The live editor runtime (it may be remounted under the same card). */
  private get rt(): LedEditorRuntime {
    return this.host._editorRuntime!;
  }

  private get lang() {
    return langOf(this.host.hass, this.host._config?.language);
  }

  t(key: LedI18nKey, vars?: Record<string, string | number>): string {
    return ledT(this.lang, key, vars);
  }

  /** Screen px per render unit at the current zoom. */
  private get perUnit(): number {
    const a = this.host._screenToVb(0, 0), b = this.host._screenToVb(100, 0);
    const units = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return units > 0 ? 100 / units : 1;
  }

  // -------------------------------------------------------------------------
  // Placement bodies (ТЗ §6): masonry, partitions and columns with doors,
  // gates and passages cut by geometry — windows stay solid; zero walls are
  // no bodies (their axes are magnet guides only).

  private placement(): { bodies: PlacementBodies; guides: Pt[][] } {
    const host = this.host;
    const space = host._spaceModel();
    if (!space) return { bodies: { rings: [], inside: () => false }, guides: [] };
    const key = physicalBodiesKey(host._floorKey(space.id), RENDER_UNITS_PER_CM);
    if (this.bodyCache?.key === key) return this.bodyCache;
    const passes = (o: OpeningCfg) => o.type !== 'window';
    let geoms: unknown[] = [];
    try {
      const extras = physicalBodyParts(space, RENDER_UNITS_PER_CM, host._gridPitch * 0.0002,
        host._partitionOpeningCuts(space, passes) as never).all;
      const united = wallBodiesGeometry(space.rooms, host._spaceWalls as never, host._openCuts(),
        host._roomWallOpeningInputs(host._openingsR.filter(passes), space),
        host._wallKeyPitch, RENDER_UNITS_PER_CM, NORM_W, extras);
      geoms = [united.geom, ...united.components.map((c) => c.geom)];
    } catch {
      geoms = []; // fail-open for placement only: light keeps its own barriers
    }
    const guides = space.rooms.flatMap((room) => {
      const poly = roomPoly(room);
      return poly ? [poly.map((p) => [p[0], p[1]] as Pt)] : [];
    });
    this.bodyCache = { key, bodies: bodiesOf(geoms, host._gridPitch * 1e-4), guides };
    return this.bodyCache;
  }

  /** Grid snap or Shift 45°, then the face/axis magnet within MAGNET_PX on screen. */
  private snapPoint(raw: Pt, shift: boolean, from: Pt | null): Pt {
    const { bodies, guides } = this.placement();
    let p: Pt = from && shift ? snap45(from, raw) : (this.rt._snap([raw[0], raw[1]]) as unknown as Pt);
    let best = MAGNET_PX / this.perUnit;
    for (const ring of [...bodies.rings, ...guides]) {
      for (let i = 0; i < ring.length; i++) {
        const q = nearestOnSegment(raw, ring[i], ring[(i + 1) % ring.length]);
        const d = Math.hypot(raw[0] - q[0], raw[1] - q[1]);
        if (d < best) { best = d; p = q; }
      }
    }
    return p;
  }

  // -------------------------------------------------------------------------
  // Tool lifecycle

  open(convert: string | null = null): void {
    const space = this.host._spaceModel();
    if (!space) return;
    if (stripsOf(this.host._serverCfg, space.id).length >= LED_MAX_STRIPS) {
      this.host._showToast(this.t('led.limit_strips'), 'led.limit_strips');
      return;
    }
    this.tool = true;
    this.sel = null;
    this.picker = null;
    this.chain = { points: [], convert, space: space.id };
    this.hover = null;
    this.stopped = false;
    this.host.requestUpdate();
  }

  /** Leave the tool; an unfinished correct chain is finished, never lost (ТЗ §4 п.3). */
  close(): void {
    const pending = this.chain?.points.length ? this.finish() : null;
    this.tool = false;
    this.chain = null;
    this.hover = null;
    this.down.clear();
    if (!pending) this.host.requestUpdate();
  }

  /** Mode, space or editor change: drop session-only state (ТЗ §4 п.8). */
  reset(): void {
    if (this.tool) this.close();
    this.sel = null;
    this.drag = null;
    this.picker = null;
  }

  /**
   * Keys of the Devices editor, after dialogs (ТЗ §4 п.3, п.8, п.9). Returns
   * true when the key was the tool's: Ctrl+Z of a chain removes its own point
   * first, Esc finishes a chain, then leaves the tool, then drops the selection.
   */
  key(e: KeyboardEvent, undo: boolean): boolean {
    if (undo) {
      if (!this.chain?.points.length) return false;
      this.chain.points.pop();
      this.stopped = false;
      this.host.requestUpdate();
      return true;
    }
    if (e.key !== 'Escape') return false;
    if (this.picker) { this.picker = null; this.host.requestUpdate(); return true; }
    if (this.drag) { this.drag = null; this.host.requestUpdate(); return true; }
    if (this.chain?.points.length) { void this.finish(); return true; }
    if (this.tool) { this.close(); return true; }
    if (this.sel) { this.select(null); return true; }
    return false;
  }

  select(id: string | null): void {
    if (this.sel !== id) { this.nodeIndex = 0; this.heightInvalid = false; }
    this.sel = id;
    this.host.requestUpdate();
  }

  /** A clean click on the free background drops the selection (ТЗ §4 п.8). */
  backgroundClick(ev: MouseEvent): void {
    if (!this.sel || this.tool || this.host._suppressClick || (this.host._mode !== 'devices' && this.host._mode !== 'plan')) return;
    const path = (ev.composedPath?.() || []) as Element[];
    // Only the plan itself is background: not the tray, a dialog, a strip or a handle.
    if (!path.some((node) => node?.classList?.contains?.('zoomwrap'))
      || path.some((node) => node?.hasAttribute?.('data-led-select') || node?.hasAttribute?.('data-led-handle'))) return;
    this.select(null);
  }

  // -------------------------------------------------------------------------
  // Drawing input: one owner per sequence; only a clean click adds a point.

  private onDown(e: PointerEvent): void {
    this.down.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.down.size > 1) this.gesture = true;
  }

  private onMove(e: PointerEvent): void {
    const start = this.down.get(e.pointerId);
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > CLICK_SLOP_PX) this.gesture = true;
    if (!this.tool || (this.down.size && e.pointerType !== 'mouse')) return;
    this.previewAt(e);
  }

  /** A captured camera drag finishes over the stage, outside the LED input layer. */
  previewAt(e: MouseEvent): void {
    const last = this.chain?.points[this.chain.points.length - 1] || null;
    let p = this.snapPoint(this.rawPoint(e), e.shiftKey, last);
    this.stopped = false;
    if (last) {
      const hit = clampToBodies(last, p, this.placement().bodies);
      if (hit) { p = hit.point; this.stopped = hit.stopped; }
    }
    this.hover = p;
    this.host.requestUpdate();
  }

  private onUp(e: PointerEvent): void {
    const start = this.down.get(e.pointerId);
    this.down.delete(e.pointerId);
    const clean = !!start && !this.gesture && e.button === 0 && !this.host._suppressClick
      && Math.hypot(e.clientX - start.x, e.clientY - start.y) <= CLICK_SLOP_PX;
    if (!this.down.size) this.gesture = false;
    if (clean && this.tool) this.addPoint(e);
  }

  private onCancel(e: PointerEvent): void {
    this.down.delete(e.pointerId);
    this.gesture = this.down.size > 0;
  }

  private rawPoint(e: MouseEvent): Pt {
    const p = this.rt._svgPoint(e);
    return [p[0], p[1]];
  }

  private addPoint(e: PointerEvent): void {
    if (this.busy) return;
    const { bodies } = this.placement();
    const chain = this.chain || (this.chain = { points: [], convert: null, space: this.host._spaceModel()?.id ?? '' });
    const last = chain.points[chain.points.length - 1] || null;
    let p = this.snapPoint(this.rawPoint(e), e.shiftKey, last);
    if (!last) {
      if (bodies.inside(p)) { this.host._showToast(this.t('led.stopped'), 'led.stopped'); return; } // a start inside a body
    } else {
      const near = (q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1]) * this.perUnit <= HANDLE_PX * 1.5;
      // A click on the first point closes a chain of ≥ 3 distinct vertices.
      const first = chain.points[0];
      if (compactPoints(chain.points).length >= 3 && near(first)) {
        const back = clampToBodies(last, first, bodies);
        if (back && !back.stopped) {
          chain.points.push([first[0], first[1]]);
          void this.finish();
          return;
        }
      }
      // A double click on the last point finishes; a repeat click writes no zero segment.
      if (near(last)) {
        if (e.detail >= 2 && chain.points.length >= 2) void this.finish();
        return;
      }
      const hit = clampToBodies(last, p, bodies);
      if (!hit) return;
      if (hit.stopped) this.host._showToast(this.t('led.stopped'), 'led.stopped');
      p = hit.point;
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) * this.perUnit < 0.5) return;
    }
    if (chain.points.length >= LED_MAX_POINTS) {
      this.host._showToast(this.t('led.limit_points'), 'led.limit_points');
      return;
    }
    chain.points.push(p);
    this.stopped = false;
    this.host.requestUpdate();
  }

  /** Esc, a double click, a click on the first point, a tool or editor change. */
  async finish(): Promise<void> {
    const chain = this.chain;
    this.chain = null;
    this.hover = null;
    if (this.tool && chain?.convert) this.tool = false;
    // r1 M3: the chain belongs to the space it was drawn in — a space switch
    // finishes it THERE (by id), never into the space shown now.
    if (!chain?.space) { this.host.requestUpdate(); return; }
    const stored = compactPoints(chain.points).map(scaleOut);
    if (!validStripPoints(stored)) {
      // Fewer than two distinct points: nothing is written, nothing converted.
      const here = this.host._spaceModel()?.id;
      if (this.tool && here) this.chain = { points: [], convert: null, space: here };
      this.host.requestUpdate();
      return;
    }
    const id = `led_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const strip: LedStripModel = chain.convert
      ? { id, points: stored, marker: chain.convert, active: true }
      : { id, points: stored, marker: null };
    const ok = await this.write(this.t(chain.convert ? 'led.history_view' : 'led.history_draw'),
      chain.space, id, () => strip);
    if (ok) {
      this.tool = false;
      // Selection and the device picker are session state of the space shown;
      // after a switch the strip waits unbound in its own space (ТЗ §4 п.5, п.8).
      if (this.host._spaceModel()?.id === chain.space) {
        this.sel = id;
        if (!chain.convert) this.picker = id; // bind now, or "Later"
      }
    }
    this.host.requestUpdate();
  }

  // -------------------------------------------------------------------------
  // One transaction per command (ТЗ §4 п.9, §5): the strip record and, for a
  // link, the marker's explicit space — atomically, with rollback.

  private async write(
    name: string, spaceId: string, stripId: string,
    next: (current: LedStripModel | null) => LedStripModel | null, record = true,
  ): Promise<boolean> {
    const context = this.host._configWriteContext, claim = context?.claim();
    return record && this.rt._visualCommand ? this.rt._visualCommand(() => {
      if (context && !context.current(claim!, planHostOf(this.host))) return Promise.resolve(false);
      return this.writeNow(name, spaceId, stripId, next, record);
    })
      : this.writeNow(name, spaceId, stripId, next, record);
  }

  private async writeNow(
    name: string, spaceId: string, stripId: string,
    next: (current: LedStripModel | null) => LedStripModel | null, record = true,
    fieldError?: (error: unknown) => void,
  ): Promise<boolean> {
    const showToast = captureToast(this.host);
    const cfg = this.host._serverCfg;
    if (!cfg || this.busy) return false;
    let candidate = clone(cfg);
    const space = spacesOf(candidate).find((item) => item.id === spaceId);
    if (!space) return false;
    const strips = [...(space.led_strips || [])];
    const index = strips.findIndex((item) => item.id === stripId);
    const before = index >= 0 ? clone(strips[index]) : null;
    const after = next(before ? clone(before) : null);
    if (same(before, after)) return true; // a no-op is no command
    if (before?.marker && before.active !== false && (after?.marker !== before.marker || after.active === false)) {
      const height = cfg.markers?.find(marker => marker.id === before.marker && !marker.removed)?.height_cm;
      if (height != null && height > markerHeightLimitCm(false, space)) {
        showToast(this.t('led.icon_height_conflict'), 'led.icon_height_conflict');
        return false;
      }
    }
    if (after && !before && strips.length >= LED_MAX_STRIPS) {
      showToast(this.t('led.limit_strips'), 'led.limit_strips');
      return false;
    }
    if (after && index >= 0) strips[index] = after;
    else if (after) strips.push(after);
    else strips.splice(index, 1);
    space.led_strips = strips;
    const markerId = after?.marker;
    if (markerId) {
      // ТЗ §5: the link creates or reuses the live marker and writes its explicit space.
      let marker = candidate.markers?.find((item) => item.id === markerId && !item.removed);
      const dev = this.device(markerId);
      if (!marker && dev?.bindingKind) {
        const binding = dev.bindingKind === 'virtual' ? 'virtual' : `${dev.bindingKind}:${dev.bindingRef}`;
        candidate.markers = (candidate.markers || []).filter((item) => item.id !== markerId
          && (binding === 'virtual' || item.binding !== binding));
        candidate.markers.push(marker = { id: markerId, binding } as Marker);
      }
      if (marker && !marker.space) marker.space = spaceId;
    }
    candidate = this.rt._prepareConfigCandidate(candidate);
    // The command keeps the record as stored (after canonicalisation), so Undo can recognise it.
    const stored = clone(stripsOf(candidate, spaceId).find((item) => item.id === stripId) || null);
    const attempt = this.host._adoption.beginOptimistic(cfg, candidate);
    this.host._adoption.stageLocalConfig(candidate);
    const restoreDeferred = supersedeDeferredWrite(this.host._saveConfigDebounced); // #842 K4
    this.host._regSignature = '';
    this.host._maybeRebuildDevices();
    this.busy = true;
    this.host.requestUpdate();
    try {
      await this.rt._saveConfigNow(attempt);
      if (record) {
        this.host._devicePositionHistory.push({
          name,
          before: { kind: 'led', spaceId, stripId, strip: before } satisfies LedHistoryState,
          after: { kind: 'led', spaceId, stripId, strip: stored } satisfies LedHistoryState,
        });
      }
      return true;
    } catch (error) {
      restoreDeferred(this.host._rollbackOptimistic(attempt));
      this.host._regSignature = '';
      this.host._maybeRebuildDevices();
      if (fieldError) fieldError(error);
      else if (!isGeometryCleanupRefusal(error)) showToast(this.t('led.save_failed', { err: this.host._errText(error) }), 'led.save_failed');
      return false;
    } finally {
      this.busy = false;
      this.host.requestUpdate();
    }
  }

  /** Both property surfaces record the same strip-scoped command. */
  async editNodeHeight(spaceId: string, stripId: string, index: number, height: number | undefined,
    lane: 'properties' | 'standalone' = 'standalone'): Promise<'ok' | 'conflict' | 'failed'> {
    const name = this.t('led.history_shape');
    const next = (strip: LedStripModel | null) => strip ? setLedNodeHeight(strip,index,height) : null;
    if (!stripsOf(this.host._serverCfg, spaceId).some(strip => strip.id === stripId && strip.points[index]))
      return 'failed';
    if (lane === 'standalone') return await this.write(name,spaceId,stripId,next) ? 'ok' : 'failed';
    // Wide properties already owns the lane: queueing again deadlocks its draft.
    // It also presents errors on the field, so the shared writer must not toast.
    const isConflict = (error: unknown) => (error as {code?:string} | null)?.code === 'conflict';
    let conflict = false;
    try {
      if (await this.writeNow(name,spaceId,stripId,next,true,error=>{ conflict=isConflict(error); })) return 'ok';
    } catch (error) {
      conflict=isConflict(error);
    }
    return conflict ? 'conflict' : 'failed';
  }

  /**
   * Undo/Redo of an LED command: restore only this strip's record, and only
   * while the current record is still the one the command left — a newer
   * change by someone else is never rolled back (ТЗ §4 п.9).
   */
  async applyHistory(target: LedHistoryState, from: LedHistoryState): Promise<'ok' | 'stale' | 'failed'> {
    const current = stripsOf(this.host._serverCfg, target.spaceId).find((item) => item.id === target.stripId) || null;
    if (!same(current, from.strip)) return 'stale';
    const marker = target.strip?.marker;
    if (marker && ownerOf(this.host._serverCfg, marker)?.strip.id !== target.stripId
        && ownerOf(this.host._serverCfg, marker)) return 'stale';
    const ok = await this.write('', target.spaceId, target.stripId, () => clone(target.strip), false);
    if (ok && this.sel === target.stripId && target.strip?.active === false) this.sel = null;
    return ok ? 'ok' : 'failed';
  }

  // -------------------------------------------------------------------------
  // Actions of the tray, the picker and the device dialog

  private device(markerId: string | null | undefined): DevItem | undefined {
    return markerId ? this.host._devices.find((item) => item.id === markerId) : undefined;
  }

  async bind(stripId: string, markerId: string | null, spaceId = this.host._space): Promise<void> {
    const showToast = captureToast(this.host);
    const owner = markerId ? ownerOf(this.host._serverCfg, markerId) : null;
    if (owner && owner.strip.id !== stripId) { showToast(this.t('led.taken'), 'led.taken'); return; }
    const ok = await this.write(this.t('led.history_view'), spaceId, stripId,
      (strip) => (strip ? { ...strip, marker: markerId, ...(strip.active === false ? { active: true } : {}) } : null));
    if (ok) this.picker = null;
  }

  async setActive(stripId: string, active: boolean, spaceId = this.host._space): Promise<void> {
    const ok = await this.write(this.t('led.history_view'), spaceId, stripId,
      (strip) => (strip ? { ...strip, active } : null));
    if (ok && !active && this.sel === stripId) this.select(null);
  }

  async remove(stripId: string, spaceId = this.host._space): Promise<void> {
    const ok = await this.write(this.t('led.delete'), spaceId, stripId, () => null);
    if (ok && this.sel === stripId) this.select(null);
  }

  /** "New device…": the marker dialog's save binds the strip in its own write. */
  private newDevice(stripId: string): void {
    this.pendingBind = { stripId, spaceId: this.host._space };
    this.picker = null;
    this.rt._openMarkerDialog();
  }

  /**
   * ТЗ §5: a strip belongs to its space — the marker dialog may not move a
   * bound marker (even with a hidden shape) to another space; unbind first.
   */
  markerMoveBlocked(markerId: string | undefined, targetSpaceId: string): boolean {
    const owner = markerId ? ownerOf(this.host._serverCfg, markerId) : null;
    if (!owner || owner.spaceId === targetSpaceId) return false;
    this.host._showToast(this.t('led.space'), 'led.space');
    return true;
  }

  /**
   * The marker dialog's save, on its candidate — one transaction (ТЗ §5): a
   * rebinding renames the strip link, "New device…" binds its pending strip.
   */
  linkMarker(candidate: ServerConfig, oldId: string | undefined, id: string): void {
    for (const space of spacesOf(candidate)) {
      for (const strip of space.led_strips || []) if (oldId && oldId !== id && strip.marker === oldId) strip.marker = id;
    }
    this.bindPending(candidate, id);
  }

  /** A deleted marker leaves an unbound, visible strip in the same write (ТЗ §5). */
  unlinkMarkers(cfg: ServerConfig, removed: ReadonlySet<string>): void {
    for (const space of spacesOf(cfg)) {
      for (const strip of space.led_strips || []) {
        if (strip.marker && removed.has(strip.marker)) Object.assign(strip, { marker: null, active: true });
      }
    }
  }

  private bindPending(candidate: ServerConfig, id: string): void {
    const pending = this.pendingBind;
    this.pendingBind = null;
    const strip = pending && spacesOf(candidate).find((space) => space.id === pending.spaceId)
      ?.led_strips?.find((item) => item.id === pending.stripId);
    if (!pending || !strip || ownerOf(candidate, id)) return;
    strip.marker = id;
    strip.active = true;
    const marker = candidate.markers?.find((item) => item.id === id);
    if (marker && !marker.space) marker.space = pending.spaceId;
  }

  // -------------------------------------------------------------------------
  // Rendering

  selectPlanNode(id: string, node?: number): void {
    this.select(id);
    if (node != null && node !== this.nodeIndex) {
      this.nodeIndex = node;
      this.heightInvalid = false;
      this.host.requestUpdate();
    }
  }

  /** The SVG layer of the Devices editor: unbound strips, hit paths, handles, the chain. */
  layer(space: SpaceModel): TemplateResult | typeof nothing {
    if (space.id !== this.spaceId) {
      const changed = !!this.spaceId;
      this.spaceId = space.id;
      this.bodyCache = null;
      if (changed) queueMicrotask(() => this.reset());
    }
    const per = this.perUnit;
    const strips = stripsOf(this.host._serverCfg, space.id)
      .filter((strip) => strip.active !== false && validStripPoints(strip.points));
    const geometry = (strip: LedStripModel) => {
      const points = (this.drag?.id === strip.id ? this.drag.points : strip.points.map(scaleIn));
      return pathD({ points, closed: isClosedStrip(points) });
    };
    const sel = strips.find((strip) => strip.id === this.sel) || null;
    const chain = this.chain;
    const preview = chain ? [...chain.points, ...(this.hover && this.tool ? [this.hover] : [])] : [];
    const accent = 'var(--primary-color, #03a9f4)';
    return svg`<g class="led-editor" data-hp-led-editor="1">
      ${strips.filter((strip) => !this.device(strip.marker)).map((strip) => svg`<path class="led-unbound"
        data-led-unbound="${strip.id}" d="${geometry(strip)}" fill="none" stroke="#8a8a8a"
        stroke-width="${3 / per}" stroke-dasharray="${8 / per} ${6 / per}" stroke-linecap="round"
        stroke-linejoin="round" pointer-events="none"></path>`)}
      ${sel ? svg`<path class="led-selected" d="${geometry(sel)}" fill="none" stroke="${accent}"
        stroke-opacity="0.45" stroke-width="${10 / per}" stroke-linecap="round" stroke-linejoin="round"
        pointer-events="none"></path>` : nothing}
      ${this.tool ? nothing : strips.map((strip) => svg`<path class="led-select-hit" data-led-select="${strip.id}"
        data-hp=${strip.marker ? 'led-device-select' : nothing} data-id=${strip.marker || nothing}
        d="${geometry(strip)}" fill="none" stroke="transparent" stroke-width="${2 * HIT_PX / per}"
        stroke-linecap="round" stroke-linejoin="round" pointer-events="stroke" style="cursor:pointer"
        @pointerdown=${(e: PointerEvent) => {
          // The context-menu press belongs to the LED, never to scene pan.
          if (e.button === 2) e.stopPropagation();
        }} @click=${(e: MouseEvent) => {
          e.stopPropagation();
          if (!this.host._suppressClick && this.rt.properties?.select('led', strip.id, strip.marker ?? '') !== false) {
            this.select(strip.id);
          }
        }} @contextmenu=${(e: MouseEvent) => {
          const device = this.device(strip.marker);
          if (device) this.host._editorRuntime?.deviceCopy?.open(e, device);
        }}></path>`)}
      ${sel && !this.tool ? this.handles(sel, per) : nothing}
      ${preview.length ? svg`<polyline class="led-chain" points="${preview.map((p) => `${p[0]},${p[1]}`).join(' ')}"
        fill="none" stroke="${this.stopped ? '#e53935' : accent}" stroke-width="${3 / per}"
        stroke-linecap="round" stroke-linejoin="round" pointer-events="none"></polyline>
        ${chain!.points.map((p, i) => svg`<circle class="led-chain-point" cx="${p[0]}" cy="${p[1]}"
          r="${(i ? HANDLE_PX * 0.6 : HANDLE_PX) / per}" fill="white" stroke="${accent}"
          stroke-width="${2 / per}" pointer-events="none"></circle>`)}` : nothing}
    </g>`;
  }

  private handles(strip: LedStripModel, per: number): TemplateResult {
    const points = this.drag?.id === strip.id ? this.drag.points : strip.points.map(scaleIn);
    const count = isClosedStrip(points) ? points.length - 1 : points.length;
    return svg`${points.slice(0, count).map((p, index) => svg`<circle class="led-handle"
      data-led-handle="${index}" data-editor-strip=${strip.id} cx="${p[0]}" cy="${p[1]}" r="${(index === this.nodeIndex ? HANDLE_PX + 2 : HANDLE_PX) / per}"
      fill=${index === this.nodeIndex ? 'var(--primary-color, #03a9f4)' : strip.heights_cm?.[index] != null ? '#ffe4ad' : 'white'}
      @click=${(e:MouseEvent)=>e.stopPropagation()}
      stroke="var(--primary-color, #03a9f4)" stroke-width="${2 / per}" style="cursor:grab;touch-action:none"
      @pointerdown=${(e: PointerEvent) => this.handleDown(e, strip, index)}
      @pointermove=${(e: PointerEvent) => this.handleMove(e)}
      @pointerup=${(e: PointerEvent) => void this.handleUp(e)}
      @pointercancel=${() => this.handleCancel()}
      @lostpointercapture=${() => this.handleCancel()}></circle>`)}` as unknown as TemplateResult;
  }

  private handleDown(e: PointerEvent, strip: LedStripModel, index: number): void {
    if (e.button !== 0 || this.busy) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    this.nodeIndex = index;
    this.heightInvalid = false;
    this.drag = { id: strip.id, index, pointerId: e.pointerId, points: strip.points.map(scaleIn), moved: false };
  }

  private handleMove(e: PointerEvent): void {
    const drag = this.drag;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const next = clampVertexMove(drag.points, drag.index,
      this.snapPoint(this.rawPoint(e), false, null), this.placement().bodies);
    const points = [...drag.points];
    const last = points.length - 1;
    points[drag.index] = next;
    if (isClosedStrip(drag.points) && drag.index === 0) points[last] = next;
    drag.points = points;
    drag.moved = true;
    this.host.requestUpdate();
  }

  private async handleUp(e: PointerEvent): Promise<void> {
    const drag = this.drag;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    this.drag = null;
    const stored = drag.points.map(scaleOut);
    if (!drag.moved || !validStripPoints(stored)) { this.host.requestUpdate(); return; }
    await this.write(this.t('led.history_shape'), this.host._space, drag.id,
      (strip) => (strip ? withLedStripPoints(strip, stored) : null));
  }

  cancelTouchPreview(): void {
    this.down.clear();
    this.handleCancel();
    if (this.hover) {
      this.hover = null;
      this.host.requestUpdate();
    }
  }

  private handleCancel(): void {
    if (!this.drag) return;
    this.drag = null; // a cancelled gesture writes nothing and records nothing
    this.host.requestUpdate();
  }

  /** Stage chrome: the capture layer while drawing (icons do not take the input) and the picker. */
  chrome(): TemplateResult | typeof nothing {
    const dialog = this.host._markerDialog;
    // A closed "New device…" dialog drops its pending link; an icon's dialog
    // drops the strip selection (ТЗ §4 п.8), the strip's own settings keep it.
    if (!dialog) this.pendingBind = null;
    else if (this.sel && !this.pendingBind && dialog.devId !== stripsOf(this.host._serverCfg, this.host._space)
      .find((item) => item.id === this.sel)?.marker) this.sel = null;
    if (this.host._mode !== 'devices' && !(this.host._mode === 'plan' && this.host._tool === 'select')) return nothing;
    return html`${this.tool ? html`<div class="led-capture" data-hp-led-capture="1"
      style="position:absolute;inset:0;z-index:4;cursor:crosshair;touch-action:none"
      @pointerdown=${(e: PointerEvent) => this.onDown(e)}
      @pointermove=${(e: PointerEvent) => this.onMove(e)}
      @pointerup=${(e: PointerEvent) => this.onUp(e)}
      @pointercancel=${(e: PointerEvent) => this.onCancel(e)}
      @lostpointercapture=${(e: PointerEvent) => this.onCancel(e)}
      @pointerleave=${() => { this.hover = null; this.host.requestUpdate(); }}
      @click=${(e: MouseEvent) => e.stopPropagation()}
      @dblclick=${(e: MouseEvent) => e.stopPropagation()}
      @contextmenu=${(e: MouseEvent) => e.preventDefault()}></div>` : nothing}${dialogPresence(this.pickerDialog())}`;
  }

  /** Inline height editor shared by the narrow Devices and Plan selection trays. */
  compactNodeHeight(unit: string): TemplateResult | typeof nothing {
    const space = this.host._space;
    const strip = stripsOf(this.host._serverCfg, space).find(s => s.id === this.sel && s.active !== false);
    if (!strip || this.tool) return nothing;
    const i = Math.min(this.nodeIndex, strip.points.length - 1);
    const max = markerHeightLimitCm(true, this.host._curSpaceCfg as Strips);
    const common = this.device(strip.marker)?.marker?.height_cm;
    const imperial = !!this.host._imperial;
    const caption = this.t('led.node_height', {n:i+1});
    const hint = this.t('led.node_height_hint');
    return html`<div class="led-node-height">
      <label for="led-small-height">${helpLabel(caption,html`<hp-help instant .ariaLabel=${caption} .text=${hint}></hp-help>`)}</label>
      <span class="led-node-height-input" @keydown=${(e:KeyboardEvent) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}>
        ${unitInput({
          id: 'led-small-height',
          value: sceneHeightText(strip.heights_cm?.[i] ?? undefined, imperial),
          unit, min: imperial ? -600/2.54 : -600, max: imperial ? max/2.54 : max,
          step: 'any', placeholder: sceneHeightText(common != null && common <= max ? common : max, imperial),
          invalid: this.heightInvalid, onInput: () => {},
          onChange: (raw, input) => {
            const next = sceneHeightInput(raw, imperial, [-600,max]);
            this.heightInvalid = input.validity.badInput || !next.ok;
            this.host.requestUpdate();
            if (next.ok && !input.validity.badInput) void this.editNodeHeight(space, strip.id, i, next.value);
          },
        })}
      </span>
      ${this.heightInvalid ? html`<p class="hpf-error" role="alert">${this.t('led.node_height_error')}</p>` : nothing}
    </div>`;
  }

  contextTarget(id: string) {
    const strip = stripsOf(this.host._serverCfg, this.host._space).find(item => item.id === id && item.active !== false);
    if (!strip) return;
    const device = this.device(strip.marker);
    return { id, device, name: device?.name || this.t('led.unbound') };
  }
  contextDrawing() {
    return [
      { key: 'led-finish', label: this.t('led.finish'), invoke: () => void this.finish(),
        disabled: this.busy || (this.chain?.points.length ?? 0) < 2 },
      { key: 'led-cancel', label: this.t('led.cancel'), invoke: () => this.close(), disabled: this.busy },
    ];
  }
  contextActions(id: string) {
    const strip = stripsOf(this.host._serverCfg, this.host._space).find(item => item.id === id && item.active !== false);
    if (!strip) return [];
    const device = this.device(strip.marker);
    const command = (key: string, label: string, invoke: () => void) => ({
      key, label, disabled: this.busy, invoke: () => {
        if (this.busy || this.host._mode !== 'devices' || !this.contextTarget(id)) return;
        invoke();
      },
    });
    return [
      ...(device ? [command('settings', this.t('led.settings'), () => this.rt._openMarkerDialog(device))] : []),
      command('bind', this.t(device ? 'led.change' : 'led.bind'), () => { this.picker = id; this.host.requestUpdate(); }),
      ...(strip.marker ? [command('unbind', this.t('led.unbind'), () => void this.bind(id, null))] : []),
      ...(device ? [command('icon', this.t('led.show_icon'), () => void this.setActive(id, false))] : []),
      command('delete', this.t('led.delete'), () => void this.remove(id)),
    ];
  }

  /** The tray (ТЗ §4 п.7): the drawing operation, or the selected strip. */
  secondary(): EditorSecondaryModel | null {
    if (this.host._mode !== 'devices') return null;
    if (this.tool) {
      const touch = !!window.matchMedia?.('(pointer: coarse)').matches;
      const n = this.chain?.points.length || 0;
      return {
        contextId: 'led-draw',
        kind: 'operation',
        ariaLabel: this.t('led.tool'),
        visibleLabel: this.t('led.tool'),
        dismissPolicy: 'stay-open-on-canvas',
        dismiss: () => this.close(),
        content: html`<span class="hpf-hint" data-led-hint>${n
          ? this.t(touch ? 'led.points_touch' : 'led.points', { n })
          : `${this.t(touch ? 'led.start_touch' : 'led.start')}. ${this.t('led.hint')}`}</span>
          ${n ? html`<button data-hp="action" data-action="led-finish" class="btn" data-led-action="finish" @click=${() => void this.finish()}>
            <ha-icon icon="mdi:check"></ha-icon>${this.t('led.finish')}</button>` : nothing}
          ${this.chain?.convert ? html`<button data-hp="action" data-action="led-cancel" class="btn ghost" data-led-action="cancel" @click=${() => {
            this.chain = null; this.tool = false; this.host.requestUpdate();
          }}>${this.t('led.cancel')}</button>` : nothing}`,
      };
    }
    const strip = stripsOf(this.host._serverCfg, this.host._space)
      .find((item) => item.id === this.sel && item.active !== false);
    if (!strip) return null;
    const device = this.device(strip.marker);
    const label = device?.name || this.t('led.unbound');
    const button = (action: string, icon: string, text: string, run: () => void, cls = 'ghost') =>
      html`<button data-hp="action" data-action=${`led-${action}`} class="btn ${cls}" data-led-action=${action} ?disabled=${this.busy} @click=${run}>
        <ha-icon icon=${icon}></ha-icon>${text}</button>`;
    return {
      contextId: `led-${strip.id}`,
      kind: 'selection',
      ariaLabel: label,
      visibleLabel: label,
      dismiss: () => this.select(null),
      content: html`
        ${device ? button('settings', 'mdi:tune', this.t('led.settings'),
          () => this.rt._openMarkerDialog(device)) : nothing}
        ${button('bind', 'mdi:link-variant', this.t(device ? 'led.change' : 'led.bind'),
          () => { this.picker = strip.id; this.host.requestUpdate(); })}
        ${strip.marker ? button('unbind', 'mdi:link-variant-off', this.t('led.unbind'),
          () => void this.bind(strip.id, null)) : nothing}
        ${device ? button('icon', 'mdi:lightbulb-outline', this.t('led.show_icon'),
          () => void this.setActive(strip.id, false)) : nothing}
        ${button('delete', 'mdi:delete-outline', this.t('led.delete'), () => void this.remove(strip.id), 'danger')}`,
    };
  }

  /** The device picker: devices of this space, lights first; taken ones explained, or a new one. */
  private pickerDialog(): TemplateResult | typeof nothing {
    const stripId = this.picker;
    if (!stripId) return nothing;
    const current = stripsOf(this.host._serverCfg, this.host._space).find((item) => item.id === stripId);
    if (!current) return nothing;
    const isLight = (d: DevItem) => d.entities.some((eid) => eid.startsWith('light.'));
    const devices = this.host._devices
      .filter((d) => d.space === this.host._space && !d.marker?.removed)
      .sort((a, b) => Number(isLight(b)) - Number(isLight(a)) || a.name.localeCompare(b.name));
    const close = () => { this.picker = null; this.host.requestUpdate(); };
    return html`<hp-dialog form-shell settings-layout compact wide class="ui-dialog" .hass=${this.host.hass} data-kind="led-picker" .title=${this.t('led.pick_title')}
      icon="mdi:led-strip-variant" flex-content @wheel=${(e: WheelEvent) => e.stopPropagation()}
      @pointerdown=${(e: Event) => e.stopPropagation()} @pointermove=${(e: Event) => e.stopPropagation()}
      @pointerup=${(e: Event) => e.stopPropagation()} @pointercancel=${(e: Event) => e.stopPropagation()}
      @click=${(e: Event) => e.stopPropagation()} @dblclick=${(e: Event) => e.stopPropagation()}
      @hp-close=${close}>
      <div class="body led-picker"
        style="display:flex;flex-direction:column;gap:4px;min-height:0;max-height:min(60dvh,520px);overflow-y:auto;overscroll-behavior:contain">
        ${devices.length ? devices.map((d) => {
          const owner = ownerOf(this.host._serverCfg, d.id);
          const taken = !!owner && owner.strip.id !== stripId;
          return html`<button data-hp="field-option" data-field="led-device" data-value=${d.id} class="btn ghost led-pick ${current.marker === d.id ? 'on' : ''}"
            data-led-pick=${d.id} ?disabled=${taken || this.busy} title=${taken ? this.t('led.taken') : d.name}
            style="justify-content:flex-start" @click=${() => void this.bind(stripId, d.id)}>
            <ha-icon icon=${d.icon || 'mdi:lightbulb'}></ha-icon>${d.name}${taken
              ? html` <small class="hpf-hint">· ${this.t('led.taken')}</small>` : nothing}</button>`;
        }) : html`<div class="hpf-hint">${this.t('led.pick_empty')}</div>`}
      </div>
      <div class="row" slot="footer">
        <button data-hp="action" data-action="led-new-device" class="btn" data-led-action="new-device" @click=${() => this.newDevice(stripId)}>
          <ha-icon icon="mdi:plus-box-outline"></ha-icon>${this.t('led.pick_new')}</button>
        <span class="spacer"></span>
        <button data-hp="action" data-action="led-later" class="btn ghost" data-led-action="later" @click=${close}>${this.t('led.later')}</button>
      </div>
    </hp-dialog>`;
  }

  /** Close the device dialog through its own `hp-close` path (save/discard guard). */
  private async leaveDialog(): Promise<boolean> {
    const dialog = this.host.renderRoot.querySelector('#marker-dialog');
    dialog?.dispatchEvent(new CustomEvent('hp-close'));
    const tick = () => new Promise((resolve) => setTimeout(resolve, 30));
    await tick();
    while (this.host._dangerConfirm) await tick();
    await tick();
    return !this.host._markerDialog;
  }

  /** «Show as LED strip» pressed before the tool was loaded: same guard, then draw. */
  async convertFromDialog(devId: string): Promise<void> {
    if (await this.leaveDialog()) this.open(devId);
  }

  private crossings = new WeakMap<object, { n: number; spaces: string[] }>();

  /**
   * «Optimize plans» reports strips passing through walls (ТЗ §6, AC16) and
   * changes none of them: each space of the optimised result is measured
   * against its own wall bodies (doors cut; windows, partitions, columns solid).
   */
  wallsNote(config: ServerConfig): TemplateResult | typeof nothing {
    let found = this.crossings.get(config);
    if (!found) {
      found = { n: 0, spaces: [] };
      for (const space of config.spaces as Array<Strips & { title?: string }>) {
        const strips = (space.led_strips || []).filter((strip) => validStripPoints(strip.points));
        if (!strips.length) continue;
        let geoms: unknown[] = [];
        try {
          this.host._checkSpacePhysicalGeometry(config, space.id, (geometry) => {
            geoms = [geometry.geom, ...geometry.components.map((c) => c.geom)];
          });
        } catch { continue; }
        const bodies = bodiesOf(geoms, this.host._gridPitch * 1e-4);
        const n = strips.filter((strip) => stripCrossesBodies(strip.points, bodies)).length;
        if (n) { found.n += n; found.spaces.push(String(space.title || space.id)); }
      }
      this.crossings.set(config, found);
    }
    return found.n ? html`<div class="rhint" data-led-walls=${found.n}>${this.t('led.optimize_walls',
      { n: found.n, spaces: found.spaces.join(', ') })}</div>` : nothing;
  }

  /**
   * The representation section of the device dialog (ТЗ §5): "Show as LED
   * strip" (restoring a hidden shape at once, or drawing one) or "Show as
   * icon"; for a hidden shape also unbind/delete. The dialog is left through
   * its own close path first — the shared save/discard guard decides, and a
   * kept dialog cancels the action.
   */
  markerSection(devId: string): TemplateResult {
    const owner = ownerOf(this.host._serverCfg, devId);
    const active = !!owner && owner.strip.active !== false;
    const then = (action: () => unknown) => async () => { if (await this.leaveDialog()) await action(); };
    const button = (name: string, icon: string, text: string, run: () => unknown, cls = 'ghost') =>
      html`<button data-hp="action" data-action=${`led-${name}`} class="btn ${cls}" type="button" data-led-action=${name} ?disabled=${this.busy}
        @click=${then(run)}><ha-icon icon=${icon}></ha-icon>${text}</button>`;
    return html`<div class="hpf-group led-representation" data-led-representation=${active ? 'strip' : 'icon'}>
      <div class="row" style="flex-wrap:wrap;gap:4px">
        ${active
          ? button('show-icon', 'mdi:lightbulb-outline', this.t('led.show_icon'),
            () => this.setActive(owner.strip.id, false, owner.spaceId))
          : button('show-strip', 'mdi:led-strip-variant', this.t('led.show_strip'),
            () => (owner ? this.setActive(owner.strip.id, true, owner.spaceId) : this.open(devId)))}
        ${active ? html`<hp-help instant .text=${this.t('led.type_note')}
          .ariaLabel=${this.t('led.type_note')}></hp-help>` : nothing}
        ${owner && !active ? html`
          ${button('unbind', 'mdi:link-variant-off', this.t('led.unbind'),
            () => this.bind(owner.strip.id, null, owner.spaceId))}
          ${button('delete', 'mdi:delete-outline', this.t('led.delete'),
            () => this.remove(owner.strip.id, owner.spaceId), 'danger')}` : nothing}
      </div>
    </div>`;
  }
}

export function createLedStripEditor(host: LedEditorHost): LedStripEditor {
  return new LedStripEditor(host);
}
