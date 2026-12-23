import { planHostOf } from './ha-plan-host';
import { hasMarkers } from './plan-capabilities';
import { captureToast } from './toast-presentation';
import { waitForPriorConfigWrite } from './prior-config-write';
import { sendHouseplanWrite } from './large-write-transport';
/** Devices-only command/menu, deliberately outside the initial View graph (#935). */
import { nothing, type TemplateResult } from 'lit';
import { EditorContextMenu, menuPoint, type EditorMenuItem } from './editor-context-menu';
import type { HouseplanEditorHostPort } from './houseplan-editor-runtime';
import { deviceEditorAllowed } from './device-editor-access';
import { deviceCopyFileGroups, deviceCopyIncoming, deviceCopyPosition, deviceCopyRadius, nextDeviceCopyName, rewriteDeviceCopyFiles, virtualDeviceCopy } from './device-copy';
import { effectiveDeviceBaseSize } from './device-marker-geometry';
import { ledAnchor, ledStripsByMarker } from './led-strip-gate';
import { iconUnit } from './space-geometry';
import { NORM_W } from './canvas-constants';
import { contentFingerprint } from './visual-continuity';
import { langOf } from './i18n';
import { toolsT, type ToolsI18nKey } from './i18n/tools';
import type { DevItem, ServerConfig } from './types';
import type { DeviceLayout } from './device-position-history';
import { canonicalizePosition } from './coordinate-canonicalization';
import type { DeviceStructureHistory } from './device-structure-history';

interface Menu {
  id: string; space: string; context: object; cr: number; lr: number; cfg: string; layout: string;
  x: number; y: number; target: Element | null; additional?: EditorMenuItem[];
}
interface CopyResponse { config: ServerConfig; layout: DeviceLayout; config_rev: number; layout_rev: number; history_token?: string }
interface DeviceMenuCommands {
  settings(device: DevItem, current: () => boolean): void;
  visibility(device: DevItem, hidden: boolean): Promise<void>;
  remove(device: DevItem, current: () => boolean): Promise<void>;
}

