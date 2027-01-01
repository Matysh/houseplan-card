import { renderLengthFromCm } from './physical-coordinates';
import { COORDINATE_FACTOR } from './coordinate-precision';
/**
 * LED strips on the plan (#780): the lazy View chunk.
 *
 * Loaded only when a shown space has an active strip (`led-strip-gate.ts`).
 * It owns the stripe (two strokes of one derived path), the linear light field
 * and the hit path; the card keeps the device model, the actions and the
 * light state, and passes them in. Nothing here writes configuration.
 *
 * The linear field paints one continuous path through a union of bounded
 * visibility regions. Cache boundaries therefore never become visible seams,
 * while the same wall/door scene still clips the light.
 */
import { markerHeightGeometry, LED_DEPTH_RATIO } from './marker-height';
import { nothing, svg, type TemplateResult } from 'lit';
import { readIsoPerspectiveSvg } from './svg-perspective-coordinates';
import { turnVector, inversePlanRotation, type PlanRotation } from './view-frame';
import { repeat } from 'lit/directives/repeat.js';
import {
  resolveGlowCandidates,
  type GlowCandidate, type LightBarrierScene, type LightRoomPolygon,
} from './glow-scene';
import { resolvedLightSources } from './devices';
import { ENTRY_BUILD_FINGERPRINT } from './editor-runtime-loader';
import { NORM_W, iconUnit } from './space-geometry';
import { roomGlowOf, roomPoly } from './logic';
import { ISO_ICON_SCALE, isoTileShadow } from './iso-tiles';
import { isoCameraFor, sceneWallSectionHeight, isoFloorMatrix, type IsoCamera } from './iso-projection';
import { CANONICAL_VIEW_BASIS } from './view-coordinate-basis';
import { deviceThemeClass } from './device-face';
import type { VirtualLightSnapshot } from './virtual-light-state';
import { geometryAllRings, pointInPhysicalBody, pointInPhysicalGeometry } from './physical-geometry';
import {
  LED_DEFAULT_RADIUS_CM, LED_EPSILON_CM, LED_THICKNESS_D,
  distanceToScreenStrip, pathD, stripAnchor, stripAxis, stripHitOwner,
  stripHitRadiusPx, validStripPoints, visibleStripPath,
  type BodyFace, type FaceContext, type Pt,
} from './led-strip-geometry';
import type { DevItem, LedStripModel, RoomCfg, SpaceModel } from './types';

export const LED_RUNTIME_FINGERPRINT = '__HOUSEPLAN_SOURCE_FINGERPRINT__';

type LedField = typeof import('./led-strip-field');
let field: LedField | null = null;
let fieldLoading: Promise<unknown> | null = null;
let fieldFailed: string | undefined;

/**
 * The field chunk (ТЗ §13.1): loaded only when a strip is on in a Glow room
 * with a light scene. Same contract as the gate: one load, fingerprint
 * handshake, a hashed-URL retry on the next entry, never in a loop.
 */
export function ledField(entry: string, ready: () => void): LedField | null {
  if (!field && !fieldLoading && fieldFailed !== entry && fieldFailed !== '') {
    fieldLoading = (fieldFailed === undefined
      ? import('./led-strip-field')
      : import(/* @vite-ignore */ new URL(`__HOUSEPLAN_LED_FIELD_RETRY_ASSET__?${Date.now()}`, import.meta.url).href) as Promise<LedField>
    ).then((module) => {
      if (module.LED_FIELD_FINGERPRINT === ENTRY_BUILD_FINGERPRINT) field = module;
      else fieldFailed = '';
    }, () => { fieldFailed = entry; }).finally(() => { fieldLoading = null; });
  }
  if (!field) void fieldLoading?.then(() => field && ready());
  return field;
}

const fieldWanted = (views: readonly LedStripView[]): boolean =>
  views.some((view) => view.glow && view.state === 'on');

const pts = (points: readonly number[][]): Pt[] => points.map((p) => [p[0], p[1]] as Pt);

const OUTLINE = '#383838';
const CORE_IDLE = '#FFFFFF';
export type LedVisualState = 'on' | 'off';

/** One strip as the card resolved it for this frame. */
export interface LedStripView {
  strip: LedStripModel;
  device: DevItem;
  state: LedVisualState;
  /** Glow effectively on in the strip's room (space `glow_enabled`, room `glow`). */
  glow: boolean;
  /** Resolved light colour and per-stop alpha when on; null otherwise. */
  appearance: GlowCandidate['appearance'];
  /** Field radius, plan units: the marker's own radius or 30 cm. */
  radius: number;
}

/** A saved path without a marker participates only in paint, never in light or picking. */
type LedStripe = LedStripView | {
  strip: LedStripModel;
  device: null;
  state: 'off';
  appearance: null;
};

