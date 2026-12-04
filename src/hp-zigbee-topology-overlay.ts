import { LitElement, css, html, svg, noChange, nothing, type PropertyValues } from 'lit';
import { langOf } from './i18n';
import { zigbeeLinkColor } from './zigbee-topology-style';
import { TOPOLOGY_LANGUAGE_RUNTIME, topologyT } from './i18n/topology';
import {
  memoizeTopologies, resolveMappedTopologyHover, type ZigbeeMappingMemo,
  TOPOLOGY_STALE_MS, type ZigbeeParentTarget,
} from './zigbee-topology';
import { zigbeeArrowGeometry, type ZigbeePixelPoint } from './zigbee-topology-geometry';
import { readZigbeeLedEndpoint, zigbeeEndpointClearance, ZIGBEE_LED_HALO_RADIUS, type ZigbeeEndpoint } from './zigbee-topology-endpoint';
import {
  subscribeZigbeeTopology, zigbeeTopologyRuntimeSnapshot,
  zigbeeTopologyUserIdentity,
  type ZigbeeTopologyHass, type ZigbeeTopologyRuntimeSnapshot,
} from './zigbee-topology-runtime';
import type { HaRegistrySnapshot } from './ha-binding-status';
import type { DevItem } from './types';
import { placeDeviceTooltip, type TipRect } from './live-tip-placement';
import { ViewRuntimeFingerprintMismatch } from './view-runtime-boundary';
import type { ZigbeeCoreSilhouettes, ZigbeeNativeAnchor } from './zigbee-topology-overlay-bridge';

export const ZIGBEE_OVERLAY_FINGERPRINT = '__HOUSEPLAN_SOURCE_FINGERPRINT__';

const EMPTY_RUNTIME: ZigbeeTopologyRuntimeSnapshot = { revision: 0, topologies: [], states: {} };
const ENDPOINT_ATTRIBUTE = 'data-hp-zigbee-topology-endpoint';
type MarkerPosition = ZigbeeEndpoint;

export class HpZigbeeTopologyOverlay extends LitElement {
  static readonly buildFingerprint = ZIGBEE_OVERLAY_FINGERPRINT;
  static properties = {
    hass: { attribute: false },
    devices: { attribute: false },
    registry: { attribute: false },
    currentSpace: { type: String, attribute: 'current-space' },
    spaces: { attribute: false },
    z2mTopics: { attribute: false },
    viewKey: { attribute: false },
    zoom: { type: Number },
    onLayout: { attribute: false },
    nativeCores: { attribute: false },
    nativeAnchor: { attribute: false },
  };

  hass!: ZigbeeTopologyHass;
  devices: readonly DevItem[] = [];
  registry!: HaRegistrySnapshot;
  currentSpace = '';
  spaces?: readonly { id?: unknown; title?: unknown }[];
  z2mTopics: readonly string[] = [];
  viewKey: unknown;
  zoom = 1;
  onLayout?: () => void;
  nativeCores?: ZigbeeCoreSilhouettes;
  nativeAnchor?: ZigbeeNativeAnchor;
  private _cameraMoving = false;
  private _orbitPress?: number;
  private _runtime = EMPTY_RUNTIME;
  private _hovered = '';
  private _staleTimer?: ReturnType<typeof setTimeout>;
  private _release?: () => void;
  private _owner?: object;
  private _userIdentity = '';
  private _parent?: HTMLElement;
  private _eventRoot?: HTMLElement;
  private _hoverGateObserver?: MutationObserver;
  private _markerObserver?: MutationObserver;
  private _layoutFrame = 0;
  private _layoutResize?: ResizeObserver;
  private _renderSize = { width: 0, height: 0 };
  private _originMarkerId = '';
  private _desiredEndpointIds = new Set<string>();
  private _endpointSetDirty = false;
  private _endpointElements = new Set<Element>();
  private _geometryKey = '';
  private _mappedMemo?: ZigbeeMappingMemo;

  static styles = css`
    /* No host stacking context: endpoint cores stay above routes (8 > 7),
       while information captions also stay above passive batteries (9 > 8).
       #808/#829: a copy of the routes clipped to endpoint battery and value
       badge frames paints over those batteries and badges (9 > 8) and under
       captions (same 9, earlier DOM). */
    :host { position: absolute; inset: 0; z-index: auto; display: block; pointer-events: none; }
    svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; z-index: 7; }
    svg.over-battery { z-index: 9; }
    svg.led-participants { z-index: 8; }
    svg[data-hp-route-layer] { transition: opacity 120ms ease-out; }
    :host([data-hp-routes-suspended]) svg[data-hp-route-layer] { opacity: 0; }
    @media (prefers-reduced-motion: reduce) { svg[data-hp-route-layer] { transition: none; } }
    .led-participants path { pointer-events: none; }
    line { vector-effect: non-scaling-stroke; stroke-linecap: round; }
    .route-arrow { vector-effect: non-scaling-stroke; }
    svg, line, polygon, .halo, .remote, .parent-bubble, .route-status { pointer-events: none; }
    .halo {
      z-index: 7;
      position: absolute; width: calc(var(--device-base-size, 4cqw) * 1.22);
      height: calc(var(--device-base-size, 4cqw) * 1.22); transform: translate(-50%, -50%);
      box-sizing: border-box; border: 2px solid rgba(120, 190, 220, .82); border-radius: 50%;
      box-shadow: 0 0 0 4px rgba(120, 190, 220, .16);
    }
    .halo[data-hp="zigbee-topology-led-anchor"] { z-index: 8; }
    .remote, .parent-bubble, .route-status {
      z-index: 9;
      position: absolute; transform: translate(12px, calc(-100% - 12px));
      border: 1px solid rgba(255,255,255,.7); border-radius: 999px;
      padding: 3px 7px; color: #fff; background: rgba(28,31,36,.88);
      box-shadow: 0 2px 7px rgba(0,0,0,.28); white-space: nowrap;
      font: 600 11px/1.2 system-ui, sans-serif;
    }
    .parent-bubble { width: max-content; white-space: normal; overflow-wrap: anywhere; box-sizing: border-box; border-radius: 12px; }
    .parent-bubble.right { transform: translate(0, -50%); }
    .parent-bubble.left { transform: translate(-100%, -50%); }
    .route-status { transform: translate(-50%, 12px); max-width: 240px; white-space: normal; text-align: center; }
    @media (forced-colors: active) {
      line { stroke: Highlight !important; }
      .route-arrow { fill: Highlight !important; stroke: CanvasText !important; }
      .halo { border-color: Highlight; box-shadow: none; }
      .led-participants .led-highlight { stroke: Highlight; }
      .remote, .parent-bubble, .route-status { color: CanvasText; background: Canvas; border-color: CanvasText; }
    }
  `;

