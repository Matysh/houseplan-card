/** Shared settings layout; existing general draft and operations (#948). */
import { html, nothing, type TemplateResult } from 'lit';
import { PLAN_CONVERTER, planConverterFormats } from '../plan-converter';
import { planHostOf } from '../ha-plan-host';
import { hasMarkers } from '../plan-capabilities';

import {
  callout, colorTile, colorTiles, field, footerStatus,
  formCard, helpLabel, selectControl, subsection, toggleRow, formSections,
} from './form-kit';
import { settingsSections, selectedSettingsSection } from './settings-sections';
import { ensureSettingsDialogStyles } from './settings-styles';
import { forgetGeneralBaseline, generalDirty, settingsUndoVisibility, type GeneralSettingsDraft } from './general-form-state';
import { dialogSession } from './dialog-baseline';
import { langOf, type I18nKey } from '../i18n';
import { settingsT, type SettingsI18nKey } from '../i18n/settings';
import { supportT } from '../i18n/support';
import { DEFAULT_FILL_COLORS, type FillColors } from '../logic';
import { zigbeeTopologySettingsOf } from '../zigbee-topology-settings';
import type { ZigbeeTopologySettings } from '../zigbee-topology-settings';
import { deviceBatteryModeOf, spaceDeviceBatteryModeOf, type DeviceBatteryMode } from '../device-battery-settings';
import type { HouseplanEditorRuntime } from '../houseplan-editor-runtime';
import { signalVisibilityModeOf, type SignalSpaceSettings } from '../signal-visibility';
import type { HpDialog } from '../hp-dialog';