/** Faces and the inside test of the opaque bodies, from the shared light scene. */
export function faceContext(scene: LightBarrierScene | null, epsilon: number): FaceContext | null {
  if (!scene) return null;
  const masonry: number[][][][] = Array.isArray(scene.masonryGeometry) ? scene.masonryGeometry as number[][][][] : [];
  const rings = [...geometryAllRings(scene.masonryGeometry), ...scene.opaqueBodies];
  const faces: BodyFace[] = [];
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      if (a && b) faces.push({ a: [a[0], a[1]], b: [b[0], b[1]] });
    }
  }
  // A uniform grid over the faces and boxes of the bodies (ТЗ §13.2): a strip
  // or an emitter only ever looks at what is near it, never at the whole space.
  const CELL = 25;
  const grid = new Map<string, number[]>();
  faces.forEach((face, index) => {
    const x0 = Math.floor(Math.min(face.a[0], face.b[0]) / CELL), x1 = Math.floor(Math.max(face.a[0], face.b[0]) / CELL);
    const y0 = Math.floor(Math.min(face.a[1], face.b[1]) / CELL), y1 = Math.floor(Math.max(face.a[1], face.b[1]) / CELL);
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        const key = `${x},${y}`;
        const list = grid.get(key);
        if (list) list.push(index); else grid.set(key, [index]);
      }
    }
  });
  const boxOf = (ring: readonly number[][]) => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of ring) { minX = Math.min(minX, p[0]); minY = Math.min(minY, p[1]); maxX = Math.max(maxX, p[0]); maxY = Math.max(maxY, p[1]); }
    return [minX, minY, maxX, maxY];
  };
  const inBox = (p: Pt, box: number[]) => p[0] >= box[0] && p[0] <= box[2] && p[1] >= box[1] && p[1] <= box[3];
  const polygons = masonry.filter((poly) => poly?.[0]?.length).map((poly) => ({ box: boxOf(poly[0]), poly }));
  const bodies = scene.opaqueBodies.map((body) => ({ box: boxOf(body), body }));
  return {
    faces,
    inside: (point) => polygons.some(({ box, poly }) => inBox(point, box) && pointInPhysicalGeometry([point[0], point[1]], [poly]))
      || bodies.some(({ box, body }) => inBox(point, box) && pointInPhysicalBody([point[0], point[1]], body)),
    epsilon,
    near: (box) => {
      const seen = new Set<number>();
      for (let x = Math.floor(box[0] / CELL); x <= Math.floor(box[2] / CELL); x++) {
        for (let y = Math.floor(box[1] / CELL); y <= Math.floor(box[3] / CELL); y++) {
          for (const index of grid.get(`${x},${y}`) || []) seen.add(index);
        }
      }
      return [...seen].map((index) => faces[index]);
    },
  };
}

/**
 * #850: one face context per scene and epsilon. A frame rebuilt for a light
 * state keeps the scene, so its faces — and the tube cache keyed by them —
 * stay the same objects.
 */
const sceneFaces = new WeakMap<LightBarrierScene, FaceContext | null>();
function facesOf(scene: LightBarrierScene | null, epsilon: number): FaceContext | null {
  if (!scene) return null;
  let faces = sceneFaces.get(scene);
  if (faces?.epsilon !== epsilon) sceneFaces.set(scene, faces = faceContext(scene, epsilon));
  return faces ?? null;
}

/** #850: exact work counters for the performance witness (frames built, tubes derived). */
export const ledWork = { frames: 0, tubes: 0 };

/**
 * The state of one strip from the card's own light resolution (ТЗ §3, §5):
 * an unavailable source is a grey dashed stripe without a field — never an
 * unbinding; on uses the source colour for the core, with a field when Glow
 * is enabled; off is a white core.
 */
export function ledStripView(input: {
  strip: LedStripModel;
  device: DevItem;
  candidate: GlowCandidate | null;
  hass: { states: Record<string, { state?: unknown } | undefined> } | null | undefined;
  glow: boolean;
  defaultRadius: number;
}): LedStripView {
  const eid = input.candidate?.sourceEid || input.device.primary || '';
  const raw = eid ? input.hass?.states?.[eid]?.state : undefined;
  const missingLightSample = raw === 'unavailable' || raw === 'unknown'
    || (!!eid && !!input.hass && !input.hass.states?.[eid] && !input.device.virtual);
  const own = Number(input.device.marker?.glow_radius_cm);
  const radius = Number.isFinite(own) && own > 0
    ? renderLengthFromCm(own)
    : input.defaultRadius;
  const appearance = missingLightSample ? null : input.candidate?.appearance ?? null;
  return {
    strip: input.strip,
    device: input.device,
    state: appearance ? 'on' : 'off',
    glow: input.glow,
    appearance,
    radius,
  };
}

// ---------------------------------------------------------------------------
// Stripe and hit path

export interface LedHandlers {
  click: (e: MouseEvent, d: DevItem) => void;
  keydown: (e: KeyboardEvent, d: DevItem) => void;
  contextmenu: (e: MouseEvent, d: DevItem) => void;
  pointerdown: (e: PointerEvent, d: DevItem) => void;
  pointermove: (e: PointerEvent, d: DevItem) => void;
  pointerup: (e: PointerEvent, d: DevItem) => void;
  pointercancel: (e: PointerEvent, d: DevItem) => void;
  pointerover: (e: PointerEvent, d: DevItem) => void;
  pointerleave: () => void;
  focus: (e: FocusEvent, d: DevItem) => void;
  blur: (d: DevItem) => void;
  label: (d: DevItem) => string;
}

/** 2.5D View (ТЗ §7): the stripe raised like a tile, its edge and floor shadow. */
export interface LedIsoStyle {
  rotation?: PlanRotation;
  plane?: readonly number[];
  perspective?: boolean;
  /** Screen-space lift to the common wall/device top plane. */
  lift: number;
  liftOf?: (view: LedStripe) => number;
  /** Shallow vertical edge, matching the room-name extrusion. */
  depth: number;
  edge: string;
  shadow: { dx: number; dy: number; sigma: number; opacity: number };
}

export interface LedStripeInput {
  views: readonly LedStripe[];
  paint?: 'all' | 'body' | 'shadow';
  iso?: LedIsoStyle | null;
  /** Base device diameter D in plan units (icon_size of this card × iconUnit). */
  d: number;
  faces: FaceContext | null;
  /** CSS px per plan unit of the current camera. */
  perUnit: number;
  handlers?: LedHandlers | null;
}

function stripeThickness(d: number): number {
  return LED_THICKNESS_D * d;
}

interface StripePath {
  t: number;
  path: ReturnType<typeof visibleStripPath>;
  d: string;
}