  connectedCallback(): void {
    super.connectedCallback();
    const root = this.getRootNode() as ShadowRoot;
    if (root.host && typeof MutationObserver !== 'undefined') {
      this._hoverGateObserver = new MutationObserver(() => {
        if (!root.host.hasAttribute('data-pointer-hover')) this._clear();
      });
      this._hoverGateObserver.observe(root.host, { attributes: true, attributeFilter: ['data-pointer-hover'] });
    }
    queueMicrotask(() => this._connectParent());
    this.requestUpdate();
  }

  disconnectedCallback(): void {
    clearTimeout(this._staleTimer);
    this._release?.();
    this._release = undefined;
    this._owner = undefined;
    this._runtime = EMPTY_RUNTIME;
    this._mappedMemo = undefined;
    this._disconnectParent();
    this._hoverGateObserver?.disconnect();
    this._hoverGateObserver = undefined;
    this._hovered = '';
    this._desiredEndpointIds.clear();
    this.removeAttribute('data-tooltip-owner');
    this._stopLayout();
    this.onLayout?.();
    super.disconnectedCallback();
  }

  protected updated(changed: PropertyValues<this>): void {
    const owner = this.hass?.connection || this.hass;
    const identity = zigbeeTopologyUserIdentity(this.hass || {});
    const observing = this.isConnected && this.hass?.user?.is_admin === true;
    if (this._owner && (owner !== this._owner || identity !== this._userIdentity || !observing)) {
      this._release?.();
      this._release = undefined;
      this._owner = undefined;
      this._acceptRuntime(EMPTY_RUNTIME);
    }
    if (observing && !this._owner) {
      this._owner = owner;
      this._userIdentity = identity;
      this._acceptRuntime(zigbeeTopologyRuntimeSnapshot(this.hass));
      this._release = subscribeZigbeeTopology(this.hass, () => {
        this._acceptRuntime(zigbeeTopologyRuntimeSnapshot(this.hass));
      });
    }
    const markerInputsChanged = changed.has('currentSpace')
      || changed.has('devices') || changed.has('registry');
    if (markerInputsChanged) {
      // render already checked the material key. A new registry wrapper alone
      // must not discard that result again in this post-render lifecycle hook.
      if (!this.devices.some((item) => item.id === this._hovered && item.space === this.currentSpace)) {
        this._clear();
      }
    }
    this._connectParent();
    if (changed.has('nativeAnchor')) {
      if (this.nativeAnchor) this._cameraFrame();
      else {
        this._cameraMoving = false;
        this._orbitPress = undefined;
        this.removeAttribute('data-hp-routes-suspended');
      }
    }
    if (this._endpointSetDirty || markerInputsChanged) this._syncEndpointOwnership();
    this.toggleAttribute('data-tooltip-owner', !!this._hovered);
    if (this._hovered) this.setAttribute('data-tooltip-owner', this._hovered);
    this._scheduleLayout();
    if (!this._hovered) this.onLayout?.();
  }

  private _stopLayout(): void {
    cancelAnimationFrame(this._layoutFrame);
    this._layoutFrame = 0;
    this._layoutResize?.disconnect();
    this._layoutResize = undefined;
    window.removeEventListener('resize', this._scheduleLayout);
    window.removeEventListener('scroll', this._scheduleLayout, true);
  }

  private _scheduleLayout = (): void => {
    if (!this.isConnected || !this._hovered || this._cameraMoving) return;
    if (!this._layoutResize && typeof ResizeObserver !== 'undefined') {
      this._layoutResize = new ResizeObserver(this._scheduleLayout);
      this._layoutResize.observe(this);
      const stage = (this.getRootNode() as ShadowRoot).querySelector('.stage');
      if (stage) this._layoutResize.observe(stage);
      window.addEventListener('resize', this._scheduleLayout);
      window.addEventListener('scroll', this._scheduleLayout, true);
    }
    if (this._layoutFrame) return;
    this._layoutFrame = requestAnimationFrame(() => {
      this._layoutFrame = 0;
      if (!this.isConnected || !this._hovered || this._cameraMoving) return;
      const width = this.clientWidth || this._parent?.clientWidth || 1;
      const height = this.clientHeight || this._parent?.clientHeight || 1;
      if (width !== this._renderSize.width || height !== this._renderSize.height) {
        // A real resize changes SVG user units and marker centres together.
        // Re-render only this overlay before DOM fitting, never the card/scan.
        this.requestUpdate();
        return;
      }
      // The SVG and HTML cameras can have different budgeted anchors. Read
      // current LED paint, not a stale icon or a second model/frame cache.
      if (this._currentGeometryKey(width, height) !== this._geometryKey) {
        this.requestUpdate();
        return;
      }
      this._clipRouteCopies();
      this._maskNativeCores(width, height);
      this._fitParentCaptions();
      // The first visible frame uses the newly measured routes and masks.
      // On release the hover owner can return later than the camera event;
      // give newly mounted route layers an initial zero-opacity style, too.
      if (this.hasAttribute('data-hp-routes-suspended')) {
        for (const layer of this.renderRoot.querySelectorAll('svg[data-hp-route-layer]')) {
          if (getComputedStyle(layer).opacity !== '0') {
            this._scheduleLayout();
            return;
          }
        }
        this.removeAttribute('data-hp-routes-suspended');
      }
      this.onLayout?.();
    });
  };

