import { wallNodeHitRadius } from './grid-scale';
import { planHostOf } from './ha-plan-host';
/** Lazy subsystem port: keeps node transactions out of the View/card core. */
import { NORM_W } from './canvas-constants';
import { langOf, type I18nKey } from './i18n';
import { toolsT, type ToolsI18nKey } from './i18n/tools';
import { WallNodeEditor, type NodeCommandHistory } from './wall-node-editor';
import { nodeAdoptionEpoch, nodeBasisHolds, nodeFloorFingerprint, nodeWriteBasis, writeWallNode,
  type NodeWriteBasis, type WallNodeWriteHost } from './wall-node-write';
import { runNodeHistory, type NodeHistoryStack } from './wall-node-history';
import type { NodeMoveSpace } from './wall-node-move';
import type { ServerConfig } from './types';
import { buildNodePreview, nodeMoveLocalSpaces, nodePreviewScene, nodePreviewJunctionGeometry, type NodePreviewGeometry } from './wall-node-preview';
import { spaceDisplayOf } from './logic';
import type { OpeningCfg } from './types';
import { resolveOpeningVisual } from './opening-features';
import { commitHouseplanEditor } from './live-editor';
import type { JunctionSharedGeometry } from './junction-limits';
import { withWallBooleanBaseline } from './wall-boolean-cache';
import { WallBooleanBaseline } from './wall-boolean-baseline';
import { captureToast, type ToastContext } from './toast-presentation';