// The derived strip objects belong to the current frame, never a global id.
// Weak keys cannot retain old cards/spaces; the frame lifecycle also evicts
// its entries explicitly. Face contexts are immutable scene derivations.
const stripePaths = new WeakMap<LedStripModel, {
  faces: FaceContext | null;
  epsilon: number | undefined;
  points: Pt[];
  value: StripePath;
}>();

// Points and exact wall carriers can be rounded independently. A legacy
// cell size was at most 1000; each axis can also round once after conversion.
// In the painted tube only, don't create an unshifted connector for that
// microscopic endpoint discrepancy. Do not feed this into light emitters.
const TUBE_ENDPOINT_QUANTIZATION = Math.SQRT2 * NORM_W * 1001 / COORDINATE_FACTOR;

/** Camera changes affect hit width, not the physical stripe or its SVG path. */
export function ledStripePath(strip: LedStripModel, faces: FaceContext | null, diameter: number): StripePath {
  return stripePathForWidth(strip, faces, stripeThickness(diameter));
}

function stripePathForWidth(strip: LedStripModel, faces: FaceContext | null, t: number): StripePath {
  const hit = stripePaths.get(strip);
  if (hit && hit.faces === faces && hit.epsilon === faces?.epsilon && hit.value.t === t
    && hit.points.length === strip.points.length
    && hit.points.every((point, i) => point[0] === strip.points[i][0] && point[1] === strip.points[i][1])) {
    return hit.value;
  }
  // An exact snapshot also catches an in-place point edit; identity alone
  // would leave the tube and hit path stale until the next frame replacement.
  const points = pts(strip.points);
  const path = visibleStripPath(points, faces, t / 2, TUBE_ENDPOINT_QUANTIZATION);
  const value = { t, path, d: pathD(path) };
  ledWork.tubes++;
  stripePaths.set(strip, { faces, epsilon: faces?.epsilon, points, value });
  return value;
}

function ledHeight(host: LedProjectionHost, device: DevItem | null, diameter: number, override?:number|null) {
  const basis = CANONICAL_VIEW_BASIS;
  return markerHeightGeometry(override ?? device?.marker?.height_cm, basis.sceneUnitsPerCm,
    sceneWallSectionHeight(basis, host._curSpaceCfg), diameter, true);
}

const tubeDiameter = renderLengthFromCm(2);

// Match the light source to the tube axis, including points below the floor.
function nodeAxis(host: LedProjectionHost, device: DevItem | null, diameter: number, cm?: number | null) {
  if (cm != null && Number.isFinite(cm) && cm < 0) return renderLengthFromCm(cm) + tubeDiameter / 2;
  const placement = ledHeight(host, device, diameter, cm);
  return placement.level === 'auto' ? placement.top - tubeDiameter / 2
    : placement.top - placement.thickness + tubeDiameter / 2;
}

const axes = new WeakMap<LedStripModel, {
  faces: FaceContext | null; levels: number[]; axis: ReturnType<typeof stripAxis>;
}>();

function ledAxis(host: LedProjectionHost, view: LedStripe, frame: LedFrame) {
  const levels = view.strip.points.map((_,i) => nodeAxis(host,view.device,frame.d,view.strip.heights_cm?.[i]));
  const previous = axes.get(view.strip);
  if (previous?.faces === frame.faces && levels.every((height,i)=>height===previous.levels[i]))
    return previous.axis;
  const axis = stripAxis(pts(view.strip.points),levels,frame.faces,tubeDiameter/2,TUBE_ENDPOINT_QUANTIZATION);
  axes.set(view.strip,{faces:frame.faces,levels,axis});
  return axis;
}

export function plan3dLedRibbons(host: LedProjectionHost, space: SpaceModel, spaceGlow: boolean) {
  const frame = ledFrameFor(host, space, spaceGlow);
  return frame.stripes.flatMap(view => {
    const axis = ledAxis(host,view,frame);
    if (axis.points.length < 2) return [];
    return [{ levels:axis.levels, anchors:axis.points, id:view.strip.id, owner:view.device?.id,
      path:axis, width:tubeDiameter, depth:tubeDiameter, height:axis.levels[0]+tubeDiameter/2,
      outline:OUTLINE, color:view.state==='on' && view.appearance ? view.appearance.c : CORE_IDLE,
      opacity:view.state==='off' ? .7 : 1 }];
  });
}

/**
 * The nearest stripe under a pointer (ТЗ §7): the visible derived path on
 * screen, hit radius max(22 px, t/2), ties to the stable id.
 */
function nearestOwner(e: Event & { clientX: number; clientY: number }, input: LedStripeInput): DevItem | undefined {
  const target = e.currentTarget as SVGGraphicsElement | null;
  if (!target || input.views.length < 2) return;
  let plan: Pt | null;
  if (input.iso?.perspective) {
    plan = readIsoPerspectiveSvg(target)?.fromScreen(e.clientX, e.clientY) ?? null;
  } else {
    const inverse = target.getScreenCTM()?.inverse();
    plan = inverse ? [inverse.a * e.clientX + inverse.c * e.clientY + inverse.e,
      inverse.b * e.clientX + inverse.d * e.clientY + inverse.f] : null;
  }
  if (!plan) return;
  const strips = input.views.filter(view => view.device).map((view) => {
    const { t, path } = ledStripePath(view.strip, input.faces, input.d);
    return {
      id: view.strip.id,
      points: path.points.map((p) => [p[0] * input.perUnit, p[1] * input.perUnit] as Pt),
      closed: path.closed,
      thicknessPx: t * input.perUnit,
    };
  });
  const owner = stripHitOwner([plan[0] * input.perUnit, plan[1] * input.perUnit], strips);
  return input.views.find((view) => view.strip.id === owner)?.device ?? undefined;
}