export function renderGeneralSettingsDialog(this: HouseplanEditorRuntime): TemplateResult {
  ensureSettingsDialogStyles(this.host);
  const host = this.host;
  const c = planHostOf(host).capabilities;
  const d = host._settingsDialog!;
  const furniture = host.planHost.environment.permissions.admin ? host._furnitureCatalog : undefined;
  const catalogBusy = !!furniture && (furniture.uploadResult === 'uploading' || furniture.refreshPending || !!furniture.state.status?.refreshing);
  const changeFurniture = (value: boolean | File) => {
    if (!furniture) return;
    void furniture.change(value).catch(() => {
      furniture.state = { ...furniture.state, error: 'catalog_unavailable' };
      host.requestUpdate();
    });
  };
  const t = host._t.bind(host);
  const lang = langOf(host._presentation, host._config?.language);
  const st = (key: SettingsI18nKey, vars?: Record<string, string | number>) => settingsT(lang, key, vars);
  const help = (text: string, label: string) => html`<hp-help instant .text=${text} .ariaLabel=${st('dialog.help_for',{name:label})}></hp-help>`;
  const set = (patch: Partial<GeneralSettingsDraft>) => { host._settingsDialog = { ...host._settingsDialog!, ...patch }; };
  const dirty = generalDirty(host, d);
  const canSave = dirty && !d.busy;
  const undo = settingsUndoVisibility(host._undoKind, host._canOptimizeUndo);
  const close = () => { forgetGeneralBaseline(host); host._settingsDialog = null; };
  const requestClose = async (event: Event) => {
    if (!dirty || d.busy) { close(); return; }
    const dialog = (event.currentTarget as HTMLElement | null)?.closest<HpDialog>('hp-dialog');
    const discard = await host._confirmDanger({
      key: 'discard-settings-dialog', kind: 'warning',
      title: st('dialog.discard_title'), message: st('dialog.discard_message'),
      confirmLabel: st('dialog.discard_confirm'), cancelLabel: st('dialog.discard_keep'),
      icon: 'mdi:content-save-off-outline', confirmIcon: 'mdi:content-save-off-outline',
    });
    if (discard) close(); else dialog?.rejectClose?.();
  };
  const leaveFor = async (action: () => void | Promise<void>) => {
    if (d.busy) return;
    if (dirty && !await host._confirmDanger({
      key: 'discard-settings-dialog', kind: 'warning',
      title: st('dialog.discard_title'), message: st('dialog.discard_message'),
      confirmLabel: st('dialog.discard_confirm'), cancelLabel: st('dialog.discard_keep'),
      icon: 'mdi:content-save-off-outline', confirmIcon: 'mdi:content-save-off-outline',
    })) return;
    close();
    await action();
  };
  /** Плитка цвета палитры: свотч — trigger пикера с той же атомарной записью. */
  const tile = (key: keyof FillColors, labelKey: I18nKey) => {
    const v = d.colors[key];
    const label = t(labelKey);
    return colorTile({
      label, heading:helpLabel(label,help(st('gs.fill_palette_help'),label)), hex: v.c, opacity: v.a, opacityLabel: st('gs.opacity_of', { name: label }),
      picker: html`<hp-color-opacity data-hp="field" data-field=${`gs-fill-${key}`} .label=${label} hide-label flat-swatch cover-swatch
        .opacityLabel=${t('space.opacity')}
        .pickerLabels=${host._colorPickerLabels}
        .color=${v.c} .opacity=${v.a} .showOpacity=${true}
        @hp-color-opacity-change=${(e: CustomEvent<{ color: string; opacity: number }>) => {
          this._setFillColor(key, { c: e.detail.color, a: e.detail.opacity });
        }}></hp-color-opacity>`,
    });
  };
  const lqiOverrides = (host._serverCfg?.spaces || [])
    .filter((space: { settings?: SignalSpaceSettings }) => signalVisibilityModeOf(space.settings) !== 'inherit')
    .map(space => {
      const mode = signalVisibilityModeOf(space.settings);
      return `${space.title || space.id} — ${st(mode === 'low' ? 'space.lqi_low' : mode === 'on' ? 'space.lqi_on' : 'space.lqi_off')}`;
    });
  const batteryOverrides = (host._serverCfg?.spaces || [])
    .filter(space => spaceDeviceBatteryModeOf(space.settings) !== 'inherit')
    .map(space => `${space.title || space.id} — ${st(`gs.device_battery_${deviceBatteryModeOf(host._settings,space.settings)}`)}`);

  return html`<hp-dialog class="ui-dialog hpf-settings-dialog" .hass=${host._presentation} lang=${lang} data-kind="settings" form-shell settings-layout wide
      .title=${st('gs.title')} .subtitle=${st('gs.scope')} icon="mdi:cog-outline" @hp-close=${requestClose}>
    <div class="body hpf-form hpf-settings-form">
      ${settingsSections(host, 'general', [
        { id: 'display', title: st('gs.section_display'), body: html`${formCard({
        id: 'display',
        title: st('gs.section_display'),
        body: formSections([
          html`${toggleRow({
            id: 'gs-volumetric-view', icon: 'mdi:cube-outline',
            title: t('gs.volumetric_view'), help: help(st('gs.volumetric_view_hint'),t('gs.volumetric_view')),
            caption: st('gs.volumetric_view_development'),
            checked: d.volumetricView, onChange: (v) => set({ volumetricView: v }),
          })}
          ${host._plan3dAbout ? html`<p class="hpf-hint" data-hp="plan-3d-about">${t('gs.about_3d', { v: host._plan3dAbout })}</p>` : nothing}
          ${c.summary ? toggleRow({
            id: 'gs-center-summary', icon: 'mdi:align-horizontal-center',
            title: st('gs.center_summary'), help: help(st('gs.center_summary_hint'), st('gs.center_summary')),
            checked: d.centerSummary, onChange: (v) => set({ centerSummary: v }),
          }) : nothing}`,
          html`${toggleRow({
            id: 'gs-room-tooltip', icon: 'mdi:tooltip-text-outline',
            title: supportT(lang, 'gs.show_room_tooltip'), help: help(st('gs.show_room_tooltip_hint'),supportT(lang, 'gs.show_room_tooltip')),
            checked: d.showRoomTooltip, onChange: (v) => set({ showRoomTooltip: v }),
          })}
          ${c.radar ? toggleRow({
            id: 'gs-radar-live', icon: 'mdi:radar',
            title: st('gs.radar_show_live'), help: help(st('gs.radar_show_live_hint'),st('gs.radar_show_live')),
            checked: d.radarShowLive, onChange: (v) => set({ radarShowLive: v }),
          }) : nothing}`,

          c.devices || c.zigbee ? html`
            ${subsection({ title: st('gs.indicators') })}
            <div class="hpf-device-indicators">
              ${c.devices ? field({
                label: st('gs.battery_label'), help:help(st('gs.battery_help'),st('gs.show_device_battery')),
                control: selectControl<DeviceBatteryMode>({
                  name: 'gs-device-battery',
                  value: d.deviceBattery,
                  ariaLabel: st('gs.battery_label'),
                  options: [
                    { value: 'all', label: st('gs.device_battery_all') },
                    { value: 'low', label: st('gs.device_battery_low') },
                    { value: 'off', label: st('gs.device_battery_off') },
                  ],
                  onChange: (deviceBattery) => set({ deviceBattery }),
                }),
              }) : nothing}
              ${c.zigbee ? field({
                label: st('gs.signal_label'), help:help(st('gs.signal_help'),st('gs.show_lqi')),
                control: selectControl<'on' | 'low' | 'off'>({
                  name: 'gs-show-lqi', value: d.showLqi === 'low' ? 'low' : d.showLqi ? 'on' : 'off',
                  ariaLabel: st('gs.signal_label'),
                  options: [
                    { value: 'on', label: st('space.lqi_on') },
                    { value: 'low', label: st('space.lqi_low') },
                    { value: 'off', label: st('space.lqi_off') },
                  ],
                  onChange: mode => set({ showLqi: mode === 'low' ? 'low' : mode === 'on' }),
                }),
              }) : nothing}
            </div>
            <p class="hpf-hint">${st('gs.global_value_caption')}</p>` : nothing,
          c.devices && batteryOverrides.length ? callout({ text: html`<strong>${st('gs.battery_label')}</strong> ${st('gs.space_overrides', { names: batteryOverrides.join(', ') })}` }) : nothing,
          c.zigbee && lqiOverrides.length ? callout({ text: html`<strong>${st('gs.signal_label')}</strong> ${st('gs.space_overrides', { names: lqiOverrides.join(', ') })}` }) : nothing,
        ]),
      })}` },
        ...(hasMarkers(c) ? [{ id: 'fills', title: st('gs.section_fills'), body: html`${formCard({
        id: 'fills',
        title: st('gs.section_fills'),
        help: nothing,
        body: formSections([
          html`<p class="hpf-hint">${st('gs.palette_shared')}</p>`,
          c.devices ? html`${subsection({ title: st('gs.temp_group') })}${colorTiles([tile('temp_cold', 'gs.temp_cold'), tile('temp_ok', 'gs.temp_ok'), tile('temp_hot', 'gs.temp_hot')])}` : nothing,
          c.zigbee ? html`${subsection({ title: st('gs.lqi_group') })}${colorTiles([tile('lqi_low', 'gs.lqi_low'), tile('lqi_high', 'gs.lqi_high')])}` : nothing,
        ], { dividers: false }),
      })}` }] : []),
        ...(c.externalScreens && host._canEdit && !host._kiosk ? [{ id: 'external-screens', title: st('screens.title'), body: html`${this.externalScreens.renderSection()}` }] : []),
        ...(c.zigbee ? [{ id: 'zigbee', title: st('gs.section_zigbee'), body: html`${formCard({
        id: 'zigbee',
        title: st('gs.section_zigbee'),
        body: formSections([
          html`<hp-zigbee-topology-settings embedded .language=${lang} .active=${selectedSettingsSection(host, 'general') === 'zigbee'} .hass=${host.hass} .value=${d.zigbeeTopology}
          .savedEnabled=${zigbeeTopologySettingsOf(host._settings).enabled} .devices=${host._renderDevices} .registry=${host._haRegistry}
          .settingsSession=${dialogSession(host, 'settings')} .settingsBusy=${d.busy} .canPrepareLoad=${canSave}
          .prepareLoad=${async () => {
            const saved = await this._saveSettingsDialog({ keepOpen: true });
            await host.updateComplete;
            return saved;
          }}
          @hp-topology-settings-change=${(event: CustomEvent<ZigbeeTopologySettings>) => set({ zigbeeTopology: event.detail })}></hp-zigbee-topology-settings>`,
        ]),
      })}` }] : []),
        { id: 'data', title: st('gs.section_maintenance'), body: html`${formCard({
        id: 'data',
        title: st('gs.section_maintenance'),
        body: formSections([
          host._canEdit && (c.planTransfer || c.installationBackup) ? html`

            <div class="hpf-actions">
              <span class="backupupload">
                <button data-hp="action" data-action="backup-import-open" class="btn" type="button" @click=${(e: Event) =>
                  ((e.currentTarget as HTMLElement).nextElementSibling as HTMLInputElement | null)?.click()}>
                  <ha-icon icon="mdi:upload"></ha-icon>${st('backup.import_open')}
                </button>
                <input data-hp="field" data-field="backup-file" type="file" accept="application/json,.json,application/zip,.zip" @change=${(event: Event) => {
                  const input = event.target as HTMLInputElement;
                  const file = input.files?.[0]; input.value = '';
                  if (file && host._canImportBackup) void leaveFor(() => this._importBackupFile(file));
                }} />
              </span>
              <button data-hp="action" data-action="backup-export-open" class="btn" data-backup-action="export" @click=${() => leaveFor(() => this._openBackupExport())}>
                <ha-icon icon="mdi:download"></ha-icon>${st('backup.export_open')}
              </button>
              ${undo.fullImport ? html`
                <button data-hp="action" data-action="plan-optimization-undo" class="btn" @click=${() => this._undoPlanOptimization()} ?disabled=${host._optimizeUndoBusy}>
                  <ha-icon icon="mdi:undo-variant"></ha-icon>${st('backup.undo_import')}
                </button>` : nothing}
            </div>` : nothing,
          c.planMaintenance ? html`<div class="hpf-actions">
            <button data-hp="action" data-action="plan-optimize" class="btn" @click=${() => this.optimizePlans.open()} ?disabled=${!host._canEdit || host._kiosk}>
              ${t('gs.align_all')}
            </button>
            ${undo.optimization ? html`
              <button data-hp="action" data-action="plan-optimization-undo" class="btn" @click=${() => this._undoPlanOptimization()} ?disabled=${!host._canOptimizeUndo || host._undoKind === 'import' || host._optimizeUndoBusy || !host._canEdit || host._kiosk}>
                ${st(host._undoKind === 'space_delete' ? 'space.undo_delete' : 'gs.optimize_undo')}
              </button>` : nothing}
          </div>` : nothing,
          html`<div class="hpf-converter"><p class="hpf-hint">${st('gs.converter_description', { formats: planConverterFormats() })}</p>
            <a class="hpf-link" href=${PLAN_CONVERTER.url} target="_blank" rel="noopener noreferrer">${st('gs.converter_link')} ↗</a>
            <p class="hpf-hint">${st('gs.converter_result')}</p></div>`,
          !host._canEdit || host._kiosk ? html`<p class="hpf-callout">${st('gs.optimize_write_required')}</p>` : nothing,
        ]),
      })}
      ${furniture?.available || furniture?.state.reference ? formCard({
        id: 'catalog',
        title: st('gs.catalog_title'),
        body: formSections([
          furniture?.available && (furniture.state.loading || furniture.uploadResult === 'uploading')
            ? callout({ text: st('gs.furniture_loading') }) : nothing,
          furniture?.state.reference && !furniture.state.loading && !furniture.state.error
            && furniture.uploadResult !== 'uploading' ? callout({
            text: st('gs.furniture_ready', { version: furniture.state.reference.version }),
          }) : nothing,
          furniture?.available && furniture.state.error && furniture.uploadResult !== 'uploading' ? callout({ text: st('gs.furniture_status', {
            reason: st(furniture.state.error === 'catalog_unavailable' ? 'gs.furniture_unavailable' : 'gs.furniture_invalid'),
          }) }) : nothing,
          furniture?.available ? toggleRow({
            id: 'gs-furniture-automatic', icon: 'mdi:sofa-outline',
            title: st('gs.furniture_auto'), help: help(st('gs.furniture_hint'), st('gs.furniture_auto')),
            checked: furniture.state.automatic, onChange: changeFurniture,
          }) : nothing,
          furniture?.available ? html`
            <div class="hpf-actions">
              <span class="backupupload">
                <button data-hp="action" data-action="gs-install-catalog" class="btn ghost" type="button"
                  ?disabled=${catalogBusy}
                  @click=${(e: Event) => ((e.currentTarget as HTMLElement).nextElementSibling as HTMLInputElement)?.click()}>
                  <ha-icon icon="mdi:upload"></ha-icon>${st('gs.furniture_install')}
                </button>
                <input data-hp="field" data-field="gs-furniture-install" type="file" accept=".zip,application/zip"
                  ?disabled=${catalogBusy} aria-label=${st('gs.furniture_install')}
                  @change=${(event: Event) => {
                    const input = event.currentTarget as HTMLInputElement;
                    if (input.files?.[0]) changeFurniture(input.files[0]);
                    input.value = '';
                  }} />
              </span>
            </div>
            <p class="hpf-hint">${st('gs.catalog_immediate')}</p>` : nothing,
        ], { dividers: false }),
      }) : nothing}` },
      ], st('dialog.section'))}
    </div>
    <div class="row dialog-action-footer hpf-footer" slot="footer">
      ${footerStatus({text:st(dirty ? 'dialog.dirty' : 'dialog.saved')})}
      <div class="dialog-action-group">
        <button data-hp="action" data-action="gs-reset" class="btn ghost" @click=${() => set({
          colors: JSON.parse(JSON.stringify(DEFAULT_FILL_COLORS)),
          showRoomTooltip: true, showLqi: true, deviceBattery: 'all', radarShowLive: true, volumetricView: false, centerSummary: false, zigbeeTopology: { enabled: false, z2mBaseTopics: [] },
        })}>${t('gs.reset')}</button>
      </div>
      <div class="dialog-action-group dialog-action-commit">
        <button class="btn ghost" data-hp="dialog-cancel" @click=${requestClose}>${t('btn.cancel')}</button>
        <button class="btn on" data-hp="dialog-confirm" @click=${() => this._saveSettingsDialog()} ?disabled=${!canSave}>
          <ha-icon icon="mdi:check"></ha-icon><span class="hpf-save-label">${d.busy ? '…' : t('btn.save')}</span>
        </button>
      </div>
    </div>
  </hp-dialog>${this.externalScreens.renderConstructor()}`;
}
