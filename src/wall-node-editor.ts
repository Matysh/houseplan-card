/** Lazy node editor: capture and handles are Select-only, Undo/Redo of its commands is not (#843).
 * Preview has no route into a config/history writer. */
import { centimetresPerCell } from './physical-coordinates';
import { nothing, render, svg, type TemplateResult } from 'lit';
import { CANVAS_LIMIT, NORM_W, GRID_STEP_N } from './canvas-constants';
import { prepareWallNodeTopology, type WallNodeTopology } from './wall-node-topology';
import { canonicalizeConfigGeometryInPlace } from './coordinate-canonicalization';
import { applyNodeMove, pickWallNode, prepareNodeMove, resolveNodeMoveSnap, structuralNodeWalls,
  sameNodePoint, type NodeMoveIntent, type NodeMovePlan,
  type NodeMoveSpace, type NodePoint, type WallNode, type NodeMoveReason } from './wall-node-move';
import type { ServerConfig } from './types';
import type { NodePreviewScene } from './wall-node-preview';
import type { NodeWriteBasis } from './wall-node-write';
import { nodeDragRefusalKey } from './wall-node-refusal';
import { VISUAL_MITRE_LIMIT } from './wall-thickness';
import type { NodeDeleteIntent } from './wall-node-delete';
import { WallNodeDeleteMenu, type NodeDeleteMenuPort } from './wall-node-delete-menu';
import { encodePoint, readAuthoredPoint, decodePoint, pointToNumbers } from './plan-exact';
import { applyNodeMerge, pickNodeMergeTarget } from './wall-node-merge';
import { applyNodeAttach, prepareNodeAttach, type NodeAttachTarget } from './wall-node-attach';