export function renderLedStripes(input: LedStripeInput): TemplateResult {
  if (!input.views.length) return svg`` as unknown as TemplateResult;
  const h = input.handlers;
  // Smaller ids last: an exact overlap of hit paths resolves to the stable id.
  const ordered = [...input.views].sort((a, b) => Number(!!a.device) - Number(!!b.device)
    || (a.strip.id < b.strip.id ? 1 : a.strip.id > b.strip.id ? -1 : 0));
  const iso = input.iso;
  return svg`<g class="led-strips" data-hp-led-strips="${ordered.length}"
      data-hp-iso=${iso ? 'raised' : nothing}>
    ${iso && input.paint !== 'body' ? svg`<defs><filter id="hp-led-iso-shadow" filterUnits="userSpaceOnUse"
      x="-100000" y="-100000" width="200000" height="200000">
      <feGaussianBlur stdDeviation="${iso.shadow.sigma}"></feGaussianBlur></filter></defs>` : nothing}
    <style>
      .led-strip .led-focus { fill: none; stroke: transparent; }
      .led-strip:has(.led-hit:focus-visible) .led-focus { stroke: var(--primary-color, #03a9f4); }
      .led-strip .led-hit { fill: none; stroke: transparent; cursor: pointer; outline: none; }
      /* Only active topology participants lend their top paint to the inert
         overlay. Keeping the off core in both layers would double its alpha. */
      .led-strip:not([data-hp-projective]):has(.led-hit[data-hp-zigbee-topology-endpoint]) .led-outline,
      .led-strip:not([data-hp-projective]):has(.led-hit[data-hp-zigbee-topology-endpoint]) .led-core { visibility: hidden; }
      .led-topology-outline { visibility: hidden; }
      .led-strip:has(.led-hit[data-hp-zigbee-topology-endpoint]) .led-topology-outline { visibility: visible; }
    </style>
    ${repeat(ordered, (view) => view.strip.id, (view) => {
      const { t, path, d } = ledStripePath(view.strip, input.faces, input.d);
      const off = view.state === 'off';
      const cutout = `hp-led-off-${Array.from(view.strip.id, c => c.codePointAt(0)!.toString(16)).join('-')}`;
      const halo = cutout + '-topology';
      const xs = path.points.map(p => p[0]), ys = path.points.map(p => p[1]), pad = input.d * 2;
      const mx = Math.min(...xs) - pad, my = Math.min(...ys) - pad;
      const mw = Math.max(...xs) - mx + pad, mh = Math.max(...ys) - my + pad;
      const core = view.state === 'on' && view.appearance ? view.appearance.c : CORE_IDLE;
      const hitWidth = (2 * stripHitRadiusPx(t * input.perUnit)) / (input.perUnit || 1);
      const dev = view.device;
      // 2.5D: an inert floor shadow, the edge swept below the raised body,
      // then the body itself; the field below stays on the floor plane.
      const shift = (x: number, y: number) => {
        if(iso?.plane){
          const [a,b,c,d]=iso.plane,det=a*d-b*c;
          return `translate(${(d*x-c*y)/det} ${(-b*x+a*y)/det})`;
        }
        const [dx, dy] = turnVector([x, y], inversePlanRotation(iso?.rotation || 0));
        return `translate(${dx} ${dy})`;
      };
      const lifted = iso ? shift(0, -(iso.liftOf?.(view) ?? iso.lift)) : nothing;
      const shadow=iso && input.paint !== 'body' ? svg`<path class="led-iso-shadow" d=${d} fill="none" stroke="black"
        stroke-opacity=${iso.shadow.opacity} stroke-width=${t} stroke-linecap="round" stroke-linejoin="round"
        filter="url(#hp-led-iso-shadow)" pointer-events="none" transform=${shift(iso.shadow.dx,iso.shadow.dy)}></path>` : nothing;
      if(input.paint==='shadow')return shadow;
      return svg`${shadow}<g class="led-strip state-${view.state}" data-led-strip="${view.strip.id}"
          ?data-hp-projective=${!!iso?.perspective} data-marker=${dev?.id ?? nothing}
          pointer-events=${dev ? nothing : 'none'} data-state="${view.state}" data-closed="${path.closed ? 'true' : 'false'}">
        ${off ? svg`<defs><mask id="${cutout}" maskUnits="userSpaceOnUse" x="${mx}" y="${my}" width="${mw}" height="${mh}">
          <rect x="${mx}" y="${my}" width="${mw}" height="${mh}" fill="white"></rect>
          <path d="${d}" fill="none" stroke="black" stroke-width="${t / 2}"
            stroke-linecap="round" stroke-linejoin="round"></path>
        </mask></defs>` : nothing}
        <g transform=${lifted}>
        ${iso?.perspective && h && dev ? svg`<defs><mask id=${halo} maskUnits="userSpaceOnUse" x=${mx} y=${my} width=${mw} height=${mh}>
          <path d=${d} fill="none" stroke="white" stroke-width=${t * 1.7} stroke-linecap="round" stroke-linejoin="round"></path>
          <path d=${d} fill="none" stroke="black" stroke-width=${t} stroke-linecap="round" stroke-linejoin="round"></path>
        </mask></defs><path class="led-topology-outline" d=${d} fill="none" stroke="rgba(120,190,220,.82)" stroke-width=${t * 1.7}
          stroke-linecap="round" stroke-linejoin="round" mask=${'url(#' + halo + ')'} pointer-events="none"></path>` : nothing}
        <g class="led-body" mask=${off ? `url(#${cutout})` : nothing}>
        ${iso ? svg`${[1,.875,.75,.625,.5,.375,.25,.125].map((k) => svg`<path class="led-iso-edge" d="${d}" fill="none" stroke="${iso.edge}"
          stroke-width="${t}" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"
          transform=${shift(0, iso.depth * k)}></path>`)}` : nothing}
        <path class="led-outline" d="${d}" fill="none" stroke="${OUTLINE}" stroke-width="${t}"
          stroke-linecap="round" stroke-linejoin="round"></path>
        </g>
        <path class="led-core" d="${d}" fill="none" stroke="${core}" stroke-width="${t / 2}"
          stroke-opacity="${off ? 0.7 : 1}"
          stroke-linecap="round" stroke-linejoin="round"></path>
        <path class="led-focus" d="${d}" stroke-width="${t * 1.6}" stroke-linecap="round"
          stroke-linejoin="round" aria-hidden="true"></path>
        ${h && dev ? svg`<path class="led-hit" d="${d}" stroke-width="${hitWidth}"
          stroke-linecap="round" stroke-linejoin="round" pointer-events="stroke"
          role="button" tabindex="0" aria-label="${h.label(dev)}"
          data-hp="device" data-id="${dev.id}"
          @click=${(e: MouseEvent) => h.click(e, nearestOwner(e, input) ?? dev)}
          @keydown=${(e: KeyboardEvent) => h.keydown(e, dev)}
          @contextmenu=${(e: MouseEvent) => h.contextmenu(e, nearestOwner(e, input) ?? dev)}
          @pointerdown=${(e: PointerEvent) => h.pointerdown(e, nearestOwner(e, input) ?? dev)}
          @pointermove=${(e: PointerEvent) => h.pointermove(e, nearestOwner(e, input) ?? dev)}
          @pointerup=${(e: PointerEvent) => h.pointerup(e, nearestOwner(e, input) ?? dev)}
          @pointercancel=${(e: PointerEvent) => h.pointercancel(e, dev)}
          @lostpointercapture=${(e: PointerEvent) => h.pointercancel(e, dev)}
          @pointerover=${(e: PointerEvent) => h.pointerover(e, nearestOwner(e, input) ?? dev)}
          @pointerleave=${() => h.pointerleave()}
          @focus=${(e: FocusEvent) => h.focus(e, dev)}
          @blur=${() => h.blur(dev)}></path>` : nothing}
        </g>
      </g>`;
    })}
  </g>` as unknown as TemplateResult;
}

