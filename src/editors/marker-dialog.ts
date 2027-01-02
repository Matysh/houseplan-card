import type { RoomCfg } from '../types';
/** Existing Device settings regrouped into the shared settings shell (#947). */
import { markerHeightDraftText } from '../marker-height';
import { GRID_IMPERIAL_CELL_CM } from '../grid-scale';
import { html, nothing, type TemplateResult } from 'lit';

import {
  callout, colorField, field, fieldGrid, footerStatus, formCard, rangeEnds,
  rangeLine, segmented, sourcePicker, subsection, textLink, tintBlock, toggleRow, unitInput, formSections,
} from './form-kit';
import { ensureSettingsDialogStyles } from './settings-styles';
import { settingsSections, revealSettingsField } from './settings-sections';
import { dialogSession } from './dialog-baseline';
import { markerDirty, markerProblems, restoreMarkerRadarRemoval } from './marker-form-state';
import { settingsCopy } from './settings-copy';
import { renderMarkerStateSource } from './marker-state-source';
import { renderMarkerMoreInfo } from './marker-more-info';
import './hp-icon-picker';
import { moreInfoDraftInvalid } from '../marker-more-info-fields';

import { resolveDevicePresentation } from '../device-presentation';
import { effectiveShowLqi } from '../signal-visibility';
import { renderColorToHex } from '../color';
import { DEVICE_ACTIVITY_BLUE } from '../device-pulse';
import type { HpColorOpacity } from '../hp-color-opacity';
import { deviceBatteryModeOf, showDeviceBatteryOf } from '../device-battery-settings';
import { ledStripsByMarker } from '../led-strip-gate';
import { LED_DEFAULT_RADIUS_CM } from '../led-strip-geometry';
import { toggleEntityCandidates } from '../device-toggle';
import { recommendedValueBadgeSource, valueBadgeCandidates, valueBadgeSourceFromKey, valueBadgeSourceKey } from '../device-value-badge';
import { forcedLightEntityOf, hasOwnStatefulLightSource, ownControllableEntities, persistedExternalControls, resolveDeviceLightSettings } from '../devices';
import { langOf, type I18nKey } from '../i18n';
import { toolsT } from '../i18n/tools';
import {
  DISPLAY_MODES, TAP_ACTIONS, displayIsNeutral, displayWantsValue, foldSearch, normalizeDeviceDisplay,
  parseRoomRef, safeUrl, spaceDisplayOf, type DeviceDisplayMode,
} from '../logic';
import { radarAfterBindingChange, recognizeRadarBinding } from '../radar-editor';
import type { ValueBadgePosition } from '../types';
import type { HouseplanEditorRuntime } from '../houseplan-editor-runtime';
/* #592: словари ярлыков и подсказок режима переехали вместе со своим
 * единственным потребителем — диалогом устройства. */
const DISPLAY_LABEL_KEYS: Record<DeviceDisplayMode, I18nKey> = {
  badge: 'display.badge', icon_ripple: 'display.icon_ripple', value: 'display.value',
  static_icon: 'display.static_icon', value_static_icon: 'display.value_static_icon',
};
const DISPLAY_HINT_KEYS: Record<DeviceDisplayMode, I18nKey> = {
  badge: 'marker.display_hint_badge', icon_ripple: 'marker.display_hint_icon_ripple',
  value: 'marker.display_hint_value', static_icon: 'marker.display_hint_static_icon',
  value_static_icon: 'marker.display_hint_value_static_icon',
};
/** Порядок сторон бейджа по референсу: сверху, справа, снизу, слева. */
const BADGE_POSITIONS: readonly ValueBadgePosition[] = ['top', 'right', 'bottom', 'left'];

/** Сообщение о состоянии рядом с полем: предупреждение или заметка с иконкой. */
function note(text: string, kind: 'warning' | 'info', id?: string): TemplateResult {
  return html`<span id=${id ?? nothing} class="hpf-note hpf-callout ${kind === 'warning' ? 'hpf-note-warning hpf-warning' : ''}"
    role=${kind === 'warning' ? 'status' : 'note'}>${text}</span>`;
}

const radiusInputs = new WeakMap<object, { owner: object | undefined; raw: string }>();
const legacyRadarPanels = new WeakMap<object, { owner: object | undefined; open: boolean }>();

