import { orderEditorHits } from './editor-hit-order';

/** Screen-space ownership for overlapping device marker hit targets (#564). */

export interface DeviceHitPoint {
  x: number;
  y: number;
}

export interface DeviceHitRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface DeviceHitCandidate {
  id: string;
  center: DeviceHitPoint;
  /** The visible shell/capsule, modelled as a stadium (rounded rectangle). */
  painted: DeviceHitRect;
  /** Radius of the invisible core-centred minimum target. */
  floorRadius: number;
  paintOrder?: number;
  /** Optional Flat contact contour; never a shared component's bounding box. */
  contains?: (point: DeviceHitPoint) => boolean;
}

/**
 * Every target whose own scroll can move a card in client coordinates.
 *
 * `scroll` is neither bubbling nor composed. A listener on `document` cannot
 * see a Home Assistant dashboard scroller behind a shadow boundary, so walk
 * the rendered (slot/shadow-host) ancestry and listen to each target directly.
 */
export function deviceHitScrollSources(host: Node): EventTarget[] {
  const sources: EventTarget[] = [];
  const seen = new Set<EventTarget>();
  const add = (source: EventTarget | null | undefined): void => {
    if (!source || seen.has(source)) return;
    seen.add(source);
    sources.push(source);
  };

  let current: Node | null = host;
  while (current) {
    if (current.nodeType === 1 || current.nodeType === 9) add(current);
    const assignedSlot: HTMLSlotElement | null = current.nodeType === 1
      ? (current as Element).assignedSlot : null;
    if (assignedSlot) {
      current = assignedSlot;
      continue;
    }
    if (current.parentElement) {
      current = current.parentElement;
      continue;
    }
    const root: Node = current.getRootNode();
    const shadowHost: Element | null = root.nodeType === 11 && 'host' in root
      ? (root as ShadowRoot).host : null;
    if (shadowHost) {
      current = shadowHost;
      continue;
    }
    const document: Document | null = current.ownerDocument;
    current = document && current !== document ? document : null;
  }

  const document = host.nodeType === 9 ? host as Document : host.ownerDocument;
  add(document?.defaultView);
  return sources;
}

/** Subscribe to client-coordinate shifts and return an idempotent teardown. */
export function observeDeviceHitGeometryScroll(
  host: Node,
  invalidate: () => void,
): () => void {
  const sources = deviceHitScrollSources(host);
  const document = host.nodeType === 9 ? host as Document : host.ownerDocument;
  const viewport = document?.defaultView?.visualViewport;
  const handler = (): void => invalidate();
  for (const source of sources) {
    source.addEventListener('scroll', handler, { passive: true });
  }
  viewport?.addEventListener('scroll', handler, { passive: true });
  viewport?.addEventListener('resize', handler, { passive: true });

  let active = true;
  return (): void => {
    if (!active) return;
    active = false;
    for (const source of sources) source.removeEventListener('scroll', handler);
    viewport?.removeEventListener('scroll', handler);
    viewport?.removeEventListener('resize', handler);
  };
}

type DeviceLayerMutation = Pick<MutationRecord, 'target' | 'addedNodes' | 'removedNodes'>;

/**
 * One batch of the card's pointer-hover MutationObserver: every added node goes
 * through `syncAdded`, and the result says whether the device layer changed.
 * A floor switch delivers hundreds of records into the same subtrees (#694),
 * so a node is queried at most once per batch and the first hit ends the queries.
 */
export function deviceLayerMutated(
  records: Iterable<DeviceLayerMutation>,
  syncAdded: (node: Node) => void,
): boolean {
  const checked = new Set<Node>();
  const inDeviceLayer = (node: Node): boolean => {
    if (node.nodeType !== 1 || checked.has(node)) return false;
    checked.add(node);
    const element = node as Element;
    return element.matches('.devlayer, .devlayer *') || !!element.querySelector?.('.devlayer');
  };
  let changed = false;
  for (const record of records) {
    for (const node of record.addedNodes) syncAdded(node);
    if (!changed && (inDeviceLayer(record.target)
        || [...record.addedNodes, ...record.removedNodes].some(inDeviceLayer))) changed = true;
  }
  return changed;
}

const EPSILON = 1e-7;

const distanceSquared = (a: DeviceHitPoint, b: DeviceHitPoint): number => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
};