// ---------------------------------------------------------------------------
// One frame for the card: the views of the shown space, its faces and scene.

export interface LedFrameInput {
  space: SpaceModel;
  devices: readonly DevItem[];
  hass: { states: Record<string, { state?: unknown } | undefined> } & Record<string, unknown>;
  virtualLights?: VirtualLightSnapshot | null;
  defaultColor: string;
  paletteAlpha: number;
  /** Card icon size, % of the space's icon unit (ТЗ §3: D = icon_size/100 × iconUnit). */
  iconPct: number;
  scene: LightBarrierScene | null;
  polygons: readonly LightRoomPolygon[];
  /** Effective Glow of a room: space `glow_enabled` and the room's `glow`. */
  glowFor: (room: RoomCfg) => boolean;
  inRoom: (point: number[], room: RoomCfg) => boolean;
  /** Include hidden/HA-disabled markers (Devices editor with "show hidden"). */
  showHidden: boolean;
}

export interface LedFrame {
  /** Only device-backed views may feed the field, handlers or editor picking. */
  views: LedStripView[];
  stripes: LedStripe[];
  faces: FaceContext | null;
  d: number;
  scene: LightBarrierScene | null;
  polygons: readonly LightRoomPolygon[];
}

/**
 * The room of a strip (ТЗ §5, r1 M2): an explicit valid `room_id` of its
 * marker wins; otherwise the room containing the half-length anchor. A stale
 * `room_id` (no such room in the space) falls back to the geometry.
 */
export function stripRoom(
  rooms: readonly RoomCfg[], roomId: string | null | undefined, anchor: number[] | null,
  inRoom: (point: number[], room: RoomCfg) => boolean,
): RoomCfg | undefined {
  return (roomId ? rooms.find((r) => r.id === roomId) : undefined)
    ?? (anchor ? rooms.find((r) => inRoom(anchor, r)) : undefined);
}

export function ledFrame(input: LedFrameInput, previous?: LedFrame | null): LedFrame {
  // #850: a strip whose marker and exact points are unchanged keeps its model,
  // so a frame rebuilt for a state or colour reuses its tube and hit path.
  const prior = new Map(previous?.stripes.map((view) => [view.strip.id, view.strip]));
  const byId = new Map(input.devices.map((device) => [device.id, device]));
  const radius = renderLengthFromCm(LED_DEFAULT_RADIUS_CM);
  const candidates = new Map(resolveGlowCandidates({
    hass: input.hass,
    devices: input.devices as DevItem[],
    virtualLights: input.virtualLights,
    spaceId: input.space.id,
    defaultColor: input.defaultColor,
    paletteAlpha: input.paletteAlpha,
    defaultRadiusUnits: radius,
    position: () => ({ x: 0, y: 0 }),
  }).map((candidate) => [candidate.key, candidate]));
  const views: LedStripView[] = [];
  const stripes: LedStripe[] = [];
  for (const stored of input.space.led_strips || []) {
    if (!stored || stored.active === false || !validStripPoints(stored.points)) continue;
    // Stored strips are normalised like the layout; the plan draws render units.
    const points = stored.points.map((p) => [p[0] * NORM_W, p[1] * NORM_W]);
    const old = prior.get(stored.id);
    const strip: LedStripModel = old && old.marker === stored.marker && (old.heights_cm===stored.heights_cm || !!old.heights_cm && !!stored.heights_cm && old.heights_cm.length===stored.heights_cm.length
      && old.heights_cm.every((height,i)=>height===stored.heights_cm?.[i])) && old.points.length === points.length
      && old.points.every((p, i) => p[0] === points[i][0] && p[1] === points[i][1])
      ? old : { ...stored, points };
    if (stored.marker == null) {
      stripes.push({ strip, device: null, state: 'off', appearance: null });
      continue;
    }
    const device = byId.get(stored.marker);
    if (!device || device.space !== input.space.id) continue;
    if (device.hidden && !input.showHidden) continue;
    const room = stripRoom(input.space.rooms, device.marker?.room_id, stripAnchor(pts(strip.points)), input.inRoom);
    const view = ledStripView({
      strip,
      device,
      candidate: candidates.get(`${input.space.id}|${device.id}`) ?? null,
      hass: input.hass,
      glow: room ? input.glowFor(room) : false,
      defaultRadius: radius,
    });
    views.push(view);
    stripes.push(view);
  }
  const epsilon = renderLengthFromCm(LED_EPSILON_CM);
  return {
    views, stripes,
    faces: facesOf(input.scene, epsilon),
    d: (input.iconPct / 100) * iconUnit(input.space),
    scene: input.scene,
    polygons: input.polygons,
  };
}