  /** DOM-only layout, not a card render or network refresh. */
  private _fitParentCaptions(): void {
    const stage = (this.getRootNode() as ShadowRoot).querySelector('.stage')?.getBoundingClientRect();
    if (!stage) return;
    const layer = this.getBoundingClientRect();
    const scaleX = this.clientWidth ? layer.width / this.clientWidth : 1;
    const scaleY = this.clientHeight ? layer.height / this.clientHeight : 1;
    if (scaleX <= 0 || scaleY <= 0) return;
    const left = Math.max(0, stage.left) + 8;
    const right = Math.min(window.innerWidth, stage.right) - 8;
    const top = Math.max(0, stage.top) + 8;
    const bottom = Math.min(window.innerHeight, stage.bottom) - 8;
    const endpoint = this._position(this._originMarkerId, this._renderSize.width, this._renderSize.height);
    const marker = endpoint?.led
      ? [...this.renderRoot.querySelectorAll<HTMLElement>('[data-hp="zigbee-topology-led-anchor"]')]
        .find(node => node.dataset.id === this._originMarkerId)?.getBoundingClientRect()
      : this._marker(this._originMarkerId)?.getBoundingClientRect();
    const blockers: TipRect[] = [...this.renderRoot.querySelectorAll<HTMLElement>('.remote,.route-status')]
      .map((node) => node.getBoundingClientRect());
    if (marker) blockers.push(marker);
    for (const caption of this.renderRoot.querySelectorAll<HTMLElement>('.parent-bubble')) {
      caption.style.marginLeft = '0px';
      caption.style.marginTop = '0px';
      caption.style.maxWidth = `${Math.max(1, Math.min(300, (right - left) / scaleX))}px`;
      let rect = caption.getBoundingClientRect();
      const placement = () => placeDeviceTooltip({
        preferred: { x: rect.left, y: rect.top },
        size: rect, bounds: { left, top, right, bottom, width: right - left, height: bottom - top },
        blockers, edge: 0, gap: 8,
      });
      let position = placement();
      if (!position && right > left) {
        caption.style.maxWidth = `${(right - left) / scaleX}px`;
        rect = caption.getBoundingClientRect();
        position = placement();
      }
      const dx = (position?.left ?? Math.max(left, Math.min(rect.left, right - rect.width))) - rect.left;
      const dy = (position?.top ?? Math.max(top, Math.min(rect.top, bottom - rect.height))) - rect.top;
      caption.style.marginLeft = `${dx / scaleX}px`;
      caption.style.marginTop = `${dy / scaleY}px`;
      blockers.push({ left: rect.left + dx, right: rect.right + dx,
        top: rect.top + dy, bottom: rect.bottom + dy, width: rect.width, height: rect.height });
      // Keep the short outgoing arrow attached to the nearest label edge after
      // a long caption wraps/shifts at the stage boundary.
      const line = this.renderRoot.querySelector<SVGLineElement>(
        `[data-parent-index="${caption.dataset.parentIndex}"][data-hp="zigbee-topology-parent-line"]`,
      );
      if (!line) continue;
      const origin = { x: Number(line.getAttribute('x1')), y: Number(line.getAttribute('y1')) };
      const screenOrigin = { x: layer.left + origin.x * scaleX, y: layer.top + origin.y * scaleY };
      const point = {
        x: (Math.max(rect.left + dx, Math.min(screenOrigin.x, rect.right + dx)) - layer.left) / scaleX,
        y: (Math.max(rect.top + dy, Math.min(screenOrigin.y, rect.bottom + dy)) - layer.top) / scaleY,
      };
      for (const part of this.renderRoot.querySelectorAll<SVGLineElement>(
        `line[data-parent-index="${caption.dataset.parentIndex}"]`,
      )) { part.setAttribute('x2', String(point.x)); part.setAttribute('y2', String(point.y)); }
      const arrow = zigbeeArrowGeometry(origin, point,
        endpoint ? this._markerClearance(endpoint, point) : 0, 0, 'toward-neighbor');
      for (const polygon of this.renderRoot.querySelectorAll<SVGPolygonElement>(
        `polygon[data-parent-index="${caption.dataset.parentIndex}"]`,
      )) polygon.setAttribute('points', arrow ? this._points(arrow.points) : '');
    }
  }