export function renderMarkerDialog(this: HouseplanEditorRuntime): TemplateResult {
    const c = this.host.planHost.capabilities;
  ensureSettingsDialogStyles(this.host);
    const d = this.host._markerDialog!;
    const t = this.host._t.bind(this.host);
    const { st, shelp } = settingsCopy(this.host);
    const lang = langOf(this.host._presentation, this.host._config?.language);
    const isVirtual = d.bindingMode === 'virtual';
    const cands = this._bindingCandidates();
    const bindingStatus = isVirtual ? null : this.host._bindingStatus(d.binding);
    const canOpenBindingInHa = !isVirtual && this.host._bindingHasHaPage(d.binding);
    const previewDevice = this._markerPreviewDevice(d);
    // Untouched defaults are projections, not stored values. Re-resolve the
    // select from the current preview on every render: HA may reveal a more
    // meaningful leading entity (most visibly `light.*`) after the dialog was
    // opened. Runtime already uses that current primary, so keeping the stale
    // draft value here made the select say "Device card" while a tap toggled
    // the lamp. An explicit user choice remains authoritative and stable.
    const effectiveTapAction = this._effectiveMarkerTapAction(d, previewDevice);
    const previewSpaceDisplay = previewDevice
      ? spaceDisplayOf(this.host._serverCfg?.spaces.find((space) => space.id === previewDevice.space))
      : null;
    const previewLightDevices = previewDevice
      ? this._markerPreviewDevices(previewDevice)
      : this.host._devices;
    const toggleIntent = effectiveTapAction === 'toggle' && previewDevice
      ? this._toggleIntent(previewDevice, previewLightDevices) : null;
    const toggleHintLines = this._toggleHintLines(toggleIntent);
    const previewPresentation = previewDevice
      ? resolveDevicePresentation(this.host._planHass, previewDevice, {
          liveStates: this.host._config?.live_states !== false,
          showTemperature: this.host._config?.show_temperature !== false,
          showSignal: effectiveShowLqi(this.host._settings, previewSpaceDisplay?.showLqi, this.host._config?.show_signal),
          showBattery: showDeviceBatteryOf(this.host._settings, this.host._serverCfg?.spaces.find(space => space.id === previewDevice.space)?.settings)
            && !this.host._model.some((space) => ledStripsByMarker(space).has(previewDevice.id)),
          batteryLowOnly: deviceBatteryModeOf(this.host._settings, this.host._serverCfg?.spaces.find(space => space.id === previewDevice.space)?.settings) === 'low',
          designPreview: true,
          activityRuntime: this.host._activityRt.get(previewDevice.id),
          alertIssues: [...this.markerAlerts.previewIssues(), ...(this.host._externalAlerts?.issues(previewDevice) ?? [])],
          lightDevices: previewLightDevices,
          registryHass: this.host._fullRegistryHass,
          reducedMotion: this.host._reducedMotion,
        })
      : null;
    // Keep live auto colour steady during the picker's editing session.
    const activityPicker = this.host.renderRoot.querySelector<HpColorOpacity>('[data-activity-color]');
    const activityColor = d.rippleColor || (activityPicker?.pickerOpen
      ? activityPicker.color
      : renderColorToHex(previewPresentation?.ordinaryPulseColor, DEVICE_ACTIVITY_BLUE));
    const badgeCandidates = previewDevice
      ? valueBadgeCandidates(this.host._planHass, previewDevice, previewLightDevices) : [];
    const badgeRecommendation = previewDevice
      ? recommendedValueBadgeSource(this.host._planHass, previewDevice, badgeCandidates) : null;
    const effectiveBadgeEnabled = d.valueBadgeTouched
      ? d.valueBadgeEnabled : !!previewPresentation?.valueBadge;
    const effectiveBadgeSource = d.valueBadgeTouched
      ? d.valueBadgeSource : previewPresentation?.valueBadge?.source || d.valueBadgeSource;
    const effectiveBadgePosition = d.valueBadgeTouched
      ? d.valueBadgePosition : previewPresentation?.valueBadge?.position || d.valueBadgePosition;
    const badgeSourceKey = valueBadgeSourceKey(effectiveBadgeSource);
    const badgeSourceMissing = !!effectiveBadgeSource
      && !badgeCandidates.some((item) => item.key === badgeSourceKey);
    const selectedBadgeCandidate = badgeCandidates.find((item) => item.key === badgeSourceKey);
    const valueSourceKey = valueBadgeSourceKey(d.valueSource);
    const valueSourceMissing = !!d.valueSource && (!valueSourceKey
      || !badgeCandidates.some((item) => item.key === valueSourceKey));
    const selectedValueSourceCandidate = badgeCandidates.find((item) => item.key === valueSourceKey);
    const innerValueSourceKey = previewPresentation?.valueSource?.sourceKey || '';
    const autoHasSpatialSource = this._markerAutoHasSpatialSource(d);
    const statefulSource = !!previewDevice
      && hasOwnStatefulLightSource(this.host._planHass, { ...previewDevice, hidden: false });
    const lightSettings = resolveDeviceLightSettings(
      d.lightRole, autoHasSpatialSource, statefulSource, d.glowMode,
    );
    const glowSourceDisabled = !lightSettings.sourceExists;
    const liveGlowDisabled = !lightSettings.fromSourceEnabled;
    const passiveSource = lightSettings.passive;
    const displayedGlowMode = lightSettings.effectiveMode;
    const glowDisabledHint = d.lightRole === 'never'
      ? t('marker.glow_disabled_never')
      : d.lightRole === 'auto' && !autoHasSpatialSource
        ? t('marker.glow_disabled_auto')
        : passiveSource ? t('marker.glow_passive_hint')
          : t('marker.glow_disabled_no_entity');
    const leadingEntities = previewDevice ? ownControllableEntities(previewDevice) : [];
    // Keep the fallback text aligned with the production resolver. In
    // particular, an entity binding or the resolved primary may precede the
    // registry order used for the remaining candidates.
    const effectiveLeading = previewDevice ? forcedLightEntityOf(previewDevice) || '' : '';
    const staleLeading = !!d.lightEntity && !leadingEntities.includes(d.lightEntity);
    const toggleEntities = previewDevice ? toggleEntityCandidates(previewDevice) : [];
    const staleToggleEntity = !!d.toggleEntity && !toggleEntities.includes(d.toggleEntity);
    const automaticToggleIntent = effectiveTapAction === 'toggle'
      ? this._toggleIntentForDialog({ ...d, toggleEntity: '', toggleEntityTouched: true })
      : null;
    const automaticToggleTarget = automaticToggleIntent
      ? [...automaticToggleIntent.targets, ...automaticToggleIntent.skippedTargets]
        .map((target) => target.entityId || ('ref' in target ? target.ref : ''))
        .filter(Boolean)
        .join(', ')
      : '';
    const curLabel = (() => {
      if (isVirtual) return null;
      const found = cands.find((c) => c.value === d.binding);
      if (found) return found.label;
      const [k, ref] = d.binding.split(':');
      if (k === 'device') return this.host._fullRegistryHass.devices[ref]?.name_by_user || this.host._fullRegistryHass.devices[ref]?.name || ref;
      return this.host._fullRegistryHass.entities[ref]?.name || this.host.planHost.environment.states[ref]?.attributes?.friendly_name || ref;
    })();
    const entityName = (eid: string) => this.host.planHost.environment.states[eid]?.attributes?.friendly_name
      || this.host._fullRegistryHass.entities[eid]?.name || eid;
    const unit = this.host._imperial ? t('gs.unit_ft') : t('gs.unit_m');
    /* К10 (Q1): в edit Save только при изменениях; в create черновик нового
     * устройства сохранять есть всегда. Прежние запреты Save (занято, идёт
     * калибровка радара, привязка не выбрана или не подтверждена реестром)
     * остаются; привязка и радиус теперь ещё и названы словами под полем. */
    const edit = !!d.devId;
    const heightMaxCm = this._markerHeightLimit(d);
    const heightMax = heightMaxCm / (this.host._imperial ? GRID_IMPERIAL_CELL_CM : 1);
    const heightUnit = st(this.host._imperial ? 'marker.height.in' : 'marker.height.cm');
    const heightMaxText = new Intl.NumberFormat(lang, { maximumFractionDigits: 6, roundingMode: 'floor' } as Intl.NumberFormatOptions).format(heightMax);
    const lampSize = this.host._lightModels?.automaticSize(d.devId);
    const lampHeight = lampSize?.elevation;
    const heightRange = { max: heightMaxText, unit: heightUnit };
    const problems = markerProblems(d, effectiveTapAction, moreInfoDraftInvalid(d, this.host._planHass, this.host._fullRegistryHass), this.host._imperial, heightMaxCm);
    const problemFor = (fieldId: string) => problems.find((p) => p.field === fieldId);
    const dirty = markerDirty(this.host, d);
    const bindingUnverified = d.bindingMode === 'ha' && !d.devId && bindingStatus?.kind !== 'active';
    const canSave = !d.busy && !this._radarSetup.isActive() && problems.length === 0 && !bindingUnverified
      && (edit ? dirty : true);
    const saveTitle = problems[0] ? st(problems[0].message)
      : bindingUnverified && !!d.binding && d.binding !== 'virtual' ? t('marker.ha_registry_limited') : '';
    const requestClose = () => { void this._requestMarkerDialogClose(); };
    const reviewFirst = () => {
      const first = problems[0];
      if (!first) return;
      const node = (this.host.renderRoot as ParentNode).querySelector<HTMLElement>(`#${first.field}`);
      if (node) revealSettingsField(this.host, node);
    };
    const bindingProblem = problemFor('marker-binding');
    const nameProblem = problemFor('marker-name');
    const runTargetProblem = problemFor('marker-run-target');
    const valueBadgeSourceProblem = problemFor('marker-value-badge-source');

    // ------------------------------------------------------------ Basics
    const bindingBanner = bindingStatus?.kind === 'ha_disabled'
      ? callout({
          kind: 'warning', role: 'status', icon: 'mdi:power-plug-off-outline',
          text: t(`marker.ha_disabled_${bindingStatus.reason}` as I18nKey),
          action: canOpenBindingInHa
            ? textLink(t('btn.open_in_ha'), () => this.host._openBindingInHa(d.binding), {action:'open-in-ha'})
            : undefined,
        })
      : bindingStatus?.kind === 'unverified' && !!d.binding
        ? callout({ kind: 'warning', role: 'status', icon: 'mdi:shield-alert-outline', text: t('marker.ha_registry_limited') })
        : nothing;
    const bindingPicker = d.bindingMode === 'ha'
      ? sourcePicker({
          id: 'marker-binding',
          open: d.bindingOpen,
          current: curLabel
            ? { label: curLabel, sub: '' }
            : null,
          placeholder: t('marker.pick_ph'),
          ariaLabel: st('marker.ha_device_label'),
          filter: d.bindingFilter,
          filterPlaceholder: t('marker.search_ph'),
          candidates: cands,
          selected: d.binding,
          emptyText: t('marker.nothing_found'),
          onToggle: () => (this.host._markerDialog = { ...d, bindingOpen: !d.bindingOpen }),
          onClose: () => {
            if (this.host._markerDialog === d) this.host._markerDialog = { ...d, bindingOpen: false };
          },
          onFilter: (v) => (this.host._markerDialog = { ...d, bindingFilter: v }),
          onPick: (value) => {
            // #385(а): same-binding click is a no-op —
            // only an actual change resets value source
            // and badge (spec #378 §1.6).
            if (value === d.binding) {
              this.host._markerDialog = { ...d, bindingOpen: false };
              return;
            }
            const next = {
              ...d, binding: value, bindingOpen: false,
              moreInfoEntity: null, moreInfoTouched: true, moreInfoOpen: false, moreInfoFilter: '',
              controls: persistedExternalControls(
                value, d.controls, this.host._bindingEntities(value),
              ),
              autoIcon: this.host._autoIconForBinding(value),
              ...radarAfterBindingChange(d.radar, d.radarTouched, d.radarRemove),
            };
            this.host._markerDialog = this._announceToggleDraft({
              ...next, ...this._valueBadgeForBinding(next, value),
              valueSource: null, valueSourceTouched: true,
            });
          },
          // Q8: «Show entities» — внутри панели выбора, рядом с поиском.
          toolbar: html`<label class="hpf-check" title=${t('marker.show_entities_tip')}>
            <input data-hp="field" data-field="marker-show-entities" id="marker-show-entities" type="checkbox" .checked=${d.showEntities}
              @change=${(e: Event) => (this.host._markerDialog = { ...d, showEntities: (e.target as HTMLInputElement).checked })} />
            <span>${t('marker.show_entities')}</span>
          </label>`,
        })
      : nothing;
    const basics = formCard({
      id: 'basics',
      title: st('marker.section_basics'),
      body: formSections([
          bindingBanner,
          field({
          label: t('marker.name_label'), htmlFor: 'marker-name',
          error: nameProblem ? st(nameProblem.message) : undefined,
          control: html`<input data-hp="field" data-field="marker-name" id="marker-name" class="hpf-input" type="text" placeholder=${t('marker.name_ph')}
            aria-invalid=${nameProblem ? 'true' : nothing}
            .value=${d.name}
            @input=${(e: Event) => (this.host._markerDialog = { ...d, name: (e.target as HTMLInputElement).value })} />`,
        }),
          html`<div class="hpf-device-binding">${field({
          label: t('marker.binding_label'), help: shelp('marker.binding.help'),
          control: html`${segmented<'virtual' | 'ha'>({
            name: 'bmode',
            value: d.bindingMode,
            ariaLabel: t('marker.binding_label'),
            options: [
              ...(c.virtualDevices ? [{ value: 'virtual' as const, label: st('marker.binding_virtual_short') }] : []),
              ...(c.devices ? [{ value: 'ha' as const, label: 'Home Assistant' }] : []),
            ],
            onChange: (mode) => {
              if (mode === 'virtual') {
                // #385(а) r2-M1: no same-binding guard here on purpose — a
                // radio input fires no change event when it is already
                // checked, so this branch runs only on an actual switch to
                // virtual; the reset below is therefore always legitimate.
                const next = {
                  ...d, bindingMode: 'virtual' as const, binding: 'virtual', bindingOpen: false,
                  moreInfoEntity: null, moreInfoTouched: true, moreInfoOpen: false, moreInfoFilter: '',
                  controls: persistedExternalControls('virtual', d.controls),
                  autoIcon: this.host._autoIconForBinding('virtual'),
                  ...radarAfterBindingChange(d.radar, d.radarTouched, d.radarRemove),
                };
                this.host._markerDialog = this._announceToggleDraft({
                  ...next, ...this._valueBadgeForBinding(next, 'virtual'),
                  valueSource: null, valueSourceTouched: true,
                });
                return;
              }
              this.host._markerDialog = this._announceToggleDraft({
                ...d, bindingMode: 'ha',
                binding: d.binding === 'virtual' ? '' : d.binding,
                bindingOpen: false,
              });
            },
          })}`,
        })}
          ${isVirtual ? nothing : field({label:st('marker.ha_device_label'),htmlFor:'marker-binding',
          help:shelp('marker.binding_search_hint'),error:bindingProblem ? st(bindingProblem.message) : undefined,control:bindingPicker})}</div>`,
          field({
          label: t('marker.room_label'), htmlFor: 'marker-room',
          help:html`<hp-help instant data-help-key="marker.room.help" .text=${d.room ? st('marker.room_hint_override') : isVirtual ? st('marker.room.help') : st('marker.room_hint_auto')} .ariaLabel=${st('marker.room.help.aria')}></hp-help>`,
          control: html`<hp-settings-select><select data-hp="field" data-field="marker-room" id="marker-room" class="hpf-select"
            @change=${(e: Event) => {
              const room = (e.target as HTMLSelectElement).value;
              const ref = parseRoomRef(room);
              this.host._markerDialog = {
                ...d, room, roomTouched: true,
                radar: d.radar && ref?.space === (previewDevice?.space || '') && ref.roomId
                  ? { ...d.radar, roomId: ref.roomId } : d.radar,
                radarTouched: d.radar && ref?.roomId ? true : d.radarTouched,
              };
            }}>
            <option value="" ?selected=${!d.room}>
              ${isVirtual ? t('marker.room_choose') : t('marker.room_auto')}
            </option>
            ${this.host._allRoomsFlat().map(
              (r) => html`<option value=${r.value} ?selected=${r.value === d.room}>${r.label}</option>`,
            )}
          </select></hp-settings-select>`,
        }),
          this.host._bindingHasClimate(d.binding)
          ? html`${subsection({title:st('marker.room_metrics')})}${toggleRow({
              id:'marker-use-climate-temp',compact:true,title:t('marker.use_climate_temp'),
              help:html`<hp-help instant data-help-key="marker.use_climate_temp_tip"
                .text=${t('marker.use_climate_temp_tip')} .ariaLabel=${t('marker.use_climate_temp')}></hp-help>`,
              checked:d.useClimateTemp,onChange:(value)=>(this.host._markerDialog={...d,useClimateTemp:value}),
            })}` : nothing,
        ]),
    });

    // --------------------------------------------------------- Tap action
    const chooseChannel = automaticToggleIntent?.noneReason === 'choose-channel'
      || (staleToggleEntity && !!previewDevice?.childToggleEntities?.length);
    const toggleEntityField = effectiveTapAction === 'toggle'
        && (toggleEntities.length > 1 || staleToggleEntity || chooseChannel)
      ? html`<div class="markertoggleentity">${field({
          label: t('marker.toggle_entity_label'), htmlFor: 'marker-toggle-entity', help: this._help('marker.toggle_entity.help'),
          control: html`<hp-settings-select><select data-hp="field" data-field="marker-toggle-entity" id="marker-toggle-entity" class="hpf-select"
            @change=${(e: Event) => {
              const next = {
                ...d,
                toggleEntity: (e.target as HTMLSelectElement).value,
                toggleEntityTouched: true,
              };
              this.host._markerDialog = this._announceToggleDraft(next);
            }}>
            <option value="" ?selected=${staleToggleEntity || !d.toggleEntity}>
              ${chooseChannel ? t('marker.toggle_choose_channel') : t('marker.toggle_entity_auto', {
                entity: automaticToggleTarget || t('marker.toggle_entity_none'),
              })}
            </option>
            ${toggleEntities.map((eid) => html`<option value=${eid}
              ?selected=${!staleToggleEntity && eid === d.toggleEntity}>
              ${entityName(eid)} · ${eid}
            </option>`)}
          </select></hp-settings-select>`,
          hint: chooseChannel && staleToggleEntity
            ? note(t('marker.toggle_none_choose_channel'), 'warning')
            : staleToggleEntity
            ? note(t('marker.toggle_entity_missing', {
                entity: d.toggleEntity,
                fallback: automaticToggleTarget || t('marker.toggle_entity_none'),
              }), 'warning')
            : undefined,
        })}</div>`
      : nothing;
    const runTargetField = effectiveTapAction === 'run'
      ? (() => {
          const q = foldSearch(d.runFilter.trim());
          const runCands = this._runCandidates().filter(
            (c) => !q || foldSearch(c.label).includes(q) || c.value.includes(q),
          );
          const cur = d.tapTarget ? this._runCandidates().find((c) => c.value === d.tapTarget) : null;
          return field({
            label: t('marker.run_target_label'), htmlFor: 'marker-run-target',
            error: runTargetProblem ? st(runTargetProblem.message) : undefined,
            control: html`
              ${d.tapTarget && !cur
                ? callout({ kind: 'warning', role: 'status', text: t('marker.run_target_gone', { id: d.tapTarget }) })
                : nothing}
              <input data-hp="field" data-field="marker-run-target" id="marker-run-target" class="hpf-input" type="text" placeholder=${t('marker.run_search_ph')}
                aria-invalid=${runTargetProblem ? 'true' : nothing}
                .value=${cur ? cur.label : d.runFilter}
                @focus=${(e: Event) => { (e.target as HTMLInputElement).select(); }}
                @input=${(e: Event) => (this.host._markerDialog = { ...d, runFilter: (e.target as HTMLInputElement).value, tapTarget: '' })} />
              ${!cur
                ? html`<div class="hpf-panel"><div class="hpf-list" role="listbox" aria-label=${t('marker.run_target_label')}>
                    ${runCands.slice(0, 40).map(
                      (c) => html`<button data-hp="field-option" data-field="marker-run-target" data-value=${c.value} type="button" role="option" class="hpf-cand ${c.value === d.tapTarget ? 'sel' : ''}"
                        aria-selected=${c.value === d.tapTarget ? 'true' : 'false'}
                        @click=${() => (this.host._markerDialog = { ...d, tapTarget: c.value, runFilter: '' })}>
                        <span>${c.label}</span><small>${c.sub}</small>
                      </button>`,
                    )}
                    ${!runCands.length ? html`<p class="hpf-hint">${t('marker.nothing_found')}</p>` : nothing}
                  </div></div>`
                : nothing}`,
          });
        })()
      : nothing;
    const controlCands = d.controlsFilter.trim() ? this._controlCandidates(d) : [];
    const tap = formCard({
      id: 'tap',
      title: st('marker.section_actions'),
      body: formSections([
          field({
          label: t('marker.tap_label'), htmlFor: 'marker-tap-action',
          control: html`<hp-settings-select><select data-hp="field" data-field="marker-tap-action" id="marker-tap-action" class="hpf-select"
            aria-describedby=${effectiveTapAction === 'toggle' ? 'marker-toggle-hint' : nothing}
            @change=${(e: Event) => {
              const next = {
                ...d,
                tapAction: (e.target as HTMLSelectElement).value,
                tapActionTouched: true,
              };
              this.host._markerDialog = this._announceToggleDraft(next);
            }}>
            ${TAP_ACTIONS.map((v) => html`<option value=${v} ?selected=${v === effectiveTapAction}>
                ${t(`tap.${v.replace('-', '_')}` as I18nKey)}
              </option>`)}
          </select></hp-settings-select>`,
          hint: effectiveTapAction === 'toggle'
            ? html`<span id="marker-toggle-hint" class="hpf-note hpf-callout" role="note">${toggleHintLines.map((line) => html`<span class="hpf-hint-line">${line}</span>`)}</span>
              <span class="sr-only" role="status" aria-live="polite">${d.tapHintAnnouncement}</span>`
            : undefined,
        }),
          effectiveTapAction === 'more-info' ? renderMarkerMoreInfo({
            draft: d, device: previewDevice, hass: this.host._planHass, registry: this.host._fullRegistryHass,
            t: st, emptyText: t('marker.nothing_found'),
            error: problemFor('marker-more-info-entity') ? st('marker.more_info_invalid') : undefined,
            change: draft => { this.host._markerDialog = draft; },
          }) : nothing,
          toggleEntityField,
          runTargetField,
          effectiveTapAction === 'run' || effectiveTapAction === 'toggle'
          ? toggleRow({
              id: 'marker-tap-confirm', icon: 'mdi:check-decagram-outline',
              title: t('marker.tap_confirm'),
              help: html`<hp-help instant .text=${t('marker.tap_confirm_tip')} .ariaLabel=${t('marker.tap_confirm')}></hp-help>`,
              checked: d.tapConfirm,
              onChange: (v) => (this.host._markerDialog = { ...d, tapConfirm: v }),
            })
          : nothing,
          field({
          label: t('marker.controls_label'), htmlFor: 'marker-controls-filter', help: this._help('marker.controls.help'),
          control: html`
            ${d.controls.length
              ? html`<div class="hpf-chips">
                  ${d.controls.map((eid) => {
                    const info = this._controlRefInfo(eid);
                    return html`<span class="hpf-chip ${info.warning ? 'hpf-chip-warning' : ''}" title=${info.sub}>
                      <ha-icon icon=${info.icon} aria-hidden="true"></ha-icon><span>${info.label}</span>
                      <button data-hp="action" data-action="marker-control-remove" data-value=${eid} type="button" aria-label=${`${t('btn.delete')}: ${info.label}`} title=${t('btn.delete')}
                        @click=${() => (this.host._markerDialog = this._announceToggleDraft({
                          ...d, controls: d.controls.filter((x) => x !== eid),
                        }))}><ha-icon icon="mdi:close"></ha-icon></button>
                    </span>`;
                  })}
                </div>`
              : nothing}
            <div class="hpf-picker ${controlCands.length || d.controlsFilter.trim() ? 'open' : ''}">
              <input data-hp="field" data-field="marker-controls-filter" id="marker-controls-filter" class="hpf-input" type="text" autocomplete="off" placeholder=${t('marker.controls_filter')}
                .value=${d.controlsFilter}
                @input=${(e: Event) => (this.host._markerDialog = { ...d, controlsFilter: (e.target as HTMLInputElement).value })} />
              ${d.controlsFilter.trim()
                ? html`<div class="hpf-panel"><div class="hpf-list" role="listbox" aria-label=${t('marker.controls_label')}>
                    ${controlCands.map((candidate) => html`<button data-hp="field-option" data-field="marker-controls" data-value=${candidate.value} type="button" role="option" class="hpf-cand" aria-selected="false"
                        @click=${() => this._addControlRef(d, candidate.value)}>
                        <span><ha-icon icon=${candidate.icon} aria-hidden="true"></ha-icon> ${candidate.label}</span>
                        <small>${candidate.sub}</small>
                      </button>`)}
                    ${!controlCands.length ? html`<p class="hpf-hint">${t('marker.nothing_found')}</p>` : nothing}
                  </div></div>`
                : nothing}
            </div>`,
        }),
        ]),
    });

    // ----------------------------------------------------- Light and glow
    const glowValue = displayedGlowMode !== 'auto'
      ? html`<div class="markerglowvalue">${formSections([field({
          label: t('marker.glow_color'),
          control: colorField({
            hex: d.glowColor, disabled: glowSourceDisabled,
            picker: html`<hp-color-opacity data-hp="field" data-field="marker-glow-color" .label=${t('marker.glow_color')} hide-label flat-swatch
              .color=${d.glowColor} .opacity=${1} .showOpacity=${false}
              .pickerLabels=${this.host._colorPickerLabels}
              .disabled=${glowSourceDisabled}
              @hp-color-opacity-change=${(e: CustomEvent<{ color: string }>) => {
                this.host._markerDialog = {
                  ...d, glowMode: displayedGlowMode,
                  glowColor: e.detail.color, glowColorDrafted: true, glowTouched: true,
                };
              }}></hp-color-opacity>`,
          }),
        }),
        displayedGlowMode === 'fixed'
          ? html`<div class="hpf-field">
              <span class="hpf-label hpf-labelrow"><label for="marker-glow-brightness">${t('marker.glow_brightness')}</label></span>
              ${rangeLine({
                id: 'marker-glow-brightness', min: 1, max: 100, step: 1, value: Math.round(d.glowBrightness), unit: '%',
                ariaLabel: t('marker.glow_brightness'), disabled: glowSourceDisabled,
                slider: this._rangeInput(1, 100, 1, d.glowBrightness, (n) => {
                  this.host._markerDialog = {
                    ...d, glowMode: displayedGlowMode,
                    glowBrightness: n, glowBrightnessDrafted: true, glowTouched: true,
                  };
                }, glowSourceDisabled, t('marker.glow_brightness'), 'marker-glow-brightness-slider'),
                onInput: (n) => {
                  this.host._markerDialog = {
                    ...d, glowMode: displayedGlowMode,
                    glowBrightness: n, glowBrightnessDrafted: true, glowTouched: true,
                  };
                },
              })}
            </div>`
          : nothing])}</div>`
      : nothing;
    const owner = dialogSession(this.host, 'marker');
    const strip = previewDevice && ledStripsByMarker(this.host._model.find(space => space.id === previewDevice.space)).has(previewDevice.id);
    const defaultRadius = strip
      ? String(this.host._imperial ? Math.round(LED_DEFAULT_RADIUS_CM / 30.48 * 10) / 10 : LED_DEFAULT_RADIUS_CM / 100)
      : this.host._glowRadiusPlaceholder;
    const radiusInput = radiusInputs.get(this.host);
    const radiusValue = radiusInput && radiusInput.owner === owner ? radiusInput.raw : d.glowRadius || defaultRadius;
    const light = formCard({
      id: 'light',
      title: st('marker.section_light'),
      body: formSections([
          field({
          label: t('marker.light_role_label'), help: this._help('marker.light_role.help'),
          hint: d.lightRole === 'auto' ? st('marker.light_auto_state', {
            state: st(autoHasSpatialSource ? 'marker.light_current_yes' : 'marker.light_current_no'),
          }) : undefined,
          control: segmented<'auto' | 'always' | 'never'>({
            name: 'marker-light-role',
            value: d.lightRole,
            ariaLabel: t('marker.light_role_label'),
            options: [
              { value: 'auto', label: st('marker.state_source_auto') },
              { value: 'always', label: st('marker.light_role_seg_always') },
              { value: 'never', label: st('marker.light_role_seg_never') },
            ],
            onChange: (role) => this._setMarkerLightRole(role),
          }),
        }),
          d.lightRole === 'always' && (leadingEntities.length > 1 || staleLeading)
          ? html`<div class="markerleadingentity">${field({
              label: t('marker.light_entity_label'), htmlFor: 'marker-light-entity', help: this._help('marker.light_entity.help'),
              control: html`<hp-settings-select><select data-hp="field" data-field="marker-light-entity" id="marker-light-entity" class="hpf-select"
                @change=${(e: Event) => (this.host._markerDialog = {
                  ...d,
                  lightEntity: (e.target as HTMLSelectElement).value,
                  lightEntityTouched: true,
                })}>
                <option value="" ?selected=${staleLeading || !d.lightEntity}>
                  ${t('marker.light_entity_auto', {
                    entity: effectiveLeading || t('marker.light_entity_none'),
                  })}
                </option>
                ${leadingEntities.map((eid) => html`<option value=${eid}
                  ?selected=${!staleLeading && eid === d.lightEntity}>
                  ${entityName(eid)} · ${eid}
                </option>`)}
              </select></hp-settings-select>`,
              hint: staleLeading
                ? note(t('marker.light_entity_missing', { entity: d.lightEntity, fallback: effectiveLeading || '—' }), 'warning')
                : undefined,
            })}</div>`
          : nothing,
          html`<div class="hpf-block markerglowblock ${glowSourceDisabled ? 'hpf-disabled' : ''}" aria-disabled=${glowSourceDisabled ? 'true' : 'false'}>
          ${subsection({ title: t('marker.glow_color_label'), help: this._help('marker.glow_mode.help') })}
          ${segmented<'auto' | 'color' | 'fixed'>({
            name: 'marker-glow-mode',
            value: displayedGlowMode,
            ariaLabel: t('marker.glow_color_label'),
            options: [
              { value: 'auto', label: t('marker.glow_mode_auto'), disabled: liveGlowDisabled,
                describedBy: liveGlowDisabled ? 'marker-glow-disabled-hint' : undefined },
              { value: 'color', label: t('marker.glow_mode_color'), disabled: glowSourceDisabled,
                describedBy: glowSourceDisabled ? 'marker-glow-disabled-hint' : undefined },
              { value: 'fixed', label: t('marker.glow_mode_fixed'), disabled: glowSourceDisabled,
                describedBy: glowSourceDisabled ? 'marker-glow-disabled-hint' : undefined },
            ],
            onChange: (mode) => this._setMarkerGlowMode(mode),
          })}
          ${glowValue}
          <div class="hpf-device-radius">${field({
            label: t('marker.glow_radius_label'), htmlFor: 'marker-glow-radius',
            error: problemFor('marker-glow-radius') ? st(problemFor('marker-glow-radius')!.message) : undefined, help: this._help('marker.glow_radius.help'),
            hint: d.glowRadius.trim() ? undefined : st('marker.glow_radius_empty_hint', { v: `${defaultRadius} ${unit}` }),
            control: unitInput({
              id: 'marker-glow-radius', unit, min: this.host._imperial ? 10 / 30.48 : .1, max: this.host._imperial ? 10000 / 30.48 : 100, step: 'any', value: radiusValue, wide:true,
              placeholder: defaultRadius, ariaLabel: t('marker.glow_radius_label'),
              disabled: glowSourceDisabled && !problemFor('marker-glow-radius'),
              describedBy: glowSourceDisabled || passiveSource ? 'marker-glow-disabled-hint' : undefined,
              invalid: !!problemFor('marker-glow-radius'),
              preserveBadInput: d.glowRadiusBadInput,
              onInput: (raw, input) => { radiusInputs.set(this.host,{owner,raw}); this.host._markerDialog = { ...d, glowRadius: raw, glowRadiusBadInput: input.validity.badInput }; },
            }),
          })}</div>
          ${glowSourceDisabled || passiveSource
            ? callout({ id: 'marker-glow-disabled-hint', kind: 'info', role: 'note', icon: 'mdi:information-outline', text: glowDisabledHint })
            : nothing}
        </div>`,
        ]),
    });

    // --------------------------------------------------------- Appearance
    const iconControl = html`<hp-icon-picker data-hp="field" data-field="marker-icon" id="marker-icon"
      .value=${d.icon} .autoIcon=${d.autoIcon} .label=${t('marker.icon_label')}
      .labels=${{ search:st('marker.icon_search'), clear:st('marker.icon_clear'), use:st('marker.icon_use'),
        loading:st('marker.icon_loading'), error:st('marker.icon_load_error'), retry:st('marker.icon_retry') }}
      @value-changed=${(e:CustomEvent<{value:string}>) => {this.host._markerDialog={...d,icon:e.detail.value};}}></hp-icon-picker>`;
    const badgeToggleDisabled = displayIsNeutral(d.display) || (!badgeCandidates.length && !d.valueBadgeSource);
    // Retain access to an existing strip or lamp model even if a binding changes or it is hidden.
    const ownsForm = d.devId && this.host._serverCfg?.spaces.some(space =>
      space.led_strips?.some((item: { marker: string | null }) => item.marker === d.devId)
      || space.decor?.some((item: { light?: { marker: string } }) => item.light?.marker === d.devId));
    const ledControl = ownsForm || autoHasSpatialSource || statefulSource || d.lightRole === 'always' || isVirtual
      ? this.host._ledSection(d.devId) : nothing;
    const appearance = formCard({
      id: 'appearance',
      title: st('marker.section_appearance'),
      body: formSections([
          html`<div class="hpf-device-face">
            ${field({
              label: t('marker.icon_label'), htmlFor: 'marker-icon',
              error: problemFor('marker-icon') ? st(problemFor('marker-icon')!.message) : undefined, help: shelp('marker.icon.help'),
              control: iconControl,
            })}
            ${field({
              label: st('marker.display_method'), htmlFor: 'marker-display',
              help:html`<hp-help instant data-help-key="marker.display.help" .text=${`${st('marker.display.help')} ${t(DISPLAY_HINT_KEYS[d.display])}`} .ariaLabel=${st('marker.display.help.aria')}></hp-help>`,
              control: html`<hp-settings-select><select data-hp="field" data-field="marker-display" id="marker-display" class="hpf-select"
                @change=${(e: Event) => (this.host._markerDialog = {
                  ...d,
                  display: normalizeDeviceDisplay((e.target as HTMLSelectElement).value),
                })}>
                ${DISPLAY_MODES.map((v) => html`<option value=${v} ?selected=${v === d.display}>
                  ${t(DISPLAY_LABEL_KEYS[v])}
                </option>`)}
              </select></hp-settings-select>`,
            })}
            ${displayWantsValue(d.display)
            ? html`<div class="markervaluesource">${field({
                label: st('marker.value_source_instead'), htmlFor: 'marker-value-source', help: this._help('marker.value_source.help'),
                control: html`<hp-settings-select><select data-hp="field" data-field="marker-value-source" id="marker-value-source" class="hpf-select" ?disabled=${isVirtual}
                  @change=${(e: Event) => (this.host._markerDialog = {
                    ...d,
                    valueSource: valueBadgeSourceFromKey((e.target as HTMLSelectElement).value),
                    valueSourceTouched: true,
                  })}>
                  <option value="" ?selected=${!d.valueSource}>
                    ${t('marker.value_source_auto')}
                  </option>
                  ${valueSourceMissing ? html`<option value=${valueSourceKey || '__missing__'} selected>
                    ${t('marker.value_badge_missing')}
                  </option>` : nothing}
                  ${badgeCandidates.map((candidate) => html`<option value=${candidate.key}
                    ?selected=${candidate.key === valueSourceKey}
                    title=${candidate.technical}>
                    ${this._valueBadgeCandidateLabel(candidate)} · ${candidate.value}
                  </option>`)}
                </select></hp-settings-select>`,
                hint: isVirtual
                  ? note(t('marker.preview.reason.value_virtual'), 'info')
                  : valueSourceMissing
                    ? note(t('marker.value_source_missing_hint'), 'warning')
                    : selectedValueSourceCandidate
                      ? html`<code class="hpf-mono">${selectedValueSourceCandidate.technical}</code>`
                      : undefined,
              })}</div>`
            : nothing}
            ${renderMarkerStateSource({ draft: d, registry: this.host._fullRegistryHass, hass: this.host._planHass,
              protectedFace: previewPresentation?.protectedFace === true,
              t: st, searchPlaceholder: t('opening.search_ph'), emptyText: t('marker.nothing_found'),
              change: (next) => { if (this.host._markerDialog === d) this.host._markerDialog = next; },
            })}
          </div>`,
          d.display === 'icon_ripple'
          ? formSections([field({
              label: t('marker.activity_color'),
              control: html`<div class="ripple-colorrow">${colorField({
                hex: activityColor,
                picker: html`<hp-color-opacity data-hp="field" data-field="marker-activity-color" data-activity-color .label=${t('marker.activity_color')} hide-label flat-swatch
                  .pickerLabels=${this.host._colorPickerLabels}
                  .color=${activityColor} .opacity=${1} .showOpacity=${false}
                  @hp-color-opacity-change=${(e: CustomEvent<{ color: string }>) => {
                    this.host._markerDialog = { ...d, rippleColor: e.detail.color };
                  }}></hp-color-opacity>`,
              })}</div>`,
            }),
            html`<div class="hpf-field ripple-sizerow">
              <span class="hpf-label hpf-labelrow"><label for="marker-ripple-size">${t('marker.ripple_size')}</label></span>
              ${rangeLine({
                id: 'marker-ripple-size', min: 1, max: 8, step: 0.5, value: d.rippleSize, unit: '×', ariaLabel: t('marker.ripple_size'),
                slider: this._rangeInput(1, 8, 0.5, d.rippleSize, (n) => (this.host._markerDialog = { ...d, rippleSize: n }), false, t('marker.ripple_size'), 'marker-ripple-size-slider'),
                onInput: (n) => (this.host._markerDialog = { ...d, rippleSize: n }),
              })}
              <p class="hpf-hint" role="note">${t('marker.activity_alarm_note')}</p>
            </div>`])
          : nothing,
          displayIsNeutral(d.display) && this.host._bindingHasAlarm(d.binding)
          ? callout({ kind: 'warning', role: 'note', icon: 'mdi:alert-outline', text: t('marker.static_alarm_warning') })
          : nothing,
          html`<div class="hpf-block markerbadgegroup" role="group" aria-label=${t('marker.value_badge_title')}>
          ${toggleRow({
            id: 'marker-value-badge', compact: true, icon: displayIsNeutral(d.display) ? 'mdi:eye-off-outline' : 'mdi:card-text-outline',
            title: t('marker.value_badge_enabled'), help: this._help('marker.value_badge.help'),
            checked: effectiveBadgeEnabled, disabled: badgeToggleDisabled,
            onChange: (enabled) => {
              const source = effectiveBadgeSource || badgeRecommendation;
              this.host._markerDialog = {
                ...d,
                valueBadgeEnabled: enabled && !!source,
                valueBadgeSource: source,
                valueBadgeTouched: true,
              };
            },
          })}
          ${displayIsNeutral(d.display)
            ? callout({ kind: 'info', role: 'note', icon: 'mdi:information-outline', text: t('marker.value_badge_static') })
            : !badgeCandidates.length && !d.valueBadgeSource
              ? callout({ kind: 'info', role: 'note', icon: 'mdi:information-outline', text: t('marker.value_badge_empty') })
              : nothing}
          ${effectiveBadgeEnabled ? html`
            ${displayWantsValue(d.display) ? html`<p class="hpf-hint">${st('marker.sources_explanation')}</p>` : nothing}
            ${field({
              label: t('marker.value_badge_source'), htmlFor: 'marker-value-badge-source', help: this._help('marker.value_badge_source.help'),
              error: valueBadgeSourceProblem ? st(valueBadgeSourceProblem.message) : undefined,
              control: html`<hp-settings-select><select data-hp="field" data-field="marker-value-badge-source" id="marker-value-badge-source" class="hpf-select"
                aria-invalid=${valueBadgeSourceProblem ? 'true' : nothing}
                @change=${(e: Event) => (this.host._markerDialog = {
                  ...d,
                  valueBadgeSource: valueBadgeSourceFromKey((e.target as HTMLSelectElement).value),
                  valueBadgeEnabled: true,
                  valueBadgeTouched: true,
                })}>
                ${badgeSourceMissing ? html`<option value=${badgeSourceKey} selected>
                  ${t('marker.value_badge_missing')}
                </option>` : nothing}
                ${badgeCandidates.map((candidate) => html`<option value=${candidate.key}
                  ?selected=${candidate.key === badgeSourceKey}
                  title=${candidate.technical}>
                  ${this._valueBadgeCandidateLabel(candidate)} · ${candidate.value}
                </option>`)}
              </select></hp-settings-select>`,
              hint: badgeSourceMissing
                ? note(t('marker.value_badge_missing_hint'), 'warning')
                : displayWantsValue(d.display) && badgeSourceKey === innerValueSourceKey
                  ? note(t('marker.value_badge_duplicate'), 'info')
                  : selectedBadgeCandidate
                    ? html`<code class="hpf-mono">${selectedBadgeCandidate.technical}</code>`
                    : undefined,
            })}
            ${field({
              label: t('marker.value_badge_position'), help: this._help('marker.value_badge_position.help'),
              control: segmented<ValueBadgePosition>({
                name: 'marker-value-badge-position',
                value: effectiveBadgePosition,
                ariaLabel: t('marker.value_badge_position'),
                options: BADGE_POSITIONS.map((position) => ({ value: position, label: t(`marker.value_badge_${position}` as I18nKey) })),
                onChange: (position) => (this.host._markerDialog = {
                  ...d,
                  valueBadgeEnabled: effectiveBadgeEnabled,
                  valueBadgeSource: effectiveBadgeSource,
                  valueBadgePosition: position,
                  valueBadgeTouched: true,
                }),
              }),
            })}
          ` : nothing}
        </div>`,
          html`<div class="hpf-device-geometry">${subsection({ title: t('marker.size_label'), help: shelp('marker.size.help') })}${fieldGrid([
          html`<div class="hpf-field markersize">
            <span class="hpf-label hpf-labelrow"><label for="marker-size">${st('marker.size_short')}</label></span>
            ${rangeLine({
              id: 'marker-size', min: 0.5, max: 3, step: 0.1, value: Number(d.size.toFixed(1)), unit: '×', ariaLabel: st('marker.size_short'),
              slider: this._rangeInput(0.5, 3, 0.1, d.size, (n) => (this.host._markerDialog = { ...d, size: n }), false, st('marker.size_short'), 'marker-size-slider'),
              onInput: (n) => (this.host._markerDialog = { ...d, size: n }),
            })}
            ${rangeEnds('×0.5', '×3')}
          </div>`,
          html`<div class="hpf-field markerangle">
            <span class="hpf-label hpf-labelrow"><label for="marker-angle">${t('marker.angle_label')}</label></span>
            ${''/* 5 degrees, not 10 (owner 2026-08-03): a marker often has to
                   line up with a wall that is not on a 10-degree grid. */}
            ${rangeLine({
              id: 'marker-angle', min: 0, max: 355, step: 5, value: d.angle, unit: '°', ariaLabel: t('marker.angle_label'),
              slider: this._rangeInput(0, 355, 5, d.angle, (n) => (this.host._markerDialog = { ...d, angle: n }), false, t('marker.angle_label'), 'marker-angle-slider'),
              onInput: (n) => (this.host._markerDialog = { ...d, angle: n }),
            })}
            ${rangeEnds('0°', '355°')}
          </div>`,
        ])}
            ${field({
              label: st('marker.height.label'), htmlFor: 'marker-height', help: shelp('marker.height.help'),
              hint: st(lampHeight == null ? 'marker.height.hint' : lampSize?.from === 'ceiling' ? 'decor.elevation_3d.help_ceiling' : 'marker.height.hint_model', heightRange),
              error: problemFor('marker-height') ? st('marker.height.error', heightRange) : undefined,
              control: unitInput({ id: 'marker-height', unit: heightUnit,
                value: markerHeightDraftText(d, this.host._imperial), min: 0, max: heightMax, step: 'any', wide: true,
                placeholder: lampHeight == null ? st('marker.height.auto') : String(+(lampHeight / (this.host._imperial ? GRID_IMPERIAL_CELL_CM : 1)).toFixed(1)),
                invalid: !!problemFor('marker-height'), preserveBadInput: d.heightBadInput,
                onInput: (raw, input) => {
                  this.host._markerDialog = { ...d, heightText: raw, heightTouched: true, heightBadInput: input.validity.badInput };
                },
              }),
            })}
          </div>`,
          html`<div class="hpf-device-indicators">
            ${subsection({ title: st('marker.indicators') })}
            ${toggleRow({
              id: 'marker-hide-battery', compact: true, icon: 'mdi:battery-off-outline',
              title: t('marker.hide_battery'), help:shelp('marker.hide_battery.help'),
              checked: d.hideBattery,
              onChange: (hidden) => (this.host._markerDialog = { ...d, hideBattery: hidden }),
            })}
            ${toggleRow({
              id: 'marker-hide-signal', compact: true, icon: 'mdi:signal-off',
              title: st('marker.hide_signal'), help: shelp('marker.hide_signal_help'),
              checked: d.hideSignal,
              onChange: (hidden) => (this.host._markerDialog = { ...d, hideSignal: hidden }),
            })}
            <p class="hpf-hint">${st('marker.indicators_hint')}</p>
          </div>`,
          ledControl,
          previewPresentation
          // Q3 (решение владельца): hp-device-preview целиком — у него свой
          // заголовок «Display preview · Now» и свой блок на тинте, обёртка не нужна.
          ? html`<hp-device-preview
              .hass=${this.host._planHass}
              .integrationMetadata=${this.host._haIntegrationMetadata}
              .language=${lang}
              .presentation=${previewPresentation}
              .registry=${this.host._haRegistry}
              .deviceName=${d.name.trim() || previewDevice?.name || curLabel || ''}>
            </hp-device-preview>`
          : tintBlock({
              title: t('marker.preview.title'),
              body: html`<div class="devicepreview-empty hpf-empty-state hpf-reading-block">
                <ha-icon icon="mdi:eye-outline"></ha-icon>
                <span>${t('marker.preview.select_source')}</span>
              </div>`,
            }),
        ]),
    });

    // ------------------------------------------------------------ Details
    const automaticRadar = c.radar && !!previewDevice && !isVirtual && recognizeRadarBinding(previewDevice,this.host._fullRegistryHass).eligible;
    const persistedMarker = this.host._markers.find(marker => marker.id === d.devId);
    const radarDevice = previewDevice && persistedMarker?.radar
      ? {...previewDevice,marker:{...(previewDevice.marker || persistedMarker),radar:persistedMarker.radar}}
      : previewDevice;
    const legacyRadar = c.radar && !automaticRadar && !!persistedMarker?.radar;
    const legacyPanel = legacyRadarPanels.get(this.host);
    const details = formCard({
      id: 'details',
      title: st('marker.section_details'),
      body: formSections([
          fieldGrid([
          field({
            label: t('marker.model_label'), htmlFor: 'marker-model',
          error: problemFor('marker-model') ? st(problemFor('marker-model')!.message) : undefined,
            control: html`<input data-hp="field" data-field="marker-model" id="marker-model" class="hpf-input" type="text" placeholder=${t('marker.model_ph')}
              .value=${d.model}
              @input=${(e: Event) => (this.host._markerDialog = { ...d, model: (e.target as HTMLInputElement).value })} />`,
          }),
          field({
            label: t('marker.link_label'), htmlFor: 'marker-link',
          error: problemFor('marker-link') ? st(problemFor('marker-link')!.message) : undefined,
            hint: st('marker.link_hint'),
            control: html`<input data-hp="field" data-field="marker-link" id="marker-link" class="hpf-input" type="url" placeholder="https://…"
              .value=${d.link}
              @input=${(e: Event) => (this.host._markerDialog = { ...d, link: (e.target as HTMLInputElement).value })} />`,
          }),
        ], { stacked: true }),
          field({
          label: t('marker.desc_label'), htmlFor: 'marker-description',
          error: problemFor('marker-description') ? st(problemFor('marker-description')!.message) : undefined,
          control: html`<textarea data-hp="field" data-field="marker-description" id="marker-description" class="hpf-input" rows="3" placeholder=${t('marker.desc_ph')}
            .value=${d.description}
            @input=${(e: Event) => (this.host._markerDialog = { ...d, description: (e.target as HTMLTextAreaElement).value })}></textarea>`,
        }),
          field({
          label: t('marker.manuals_label'),
          control: html`
            ${d.pdfs.length
              ? html`<div class="hpf-chips">
                  ${d.pdfs.map((p) => html`<span class="hpf-chip"><ha-icon icon="mdi:file-pdf-box" aria-hidden="true"></ha-icon>
                    <a href="${safeUrl(this.host._displayLink(p.url)) || '#'}" target="_blank" rel="noreferrer noopener">${p.name}</a>
                    <button data-hp="action" data-action="marker-attachment-remove" data-value=${p.url} type="button" aria-label=${`${t('btn.delete')}: ${p.name}`} title=${t('btn.delete')}
                      @click=${() => this._removeMarkerPdf(p.url)}><ha-icon icon="mdi:close"></ha-icon></button></span>`)}
                </div>`
              : nothing}
            <div class="hpf-actions">
              <button data-hp="action" data-action="marker-attachment-add" class="btn ghost filebtn" type="button" @click=${(e: Event) =>
                ((e.currentTarget as HTMLElement).nextElementSibling as HTMLInputElement | null)?.click()}>
                <ha-icon icon="mdi:paperclip"></ha-icon>${t('btn.attach')}
              </button>
              <input data-hp="field" data-field="marker-attachments" type="file" hidden multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,application/pdf"
                @change=${(e: Event) => this._pickMarkerFiles(e)} />
            </div>`,
        }),
          legacyRadar ? callout({
          kind: 'warning',
          text: d.radarRemove ? toolsT(lang, 'marker.legacy_radar_removed_hint') : st('marker.legacy_radar_hint'),
          action: textLink(d.radarRemove ? toolsT(lang, 'marker.legacy_radar_restore') : st('marker.legacy_radar_open'), () => {
            if (d.radarRemove) this.host._markerDialog = restoreMarkerRadarRemoval(this.host, d);
            legacyRadarPanels.set(this.host, { owner, open: true });
            this.host.requestUpdate();
          }, {action:d.radarRemove ? 'radar-legacy-restore' : 'radar-legacy-open'}),
        }) : nothing,
          legacyRadar && legacyPanel && legacyPanel.owner===owner && legacyPanel.open ? this._renderRadarSection(d,radarDevice,'additional') : nothing,
        ]),
    });

    const hidden = d.hideFromPlan || bindingStatus?.kind === 'ha_disabled';
    const roomRef = parseRoomRef(d.room);
    const contextSpace = this.host._serverCfg?.spaces.find(space => space.id === (roomRef?.space || previewDevice?.space || this.host._space));
    const contextRoom = contextSpace?.rooms.find((room: RoomCfg) => roomRef?.roomId
      ? room.id === roomRef.roomId : roomRef?.area ? room.area === roomRef.area
        : previewDevice?.marker?.room_id ? room.id === previewDevice.marker.room_id
          : !!previewDevice?.area && room.area === previewDevice.area);
    const deviceTitle = d.name.trim() || previewDevice?.name || t('info.device_header');
    const specialized = automaticRadar || (!!previewDevice && this.host._isVacDev(previewDevice));
    return html`<hp-dialog class="ui-dialog hpf-settings-dialog" id="marker-dialog" .hass=${this.host._presentation} lang=${langOf(this.host._presentation,this.host._config?.language)} data-kind="marker" form-shell settings-layout
      .title=${d.devId ? specialized ? deviceTitle : st('marker.settings_title',{name:deviceTitle}) : t('marker.new_device')}
      .subtitle=${[contextSpace?.title,contextRoom?.name].filter(Boolean).join(' / ')}
      icon="mdi:cog-outline" icon-badge="mdi:devices" wide @hp-close=${requestClose}>
        <div class="body hpf-form hpf-settings-form">
          ${settingsSections(this.host,'marker',[
            {id:'basics',title:st('marker.section_basics'),body:basics},
            {id:'appearance',title:st('marker.section_appearance'),body:appearance},
            ...(c.deviceServices ? [{id:'actions',title:st('marker.section_actions'),body:tap}] : []),
            ...(c.alarms ? [{id:'alarms',title:st('marker.alerts.section'),body:html`${this.markerAlerts.renderSection()}`}] : []),
            {id:'light',title:st('marker.section_light'),body:light},
            ...(c.vacuum && previewDevice && this.host._isVacDev(previewDevice) ? [{id:'vacuum',title:st('marker.section_vacuum'),body:html`${this._renderVacSection(d)}`,specialized:true}] : []),
            ...(automaticRadar ? [{id:'radar',title:st('marker.section_radar'),body:this._renderRadarSection(d,radarDevice,'main'),specialized:true}] : []),
            {id:'details',title:st('marker.section_details'),body:details},
          ],st('dialog.section'),owner)}
        </div>
        <div class="row dialog-action-footer hpf-footer hpf-footer-object" slot="footer">
          ${footerStatus(problems.length
            ? { action: textLink(st('dialog.review_fields', { n: String(problems.length) }), reviewFirst, {action:'review-fields'}) }
            : {text:st(dirty ? 'dialog.dirty' : 'dialog.saved')})}
          <div class="dialog-action-group dialog-action-copy markeractions">
            ${d.devId
              ? html`<button data-hp="action" data-action="marker-visibility" class="btn ghost" type="button"
                  ?disabled=${d.busy || this._radarSetup.isActive()}
                  aria-pressed=${hidden ? 'true' : 'false'}
                  title=${t(hidden ? 'marker.show_tip' : 'marker.hide_tip')}
                  @click=${this.host._toggleMarkerDialogVisibility}>
                  <ha-icon icon=${hidden ? 'mdi:eye-outline' : 'mdi:eye-off-outline'}></ha-icon>
                  ${t(hidden ? 'marker.show' : 'marker.hide')}
                </button>`
              : nothing}
          </div>
          <div class="dialog-action-group dialog-action-danger markeractions">
            ${d.devId
              ? html`<button data-hp="action" data-action="marker-delete" class="btn ghost danger" type="button" ?disabled=${d.busy || this._radarSetup.isActive()}
                  title=${t('marker.delete_tip')} @click=${() => this._deleteMarker()}>
                  <ha-icon icon="mdi:delete-outline"></ha-icon>${t('btn.delete')}
                </button>`
              : nothing}
          </div>
          <div class="dialog-action-group dialog-action-commit">
            <button class="btn ghost" data-hp="dialog-cancel" ?disabled=${d.busy} @click=${requestClose}>${t('btn.cancel')}</button>
            <button class="btn on" data-hp="dialog-confirm" @click=${() => { void this._saveMarker(); }}
              ?disabled=${!canSave} title=${saveTitle}>
              <ha-icon icon="mdi:check"></ha-icon><span class="hpf-save-label">${d.busy ? '…' : t('btn.save')}</span>
            </button>
          </div>
        </div>
    </hp-dialog>${this.markerAlerts.renderConstructor()}`;
  }