// ---------------------------------------------------------------------------
// The card side, kept here so the initial graph carries only two call sites
// (ТЗ §13.1). The host is the card itself, read structurally.

export interface LedCardHost {
  readonly _rotation?: PlanRotation;
  /** A late chunk never re-renders (and re-fills caches of) a disconnected card. */
  isConnected?: boolean;
  _renderDevices: readonly DevItem[];
  _renderPlanHass: any; // any-ok: the card's HA snapshot type is internal to the card
  _virtualLights: VirtualLightSnapshot;
  _fillColors: { glow_light: { c: string; a: number } };
  _config?: { icon_size?: number } | null;
  _mode: string;
  _showAll: boolean;
  _stageEl: HTMLElement | null;
  readonly _isoFloorCamera?: IsoCamera;
  readonly _renderPixelsPerUnit?: (view: { w: number }) => number;
  _lightBarriers: (space: SpaceModel, polys: { r: RoomCfg; poly: number[][] }[]) => LightBarrierScene;
  _pointInRoom: (point: number[], room: RoomCfg) => boolean;
  _clickDevice: (e: MouseEvent, d: DevItem) => void;
  _keyDevice: (e: KeyboardEvent, d: DevItem) => void;
  _ctxDevice: (e: MouseEvent, d: DevItem) => void;
  _pointerDown: (e: PointerEvent, d: DevItem) => void;
  _pointerMove: (e: PointerEvent, d: DevItem) => DevItem | null | undefined;
  _pointerUp: (e: PointerEvent, d: DevItem) => void;
  _pointerCancel: (e: PointerEvent, d: DevItem) => void;
  _showDeviceTip: (e: PointerEvent, d: DevItem) => void;
  _clearPointerHover: () => void;
  _showDeviceFocusTip: (e: FocusEvent, d: DevItem) => void;
  _hideDeviceFocusTip: (id: string) => void;
  _renderProjection: string;
  _isoLightFloors: ReadonlySet<string> | null;
  requestUpdate(): void;
}

export type LedProjectionHost = Pick<LedCardHost, 'isConnected' | '_renderDevices' | '_renderPlanHass' | '_virtualLights'
  | '_fillColors' | '_config' | '_mode' | '_showAll' | '_lightBarriers' | '_pointInRoom' | 'requestUpdate'>
  & { _curSpaceCfg?: Parameters<typeof sceneWallSectionHeight>[1] };

export async function prepareLedField(entry: string): Promise<void> {
  ledField(entry, () => {});
  await fieldLoading;
}

const frames = new WeakMap<object, { pass: unknown[]; key: unknown[]; frame: LedFrame }>();

/** Disconnect (ТЗ §13.2, r1 M5): the frame and the field caches of this card are released. */
export function releaseLed(owner: object): void {
  for (const view of frames.get(owner)?.frame.stripes ?? []) stripePaths.delete(view.strip);
  frames.delete(owner);
  field?.releaseLedField(owner);
}

/** The performance witness: shapes (frame), visibility entries and retained fans of this card. */
export function ledStats(owner: object): {
  shapes: number; visibility: number; sources: number; visibilityPaths: number; pathChars: number; recomputes: number;
  frames: number; tubes: number;
} {
  return { shapes: frames.get(owner)?.frame.stripes.length ?? 0,
    ...(field?.ledFieldStats(owner) ?? { visibility: 0, sources: 0, visibilityPaths: 0, pathChars: 0, recomputes: 0 }),
    ...ledWork };
}

/**
 * The LED frame of a space for this card, rebuilt only when an input changed
 * (#850): the plan, the roster and registry, the resolved light graph, the
 * state rows of each strip's sources and primary entity, Glow, the barrier
 * scene, mode, `icon_size`, the `glow_light` palette and the scale. A sensor
 * elsewhere on the plan is none of these, so its tick reuses the frame.
 */