  /** #808/#829: routes paint over the passive battery and the value badge of
   *  their own endpoints too. An endpoint marker rises above the route layer
   *  as a whole (#464), so the route copy one level higher is clipped to those
   *  frames only; cores and captions keep their order (#792 AC7). A battery
   *  frame keeps 2px for its drop shadow; a badge gets none, since only the
   *  flex gap (0.1 of the core) separates it from the core. DOM-only, inside
   *  the existing layout frame. */
  private _clipRouteCopies(): void {
    const clip = this.renderRoot.querySelector<SVGClipPathElement>('#hp-zigbee-route-clip');
    if (!clip) return;
    const layer = this.getBoundingClientRect();
    const scaleX = this.clientWidth ? layer.width / this.clientWidth : 1;
    const scaleY = this.clientHeight ? layer.height / this.clientHeight : 1;
    const boxes = scaleX > 0 && scaleY > 0 ? [...this._endpointElements]
      .flatMap((marker) => [...marker.querySelectorAll('.device-battery, .value-badge')])
      .map((node) => ({ rect: node.getBoundingClientRect(), pad: node.classList.contains('value-badge') ? 0 : 2 }))
      .filter(({ rect }) => rect.width > 0 && rect.height > 0)
      .map(({ rect, pad }) => [(rect.left - layer.left) / scaleX - pad, (rect.top - layer.top) / scaleY - pad,
        rect.width / scaleX + 2 * pad, rect.height / scaleY + 2 * pad].map((value) => value.toFixed(2))) : [];
    const key = boxes.join(';');
    if (clip.dataset.boxes === key) return;
    clip.dataset.boxes = key;
    clip.replaceChildren(...boxes.map(([x, y, width, height]) => {
      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      for (const [name, value] of Object.entries({ x, y, width, height })) rect.setAttribute(name, value);
      return rect;
    }));
  }

  private _maskNativeCores(width: number, height: number): void {
    if (!this.nativeCores) return;
    const layer = this.getBoundingClientRect();
    if (!(layer.width > 0 && layer.height > 0)) return;
    const hulls = this.nativeCores(this._desiredEndpointIds);
    const coordinates = hulls.map(hull => hull.map(([x, y]) =>
      [(x-layer.left)*width/layer.width, (y-layer.top)*height/layer.height]
        .map(n => n.toFixed(2)).join(',')).join(' '));
    const signature = coordinates.join(';');
    for (const mask of this.renderRoot.querySelectorAll<SVGMaskElement>('[data-hp-native-core-mask]')) {
      if (mask.dataset.cores === signature) continue;
      mask.dataset.cores = signature;
      for (const old of mask.querySelectorAll('polygon')) old.remove();
      for (const points of coordinates) {
        const node = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
        node.setAttribute('fill', 'black');
        node.setAttribute('points', points);
        mask.append(node);
      }
    }
  }

  private _acceptRuntime(next: ZigbeeTopologyRuntimeSnapshot): void {
    if (next.revision === this._runtime.revision
        && next.topologies === this._runtime.topologies && next.states === this._runtime.states) return;
    this._setDesiredEndpointIds([]);
    this._clearEndpointOwnership();
    this._endpointSetDirty = false;
    this._runtime = next;
    this._mappedMemo = undefined;
    this._scheduleStaleUpdate();
    this.requestUpdate();
  }

  // Age changes without a new HA event; redraw once at expiry, never fetch.
  private _scheduleStaleUpdate(): void {
    clearTimeout(this._staleTimer);
    if (!this.isConnected || this.hass?.user?.is_admin !== true) return;
    const now = Date.now();
    const expiry = this._runtime.topologies.map((item) => item.obtainedAt + TOPOLOGY_STALE_MS + 1)
      .filter((value) => value > now);
    if (expiry.length) this._staleTimer = setTimeout(() => {
      if (!this.isConnected) return;
      this.requestUpdate();
      this._scheduleStaleUpdate();
    }, Math.min(...expiry) - now);
  }