export class DeviceCopyEditor {
  private menu: Menu | null = null;
  private busy = false;
  private busyContext: object | null = null;
  private operation = 0;
  public lastProfile: { phases: Record<string, number>; markers: number; files: boolean; outcome: string } | null = null;
  private readonly presentation = new EditorContextMenu(() => this.host.requestUpdate());
  constructor(private readonly host: HouseplanEditorHostPort, private readonly copied?: (id: string, sourceId: string) => void,
    private readonly commands?: DeviceMenuCommands, private readonly history?: DeviceStructureHistory) {}
  private t(key: ToolsI18nKey): string { return toolsT(langOf(this.host.hass, this.host._config?.language), key); }
  private allowed(): boolean {
    const h = this.host;
    return hasMarkers(planHostOf(h).capabilities) && h.isConnected && h._mode === 'devices' && h._norm && h._loadOk && !!h._serverCfg && deviceEditorAllowed(h._canEdit, h._kiosk);
  }
  private contextCurrent(m: Menu): boolean {
    return this.allowed() && this.host._space === m.space
      && this.host._configWriteContext.current(m.context, planHostOf(this.host));
  }
  private unchanged(m: Menu): boolean {
    const h = this.host;
    return this.contextCurrent(m) && h._cfgRev === m.cr && h._layoutRev === m.lr
      && contentFingerprint(h._serverCfg) === m.cfg && contentFingerprint(h._layout) === m.layout;
  }
  close(focus = false): void {
    if (!this.menu) return;
    const target = this.menu?.target;
    this.presentation.retire(); this.menu = null;
    if (focus && target?.isConnected && 'focus' in target) (target as HTMLElement).focus({ preventScroll: true });
    this.host.requestUpdate();
  }
  open(event: MouseEvent, source: DevItem, additional: EditorMenuItem[] = [], anchor?: Element): boolean {
    if (!this.allowed()) return false;
    event.preventDefault(); event.stopPropagation();
    const h = this.host, current = h._devices.find(d => d.id === source.id && d.space === h._space);
    if (this.busyContext && !h._configWriteContext.owns(this.busyContext)) { this.busy = false; this.operation++; }
    if (this.busy || h._devicePositionBusy || h._deviceDrag || !current || current.hidden && !h._showAll) return false;
    this.close();
    this.menu = { id: current.id, space: h._space, context: h._configWriteContext.claim(), cr: h._cfgRev, lr: h._layoutRev,
      cfg: contentFingerprint(h._serverCfg), layout: contentFingerprint(h._layout),
      x: event.clientX, y: event.clientY, target: anchor ?? event.currentTarget as Element | null, additional };
    h.requestUpdate();
    return true;
  }
  render(): TemplateResult | typeof nothing {
    let m = this.menu;
    if (m && (!this.unchanged(m) || !this.host._devices.some(d => d.id === m!.id && d.space === m!.space))) { this.close(); m = null; }
    const owner = m;
    const device = owner && this.host._devices.find(d => d.id === owner.id && d.space === owner.space);
    return this.presentation.render(owner && device ? { token: owner, hp: 'device-context-menu', anchor: menuPoint(owner.x, owner.y), minWidth: 180,
      targetId: owner.id, returnFocus: owner.target, current: () => this.menu === owner && this.unchanged(owner), close: focus => this.close(focus),
      items: [...this.contextItems(device, owner), ...(owner.additional ?? [])],
    } : null);
  }
  contextItems(device: DevItem, menu?: Menu, compact = false): EditorMenuItem[] {
    const h = this.host;
    const capture = (): Menu => ({ id: device.id, space: h._space, context: h._configWriteContext.claim(), cr: h._cfgRev, lr: h._layoutRev,
      cfg: contentFingerprint(h._serverCfg), layout: contentFingerprint(h._layout), x: 0, y: 0, target: null });
    // The persistent toolbar repaints during a drag. Snapshot the write target only on activation.
    const snapshot = menu ?? (compact ? null : capture());
    const target = () => snapshot ?? capture();
    const active = !device.bindingStatus || device.bindingStatus.kind === 'active';
    const invoke = (command: keyof DeviceMenuCommands) => {
      const owner = target();
      if (!this.unchanged(owner)) return;
      const current = h._devices.find(d => d.id === owner.id && d.space === owner.space);
      if (!current) return;
      this.close();
      if (command === 'visibility') void this.commands?.visibility(current, !current.hidden);
      else void this.commands?.[command](current, () => this.unchanged(owner));
    };
    return [
      { key: 'settings', action: 'device-context-settings', label: this.t('device.settings'), invoke: () => invoke('settings') },
      { key: 'copy', hp: 'device-copy', label: this.t('device.copy'), disabled: !active, invoke: () => void this.copy(target()) },
      { key: 'visibility', action: 'device-context-visibility', label: this.t(device.hidden ? 'device.show_on_plan' : 'device.hide'),
        disabled: !active, title: active ? '' : h._t('device_inbox.show_disabled'), invoke: () => invoke('visibility') },
      { key: 'delete', action: 'device-context-delete', label: h._t('btn.delete'), invoke: () => invoke('remove') },
    ];
  }
  /** Same guarded command as the context menu; no synthetic pointer event. */
  async copyDevice(source: DevItem): Promise<void> {
    const h = this.host;
    if (!this.allowed() || this.busy || h._devicePositionBusy || h._deviceDrag) return;
    const current = h._devices.find(d => d.id === source.id && d.space === h._space);
    if (!current || current.bindingStatus && current.bindingStatus.kind !== 'active') return;
    await this.copy({ id: current.id, space: h._space, context: h._configWriteContext.claim(), cr: h._cfgRev, lr: h._layoutRev,
      cfg: contentFingerprint(h._serverCfg), layout: contentFingerprint(h._layout), x: 0, y: 0, target: null });
  }
  private async copy(m: Menu): Promise<void> {
    const showToast = captureToast(this.host);
    if (this.busy || !this.unchanged(m)) { this.close(); showToast(this.t('device.copy_changed'), 'device.copy_changed'); return; }
    const h = this.host;
    let id = '';
    const operation = ++this.operation;
    this.busyContext = m.context;
    this.busy = true; h._devicePositionBusy = true; this.close();
    this.history?.status('device.copy_pending');
    const phases: Record<string, number> = {};
    let phaseStart = performance.now();
    const phase = (name: string) => { const now = performance.now(); phases[name] = now - phaseStart; phaseStart = now; };
    this.lastProfile = { phases, markers: h._serverCfg?.markers?.length || 0, files: false, outcome: 'pending' };
    const authority = () => h.isConnected && h._configWriteContext.current(m.context, planHostOf(h));
    const fail = (key: ToolsI18nKey): never => { throw { copyKey: key }; };
    let sent = false;
    try {
      // getRandomValues also works on ordinary HTTP HA installations.
      id = 'v_' + Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');
      if (h._saveConfigDebounced.pending()) h._saveConfigDebounced.flush();
      await waitForPriorConfigWrite(h);
      await this.history?.settle();
      phase('queue');
      if (!this.unchanged(m) || h._dirtyPos.size || h._sentPos.size) fail('device.copy_changed');
      const d = h._devices.find(item => item.id === m.id && item.space === m.space);
      if (!d || (d.bindingStatus && d.bindingStatus.kind !== 'active')) fail('device.copy_changed');
      const source = d!, config = h._serverCfg!, space = h._spaceModelById(m.space)!;
      const incoming = deviceCopyIncoming(config, source);
      const name = nextDeviceCopyName(source.name, [
        ...h._devices.map(item => item.name), ...(config.markers || []).filter(marker => !marker.removed).map(marker => marker.name || ''),
      ], this.t('device.copy_fallback'));
      const marker = virtualDeviceCopy(source, id, name, incoming, h._planHass, h._fillColors.glow_light.c);
      const configured = h._config?.icon_size ?? 2.5;
      const radius = effectiveDeviceBaseSize(configured > 8 ? 2.5 : configured) / 100 * iconUnit(space) * .634375;
      const footprint = (item: DevItem) => ({ ...h._pos(item), radius: deviceCopyRadius(
        radius * h._devicePresentation(item).scale, h._deviceContacts?.scene?.shapes.get(item.id)) });
      const strips = ledStripsByMarker(space);
      const sourceStrip = strips.get(source.id);
      const origin = sourceStrip ? ledAnchor(sourceStrip.points, NORM_W) : footprint(source);
      const stripRadius = radius * .12;
      const occupied = h._devices.filter(item => item.space === m.space && !item.hidden && !strips.has(item.id));
      const sourceFootprint = sourceStrip ? { ...origin, radius: stripRadius + Math.max(...sourceStrip.points.map(
        ([x, y]) => Math.hypot(x * NORM_W - origin.x, y * NORM_W - origin.y))) } : footprint(source);
      const position = deviceCopyPosition(sourceFootprint, occupied.map(footprint), h._gridPitch,
        [...strips.values()].map(strip => ({ points: strip.points.map(p => p.map(n => n * NORM_W)), radius: stripRadius })));
      if (!position) fail('device.copy_no_space');
      phase('preparation');
      let migrated = false;
      for (const [owner, names] of deviceCopyFileGroups(marker)) {
        this.lastProfile!.files = true;
        // Preparation is synchronous: no other client/event can interleave
        // before the first I/O. Re-hash after every actual asynchronous gap.
        if (migrated && !this.unchanged(m)) fail('device.copy_changed');
        let mapping: Record<string, string>;
        try {
          const result = await planHostOf(h).request<{ mapping?: Record<string, string> }>({ type: 'houseplan/files/migrate', from_id: owner, to_id: id });
          mapping = result?.mapping || {};
          if (!names.every(name => typeof mapping[name] === 'string' && mapping[name])) fail('device.copy_files_failed');
        } catch { fail('device.copy_files_failed'); }
        marker.pdfs = rewriteDeviceCopyFiles(marker.pdfs || [], owner, id, mapping!);
        migrated = true;
      }
      phase('files');
      const currentSource = h._devices.find(item => item.id === source.id && item.space === m.space);
      if ((migrated && !this.unchanged(m)) || !currentSource
          || currentSource.bindingStatus && currentSource.bindingStatus.kind !== 'active') fail('device.copy_changed');
      sent = true;
      const pos = canonicalizePosition({ ...position!, s: m.space });
      const request = { type: 'houseplan/marker/copy',
        ...(h._haCoordinateApi === 1 ? { coordinate_api: 1 } : {}),
        ...(this.history?.fields(true) || {}),
        position: pos, expected_config_rev: m.cr, expected_layout_rev: m.lr, source_id: source.id,
        source_binding: source.marker?.binding || `${source.bindingKind}:${source.bindingRef}`,
        marker };
      const accept = async (response: CopyResponse, recovered = false) => {
        if (recovered && this.contextCurrent(m)) await this.history?.adopt(response);
        if (this.contextCurrent(m) && response.config.markers.some(item => item.id === id && !item.removed)) this.history?.record(response,
          toolsT(langOf(h.hass, h._config?.language), 'history.device_copy', { name }), id, m.space);
        if (recovered && this.contextCurrent(m) && response.config.markers.some(item => item.id === id && !item.removed)) {
          showToast(this.t('device.copy_created'), 'device.copy_created'); this.copied?.(id, m.id);
        }
      };
      const response: CopyResponse = this.history?.available
        ? await this.history.request(request, accept) : await sendHouseplanWrite(planHostOf(h),request,
          {isCurrent:authority,canDispatch:()=>this.unchanged(m)});
      phase('server');
      if (!authority()) return;
      if (this.history?.available && !response.config.markers.some(item => item.id === id && !item.removed)) fail('device.copy_changed');
      if (h._cfgRev > response.config_rev || h._layoutRev > response.layout_rev) {
        await Promise.all([h._reloadConfigOnly(true), h._reloadLayoutOnly()]);
      } else {
        h._adoption.acceptPairWrite(response.config, response.layout, response);
        h._canOptimizeUndo = false; h._undoKind = null;
        h._cfgEpoch++; h._modelCache = null; h._frame = null; h._regSignature = '';
        h._maybeRebuildDevices(); h._cacheSnapshot(); h.requestUpdate();
      }
      phase('adoption');
      this.lastProfile!.outcome = 'accepted';
      const profile = this.lastProfile;
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => {
        profile.phases.paint = performance.now() - phaseStart;
      });
      if (this.contextCurrent(m)) {
        const view = h._view;
        if (view && position) {
          const x = position.x * 1000, y = position.y * 1000, pad = radius * (marker.size || 1);
          const dx = Math.max(view.x + pad - x, 0) - Math.max(x - (view.x + view.w - pad), 0);
          const dy = Math.max(view.y + pad - y, 0) - Math.max(y - (view.y + view.h - pad), 0);
          if (dx || dy) h._applyView(h._zoom, view.x + view.w / 2 - dx, view.y + view.h / 2 - dy);
        }
        showToast(this.t('device.copy_created'), 'device.copy_created');
        this.copied?.(id, m.id);
      }
    } catch (error) {
      this.lastProfile!.outcome = 'refused-or-unknown';
      if (!authority()) return;
      if (this.history?.needsResolution) return;
      // A lost reply is ambiguous, not permission to submit a second ID.
      if (sent && !this.history?.available) {
        try { await Promise.all([h._reloadConfigOnly(true), h._reloadLayoutOnly()]); } catch { /* retain the failure, never retry the write */ }
        if (h._serverCfg?.markers?.some(marker => marker.id === id) && h._layout[id]) {
          if (this.contextCurrent(m)) { showToast(this.t('device.copy_created'), 'device.copy_created'); this.copied?.(id, m.id); }
          return;
        }
      }
      const detail = error as { code?: string; copyKey?: ToolsI18nKey };
      const linksFailed = detail.code?.startsWith('marker_control_')
        || detail.code === 'invalid_marker_control' || detail.code === 'duplicate_marker_control';
      const key = detail.copyKey || (detail.code === 'conflict' ? 'device.copy_changed'
        : detail.code === 'unauthorized' ? 'device.copy_access'
        : linksFailed ? 'device.copy_links_failed'
        : detail.code === 'unknown_command' ? 'device.copy_backend' : 'device.copy_failed');
      showToast(this.t(key), key);
    } finally {
      if (operation === this.operation) {
        this.busy = false; this.busyContext = null;
        if (authority()) {
          h._devicePositionBusy = this.history?.needsResolution || false;
          if (!this.history?.needsResolution) this.history?.status(null);
          h.requestUpdate();
        }
      }
    }
  }
}