export function ledFrameFor(host: LedProjectionHost, space: SpaceModel, spaceGlow: boolean): LedFrame {
  const polygons = space.rooms.flatMap((room) => {
    const poly = roomPoly(room);
    return poly ? [{ room, poly }] : [];
  });
  const scene = polygons.length
    ? host._lightBarriers(space, polygons.map(({ room, poly }) => ({ r: room, poly })))
    : null;
  const hass = host._renderPlanHass, devices = host._renderDevices, palette = host._fillColors.glow_light;
  const same = (a: unknown[] | undefined, b: unknown[]) => a?.length === b.length && a.every((value, i) => value === b[i]);
  const inputs = [space, devices, host._virtualLights, spaceGlow, scene, host._mode, host._showAll,
    host._config?.icon_size, palette.c, palette.a];
  // A camera or hover pass draws the same HA projection: nothing to resolve.
  const pass = [hass, ...inputs];
  const hit = frames.get(host);
  if (hit && same(hit.pass, pass)) return hit.frame;
  // A new HA projection is no input by itself: the registry, the light graph
  // and the rows of each strip's sources and primary entity are.
  const markers = new Set((space.led_strips || []).map((strip) => strip.marker));
  const sources = resolvedLightSources(hass, devices, null, host._virtualLights);
  const key: unknown[] = [hass?.entities, sources, ...inputs];
  // Rows by identity: a state, colour or availability change of a strip's source.
  for (const source of sources) if (markers.has(source.device.id)) key.push(hass?.states?.[source.eid]);
  for (const device of devices) if (markers.has(device.id)) key.push(hass?.states?.[device.primary || '']);
  // The strips and room settings are live config records: an edit in place
  // (no new epoch, the same space) is seen at the next HA frame, as before.
  key.push(JSON.stringify([space.led_strips, space.rooms.map((room) => room.settings)]));
  if (hit && same(hit.key, key)) {
    hit.pass = pass;
    return hit.frame;
  }
  const size = host._config?.icon_size ?? 2.5;
  const frame = ledFrame({
    space,
    devices,
    hass,
    virtualLights: host._virtualLights,
    defaultColor: palette.c,
    paletteAlpha: palette.a,
    iconPct: size > 8 ? 2.5 : size,
    scene,
    polygons,
    glowFor: (room) => roomGlowOf(spaceGlow, room),
    inRoom: (point, room) => host._pointInRoom(point, room),
    showHidden: host._mode === 'devices' && host._showAll,
  }, hit?.frame);
  ledWork.frames++;
  // Only the strips this frame no longer draws give up their tube (another floor, an edit).
  const kept = new Set(frame.stripes.map((view) => view.strip));
  for (const view of hit?.frame.stripes ?? []) if (!kept.has(view.strip)) stripePaths.delete(view.strip);
  // A disconnected card keeps nothing (a pending update after disconnect, r1 M5).
  if (host.isConnected !== false) frames.set(host, { pass, key, frame });
  return frame;
}

/** Narrow priority check inside an actual stair hit; never create a picking
 * layer above the rest of the plan. Use the already painted flat path. */
export function pickPlanLed(host: LedCardHost, point: Pt, slop: number) {
  const frame = frames.get(host)?.frame;
  if (!frame) return null;
  let hit: { id: string; marker: string; node?: number } | null = null;
  let best = Infinity;
  for (const { strip, device } of frame.views) {
    const { path, t } = ledStripePath(strip, frame.faces, frame.d);
    const distance = distanceToScreenStrip(point, { id: strip.id, ...path, thicknessPx: 0 });
    const reach = Math.max(slop, t / 2);
    if (distance > reach || distance > best || (distance === best && hit && strip.id > hit.id)) continue;
    let node: number | undefined, nearest = reach;
    for (let i = 0; i < strip.points.length - Number(path.closed); i++) {
      const [x,y] = strip.points[i];
      const d = Math.hypot(point[0] - x, point[1] - y);
      if (d <= nearest) { node = i; nearest = d; }
    }
    hit = { id: strip.id, marker: device.id, node };
    best = distance;
  }
  return hit;
}

/** The stripes and hit paths; actions only in View (the Devices editor selects). */
export function renderLedLayerFor(
  host: LedCardHost, space: SpaceModel, spaceGlow: boolean, view: { w: number },
  paint: LedStripeInput['paint'] = 'all',
  flat = false,
  markerIds?: ReadonlySet<string>,
): TemplateResult {
  const frame = ledFrameFor(host, space, spaceGlow);
  const width = host._renderPixelsPerUnit ? host._renderPixelsPerUnit(view) * view.w : host._stageEl?.clientWidth;
  // ТЗ §7: 2.5D only in View; editors keep Flat. D takes the shared tile scale.
  const iso = !flat && host._renderProjection === 'iso' && host._mode === 'view';
  const d = iso ? frame.d * ISO_ICON_SCALE : frame.d;
  const theme = deviceThemeClass(host._renderPlanHass) === 'theme-dark' ? 'dark' : 'light';
  const lightFloor = !!host._isoLightFloors?.size;
  const shadow = isoTileShadow(theme, lightFloor);
  const camera=host._isoFloorCamera ?? isoCameraFor(host._rotation ?? 0);
  const stripes = renderLedStripes({
    views: markerIds ? frame.views.filter(v => markerIds.has(v.device.id))
      : host._mode === 'view' ? frame.stripes : frame.views,
    d,
    paint,
    iso: iso ? {
      rotation: host._rotation,
      plane: isoFloorMatrix(camera),
      perspective: !!camera.perspective,
      lift: camera.perspective ? 0 : sceneWallSectionHeight(CANONICAL_VIEW_BASIS)*camera.zScale*Math.sin(camera.tiltDeg*Math.PI/180),
      liftOf: view => camera.perspective ? 0 : ledHeight(host, view.device, frame.d).top * camera.zScale * Math.sin(camera.tiltDeg * Math.PI / 180),
      depth: frame.d * LED_DEPTH_RATIO,
      edge: '#808080',
      shadow: { dx: 0, dy: 0, sigma: shadow.sigma * d, opacity: shadow.opacityWhite },
    } : null,
    faces: frame.faces,
    perUnit: width && view.w ? width / view.w : 1,
    handlers: host._mode === 'view' ? {
      click: (e, d) => host._clickDevice(e, d),
      keydown: (e, d) => host._keyDevice(e, d),
      contextmenu: (e, d) => host._ctxDevice(e, d),
      pointerdown: (e, d) => host._pointerDown(e, d),
      pointermove: (e, d) => {
        const owner = host._pointerMove(e, d);
        if (owner) host._showDeviceTip(e, owner);
      },
      pointerup: (e, d) => host._pointerUp(e, d),
      pointercancel: (e, d) => host._pointerCancel(e, d),
      pointerover: (e, d) => host._showDeviceTip(e, d),
      pointerleave: () => host._clearPointerHover(),
      focus: (e, d) => host._showDeviceFocusTip(e, d),
      blur: (d) => host._hideDeviceFocusTip(d.id),
      label: (d) => d.name,
    } : null,
  });
  // ТЗ §4 п.10: Plan/Background show a passive translucent mark, never a target.
  const passive = host._mode === 'plan' || host._mode === 'decor';
  return svg`<g class=${passive ? 'led-passive' : nothing} opacity=${passive ? '0.45' : '1'}
    pointer-events=${passive ? 'none' : nothing}>${stripes}</g>` as unknown as TemplateResult;
}