  private _connectParent(): void {
    const parent = this.parentElement;
    if (!parent || parent === this._parent) return;
    this._disconnectParent();
    this._parent = parent;
    this._eventRoot = parent.closest<HTMLElement>('.stage') || parent;
    this._eventRoot.addEventListener('pointerover', this._pointerOver);
    this._eventRoot.addEventListener('pointerout', this._pointerOut);
    this._eventRoot.addEventListener('pointerleave', this._pointerLeave);
    this._eventRoot.addEventListener('pointerdown', this._pointerDown, true);
    this._eventRoot.addEventListener('pointerup', this._pointerEnd, true);
    this._eventRoot.addEventListener('pointercancel', this._pointerEnd, true);
    this._eventRoot.addEventListener('hp-3d-route-frame', this._cameraFrame);
    if (this._eventRoot.hasAttribute('data-hp-3d-routes-moving')) this._cameraFrame();
    if (typeof MutationObserver !== 'undefined') {
      this._markerObserver = new MutationObserver((records) => {
        // Camera roots and the zoom badge can mutate on every frame. Their
        // transform already moves the routes, including copied LED geometry.
        const relevant = records.filter(record => {
          const target = record.target as Element;
          return (target !== parent && parent.contains(target))
            || (target === parent && record.type === 'childList')
            || target.matches?.('.led-hit, .led-strip, .iso-led-plane');
        });
        if (!relevant.length) return;
        const childrenChanged = relevant.some(record => record.type === 'childList');
        if (childrenChanged) this._syncEndpointOwnership();
        if (childrenChanged || relevant.some(record => record.attributeName === 'data-hp-device-hover')) {
          this._adoptPointerHover();
        }
        this._scheduleLayout();
      });
      this._markerObserver.observe(this._eventRoot, { childList: true, attributes: true, subtree: true,
        attributeFilter: ['style', 'data-hp-device-hover', 'd', 'transform', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray'] });
    }
    this._syncEndpointOwnership();
    this._adoptPointerHover();
  }

  private _cameraFrame = (): void => {
    if (!this.nativeAnchor) return;
    const moving = !!this._eventRoot?.hasAttribute('data-hp-3d-routes-moving');
    const ended = this._cameraMoving && !moving;
    this._cameraMoving = moving;
    if (moving) this.setAttribute('data-hp-routes-suspended', '');
    else if (ended || this._hovered) this.requestUpdate();
  };

  private _adoptPointerHover(): void {
    const host = (this.getRootNode() as ShadowRoot).host;
    const id = host?.hasAttribute('data-pointer-hover')
      ? this._eventRoot?.querySelector<HTMLElement | SVGElement>('[data-hp-device-hover]')?.dataset.id || '' : '';
    if (id === this._hovered) return;
    if (!id) { this._clear(); return; }
    this._hovered = id;
    this.requestUpdate();
  }

  private _disconnectParent(): void {
    this._eventRoot?.removeEventListener('pointerover', this._pointerOver);
    this._eventRoot?.removeEventListener('pointerout', this._pointerOut);
    this._eventRoot?.removeEventListener('pointerleave', this._pointerLeave);
    this._eventRoot?.removeEventListener('pointerdown', this._pointerDown, true);
    this._eventRoot?.removeEventListener('pointerup', this._pointerEnd, true);
    this._eventRoot?.removeEventListener('pointercancel', this._pointerEnd, true);
    this._eventRoot?.removeEventListener('hp-3d-route-frame', this._cameraFrame);
    this._markerObserver?.disconnect();
    this._markerObserver = undefined;
    this._clearEndpointOwnership();
    this._parent = undefined;
    this._eventRoot = undefined;
    this._cameraMoving = false;
    this._orbitPress = undefined;
    this.removeAttribute('data-hp-routes-suspended');
  }

  private _deviceFromEvent(event: Event): HTMLElement | SVGElement | null {
    for (const value of event.composedPath()) {
      if ((value instanceof HTMLElement || value instanceof SVGElement) && value.dataset.hp === 'device') return value;
    }
    return null;
  }

  private _mouseAllowed(event: PointerEvent): boolean {
    const root = this.getRootNode() as ShadowRoot;
    return event.pointerType === 'mouse' && root.host?.hasAttribute?.('data-pointer-hover');
  }

  private _pointerOver = (event: PointerEvent): void => {
    if (!this._mouseAllowed(event)) { this._clear(); return; }
    // The existing hit owner has already selected the nearest physical LED
    // under this native pointer; DOM paint order is not another hit resolver.
    const device = this._eventRoot?.querySelector<HTMLElement | SVGElement>('[data-hp-device-hover]')
      || this._deviceFromEvent(event);
    const id = device?.dataset.id || '';
    if (id && id !== this._hovered) { this._hovered = id; this.requestUpdate(); }
  };

  private _pointerOut = (event: PointerEvent): void => {
    const from = this._deviceFromEvent(event);
    if (!from || from.dataset.id !== this._hovered) return;
    const related = event.relatedTarget instanceof Element
      ? event.relatedTarget.closest<HTMLElement | SVGElement>('[data-hp="device"]') : null;
    if (related?.dataset.id === this._hovered) return;
    this._clear();
  };

  private _pointerDown = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') {
      this._orbitPress = undefined;
      this._clear();
    } else if (this.nativeAnchor && this._hovered && event.button === 0) {
      this._orbitPress = event.pointerId;
    }
  };

  private _pointerEnd = (event: PointerEvent): void => {
    if (event.pointerId !== this._orbitPress) return;
    this._orbitPress = undefined;
    this.requestUpdate();
  };

  private _pointerLeave = (): void => {
    this._orbitPress = undefined;
    this._clear();
    this.requestUpdate();
  };

  private _clear(): void {
    this.removeAttribute('data-tooltip-owner');
    this._stopLayout();
    this._setDesiredEndpointIds([]);
    this._clearEndpointOwnership();
    this._endpointSetDirty = false;
    if (!this._hovered) return;
    this._hovered = '';
    this.requestUpdate();
  }

  private _setDesiredEndpointIds(ids: Iterable<string>): void {
    const next = new Set(ids);
    if (next.size === this._desiredEndpointIds.size
        && [...next].every((id) => this._desiredEndpointIds.has(id))) return;
    this._desiredEndpointIds = next;
    this._endpointSetDirty = true;
  }

  private _marker(id: string): HTMLElement | SVGPathElement | null {
    return [...(this._eventRoot?.querySelectorAll<HTMLElement | SVGPathElement>(
      '.dev[data-hp="device"][data-id], .led-hit[data-hp="device"][data-id]') || [])]
      .find((item) => item.dataset.id === id) || null;
  }

  private _clearEndpointOwnership(): void {
    for (const marker of this._endpointElements) marker.removeAttribute(ENDPOINT_ATTRIBUTE);
    for (const marker of this._eventRoot?.querySelectorAll(`[${ENDPOINT_ATTRIBUTE}]`) || []) {
      marker.removeAttribute(ENDPOINT_ATTRIBUTE);
    }
    this._endpointElements.clear();
  }

  private _syncEndpointOwnership(): void {
    const next = new Set<Element>();
    for (const id of this._desiredEndpointIds) {
      const marker = this._marker(id);
      if (marker) next.add(marker);
      if (marker instanceof SVGPathElement) {
        const badge = [...(this._parent?.querySelectorAll<HTMLElement>('[data-led-badge]') || [])]
          .find(node => node.dataset.ledBadge === id);
        if (badge) next.add(badge);
      }
    }
    for (const marker of this._endpointElements) {
      if (!next.has(marker)) marker.removeAttribute(ENDPOINT_ATTRIBUTE);
    }
    for (const marker of this._eventRoot?.querySelectorAll(`[${ENDPOINT_ATTRIBUTE}]`) || []) {
      if (!next.has(marker)) marker.removeAttribute(ENDPOINT_ATTRIBUTE);
    }
    for (const marker of next) {
      if (!this._endpointElements.has(marker) || !marker.hasAttribute(ENDPOINT_ATTRIBUTE)) {
        marker.setAttribute(ENDPOINT_ATTRIBUTE, '');
      }
    }
    this._endpointElements = next;
    this._endpointSetDirty = false;
  }

  private _position(id: string, width: number, height: number): MarkerPosition | null {
    const marker = this._marker(id);
    if (!marker) return null;
    if (this.nativeAnchor) {
      const led = marker instanceof SVGPathElement;
      const point = this.nativeAnchor(id, led);
      const layer = this.getBoundingClientRect();
      const scaleX = layer.width / width, scaleY = layer.height / height;
      if (!point || !(scaleX > 0 && scaleY > 0)) return null;
      const x = (point[0] - layer.left) / scaleX, y = (point[1] - layer.top) / scaleY;
      if (led) return { x, y, width: ZIGBEE_LED_HALO_RADIUS * 2, height: ZIGBEE_LED_HALO_RADIUS * 2,
        led: { scaleX, scaleY } };
      const rect = marker.querySelector('.device-core')?.getBoundingClientRect() ?? marker.getBoundingClientRect();
      return { x, y, width: rect.width / scaleX, height: rect.height / scaleY };
    }
    if (marker instanceof SVGPathElement) return readZigbeeLedEndpoint(marker, this);
    const x = Number.parseFloat(marker.style.left);
    const y = Number.parseFloat(marker.style.top);
    const rect = marker.getBoundingClientRect();
    return Number.isFinite(x) && Number.isFinite(y)
      ? { x: x * width / 100, y: y * height / 100, width: rect.width, height: rect.height } : null;
  }

  private _targetText(target: ZigbeeParentTarget): string {
    if (target.kind === 'remote-space') {
      const title = this.spaces?.find((space) => space.id === target.spaceId)?.title;
      const space = (typeof title === 'string' && title.trim())
        || topologyT(langOf(this.hass), 'route_other_space');
      return target.deviceName?.trim()
        ? topologyT(langOf(this.hass), 'route_other_space_named', { space, name: target.deviceName.trim() })
        : space;
    }
    if (target.kind === 'unplaced-coordinator') return topologyT(langOf(this.hass), 'route_coordinator_not_on_plan');
    return target.deviceName
      ? topologyT(langOf(this.hass), 'route_device_not_on_plan_named', { name: target.deviceName })
      : topologyT(langOf(this.hass), 'route_device_not_on_plan');
  }

  private _markerClearance(position: MarkerPosition, toward?: ZigbeePixelPoint): number {
    return zigbeeEndpointClearance(position, toward);
  }

  private _currentGeometryKey(width: number, height: number): string {
    return JSON.stringify([...this._desiredEndpointIds].map(id => [id, this._position(id, width, height)]));
  }

  private _ledParticipant(id: string, position: MarkerPosition, index: number) {
    const paint = position.led!;
    if (!('d' in paint)) return nothing;
    const ring = `hp-zigbee-led-ring-${index}`, hollow = `hp-zigbee-led-off-${index}`;
    const path = (stroke: string, width: number) => svg`<path d=${paint.d} stroke=${stroke} stroke-width=${width}></path>`;
    return svg`<g data-hp="zigbee-topology-led-participant" data-id=${id} transform=${paint.transform}
      fill="none" stroke-linecap="round" stroke-linejoin="round">
      <defs>
        <mask id=${ring} maskUnits="userSpaceOnUse" x=${paint.bounds.x} y=${paint.bounds.y}
          width=${paint.bounds.width} height=${paint.bounds.height}>
          ${path('white', paint.thickness * 1.7)}${path('black', paint.thickness)}
        </mask>
        ${paint.hollow ? svg`<mask id=${hollow} maskUnits="userSpaceOnUse" x=${paint.bounds.x} y=${paint.bounds.y}
          width=${paint.bounds.width} height=${paint.bounds.height}>
          ${path('white', paint.thickness)}${path('black', paint.thickness / 2)}
        </mask>` : nothing}
      </defs>
      <path class="led-highlight" d=${paint.d} stroke="rgba(120,190,220,.82)" stroke-width=${paint.thickness * 1.7}
        mask="url(#${ring})"></path>
      <path d=${paint.d} stroke=${paint.outline} stroke-width=${paint.thickness}
        stroke-dasharray=${paint.dash ?? nothing} mask=${paint.hollow ? `url(#${hollow})` : nothing}></path>
      <path d=${paint.d} stroke=${paint.core} stroke-width=${paint.thickness / 2}
        stroke-opacity=${paint.opacity} stroke-dasharray=${paint.dash ?? nothing}></path>
    </g>`;
  }

  private _points(points: readonly ZigbeePixelPoint[]): string {
    return points.map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(' ');
  }

  private _route(origin: ZigbeePixelPoint, point: ZigbeePixelPoint, lqi: number | undefined,
    direction: 'toward-neighbor' | 'toward-origin',
    arrow: ReturnType<typeof zigbeeArrowGeometry>, parent = false, parentIndex?: number, copy = false) {
    const color = zigbeeLinkColor(lqi);
    const outline = Number.isFinite(this.zoom) && this.zoom > 0 ? this.zoom : 1;
    return svg`${lqi === undefined ? svg`<line class="link-casing" data-hp=${copy ? nothing : 'zigbee-topology-line-casing'}
      data-parent-index=${parentIndex ?? nothing} x1=${origin.x} y1=${origin.y} x2=${point.x} y2=${point.y}
      stroke="#000000" stroke-width=${2 + 2 * outline} data-direction=${direction}></line>` : nothing}
      <line class=${parent ? 'parent-route' : 'link-core'}
        data-hp=${copy ? nothing : parent ? 'zigbee-topology-parent-line' : 'zigbee-topology-line'}
        data-parent-index=${parentIndex ?? nothing} x1=${origin.x} y1=${origin.y} x2=${point.x} y2=${point.y}
        stroke=${color} stroke-width=${lqi === undefined ? 2 : 2.2} data-direction=${direction}></line>
      ${arrow ? svg`<polygon class="route-arrow"
        data-hp=${copy ? nothing : parent ? 'zigbee-topology-parent-arrow' : 'zigbee-topology-arrow'}
        data-parent-index=${parentIndex ?? nothing} data-direction=${direction} points=${this._points(arrow.points)} fill=${color}
        stroke=${lqi === undefined ? '#000000' : nothing} stroke-width=${lqi === undefined ? 2 * outline : nothing}
        stroke-linejoin="round" paint-order="stroke fill"></polygon>` : nothing}`;
  }

  protected render() {
    const topology = this._renderTopology();
    // A native pointerout can run before the first drag move starts the
    // camera. Keep the route ink through that handoff, not its hover owner.
    const holdInk = this.nativeAnchor && (this._cameraMoving || this._orbitPress !== undefined && !this._hovered);
    return html`${holdInk ? noChange : topology?.routes ?? nothing}${topology?.details ?? nothing}`;
  }

  private _renderTopology() {
    // Capture even an empty/loading render: an unchanged empty overlay must
    // not schedule RAF → requestUpdate forever while no provider data exists.
    const width = this.clientWidth || this._parent?.clientWidth || 1;
    const height = this.clientHeight || this._parent?.clientHeight || 1;
    this._renderSize = { width, height };
    this._geometryKey = this._currentGeometryKey(width, height);
    // #627: the ru/de/fr topology strings are a lazy chunk. Request it once on
    // mount — before the first hover can paint a label — and draw nothing
    // until it settled (ready or bounded English fallback).
    const lang = langOf(this.hass);
    if (TOPOLOGY_LANGUAGE_RUNTIME.state(lang) === 'pending') {
      void TOPOLOGY_LANGUAGE_RUNTIME.ensure(lang).then(() => {
        if (this.isConnected) this.requestUpdate();
      });
      this._setDesiredEndpointIds([]);
      return;
    }
    if (this.hass?.user?.is_admin !== true || !this._hovered || !this.registry || !this._runtime.topologies.length) {
      this._setDesiredEndpointIds([]);
      return;
    }
    const memo = memoizeTopologies(this._mappedMemo, {
      topologies: this._runtime.topologies, revision: this._runtime.revision,
      devices: this.devices, registry: this.registry,
      owner: this.hass?.connection || this.hass, userIdentity: zigbeeTopologyUserIdentity(this.hass),
    });
    this._mappedMemo = memo;
    const mapped = memo.mapped;
    // Removing a configured topic hides its routes without deleting its durable map.
    const configured = this.z2mTopics.length ? this.z2mTopics : ['zigbee2mqtt'];
    const selected = mapped.filter(({ topology }) => topology.provider !== 'z2m'
      || configured.includes(topology.instanceId));
    const hover = resolveMappedTopologyHover(selected, this.currentSpace, this._hovered);
    const originRemote = !!hover.originSpace && hover.originSpace !== this.currentSpace;
    this._originMarkerId = originRemote ? this._hovered : hover.originMarkerId || this._hovered;
    const origin = this._position(this._originMarkerId, width, height);
    if (!origin) {
      // The first native render may not have copied yet. Keep the pointer
      // owner so the paint notification can resolve its actual location.
      if (this.nativeAnchor) this._setDesiredEndpointIds([]);
      else this._clear();
      return;
    }
    const lines = hover.lines.map((line) => ({
      ...line,
      point: this._position(line.neighborMarkerId, width, height),
    })).filter((line) => !!line.point).map((line) => {
      const arrow = line.routeDirection ? zigbeeArrowGeometry(
        origin, line.point!, this._markerClearance(origin, line.point!), this._markerClearance(line.point!, origin),
        line.routeDirection,
      ) : null;
      return { ...line, arrow };
    });
    const placeLeft = origin.x > width / 2;
    const bubbleGap = this._markerClearance(origin) + 18;
    const bubbles = hover.parentTargets.map((target, index) => {
      const offset = (index - (hover.parentTargets.length - 1) / 2) * 30;
      const point = {
        x: origin.x + (placeLeft ? -bubbleGap : bubbleGap),
        y: Math.max(14, Math.min(height - 14, origin.y + offset)),
      };
      return { target, point, arrow: zigbeeArrowGeometry(
        origin, point, this._markerClearance(origin, point), 0, 'toward-neighbor',
      ) };
    });
    const involved = selected.filter((item) => item.hoverNodes.get(this._hovered)
      ?.some((alias) => alias.space === this.currentSpace));
    const providerStates = involved.map(({ topology }) => {
      const key = topology.provider === 'zha' ? 'zha' : `z2m:${topology.instanceId}`;
      return this._runtime.states[key];
    });
    const stale = providerStates.some((state) => state?.stale)
      || involved.some(({ topology }) => Date.now() - topology.obtainedAt > TOPOLOGY_STALE_MS);
    const status = [
      hover.outgoing === 'unknown' ? topologyT(lang, 'route_unknown') : '',
      providerStates.some((state) => state?.phase === 'error') ? topologyT(lang, 'error_provider') : '',
      providerStates.some((state) => state?.phase === 'loading') ? topologyT(lang, 'status_loading') : '',
      hover.outgoing !== 'not-zigbee' && stale ? topologyT(lang, 'route_stale') : '',
      // #1158: without a displayed connection, route_unknown is sufficient.
      hover.showIncomplete && lines.length > 0 ? topologyT(lang, 'route_partial') : '',
    ].filter(Boolean).join(' · ');
    this._setDesiredEndpointIds(!originRemote && (lines.length || bubbles.length || hover.remoteCount)
      ? [
        this._originMarkerId,
        ...lines.map((line) => line.neighborMarkerId),
      ] : []);
    this._geometryKey = this._currentGeometryKey(width, height);
    const leds = [...this._desiredEndpointIds].map(id => ({ id, point: this._position(id, width, height) }))
      .filter((item): item is { id: string; point: MarkerPosition } => !!item.point?.led);
    const routes = (copy: boolean) => [
      ...lines.map((line) => this._route(origin, line.point!, line.lqi, line.routeDirection, line.arrow,
        false, undefined, copy)),
      ...(!originRemote ? bubbles : []).map((bubble, index) => this._route(origin, bubble.point, bubble.target.lqi, 'toward-neighbor',
        bubble.arrow, true, index, copy)),
    ];
    const mask = (id: string) => this.nativeCores ? svg`<mask id=${id} data-hp-native-core-mask
      maskUnits="userSpaceOnUse" x="0" y="0" width=${width} height=${height}>
      <rect x="0" y="0" width=${width} height=${height} fill="white"></rect>
    </mask>` : nothing;
    const useMask = (id: string) => this.nativeCores ? `url(#${id})` : nothing;
    return { routes: lines.length || bubbles.length ? svg`<svg data-hp-route-layer viewBox="0 0 ${width} ${height}" preserveAspectRatio="none"
        aria-hidden="true" data-hp="zigbee-topology-lines">${mask('hp-zigbee-native-core-mask')}
        <g mask=${useMask('hp-zigbee-native-core-mask')}>${routes(false)}</g></svg>
      <svg class="over-battery" data-hp-route-layer viewBox="0 0 ${width} ${height}" preserveAspectRatio="none"
        aria-hidden="true" data-hp="zigbee-topology-lines-over-battery">
        <clipPath id="hp-zigbee-route-clip"></clipPath>
        ${mask('hp-zigbee-native-copy-core-mask')}
        <g mask=${useMask('hp-zigbee-native-copy-core-mask')} clip-path="url(#hp-zigbee-route-clip)">${routes(true)}</g>
      </svg>` : nothing, details: html`
      ${leds.length ? svg`<svg class="led-participants" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none"
        aria-hidden="true">${leds.map(({ id, point }, index) => this._ledParticipant(id, point, index))}</svg>` : nothing}
      ${leds.map(({ id, point }) => html`<div class="halo" data-hp="zigbee-topology-led-anchor" data-id=${id}
        style="left:${point.x}px;top:${point.y}px;width:${point.width}px;height:${point.height}px;transform:translate(-50%,-50%) scale(${1 / point.led!.scaleX},${1 / point.led!.scaleY})"></div>`)}
      ${lines.filter(line => !line.point!.led).map((line) => html`<div class="halo" data-hp="zigbee-topology-neighbor"
        data-id=${line.neighborMarkerId} style="left:${line.point!.x}px;top:${line.point!.y}px;width:${line.point!.width * 1.22}px;height:${line.point!.height * 1.22}px"></div>`)}
      ${bubbles.map((bubble, index) => html`<div class="parent-bubble ${placeLeft ? 'left' : 'right'}"
        data-parent-index=${index} data-hp="zigbee-topology-parent-bubble" data-kind=${bubble.target.kind}
        style="left:${bubble.point.x}px;top:${bubble.point.y}px">${this._targetText(bubble.target)}</div>`)}
      ${hover.remoteCount ? html`<div class="remote" data-hp="zigbee-topology-remote"
        style="left:${origin.x}px;top:${origin.y}px">${topologyT(
          langOf(this.hass), 'remote_count', { n: hover.remoteCount },
        )}</div>` : nothing}
      ${status ? html`<div class="route-status" data-hp="zigbee-topology-status" data-outgoing=${hover.outgoing}
        style="left:${origin.x}px;top:${origin.y + this._markerClearance(origin)}px">${status}</div>` : nothing}
    ` };
  }
}

/** Registration is an installation side effect, only after entry/build/owner checks. */
export function installZigbeeTopologyOverlay(): true {
  const current = customElements.get('hp-zigbee-topology-overlay') as
    (CustomElementConstructor & { buildFingerprint?: string }) | undefined;
  if (current && current.buildFingerprint !== ZIGBEE_OVERLAY_FINGERPRINT) {
    throw new ViewRuntimeFingerprintMismatch('registered Zigbee overlay belongs to another build');
  }
  if (!current) customElements.define('hp-zigbee-topology-overlay', HpZigbeeTopologyOverlay);
  return true;
}