/** True for the real capsule shape, not for the invisible corners of its bbox. */
export function pointInDeviceCapsule(point: DeviceHitPoint, rect: DeviceHitRect): boolean {
  const width = Math.max(0, rect.right - rect.left);
  const height = Math.max(0, rect.bottom - rect.top);
  if (width <= 0 || height <= 0) return false;
  const radius = Math.min(width, height) / 2;
  const x = Math.max(rect.left + radius, Math.min(rect.right - radius, point.x));
  const y = Math.max(rect.top + radius, Math.min(rect.bottom - radius, point.y));
  return distanceSquared(point, { x, y }) <= radius * radius + EPSILON;
}

function candidateBounds(candidate: DeviceHitCandidate): DeviceHitRect {
  const radius = Math.max(0, candidate.floorRadius);
  return {
    left: Math.min(candidate.painted.left, candidate.center.x - radius),
    top: Math.min(candidate.painted.top, candidate.center.y - radius),
    right: Math.max(candidate.painted.right, candidate.center.x + radius),
    bottom: Math.max(candidate.painted.bottom, candidate.center.y + radius),
  };
}

function nearest(
  candidates: readonly DeviceHitCandidate[],
  point: DeviceHitPoint,
): DeviceHitCandidate | null {
  let best: DeviceHitCandidate | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    const distance = distanceSquared(point, candidate.center);
    if (distance < bestDistance - EPSILON
        || (Math.abs(distance - bestDistance) <= EPSILON
          && (best === null || candidate.id < best.id))) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

export function deviceHitPainted(candidate: DeviceHitCandidate, point: DeviceHitPoint): boolean {
  return candidate.contains ? candidate.contains(point) : pointInDeviceCapsule(point, candidate.painted);
}

/** Resolve painted areas first, then the invisible minimum floors. */
export function resolveDeviceHitOwner(
  candidates: readonly DeviceHitCandidate[],
  point: DeviceHitPoint,
): DeviceHitCandidate | null {
  const painted = candidates.filter(candidate => deviceHitPainted(candidate, point));
  if (painted.length) return nearest(painted, point);
  const floor = candidates.filter((candidate) => {
    const radius = Math.max(0, candidate.floorRadius);
    return distanceSquared(point, candidate.center) <= radius * radius + EPSILON;
  });
  return nearest(floor, point);
}

const capsule = (rect: DeviceHitRect) => {
  const { left, top, right, bottom } = rect;
  const radius = Math.min(right - left, bottom - top) / 2;
  return { radius, a: { x: left + radius, y: top + radius }, b: { x: right - radius, y: bottom - radius } };
};

function capsuleContains(outer: DeviceHitCandidate, inner: DeviceHitCandidate): boolean {
  const { a, b, radius } = capsule(inner.painted);
  if (!outer.contains && !inner.contains) {
    const rect = outer.painted;
    const inset = { left: rect.left + radius, top: rect.top + radius,
      right: rect.right - radius, bottom: rect.bottom - radius };
    if (inset.right < inset.left || inset.bottom < inset.top) return false;
    const spine = capsule(inset);
    return [a, b].every(p => distanceSquared(p, {
      x: Math.max(spine.a.x, Math.min(spine.b.x, p.x)),
      y: Math.max(spine.a.y, Math.min(spine.b.y, p.y)),
    }) <= spine.radius * spine.radius + EPSILON);
  }
  const contains = outer.contains ?? (p => pointInDeviceCapsule(p, outer.painted));
  return [a, b].every(p => Array.from({ length: 16 }, (_, i) => i * Math.PI / 8).every(angle => {
    const point = { x: p.x + radius * Math.cos(angle), y: p.y + radius * Math.sin(angle) };
    return inner.contains?.(point) === false || contains(point);
  })) && contains(inner.center);
}

export function editorDeviceHits(candidates: readonly DeviceHitCandidate[], point: DeviceHitPoint): DeviceHitCandidate[] {
  const painted = candidates.filter(candidate => deviceHitPainted(candidate, point));
  if (painted.length) {
    return orderEditorHits(painted.sort((a, b) => (b.paintOrder ?? 0) - (a.paintOrder ?? 0)), capsuleContains);
  }
  return candidates.filter(candidate => distanceSquared(point, candidate.center) <= candidate.floorRadius ** 2 + EPSILON)
    .sort((a, b) => distanceSquared(point, a.center) - distanceSquared(point, b.center) || a.id.localeCompare(b.id));
}

/**
 * A small uniform index keeps hover resolution local. DOM geometry is measured
 * once by the card and only candidates whose total hit bounds touch the current
 * cell are examined for each pointer event.
 */
export class DeviceHitIndex {
  private readonly buckets = new Map<string, DeviceHitCandidate[]>();

  public constructor(
    candidates: readonly DeviceHitCandidate[],
    private readonly cellSize = 44,
  ) {
    const size = Number.isFinite(cellSize) && cellSize > 0 ? cellSize : 44;
    this.cellSize = size;
    for (const candidate of candidates) {
      const bounds = candidateBounds(candidate);
      const minX = Math.floor(bounds.left / size);
      const maxX = Math.floor(bounds.right / size);
      const minY = Math.floor(bounds.top / size);
      const maxY = Math.floor(bounds.bottom / size);
      for (let x = minX; x <= maxX; x++) {
        for (let y = minY; y <= maxY; y++) {
          const key = `${x}:${y}`;
          const bucket = this.buckets.get(key);
          if (bucket) bucket.push(candidate);
          else this.buckets.set(key, [candidate]);
        }
      }
    }
  }

  private local(point: DeviceHitPoint): DeviceHitCandidate[] {
    const key = `${Math.floor(point.x / this.cellSize)}:${Math.floor(point.y / this.cellSize)}`;
    return this.buckets.get(key) ?? [];
  }

  public resolve(point: DeviceHitPoint): DeviceHitCandidate | null {
    return resolveDeviceHitOwner(this.local(point), point);
  }

  public editorHits(point: DeviceHitPoint): DeviceHitCandidate[] {
    return editorDeviceHits(this.local(point), point);
  }
}

/** Keep one semantic marker owner for the complete pointer sequence. */
export class DevicePointerOwnerLatch {
  private readonly active = new Map<number, string>();
  private readonly released = new Map<number, string>();

  public begin(pointerId: number, ownerId: string): void {
    this.released.delete(pointerId);
    this.active.set(pointerId, ownerId);
  }

  public owner(pointerId: number): string | null {
    return this.active.get(pointerId) || null;
  }

  public release(pointerId: number): string | null {
    const owner = this.active.get(pointerId) || null;
    if (!owner) return this.released.get(pointerId) || null;
    this.active.delete(pointerId);
    this.released.set(pointerId, owner);
    // Browsers normally reuse a small pointer-id set. Bound stale entries from
    // gestures that intentionally produce no click (pan/pinch/cancel races).
    while (this.released.size > 16) {
      const oldest = this.released.keys().next().value as number | undefined;
      if (oldest === undefined) break;
      this.released.delete(oldest);
    }
    return owner;
  }

  public consumeClick(pointerId: number): string | null {
    const owner = this.released.get(pointerId) || null;
    this.released.delete(pointerId);
    return owner;
  }

  public cancel(pointerId: number): string | null {
    const owner = this.active.get(pointerId) || null;
    this.active.delete(pointerId);
    return owner;
  }

  public clear(): void {
    this.active.clear();
    this.released.clear();
  }
}

interface RenderedDeviceHitItem {
  id: string;
  space?: string | null;
}

/** DOM adapter and lifecycle state around the pure screen-space resolver. */
export class DeviceHitController {
  /** Optional geometry installed by the fingerprinted live renderer. */
  public contactGeometry?: (marker: HTMLElement, candidate: DeviceHitCandidate, width: number, height: number) => void;
  private index: DeviceHitIndex | null = null;
  private editorIndex = false;
  private readonly pointers = new DevicePointerOwnerLatch();
  private hoverId: string | null = null;
  private hoverElement: Element | null = null;

  constructor(
    private readonly afterHover?: (before: Element | null, after: Element | null) => void,
    private readonly editorChoice?: (event?: MouseEvent) => string | null | undefined,
  ) {}

  public invalidate(): void {
    this.index = null;
  }

  public reset(root: ParentNode): void {
    this.invalidate();
    this.pointers.clear();
    this.hover(root, null);
  }

  public clearPointers(): void {
    this.pointers.clear();
  }

  public cancel(pointerId: number): string | null {
    return this.pointers.cancel(pointerId);
  }

  public release(pointerId: number): string | null {
    return this.pointers.release(pointerId);
  }

  private indexFor(root: ParentNode): DeviceHitIndex {
    const editor = this.editorChoice?.() !== undefined;
    if (this.index && this.editorIndex === editor) return this.index;
    const candidates: DeviceHitCandidate[] = [];
    for (const marker of root.querySelectorAll<HTMLElement>(
      '.devlayer > .dev[data-hp="device"][data-id]',
    )) {
      const frame = marker.querySelector<HTMLElement>('.device-shell-frame');
      const core = marker.getBoundingClientRect();
      const painted = frame?.getBoundingClientRect();
      if (!marker.dataset.id || !marker.isConnected || !painted
          || core.width <= 0 || core.height <= 0
          || painted.width <= 0 || painted.height <= 0) continue;
      const candidate: DeviceHitCandidate = {
        id: marker.dataset.id,
        center: { x: core.left + core.width / 2, y: core.top + core.height / 2 },
        painted: {
          left: painted.left, top: painted.top, right: painted.right, bottom: painted.bottom,
        },
        // The painted shell's short side is the CSS shell size. The floor is
        // exactly max(44 px, shell size), so no pseudo-style read is needed.
        floorRadius: Math.max(22, Math.min(painted.width, painted.height) / 2),
        paintOrder: candidates.length + (editor ? (Number(getComputedStyle(marker).zIndex) || 0) * 1_000_000 : 0),
      };
      this.contactGeometry?.(marker, candidate, core.width, core.height);
      candidates.push(candidate);
    }
    this.editorIndex = editor;
    this.index = new DeviceHitIndex(candidates);
    return this.index;
  }

  public at<T extends RenderedDeviceHitItem>(
    root: ParentNode,
    devices: readonly T[],
    space: string | null,
    clientX: number,
    clientY: number,
  ): T | null {
    const id = this.indexFor(root).resolve({ x: clientX, y: clientY })?.id;
    return id ? devices.find((item) => item.id === id && item.space === space) || null : null;
  }

  public editorAt(root: ParentNode, clientX: number, clientY: number): DeviceHitCandidate[] {
    return this.indexFor(root).editorHits({ x: clientX, y: clientY });
  }

  private atEvent<T extends RenderedDeviceHitItem>(
    root: ParentNode, devices: readonly T[], space: string | null, ev: MouseEvent,
  ): T | null {
    const choice = this.editorChoice?.(ev);
    if (choice !== undefined && (!('pointerType' in ev) || ev.pointerType === 'mouse')) {
      const hits = this.editorAt(root, ev.clientX, ev.clientY);
      return this.byId(devices, space, (hits.find(hit => hit.id === choice) ?? hits[0])?.id ?? null);
    }
    return this.at(root, devices, space, ev.clientX, ev.clientY);
  }

  private byId<T extends RenderedDeviceHitItem>(
    devices: readonly T[], space: string | null, id: string | null,
  ): T | null {
    return id ? devices.find((item) => item.id === id && item.space === space) || null : null;
  }

  public begin<T extends RenderedDeviceHitItem>(
    root: ParentNode, devices: readonly T[], space: string | null, ev: PointerEvent, fallback: T,
  ): T {
    const owner = this.atEvent(root, devices, space, ev) || fallback;
    this.pointers.begin(ev.pointerId, owner.id);
    return owner;
  }

  public pointer<T extends RenderedDeviceHitItem>(
    root: ParentNode, devices: readonly T[], space: string | null,
    ev: MouseEvent | PointerEvent, fallback: T,
  ): T {
    const pointerId = (ev as PointerEvent).pointerId;
    const latched = Number.isFinite(pointerId)
      ? this.byId(devices, space, this.pointers.owner(pointerId)) : null;
    return latched || this.atEvent(root, devices, space, ev) || fallback;
  }

  public click<T extends RenderedDeviceHitItem>(
    root: ParentNode, devices: readonly T[], space: string | null, ev: Event, fallback: T,
  ): T {
    // Keyboard/programmatic activation is already bound to an exact marker.
    // Only a real pointer click carries coordinates that need arbitration.
    if (!(ev instanceof PointerEvent)) return fallback;
    const point = ev;
    const id = Number.isFinite(point.pointerId) ? this.pointers.consumeClick(point.pointerId) : null;
    return this.byId(devices, space, id)
      || this.atEvent(root, devices, space, point)
      || fallback;
  }

  public hover(root: ParentNode, id: string | null): void {
    if (this.hoverId === id && this.hoverElement?.isConnected) return;
    const before = this.hoverElement;
    before?.removeAttribute('data-hp-device-hover');
    this.hoverId = id;
    this.hoverElement = id
      ? [...root.querySelectorAll('.devlayer > .dev[data-hp="device"][data-id], .led-hit[data-hp="device"][data-id]')]
        .find((item) => item.getAttribute('data-id') === id) || null
      : null;
    this.hoverElement?.setAttribute('data-hp-device-hover', '');
    if (before || this.hoverElement) this.afterHover?.(before, this.hoverElement);
  }
}