export function renderLedFieldFor(host: LedProjectionHost, space: SpaceModel, spaceGlow: boolean,
  capture?: (source: import('./plan-3d-light-field').PlanLightFieldSource) => void): TemplateResult {
  if (host.isConnected === false) return svg`` as unknown as TemplateResult;
  const frame = ledFrameFor(host, space, spaceGlow);
  const module = frame.scene && (fieldWanted(frame.views) || field?.hasLedField(host))
    ? field || ledField(space.id, () => host.isConnected !== false && host.requestUpdate()) : null;
  const captured = capture ? new Set<string>() : null;
  const publish = capture && ((source: import('./plan-3d-light-field').PlanLightFieldSource, view: LedStripView) => {
    const placement = ledHeight(host, view.device, frame.d);
    const { points,levels } = ledAxis(host,view,frame);
    if (points.length < 2) return;
    captured!.add(view.strip.id);
    capture({ ...source, points, ribbon: { levels, height: levels[0], automatic: placement.level === 'auto' } });
  });
  const painted = module?.renderLedField({
    // Keep the 30 cm strip's 7.5 cm sampling interval at every power.
    spatialStep: capture ? renderLengthFromCm(LED_DEFAULT_RADIUS_CM / 4) : undefined,
    capture: publish && ((source, device) => {
      const view = frame.views.find(v=>v.device.id===device.id);
      if (view) publish(source, view);
    }),
    views: frame.views,
    scene: frame.scene,
    polygons: frame.polygons,
    faces: frame.faces,
    spaceId: space.id,
    owner: host,
    requestUpdate: () => host.requestUpdate(),
    isConnected: () => host.isConnected !== false,
  });
  if (publish) for (const view of frame.views) {
    if (!view.glow || captured!.has(view.strip.id)) continue;
    // Reserve the existing physical axis without constructing the expensive
    // planar transport fans or loading the field chunk for an unlit plan.
    publish({ key: `led:${space.id}|${view.strip.id}`, color: '#000000', intensity: 0,
      radius: view.radius, points: [], visible: [], shadowOnly: true, entering: false, leaving: false }, view);
  }
  return painted ?? svg`` as unknown as TemplateResult;
}

// ---------------------------------------------------------------------------
// The static card (ТЗ §8): passive geometry through the same projection, no
// hover, no focus, no actions. The field only with `light_pools: true` and
// Glow; without it no barriers, visibility or timers are created — the faces
// come from the wall geometry the card already drew.

export interface StaticLedInput {
  space: SpaceModel;
  devices: readonly DevItem[];
  hass: LedFrameInput['hass'];
  virtualLights?: VirtualLightSnapshot | null;
  defaultColor: string;
  paletteAlpha: number;
  iconPct: number;
  /** Effective Glow of a room; the card passes false for all when `light_pools` is off. */
  glowFor: (room: RoomCfg) => boolean;
  inRoom: (point: number[], room: RoomCfg) => boolean;
  /** `live_states: false` — a neutral stripe, no state is read for it. */
  live: boolean;
  /** The light scene with `light_pools: true`; null otherwise. */
  scene: LightBarrierScene | null;
  /** The drawn masonry and independent bodies, for the face offset only. */
  bodies: { masonryGeometry: unknown; opaqueBodies: number[][][] };
  perUnit: number;
  owner: object;
  /** Re-render when the field chunk lands. */
  ready: () => void;
  isConnected: () => boolean;
}

export function renderStaticLed(input: StaticLedInput): TemplateResult {
  const polygons = input.space.rooms.flatMap((room) => {
    const poly = roomPoly(room);
    return poly ? [{ room, poly }] : [];
  });
  const frame = ledFrame({
    space: input.space,
    devices: input.devices,
    hass: input.hass,
    virtualLights: input.virtualLights,
    defaultColor: input.defaultColor,
    paletteAlpha: input.paletteAlpha,
    iconPct: input.iconPct,
    scene: input.scene,
    polygons,
    glowFor: input.glowFor,
    inRoom: input.inRoom,
    showHidden: false,
  });
  const views = input.live ? frame.views
    : frame.views.map((view) => ({ ...view, state: 'off' as const, appearance: null, glow: false }));
  const stripes = input.live ? frame.stripes : frame.stripes.map(view =>
    ({ ...view, state: 'off' as const, appearance: null }));
  const faces = faceContext({
    occluders: [], floor: [], fingerprint: '',
    masonryGeometry: input.bodies.masonryGeometry, opaqueBodies: input.bodies.opaqueBodies,
  }, renderLengthFromCm(LED_EPSILON_CM));
  const module = input.isConnected() && input.scene && input.live && (fieldWanted(views) || field?.hasLedField(input.owner))
    ? ledField(input.space.id, () => input.isConnected() && input.ready()) : null;
  if (!module) field?.releaseLedField(input.owner);
  return svg`${module ? module.renderLedField({
    views, scene: input.scene as LightBarrierScene, polygons, faces, spaceId: input.space.id, owner: input.owner,
    requestUpdate: input.ready, isConnected: input.isConnected,
  }) : nothing}${renderLedStripes({ views: stripes, d: frame.d, faces, perUnit: input.perUnit, handlers: null })}` as unknown as TemplateResult;
}