interface NodeCardHost<TState> extends WallNodeWriteHost {
  readonly _mode: string; readonly _tool: string;
  readonly _space: string; readonly _canEdit: boolean; readonly _kiosk: boolean;
  readonly _haWallNodeMoveApi: number | null;
  readonly _haWallNodeDeleteApi: number | null;
  readonly _haWallNodeMergeApi?: number | null;
  readonly _haWallNodeAttachApi?: number | null;
  readonly _haPlanGraphApi?: number | null;
  readonly _stageEl: HTMLElement | null;
  readonly _snapCm: number;
  readonly _config: { language?: string | null } | undefined;
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly updateComplete: Promise<boolean>;
  readonly isConnected: boolean;
  _baseVb(): number[];
  _viewOr(vb: number[]): { w: number };
  _renderPixelsPerUnit?(view: { w: number }): number;
  _t(key: I18nKey, params?: Record<string, string | number>): string;
  _showToast(text: string, id?: string, context?: ToastContext): void;
  _cancelCameraTransition(commitTarget?: boolean, keepPresented?: boolean): void;
  _geometryHistory: NodeHistoryStack<TState> & { push(command: { name: string; before: TState; after: TState }): void };
  readonly _fillColors: { wall_fill: { c: string; a: number } };
  _openingAmt(opening: OpeningCfg): number;
  _renderOpeningEntityAvailable?(entity: string): boolean;
  _configWriteGuard(): () => boolean;
}
export function createWallNodeEditor<TState extends { nodeMove?: NodeCommandHistory }>(
  host: NodeCardHost<TState>, callbacks: {
    point(event: PointerEvent): number[];
    snapshot(space: NodeMoveSpace): TState | null;
    introduced(candidate: ServerConfig, baseline: ServerConfig, spaceId: string,
      candidateGeometry?: JunctionSharedGeometry, baselineGeometry?: JunctionSharedGeometry): readonly unknown[];
    /** #843: the floor of a node history result can be shown / is shown like ordinary history. */
    canShow(space: string): boolean;
    show(space: string): void;
    afterPaint?():void;
    delete?: { beforeIntent(retry: () => void): boolean; navigation(): number; blocked(): boolean; adjacent?: import('./wall-node-delete-menu').NodeDeleteMenuPort['adjacent'] };
  },
): WallNodeEditor {
  const language = () => langOf(planHostOf(host).environment.presentation, host._config?.language);
  let geometry: { source: NodeMoveSpace; candidate: NodeMoveSpace; before: NodePreviewGeometry; next: NodePreviewGeometry;
    signature: string; refusal: string | null } | null = null;
  let ownsLiveLayer = false;
  let refusal: string | null = null;
  let baselineGeometry: { authority: ServerConfig; revision: number; epoch: number; space: string; signature: string; value: NodePreviewGeometry;
    proof: JunctionSharedGeometry | undefined; config: ServerConfig; booleans: WallBooleanBaseline } | null = null;
  const retire = (): void => { geometry = null; baselineGeometry = null; };
  // #843: a writer may apply node history in Plan/Background with any tool;
  // capture and handles additionally require Plan/Select.
  const writer = () => host._canEdit && !host._kiosk && host.isConnected;
  const deleteEnabled = () => host._mode === 'plan' && writer()
    && host._haPlanGraphApi !== null && planHostOf(host).environment.connected && !callbacks.delete?.blocked();
  const api = () => host._haWallNodeMoveApi === 1 && host._haPlanGraphApi !== null;
  const context = () => {
    const result = { stepCm: host._snapCm, enabled: host._mode === 'plan' && host._tool === 'select' && writer(),
      space: host._space, revision: host._cfgRev, api: api(), mergeApi: host._haWallNodeMergeApi === 1, attachApi: host._haWallNodeAttachApi === 1 };
    if (!result.enabled || !result.api || (baselineGeometry && (baselineGeometry.authority !== host._serverCfg
        || baselineGeometry.revision !== result.revision || baselineGeometry.epoch !== nodeAdoptionEpoch(host)
        || baselineGeometry.space !== result.space))) retire();
    return result;
  };
  const text = (key: string, params?: Record<string, string>): string => key.startsWith('node_move_') || key.startsWith('node_merge_') || key.startsWith('node_delete')
    ? toolsT(language(), key as ToolsI18nKey, params || { reason: host._t('toast.geometry_unsafe') })
    : host._t(key as I18nKey, params);
  // Move/Delete are canvas-owned actions even when their result arrives after
  // a modal opens. This long-lived adapter must not infer an owner at delivery.
  const toast = (message: string, id?: string): void => host._showToast(message, id, { owner: null });
  const write = (history: NodeCommandHistory, basis: NodeWriteBasis | null,
    current: () => boolean = () => true): Promise<ServerConfig> => {
    retire();
    const merging = history.kind !== 'delete' && !!history.intent.merge_node_id;
    const attaching = history.kind !== 'delete' && !!history.intent.attach_edge;
    const claim = history.kind === 'delete' || merging || attaching ? host._configWriteGuard() : null;
    const authority = () => host.isConnected && planHostOf(host).environment.connected && !!claim?.();
    return writeWallNode(host, history, basis ?? nodeWriteBasis(host, history.beforeSpace.id), claim ? {
      send: () => authority() && writer() && ['plan', 'decor'].includes(host._mode)
        && (merging ? host._haWallNodeMergeApi === 1 : attaching ? host._haWallNodeAttachApi === 1 : host._haWallNodeDeleteApi === 1) && current(),
      accept: authority,
    } : null);
  };
  const validate = (space: NodeMoveSpace, before: NodeMoveSpace, supported: boolean, deleting = false): boolean => {
    refusal = null;
    const ctx = context(), authority = host._serverCfg;
    if (!(deleting ? deleteEnabled() : ctx.enabled) || !supported || !authority) { retire(); return false; }
    try {
      const [localBefore, localNext] = nodeMoveLocalSpaces(before, space);
      const config = { ...authority, spaces: [localNext] };
      // One bounded immutable baseline may survive an Esc retry. Snapshot
      // identity changes on every capture; the full selected config covers
      // geometry AND proof inputs, including in-place settings mutations.
      const signature = JSON.stringify({ ...authority, spaces: [localBefore] });
      if (baselineGeometry?.signature !== signature) retire();
      // Sign exactly the conservative local proof inputs, after its existing
      // closure pass. Serializing three complete floors on every cache MISS
      // penalizes ordinary held frames even when remote geometry is unchanged.
      // A new/moved foreign body enters this closure before any reuse decision.
      const candidateSignature = JSON.stringify(localNext);
      if (geometry?.signature === candidateSignature) {
        refusal = geometry.refusal; geometry.source = before; geometry.candidate = space;
        return geometry.next.safe;
      }
      let baseline = baselineGeometry;
      if (!baseline) {
        const booleans = new WallBooleanBaseline();
        const snapshot = JSON.parse(signature) as ServerConfig;
        const value = withWallBooleanBaseline(booleans, true, () => buildNodePreview(snapshot.spaces[0] as NodeMoveSpace));
        baseline = { authority, revision: ctx.revision, epoch: nodeAdoptionEpoch(host), space: ctx.space, signature, value,
          proof: nodePreviewJunctionGeometry(value, false), config: snapshot, booleans };
        // A failed baseline is never carried into another independent retry.
        if (value.safe) baselineGeometry = baseline;
      }
      const old = baseline.value;
      const next = withWallBooleanBaseline(baseline.booleans, false, () => buildNodePreview(localNext));
      if (!next.safe) refusal = 'node_merge_check_failed';
      else {
        const violations = callbacks.introduced(config, baseline.config, space.id,
          nodePreviewJunctionGeometry(next), baseline.proof) as readonly { rule?: string }[];
        if (violations.length) { next.safe = false; refusal = `node_merge_${violations[0].rule || 'check_failed'}`; }
      }
      geometry = { source: before, candidate: space, before: old, next, signature: candidateSignature, refusal };
      return next.safe;
    }
    catch { refusal = 'node_merge_check_failed'; retire(); return false; }
  };
  const recordCommand = (history: NodeCommandHistory, afterSpace: NodeMoveSpace): void => {
    const before = callbacks.snapshot(history.beforeSpace), after = callbacks.snapshot(afterSpace);
    if (!before || !after) return;
    // The same stack and exact accepted floor serve Move and Delete.
    before.nodeMove = { ...history, direction: 'undo', floor: nodeFloorFingerprint(afterSpace) };
    after.nodeMove = { ...history, direction: 'apply' };
    host._geometryHistory.push({ name: toolsT(language(), history.kind === 'delete' ? 'node_delete_history'
      : history.intent.merge_node_id ? 'node_merge_history' : 'node_move_history'), before, after });
  };
  const unitsPerPixel = () => {
    const view = host._viewOr(host._baseVb());
    const px = host._renderPixelsPerUnit?.(view) ?? Math.max(1, host._stageEl?.clientWidth || 1) / view.w;
    return 1 / Math.max(Number.EPSILON, px) / NORM_W;
  };
  const editor: WallNodeEditor = new WallNodeEditor({
    document: host.renderRoot.ownerDocument,
    context,
    dispose: retire,
    config: () => host._serverCfg,
    screenPoint: ev => { const p = callbacks.point(ev); return [p[0] / NORM_W, p[1] / NORM_W]; },
    unitsPerPixel,
    hitRadius: units => wallNodeHitRadius(units * NORM_W) / NORM_W,
    stage: () => host._stageEl, root: () => host.renderRoot,
    text, toast,
    freezeViewport: () => host._cancelCameraTransition(false, true),
    changed: () => { if (editor.dragging) {
      // Capture hands the generic editor layer over once. Subsequent moves
      // paint only the node-owned groups; a full host update already commits
      // the generic layer through _commitLiveEditor before repainting nodes.
      if (!ownsLiveLayer) { commitHouseplanEditor(host); ownsLiveLayer = true; }
      editor.paint();
    } else { ownsLiveLayer = false; geometry = null; context(); host.requestUpdate(); }
    callbacks.afterPaint?.(); },
    validate: (space, before) => validate(space, before, api()),
    refusal: () => refusal,
    scene: (space, before): ReturnType<typeof nodePreviewScene> | null => {
      if (!geometry || geometry.candidate !== space || geometry.source !== before) return null;
      if (geometry.next.geometry.status === 'failed-core' || geometry.next.geometry.status === 'degraded-extra') return null;
      const display = spaceDisplayOf(before, host._serverCfg?.settings);
      return nodePreviewScene(geometry.before, geometry.next, { px: 1 / (editor.unitsPerPixel * NORM_W),
        color: display.color, fill: display.wallFill.c, opacity: display.wallFill.a,
        amount: opening => host._openingAmt(opening),
        visual: opening => resolveOpeningVisual(opening, entity =>
          host._renderOpeningEntityAvailable?.(entity) === false ? null : planHostOf(host).environment.states[entity], host._openingAmt(opening)) });
    },
    paintOpportunity: async () => { await host.updateComplete;
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))); },
    write,
    basis: space => nodeWriteBasis(host, space),
    holds: basis => nodeBasisHolds(host, basis),
    record: (beforeSpace, afterSpace, intent) => recordCommand({ beforeSpace, intent, direction: 'apply' }, afterSpace),
    delete: callbacks.delete ? {
      context: () => ({ ...context(), enabled: deleteEnabled(),
        api: host._haWallNodeDeleteApi === 1 }),
      navigation: callbacks.delete.navigation, beforeIntent: callbacks.delete.beforeIntent, adjacent: callbacks.delete.adjacent,
      claim: () => host._configWriteGuard(), epoch: () => nodeAdoptionEpoch(host),
      basis: space => nodeWriteBasis(host, space),
      validate: (space, before) => validate(space, before, host._haWallNodeDeleteApi === 1, true),
      write, record: recordCommand,
    } : undefined,
    history: direction => runNodeHistory<TState>({
      enabled: () => ['plan', 'decor'].includes(host._mode) && writer(),
      api: history => history.kind === 'delete' ? host._haWallNodeDeleteApi === 1
        : api() && (!history.intent.merge_node_id || host._haWallNodeMergeApi === 1)
          && (!history.intent.attach_edge || host._haWallNodeAttachApi === 1),
      epoch: () => nodeAdoptionEpoch(host), stack: () => host._geometryHistory,
      canShow: callbacks.canShow, show: callbacks.show, write, text, toast: captureToast(host),
    }, direction),
  });
  return editor;
}