function attachIdentity(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes].map(v => v.toString(16).padStart(2, '0')).join('');
  return 'node-attach-' + [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

/** `floor`: the target floor fingerprint this direction expects before it is sent (#843). */
export interface NodeMoveHistory { kind?: 'move'; beforeSpace: NodeMoveSpace; intent: NodeMoveIntent; direction: 'apply' | 'undo'; floor?: string }
export interface NodeDeleteHistory { kind: 'delete'; beforeSpace: NodeMoveSpace; intent: NodeDeleteIntent; direction: 'apply' | 'undo'; floor?: string }
export type NodeCommandHistory = NodeMoveHistory | NodeDeleteHistory;
export interface NodeEditorContext { enabled: boolean; space: string; revision: number; api: boolean; mergeApi?: boolean; attachApi?: boolean; stepCm?: number }
export interface WallNodeEditorPort {
  context(): NodeEditorContext;
  config(): ServerConfig | null;
  screenPoint(event: PointerEvent): NodePoint;
  unitsPerPixel(): number;
  hitRadius(unitsPerPixel: number): number;
  stage(): HTMLElement | null;
  root(): ParentNode;
  document: Document;
  text(key: string, params?: Record<string, string>): string;
  toast(text: string, id?: string): void;
  freezeViewport(): void;
  changed(): void;
  validate(space: NodeMoveSpace, before: NodeMoveSpace, final: boolean): boolean;
  refusal?(): string | null;
  paintOpportunity(): Promise<void>;
  write(history: NodeMoveHistory, basis: NodeWriteBasis | null): Promise<ServerConfig>;
  record(before: NodeMoveSpace, after: NodeMoveSpace, intent: NodeMoveIntent): void;
  /** #843: one Undo/Redo of the node command next in the shared history. */
  history(direction: 'undo' | 'redo'): Promise<void>;
  /** #843: the gesture's start; own accepted writes may advance its revision while it holds. */
  basis?(space: string): NodeWriteBasis;
  holds?(basis: NodeWriteBasis): boolean;
  dispose?(): void;
  scene?(space: NodeMoveSpace, before: NodeMoveSpace): NodePreviewScene | null;
  delete?: Omit<NodeDeleteMenuPort, 'topology' | 'busy' | 'setBusy' | 'document' | 'stage' | 'root' | 'changed' | 'text' | 'toast' | 'config'>;
}
interface Session {
  pointer: number; revision: number; basis: NodeWriteBasis | null; configIdentity: string; plan: NodeMovePlan;
  capture: HTMLElement; axis: string | null; target: NodePoint; guide: string | null;
  candidate: NodeMoveSpace | null; affected: string[]; invalid: NodeMoveReason | null;
  moved: boolean; released: boolean; outline: boolean;
  down: NodePoint; merge: WallNode | null; attach: NodeAttachTarget | null; ambiguousAttach: boolean;
  attachPicker: ReturnType<typeof prepareNodeAttach> | null;
}
interface PendingNodeMove {
  session: Session; point: NodePoint; axis: string | null; guide: string | null;
  merge: WallNode | null; attach: NodeAttachTarget | null; ambiguousAttach: boolean;
}
type NodePaintStyle = Partial<Record<'mask' | 'opacity' | 'transition', string>>;
interface NodePaintOverride { original: NodePaintStyle; applied: NodePaintStyle; requested: NodePaintStyle }
const nodePaintProperties = ['mask', 'opacity', 'transition'] as const;

/** Identical mask bounds/backing for every local ghost pass. */
const maskBound = CANVAS_LIMIT * NORM_W;
const nodeMask = (id: string, paths: unknown): TemplateResult => svg`<mask id=${id} maskUnits="objectBoundingBox"
  x="-10%" y="-10%" width="120%" height="120%" style="mask-type:luminance">
  <rect x=${-maskBound} y=${-maskBound} width=${2 * maskBound} height=${2 * maskBound} fill="white"/>${paths}</mask>`;
const nodePointText = (point: readonly number[]): string => point.map(v => v * NORM_W).join(' ');
const nodeMasonrySelector = '.wallbodies, .room-outline, .seg, .zerowall, .plan-snap-overlay, .hidden-wall-diagnostic, .physical-chrome, .physical-hit';

export class WallNodeEditor {
  private session: Session | null = null;
  private cache: { space: string; identity: string; data: WallNodeTopology | null } | null = null;
  private tail = false;
  private touched = new Map<SVGElement, NodePaintOverride>();
  private liveRoots: SVGGElement[] = [];
  private sourceGhost: SVGGElement | null = null;
  private sourceCoverage: { axis: string | null; affectedKey: string; unitPx: number; old: string[]; fixed: string[] } | null = null;
  private listening = true;
  private moveFrame: number | null = null;
  private pendingMove: PendingNodeMove | null = null;
  public busy = false;
  private readonly deleteMenu: WallNodeDeleteMenu | null;
  private readonly pagehide = (): void => { this.cancel(); this.port.dispose?.(); };
  constructor(private readonly port: WallNodeEditorPort) {
    this.deleteMenu = port.delete ? new WallNodeDeleteMenu({ ...port.delete,
      config: port.config, topology: () => this.nodes(), busy: () => this.busy || this.dragging,
      setBusy: value => { this.busy = value; }, document: port.document, stage: port.stage, root: port.root,
      changed: port.changed, text: port.text, toast: port.toast }) : null;
    port.document.defaultView?.addEventListener('pagehide', this.pagehide);
  }
  get dragging(): boolean { return !!this.session; }
  get preview(): { space: string; sp: NodeMoveSpace } | null {
    const s = this.session;
    return s?.moved && s.candidate ? { space: s.plan.source.id, sp: s.candidate } : null;
  }
  get activePointerId(): number | null { return this.session?.pointer ?? null; }
  /** Read-only snapshot of the candidate already admitted by native paint. */
  get dimensionContext():{before:NodeMoveSpace;candidate:NodeMoveSpace|null;moved:boolean}|null {
    const s=this.session;
    return s?{before:s.plan.source,candidate:s.invalid||s.outline?null:s.candidate,moved:s.moved}:null;
  }
  get invalid(): NodeMoveReason | null { return this.session?.invalid || null; }
  get unitsPerPixel(): number { return this.port.unitsPerPixel(); }

  private topologyInput() {
    const ctx = this.port.context(), config = this.port.config();
    const raw = config?.spaces.find(s => s.id === ctx.space) as NodeMoveSpace | undefined;
    if (!raw || !config) return null;
    const modelVersion = config.model_version;
    return { space: ctx.space, revision: ctx.revision, identity: JSON.stringify([modelVersion, raw]), raw, modelVersion };
  }

  /** Accepted only by the still current transition/space/geometry owner. */
  async prepareTopology(
    load: (modelVersion: ServerConfig['model_version'], raw: NodeMoveSpace) => Promise<WallNodeTopology | null | undefined>,
    owns: () => boolean,
  ): Promise<boolean> {
    const input = this.topologyInput();
    if (!input || !owns()) return false;
    if (this.cache?.space === input.space && this.cache.identity === input.identity) return true;
    const data = await load(input.modelVersion, input.raw), current = this.topologyInput();
    if (data === undefined || !owns() || !current || current.space !== input.space
      || current.revision !== input.revision || current.identity !== input.identity) return false;
    this.cache = { space: input.space, identity: input.identity, data };
    return true;
  }

  private nodes(): WallNodeTopology | null {
    const input = this.topologyInput();
    if (!input) return null;
    if (this.cache?.space === input.space && this.cache.identity === input.identity) return this.cache.data;
    // A legacy read/hover is never materialised into the authoritative carrier.
    // Its local snapshot is discarded on cancel; accepted edit migrates once.
    const data = prepareWallNodeTopology(input.modelVersion, input.raw);
    this.cache = { space: input.space, identity: input.identity, data };
    return this.cache.data;
  }

  private pick(data: WallNodeTopology, event: PointerEvent) {
    const units = this.port.unitsPerPixel();
    return pickWallNode(data.nodes, this.port.screenPoint(event), units, this.port.hitRadius(units));
  }

  /** Invoked by the existing capture-phase input owner, ahead of wall bodies. */
  guardEvent(event: Event): boolean {
    if (event.type === 'contextmenu' && this.deleteMenu && this.port.delete?.context().enabled && !this.dragging
        && (!(event as PointerEvent).pointerType || (event as PointerEvent).pointerType === 'mouse')
        && event.composedPath().includes(this.port.stage()!)) {
      const data = this.nodes(), ev = event as PointerEvent;
      const hit = data && this.pick(data, ev);
      if (hit && (hit.node || hit.ambiguous)) {
        event.preventDefault(); event.stopImmediatePropagation();
        this.deleteMenu.open(ev, hit.node?.point ?? null); return true;
      }
    }
    if (event.type === 'click' || event.type === 'contextmenu') {
      if (!this.tail || !event.composedPath().includes(this.port.stage()!)) return false;
      if (event.type === 'click' && (event as MouseEvent).detail === 0) return false;
      event.preventDefault(); event.stopImmediatePropagation(); return true;
    }
    const ev = event as PointerEvent;
    if (event.type === 'pointerdown') {
      this.tail = false;
      if (this.session && this.session.pointer !== ev.pointerId) { this.cancel(); return false; }
      return this.down(ev);
    }
    if (!this.session || this.session.pointer !== ev.pointerId) return false;
    if (event.type === 'pointermove') this.move(ev);
    else if (event.type === 'pointerup') void this.up(ev);
    else if (event.type === 'pointercancel' || event.type === 'lostpointercapture') {
      if (event.type !== 'lostpointercapture' || !this.session.released) this.cancel();
    } else return false;
    ev.preventDefault(); ev.stopImmediatePropagation(); return true;
  }

  private down(ev: PointerEvent): boolean {
    const ctx = this.port.context(), stage = this.port.stage();
    if (!stage || !ev.composedPath().includes(stage)) return false;
    if (ev.pointerType === 'mouse' && ev.button === 2 && this.deleteMenu && this.port.delete?.context().enabled) {
      const data = this.nodes();
      const hit = data && this.pick(data, ev);
      if (!hit || !hit.node && !hit.ambiguous) return false;
      // The native contextmenu opens separately. Right down never captures,
      // starts Move or reaches the stage's pan owner.
      ev.preventDefault(); ev.stopImmediatePropagation(); return true;
    }
    if (!ctx.enabled) return false;
    if (this.busy) { ev.preventDefault(); ev.stopImmediatePropagation(); return true; }
    if (ev.pointerType !== 'mouse' || ev.button !== 0 || !ev.isPrimary) return false;
    const data = this.nodes(); if (!data) return false;
    const hit = this.pick(data, ev);
    if (!hit.node && !hit.ambiguous) return false;
    // At a junction the centre dot still owns a node drag, but its larger
    // invisible mouse halo must not consume the surrounding column.
    if (hit.node && ev.composedPath().some(el => (el as Element).matches?.('[data-hp="wall-column"]'))) {
      const p = this.port.screenPoint(ev), q = hit.node.point;
      // Zero screen allowance gives the painted radius at this plan scale.
      const core = Math.max(this.port.hitRadius(0), 3 * this.port.unitsPerPixel());
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) > core) return false;
    }
    ev.preventDefault(); ev.stopImmediatePropagation();
    if (hit.ambiguous) { this.port.toast(this.port.text('node_move_ambiguous'), 'node_move_ambiguous'); return true; }
    if (!ctx.api) { this.port.toast(this.port.text('node_move_update_required'), 'node_move_update_required'); return true; }
    if (!hit.node!.supported) { this.port.toast(this.port.text('node_move_unsupported_junction'), 'node_move_unsupported_junction'); return true; }
    const splitIds: Record<string, string> = {};
    if (hit.node!.passing === 2) for (const wall of hit.node!.walls) if (!sameNodePoint(wall.a, hit.node!.point)
        && !sameNodePoint(wall.b, hit.node!.point)) {
      // randomUUID is secure-context-only; HA commonly runs on a LAN HTTP URL.
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
      const hex = [...bytes].map(v => v.toString(16).padStart(2, '0')).join('');
      splitIds[`${wall.kind}:${wall.id}`] = `${wall.kind}-${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
    const plan = prepareNodeMove(data.source, hit.node!, data.nodes, splitIds);
    this.session = { pointer: ev.pointerId, revision: ctx.revision, basis: this.port.basis?.(ctx.space) ?? null,
      configIdentity: JSON.stringify(this.port.config()), plan, capture: stage,
      axis: null, target: [...hit.node!.point], guide: null, candidate: null,
      affected: [], invalid: null, moved: false, released: false, outline: false,
      down: this.port.screenPoint(ev), merge: null, attach: null, ambiguousAttach: false,
      attachPicker: ctx.attachApi ? prepareNodeAttach(plan, attachIdentity()) : null };
    try { stage.setPointerCapture(ev.pointerId); } catch { this.session = null; return true; }
    // Capture-phase ownership bypasses the ordinary stage pointerdown, which
    // freezes the presented camera before a gesture (CANVAS §5).
    this.port.freezeViewport();
    // Freeze the already-presented production masonry once, before any live
    // candidate. This also preserves real opening cuts when no candidate can
    // be built. No room fill, opening symbol or editor handle is cloned.
    const ghost = this.sourceGhost = this.port.document.createElementNS('http://www.w3.org/2000/svg', 'g');
    ghost.classList.add('hp-node-source');
    ghost.style.opacity = '.35';
    ghost.style.mask = 'url(#hp-node-source-mask)';
    const selector = '.wallbodies, .room-outline, .seg, .zerowall, .zero-walls, .plan-snap-overlay';
    for (const element of this.port.root().querySelectorAll<SVGElement>(selector))
      if (!element.closest('[data-hp-node-live]') && !element.parentElement?.closest(selector)) {
      const clone = element.cloneNode(true) as SVGElement;
      if (clone.matches('.plan-snap-overlay')) for (const marker of clone.querySelectorAll('circle')) marker.remove();
      ghost.appendChild(clone);
    }
    stage.style.cursor = 'grabbing';
    // The X-axis prompt belongs to the bounded live layer. A card toast here
    // schedules a full-floor render after capture, inside the drag window.
    this.port.changed(); return true;
  }

  private current(s: Session): boolean {
    const ctx = this.port.context();
    if (this.session !== s || !ctx.enabled || ctx.space !== s.plan.source.id || !ctx.api
      || s.attachPicker && !ctx.attachApi) return false;
    // #843: an own accepted write (Save that waited or flew) advances the
    // revision of the very same floor; any other revision change retires.
    if (ctx.revision !== s.revision && !(s.basis && this.port.holds?.(s.basis))) return false;
    s.revision = ctx.revision; return true;
  }
  private move(ev: PointerEvent): void {
    const s = this.session; if (!s || s.released) return;
    // Resolve the cheap input now so X keeps its first unambiguous axis even
    // when several native events arrive before a frame. Only the last target
    // needs the expensive geometry/proof/paint pass.
    const axis = this.pendingMove?.session === s ? this.pendingMove.axis : s.axis;
    const raw = this.port.screenPoint(ev), units = this.port.unitsPerPixel();
    const origin = s.plan.node.point, current = s.plan.source.coordinate_version === 1;
    const position: NodePoint = !current ? raw
      : Math.hypot(raw[0] - s.down[0], raw[1] - s.down[1]) <= 3 * units ? origin
        : [origin[0] + (raw[0] - s.down[0]), origin[1] + (raw[1] - s.down[1])];
    const snapped = resolveNodeMoveSnap(s.plan, position, units, axis, this.port.context().stepCm);
    const merge = this.port.context().mergeApi ? pickNodeMergeTarget(s.plan, raw, units, snapped.axis, s.down) : null;
    const picked = merge ? null : s.attachPicker?.pick(raw, units, s.down);
    const attach = picked?.kind === 'target' ? picked.target : null;
    this.pendingMove = { session: s, ...snapped,
      ...(merge ? { point: merge.point, guide: null } : attach ? { point: attach.point, guide: null } : {}),
      merge, attach, ambiguousAttach: picked?.kind === 'ambiguous' };
    if (this.moveFrame !== null) return;
    const view = this.port.document.defaultView;
    if (!view) { this.cancel(); return; }
    const frame = view.requestAnimationFrame(() => {
      if (this.moveFrame !== frame) return;
      this.moveFrame = null;
      this.flushMove();
    });
    this.moveFrame = frame;
  }

  private clearMoveFrame(): void {
    if (this.moveFrame !== null) this.port.document.defaultView?.cancelAnimationFrame(this.moveFrame);
    this.moveFrame = null;
  }

  private flushMove(): void {
    this.clearMoveFrame();
    const pending = this.pendingMove; this.pendingMove = null;
    if (!pending) return;
    const s = pending.session;
    if (!this.current(s)) { if (this.session === s) this.cancel(); return; }
    const same = s.axis === pending.axis
      && s.target[0] === pending.point[0] && s.target[1] === pending.point[1] && s.merge?.nodeId === pending.merge?.nodeId
      && JSON.stringify(s.attach?.edge) === JSON.stringify(pending.attach?.edge) && s.ambiguousAttach === pending.ambiguousAttach;
    const guideChanged = s.guide !== pending.guide;
    s.axis = pending.axis; s.target = pending.point; s.guide = pending.guide; s.merge = pending.merge; s.attach = pending.attach; s.ambiguousAttach = pending.ambiguousAttach;
    // A repeated snapped position retains its exact accepted OR refused
    // candidate; pointer jitter cannot pay for geometry again.
    if (same) { if (guideChanged) this.port.changed(); return; }
    if (s.ambiguousAttach) {
      s.moved = true; s.invalid = 'merge_target'; s.candidate = null; s.affected = [];
      this.port.changed(); return;
    }
    if (s.merge || s.attach) {
      // Target selection is not a safety verdict. Paint a bounded outline and
      // keep all graph/physical validation out of held-pointer frames.
      s.moved = true; s.invalid = null; s.candidate = null;
      s.affected = s.plan.node.walls.map(w => `${w.kind}:${w.id}`);
      this.port.changed(); return;
    }
    const candidate = applyNodeMove(s.plan, s.target, s.axis);
    s.moved = !sameNodePoint(s.target, s.plan.node.point);
    s.invalid = candidate.ok ? null : candidate.reason;
    s.candidate = candidate.ok && candidate.changed ? candidate.space : null;
    if (s.candidate) canonicalizeConfigGeometryInPlace({
      model_version: s.candidate.plan_graph ? 11 : 10, spaces: [s.candidate],
    });
    s.affected = candidate.ok ? candidate.affected : [];
    if (s.candidate && !this.port.validate(s.candidate, s.plan.source, false)) s.invalid = 'invalid';
    // Invalid is the LAST resolved candidate, never the previous valid one.
    this.port.changed();
  }

  private async up(ev: PointerEvent): Promise<void> {
    const s = this.session; if (!s || s.released) return;
    // Native up can carry a final position without a move event. A plain
    // click inside the hit disk must not become a snapped ordinary move.
    const raw = this.port.screenPoint(ev);
    if (s.moved || this.pendingMove || Math.hypot(raw[0] - s.down[0], raw[1] - s.down[1]) > 3 * this.port.unitsPerPixel()) this.move(ev);
    this.flushMove();
    if (!this.current(s)) { this.cancel(); return; }
    s.released = true; this.tail = true;
    if (s.merge) {
      const result = applyNodeMerge(s.plan, s.merge.nodeId!, s.axis);
      s.invalid = result.ok ? null : result.reason;
      s.candidate = result.ok ? result.space : null;
      s.affected = result.ok ? result.affected : [];
    }
    if (s.attach) {
      const result = applyNodeAttach(s.plan, s.attach.edge);
      s.invalid = result.ok ? null : result.reason;
      s.candidate = result.ok ? result.space : null;
      s.affected = result.ok ? result.affected : [];
    }
    // Flush -> DOM -> actual paint opportunity -> save that very candidate.
    // Esc/external adoption may retire the session while the paint is awaited.
    this.port.changed();
    await this.port.paintOpportunity();
    if (!this.current(s)) { if (this.session === s) this.cancel(); return; }
    const valid = s.moved && s.candidate && !s.invalid && JSON.stringify(this.port.config()) === s.configIdentity
      && this.port.validate(s.candidate, s.plan.source, true);
    if (!valid) {
      if (s.invalid) this.port.toast(this.port.text(`node_move_${s.invalid}`), `node_move_${s.invalid}`);
      else if ((s.merge || s.attach) && s.moved) {
        const key = this.port.refusal?.() || 'node_move_merge_topology';
        this.port.toast(this.port.text(key), key);
      }
      this.cancel(); return;
    }
    const exactTarget = s.merge ? s.plan.source.plan_graph?.nodes.find(n => n.id === s.merge!.nodeId)?.p
      : s.candidate!.plan_graph?.nodes.find(node => node.id === s.plan.node.nodeId)?.p;
    const history: NodeMoveHistory = { beforeSpace: s.plan.source,
      intent: { point: [...s.plan.node.point], target: exactTarget ? pointToNumbers(decodePoint(exactTarget)) : [...s.target],
        axis: s.axis, split_ids: s.plan.splitIds,
        ...(s.plan.node.nodeId ? { node_id: s.plan.node.nodeId, target_p: exactTarget || encodePoint(readAuthoredPoint(s.target)) } : {}),
        ...(s.merge ? { merge_node_id: s.merge.nodeId } : {}),
        ...(s.attach ? { attach_edge: s.attach.edge } : {}),
      }, direction: 'apply' };
    this.port.changed();
    this.busy = true;
    try {
      const config = await this.port.write(history, s.basis);
      const after = config.spaces.find(space => space.id === history.beforeSpace.id) as NodeMoveSpace;
      this.port.record(history.beforeSpace, after, history.intent);
    } catch (error) {
      // A failure from a retired gesture owns neither the new context nor its toast.
      if (this.current(s)) {
        const key = nodeDragRefusalKey(error, false, !!(s.merge || s.attach));
        this.port.toast(this.port.text(key, key === 'node_move_invalid'
          ? { reason: this.port.text('toast.geometry_unsafe') } : undefined), key);
      }
    } finally {
      this.busy = false;
      // Own config adoption may already have retired the preview before record.
      // History/toolbar still need their post-ack frame after that early cancel.
      if (!this.cancel()) this.port.changed();
    }
  }

  /** #843: the port owns stack, own queue and floor; repeated presses wait for this one. */
  history(direction: 'undo' | 'redo'): void {
    if (this.busy) return;
    this.deleteMenu?.cancel();
    this.busy = true; this.port.changed();
    void this.port.history(direction).finally(() => { this.busy = false; this.cache = null; this.port.changed(); });
  }
  cancel(): boolean {
    // The runtime also calls cancel while idle when leaving Select. Let the
    // adapter retire any retained immutable baseline on that context change.
    this.port.context();
    const closed = this.deleteMenu?.cancel() ?? false;
    const s = this.session;
    this.clearMoveFrame(); this.pendingMove = null;
    if (!s) return closed;
    this.session = null; this.cache = null; this.tail = true;
    s.capture.style.cursor = '';
    try { if (s.capture.hasPointerCapture(s.pointer)) s.capture.releasePointerCapture(s.pointer); } catch { /* detached */ }
    this.restorePaint(); this.clearLive(); this.sourceGhost = null; this.sourceCoverage = null;
    this.port.changed(); return true;
  }
  dispose(): void { this.cancel(); this.deleteMenu?.dispose(); this.port.dispose?.(); this.cache = null; this.clearLive(); this.listening = false;
    this.port.document.defaultView?.removeEventListener('pagehide', this.pagehide); }

  renderMenu(): TemplateResult | typeof nothing { return this.deleteMenu?.render() ?? nothing; }

  render(live = false, prepared = false): TemplateResult | typeof nothing {
    const ctx = this.port.context();
    if ((ctx.enabled || prepared) && !this.listening) { this.listening = true; this.port.document.defaultView?.addEventListener('pagehide', this.pagehide); }
    if (!ctx.enabled) {
      if (this.session || !this.port.delete?.context().enabled) this.cancel();
      if (!prepared) return nothing;
    }
    if (this.session && !this.current(this.session)) this.cancel();
    const data = this.session ? { source: this.session.plan.source, nodes: this.session.plan.nodes } : this.nodes();
    if (!data) return nothing;
    const s = this.session, p = s?.moved ? s.target : null;
    const units = this.port.unitsPerPixel(), unitPx = units * NORM_W;
    const hitRadius = this.port.hitRadius(units) * NORM_W;
    const toPath = (points: number[][]): string => `M${points.map(nodePointText).join('L')}Z`;
    const oldAffected = s?.moved ? s.plan.node.walls.filter(w =>
      sameNodePoint(w.a, s.plan.node.point) || sameNodePoint(w.b, s.plan.node.point)
      || !s.plan.node.axes.find(a => a.key === s.axis)?.walls.some(c => c.id === w.id && c.kind === w.kind)) : [];
    if (s?.candidate && s.attach) {
      const receiver = structuralNodeWalls(data.source).find(w => w.kind === s.attach!.edge.kind && w.id === s.attach!.edge.id);
      if (receiver) oldAffected.push(receiver);
    }
    const affectedKey = oldAffected.map(w => w.kind + ':' + w.id).join('|');
    const cellCm = centimetresPerCell(data.source);
    const affected = s?.candidate ? structuralNodeWalls(s.candidate).filter(w => s.affected.includes(`${w.kind}:${w.id}`)
      || Object.values(s.plan.splitIds).includes(w.id)) : oldAffected;
    const joinHalf = Math.max(0, ...oldAffected.map(w => w.cm / cellCm * GRID_STEP_N / 2));
    const stripsFor = (walls: typeof oldAffected, capEnds: boolean): number[][][] => walls.map(w => {
      const dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], len = Math.hypot(dx, dy);
      const half = Math.max(w.cm / cellCm * GRID_STEP_N / 2, units * 2);
      const ox = -dy / len * half, oy = dx / len * half;
      const cap = capEnds ? Math.max(half, joinHalf) * VISUAL_MITRE_LIMIT : 0;
      const ax = w.a[0] - dx / len * cap, ay = w.a[1] - dy / len * cap;
      const bx = w.b[0] + dx / len * cap, by = w.b[1] + dy / len * cap;
      return [[ax + ox, ay + oy], [bx + ox, by + oy], [bx - ox, by - oy], [ax - ox, ay - oy]];
    });
    const strips = stripsFor(s?.outline || !s?.candidate ? oldAffected : affected, true);
    // An unchanged carrier/neighbour keeps its ordinary pixels, including
    // where its body overlaps an old arm. Only the changed source is ghosted.
    if (live && s?.moved && (!this.sourceCoverage || this.sourceCoverage.axis !== s.axis
        || this.sourceCoverage.unitPx !== unitPx || this.sourceCoverage.affectedKey !== affectedKey)) {
      const oldStrips = stripsFor(oldAffected, true);
      const boxes = oldStrips.map(poly => [Math.min(...poly.map(p => p[0])), Math.min(...poly.map(p => p[1])),
        Math.max(...poly.map(p => p[0])), Math.max(...poly.map(p => p[1]))]);
      const fixed = structuralNodeWalls(data.source).filter(w => {
        if (oldAffected.some(a => a.id === w.id && a.kind === w.kind)) return false;
        const half = Math.max(w.cm / cellCm * GRID_STEP_N / 2, units * 2);
        return boxes.some(b => Math.min(w.a[0], w.b[0]) - half <= b[2] && Math.max(w.a[0], w.b[0]) + half >= b[0]
          && Math.min(w.a[1], w.b[1]) - half <= b[3] && Math.max(w.a[1], w.b[1]) + half >= b[1]);
      });
      this.sourceCoverage = { axis: s.axis, affectedKey, unitPx, old: oldStrips.map(toPath), fixed: stripsFor(fixed, false).map(toPath) };
    }
    const coverage = this.sourceCoverage;
    // Both masks are bounded by their targets. A canvas-wide source mask has
    // a huge raster surface even for a short wall and can paint nothing.
    return svg`<g class="hp-node-layer" data-hp="wall-node-layer" data-state=${s ? s.invalid ? 'invalid' : s.moved ? 'preview' : 'captured' : 'idle'} data-hp-node-state=${s ? s.invalid ? 'invalid' : s.moved ? 'preview' : 'captured' : 'idle'}>
      ${live && s?.moved ? svg`<defs>${nodeMask('hp-node-ghost-mask', svg`
          ${strips.map(poly => svg`<path d=${toPath(poly)} fill=${s.candidate && !s.outline ? '#808080' : 'black'}/>`)}
          ${coverage?.fixed.map(d => svg`<path d=${d} fill="white"/>`)}`)}
        <mask id="hp-node-source-mask" maskUnits="objectBoundingBox"
          x="-10%" y="-10%" width="120%" height="120%" style="mask-type:luminance">
          ${coverage?.old.map(d => svg`<path d=${d} fill="white"/>`)}
          ${coverage?.fixed.map(d => svg`<path d=${d} fill="black"/>`)}
        </mask></defs>` : nothing}
      ${(live && s ? [s.plan.node] : data.nodes).map(n => {
        const active = s?.plan.node.key === n.key;
        const point = live && active && p ? p : n.point;
        const x = point[0] * NORM_W, y = point[1] * NORM_W;
        return svg`<circle class="hp-node-handle" data-hp="wall-node" data-node=${n.key}
        cx=${x} cy=${y}
        r=${hitRadius} fill="transparent" style=${`cursor:${s ? 'grabbing' : n.supported && ctx.api ? 'grab' : 'not-allowed'}`}
        data-hp-tooltip=${this.port.text(!ctx.api ? 'node_move_update_required' : !n.supported ? 'node_move_unsupported_junction' : 'node_move_hint')}
        aria-label=${this.port.text(!ctx.api ? 'node_move_update_required' : !n.supported ? 'node_move_unsupported_junction' : 'node_move_hint')}></circle>
        <circle data-node=${n.key} pointer-events="none" cx=${x} cy=${y} r=${unitPx * 3}
        fill=${s?.invalid && active ? '#e35d45' : 'var(--primary-color, #03a9f4)'} opacity=${s?.moved && active ? '.5' : '1'}/>`;
      })}
      ${s?.merge ? svg`<circle data-hp="node-merge-target" data-node=${s.merge.nodeId}
        cx=${s.merge.point[0] * NORM_W} cy=${s.merge.point[1] * NORM_W} r=${unitPx * 8}
        fill="none" stroke="var(--primary-color, #03a9f4)" stroke-width="2"
        vector-effect="non-scaling-stroke" pointer-events="none"/>` : nothing}
      ${s?.attach ? svg`<g data-hp="node-attach-target" pointer-events="none">
        <line x1=${s.attach.a[0] * NORM_W} y1=${s.attach.a[1] * NORM_W}
          x2=${s.attach.b[0] * NORM_W} y2=${s.attach.b[1] * NORM_W}
          stroke="var(--primary-color, #03a9f4)" stroke-width="2" vector-effect="non-scaling-stroke"/>
        <circle cx=${s.attach.point[0] * NORM_W} cy=${s.attach.point[1] * NORM_W} r=${unitPx * 8}
          fill="none" stroke="var(--primary-color, #03a9f4)" stroke-width="2" vector-effect="non-scaling-stroke"/>
      </g>` : nothing}
      ${live && (s?.merge || s?.attach) && !s.candidate ? oldAffected.map(w => svg`<path
        d=${`M${[sameNodePoint(w.a, s.plan.node.point) ? s.target : w.a,
          sameNodePoint(w.b, s.plan.node.point) ? s.target : w.b].map(nodePointText).join('L')}`}
        fill="none" stroke="var(--primary-color, #03a9f4)" stroke-opacity=".5"
        stroke-width=${Math.max(2, w.cm / cellCm * GRID_STEP_N * NORM_W)}
        pointer-events="none"/>`) : nothing}
      ${live && s?.moved && s.invalid && (!s.candidate || s.outline) ? oldAffected.map(w => svg`<path
        d=${`M${[w.a, s.target, w.b].filter((_, i) => i === 1 || !sameNodePoint(i === 0 ? w.a : w.b, s.plan.node.point))
          .map(nodePointText).join('L')}`}
        fill="none" stroke="#e35d45" stroke-opacity=".5" stroke-width="2" vector-effect="non-scaling-stroke" pointer-events="none"/>`) : nothing}
      ${live && s?.invalid ? svg`<text x=${s.target[0] * NORM_W + unitPx * 16} y=${s.target[1] * NORM_W}
        fill="#e35d45" font-size=${unitPx * 12} pointer-events="none">${this.port.text(`node_move_${s.invalid}`)}</text>` : nothing}
      ${live && s?.plan.node.passing === 2 && !s.axis ? svg`<text x=${s.target[0] * NORM_W + unitPx * 16}
        y=${s.target[1] * NORM_W} fill="var(--primary-text-color)" font-size=${unitPx * 12}
        pointer-events="none">${this.port.text('node_move_choose_axis')}</text>` : nothing}
      ${live && s?.moved && s.guide ? svg`<line class="hp-node-guide" pointer-events="none" stroke="var(--primary-color, #03a9f4)" stroke-dasharray="4 4"
        stroke-width="1" vector-effect="non-scaling-stroke" x1=${s.plan.node.point[0] * NORM_W} y1=${s.plan.node.point[1] * NORM_W}
        x2=${s.target[0] * NORM_W} y2=${s.target[1] * NORM_W}/>` : nothing}
    </g>`;
  }

  /** Keep overrides installed between frames. A host render may replace an
   * element or its inline styles; only a value unlike our last write is a new
   * authoritative original. CSSOM-normalized writes are remembered as well. */
  private syncPaint(desired: Map<SVGElement, NodePaintStyle>): void {
    const transitions: { element: SVGElement; value: string }[] = [];
    for (const element of new Set([...this.touched.keys(), ...desired.keys()])) {
      const next = desired.get(element) || {};
      const previous = this.touched.get(element) || { original: {}, applied: {}, requested: {} };
      const target: NodePaintStyle = {};
      for (const property of nodePaintProperties) {
        const applied = previous.applied[property], wanted = next[property];
        if (applied !== undefined && element.style[property] !== applied) previous.original[property] = element.style[property];
        if (wanted !== undefined) {
          if (applied === undefined) previous.original[property] = element.style[property];
          target[property] = previous.requested[property] === wanted ? applied ?? wanted : wanted;
        } else if (applied !== undefined) target[property] = previous.original[property];
      }
      const restoringTransition = next.transition === undefined && previous.applied.transition !== undefined;
      const opacityChanges = target.opacity !== undefined && element.style.opacity !== target.opacity;
      if (restoringTransition && opacityChanges) {
        if (element.style.transition !== 'none') element.style.transition = 'none';
      } else if (target.transition !== undefined && element.style.transition !== target.transition) {
        element.style.transition = target.transition;
      }
      for (const property of ['mask', 'opacity'] as const) {
        if (target[property] !== undefined && element.style[property] !== target[property]) element.style[property] = target[property];
      }
      if (restoringTransition && element.style.transition !== target.transition) {
        transitions.push({ element, value: target.transition! });
      }
      const applied: NodePaintStyle = {}, original: NodePaintStyle = {};
      for (const property of nodePaintProperties) if (next[property] !== undefined) {
        applied[property] = element.style[property]; original[property] = previous.original[property];
      }
      if (Object.keys(applied).length) this.touched.set(element, { original, applied, requested: { ...next } });
      else this.touched.delete(element);
    }
    // Only a departing opacity override needs a style barrier. Steady preview
    // frames never restore/rehide the floor or force its computed layout.
    const connected = transitions.find(({ element }) => element.isConnected);
    if (connected) this.port.document.defaultView?.getComputedStyle(connected.element).opacity;
    for (const { element, value } of transitions) element.style.transition = value;
  }
  private restorePaint(): void { this.syncPaint(new Map()); }
  private clearLive(): void { for (const root of this.liveRoots) { render(nothing, root); root.remove(); } this.liveRoots = []; }
  /** Separate local production paper/fill/masonry passes preserve layer order.
   * The settled scene and every authoritative/cache/write carrier stay frozen. */
  paint(): void {
    const s = this.session; if (!s) { this.restorePaint(); this.clearLive(); return; }
    // Context adoption can run updated() before Select's next render. Retire
    // before constructing live groups: render(true) may otherwise cancel and
    // remove the very group that the outer Lit render is about to target.
    if (!this.current(s)) { this.cancel(); return; }
    const root = this.port.root();
    const svgRoot = root.querySelector<SVGSVGElement>('svg.plan-svg'); if (!svgRoot) { this.restorePaint(); return; }
    if (this.liveRoots.some(r => !r.isConnected)) this.clearLive();
    if (!this.liveRoots.length) {
      for (let i = 0; i < 3; i++) {
        const group = this.port.document.createElementNS('http://www.w3.org/2000/svg', 'g');
        group.dataset.hpNodeLive = String(i); group.setAttribute('pointer-events', 'none');
        const anchor = i === 0 ? svgRoot.querySelector('.hp-backdrop, [data-hp="room"]')
          : i === 1 ? svgRoot.querySelector('[data-hp="room"]') : null;
        // Keep the existing z-slots. The editor-top group also owns the plan
        // rotation, so masonry, the source ghost and handles use its frame.
        const paper = i === 0 ? root.querySelector<SVGElement>('[data-hp-mode-layer="paper"]') : null;
        const slot = paper ? paper.querySelector('g') || paper
          : i === 2 ? root.querySelector<SVGGElement>('[data-hp-mode-layer="editor-top"] > g') : null;
        const parent = slot || anchor?.parentElement || svgRoot;
        parent.insertBefore(group, slot ? null : anchor); this.liveRoots.push(group);
      }
    }
    const scene = s.candidate ? this.port.scene?.(s.candidate, s.plan.source) : null;
    s.outline = !!s.invalid && !scene;
    // Live handles read the viewport width. Prepare them before changing the
    // paper/room paths, so a retained preview does not force layout mid-paint.
    const live = this.render(true);
    render(scene?.paper || nothing, this.liveRoots[0]);
    render(scene?.rooms || nothing, this.liveRoots[1]);
    render(svg`<defs>${scene ? nodeMask('hp-node-old-walls-mask', svg`
      <path d=${scene.oldWallsD} fill="black" fill-rule="evenodd"/>
      <path d=${scene.oldPaperD} fill="black" fill-rule="evenodd"/>
      ${scene.oldZeroD.map(d => svg`<path d=${d}
        stroke="black" stroke-width="4" vector-effect="non-scaling-stroke"/>`)}`) : nothing}
      ${scene ? nodeMask('hp-node-old-paper-mask', svg`<path d=${scene.oldPaperD} fill="black" fill-rule="evenodd"/>`)
        : nothing}</defs>${s.moved ? this.sourceGhost : nothing}${scene?.walls || nothing}${live}`, this.liveRoots[2]);
    const oldZero = scene?.oldZeroD || s.plan.node.walls.filter(w => w.cm === 0).map(w =>
      `M${nodePointText(w.a)}L${nodePointText(w.b)}`);
    const elements = root.querySelectorAll<SVGElement>(`.hp-node-layer [data-node="${s.plan.node.key}"], .plan-snap-node[cx="${s.plan.node.point[0] * NORM_W}"][cy="${s.plan.node.point[1] * NORM_W}"], ${nodeMasonrySelector}, .zero-wall, .hp-paperg, [data-hp="room"], .openinglayer [data-hp="opening"]`);
    const desired = new Map<SVGElement, NodePaintStyle>();
    for (const element of elements) {
      if (element.closest('[data-hp-node-live]')) continue;
      const style: NodePaintStyle = {};
      if (element.closest('.hp-node-layer') || element.matches('.plan-snap-node')) style.opacity = '0';
      else if (element.matches('.zero-wall')) {
        const a = `${element.getAttribute('x1')} ${element.getAttribute('y1')}`;
        const b = `${element.getAttribute('x2')} ${element.getAttribute('y2')}`;
        if (s.moved && (oldZero.includes(`M${a}L${b}`) || oldZero.includes(`M${b}L${a}`))) style.opacity = '0';
      }
      else if (scene && element.matches('[data-hp="room"]')) {
        if (scene.roomIds.includes(element.dataset.id || '')) { style.transition = 'none'; style.opacity = '0'; }
      } else if (scene && element.matches('[data-hp="opening"]')) {
        if (scene.openingIds.includes(element.dataset.id || '')) style.opacity = '0';
      } else if (scene) style.mask = element.matches('.hp-paperg')
        ? 'url(#hp-node-old-paper-mask)' : 'url(#hp-node-old-walls-mask)';
      else if (s.moved && element.matches(nodeMasonrySelector)) style.mask = 'url(#hp-node-ghost-mask)';
      else if (s.moved && element.matches('[data-hp="opening"]') && s.plan.source.openings?.some(o => o.id === element.dataset.id
        && o.host && s.plan.node.walls.some(w => w.id === o.host?.id))) style.opacity = '0';
      if (Object.keys(style).length) desired.set(element, style);
    }
    this.syncPaint(desired);
  }
}
