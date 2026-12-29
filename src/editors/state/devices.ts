import type { DeviceInboxCategory, DeviceInboxRow } from '../../device-inbox';
import type { DeviceDragState } from '../../interaction-types';
import type { IconRule } from '../../rules';
import type { MarkerHeightDraft } from '../../marker-height';
import type { Marker, ValueBadgeSource, ValueBadgePosition, MarkerValueBadge, PdfRef, DevItem } from '../../types';
import type { DeviceDisplayMode } from '../../logic';
import type { RadarEditorDraft } from '../../radar-editor';
import type { VacuumFit, CalibrationProposal } from '../../vacuum-calibration-write';
import type { VacSourceCandidate } from '../../vacuum';

export interface DeviceInboxDialogState {
  tab: DeviceInboxCategory;
  search: string;
  showEntities: boolean;
  onlyNew: boolean;
  limit: number;
  spaceFilter?: string;
  /** #44: Discovery-filters drafts. `undefined` = untouched (mirror the
   * stored settings); draftExcluded `null` = "recommended" (no stored key). */
  filtersOpen?: boolean;
  draftGroupLights?: boolean;
  draftExcluded?: string[] | null;
  /** Logical row restored after a nested marker dialog closes. */
  anchor?: string;
  busy?: string;
  /** #618: exact bindings selected for a batch Hide/Show.  Ephemeral, lives
   * only in this dialog state (and therefore survives `_deviceInboxReturn`). */
  selected?: string[];
}
/** Draft of the device dialog. */
export interface MarkerDialogState extends MarkerHeightDraft {
  alertSources?: Marker['alert_sources'];
  vacuumTrail?: import('../../vacuum-trail-style').VacuumTrailStyle;
  devId?: string;      // the icon being edited (if any)
  /**
   * Folder attachments are uploaded into while this dialog is open. For a NEW
   * icon there is no marker id yet; every one of them used to upload into a
   * shared `files/new/`, so two markers attaching `manual.pdf` ended up
   * pointing at the same bytes (HP-1454-02). A per-dialog id keeps them
   * apart, and the files are moved to the real marker id once the config
   * write is accepted — the same copy→save→cleanup order as a rebind.
   */
  uploadId?: string;
  /** Id every Save of this dialog gives to a new virtual device. */
  newId?: string;
  /** The device is saved, this position of its icon is not yet (#2073). */
  unsavedPosition?: { s: string; x: number; y: number };
  name: string;
  binding: string;     // 'device:<id>' | 'entity:<eid>' | 'virtual' | '' (not chosen yet)
  bindingMode: 'virtual' | 'ha';
  bindingOpen: boolean;   // the HA-list dropdown is expanded
  showEntities: boolean;  // list entities of devices too
  bindingFilter: string;
  icon: string;        // '' = auto
  autoIcon: string;    // the icon the rules would give — picker placeholder
  display: DeviceDisplayMode;
  stateSource?: Marker['state_source'];
  stateSourceTouched?: boolean;
  stateSourceOpen?: boolean;
  stateSourceFilter?: string;
  moreInfoEntity?: Marker['more_info_entity'];
  moreInfoTouched?: boolean;
  moreInfoOpen?: boolean;
  moreInfoFilter?: string;
  rippleColor: string; // '' = live/semantic automatic activity colour
  heightText?: string;
  originalHeightCm?: number | null;
  heightTouched?: boolean;
  heightBadInput?: boolean;
  rippleSize: number;  // in icon diameters; package default 1.5
  size: number;        // icon size multiplier
  angle: number;       // icon rotation, degrees
  /** UI projection. A legacy persisted `cover` is shown as `toggle`. */
  tapAction: string;
  tapActionTouched: boolean;
  originalHasTapAction: boolean;
  originalTapAction: string | null | undefined;
  /** Snapshot announced only after a user edit; live HA ticks do not rewrite it. */
  tapHintAnnouncement: string;
  toggleEntity: string;
  toggleEntityTouched: boolean;
  originalHasToggleEntity: boolean;
  originalToggleEntity: string | null | undefined;
  tapTarget: string;    // 'run': automation./script./scene. entity id
  tapConfirm: boolean;  // ask before toggle/run
  runFilter: string;
  controls: string[];  // entities this icon toggles as a group
  controlsFilter: string;
  glowRadius: string;  // per-device glow radius in display units; '' = global default
  glowRadiusBadInput?: boolean;
  lightRole: 'auto' | 'always' | 'never';
  lightRoleTouched: boolean;
  originalHasIsLight: boolean;
  originalIsLight: boolean | null | undefined;
  lightEntity: string;
  lightEntityTouched: boolean;
  originalHasLightEntity: boolean;
  originalLightEntity: string | null | undefined;
  glowMode: 'auto' | 'color' | 'fixed';
  glowColor: string;
  glowBrightness: number; // 1..100 for the fixed mode
  glowColorDrafted: boolean;
  glowBrightnessDrafted: boolean;
  glowTouched: boolean;
  originalHasGlowColor: boolean;
  originalGlowColor: { c: string; bri?: number | null } | null | undefined;
  valueBadgeEnabled: boolean;
  valueBadgeSource: ValueBadgeSource | null;
  valueBadgePosition: ValueBadgePosition;
  valueBadgeTouched: boolean;
  originalHasValueBadge: boolean;
  originalValueBadge: MarkerValueBadge | null | undefined;
  valueSource: ValueBadgeSource | null;
  valueSourceTouched: boolean;
  originalHasValueSource: boolean;
  originalValueSource: ValueBadgeSource | null | undefined;
  useClimateTemp: boolean; // badge + room-average vote from climate current_temperature
  hideBattery: boolean; // per-marker override; global setting remains authoritative
  hideSignal: boolean; // hides only this marker's system plan line
  model: string;
  link: string;
  description: string;
  pdfs: PdfRef[];
  room: string;
  roomTouched: boolean;
  radar: RadarEditorDraft | null;
  radarEligible: boolean;
  radarTouched: boolean;
  radarRemove: boolean;
  hideFromPlan: boolean;        // 'space#area' for a virtual one
  busy: boolean;
}

/** State of the Devices editor: selection, drag, inbox and device dialog. */
export class DevicesEditorState {
  _selId: string | null = null;
  _devicePositionBusy = false;
  /** #400: device dragging has its own state since #74; `_drag` is null in the
   *  devices mode, so anything excluding "the thing being dragged" there must
   *  read this instead. */
  _deviceDrag: DeviceDragState | null = null;
  _deviceMagnets = true;
  _deviceInbox: DeviceInboxDialogState | null = null;
  _deviceInboxReturn: DeviceInboxDialogState | null = null;
  _deviceInboxMemo: { key: string; rows: DeviceInboxRow[] } | null = null;
  _rulesDialog: { rules: IconRule[]; test: string; busy: boolean } | null = null;
  _markerDialog: MarkerDialogState | null = null;
  _markerDialogRequest = 0;
  /** Last unsaved marker projection; invalidated by the complete dialog draft. */
  _markerPreviewMemo: { key: string; device: DevItem | null } | null = null;
  _markerPreviewDevicesMemo: {
    base: readonly DevItem[]; preview: DevItem; devices: readonly DevItem[];
  } | null = null;
  _vacFit: VacuumFit | null = null;
  /** Marker whose lazy «All cameras» candidate section is expanded. */
  _vacAllCamerasFor: string | null = null;
  /** One snapshot per currently open global-camera section; rebuilt on reopen. */
  _vacAllCameraCache: { devId: string; candidates: VacSourceCandidate[] } | null = null;
  /** Proposed high-residual auto-calibration. Config remains untouched until Apply. */
  _vacCalConfirm: CalibrationProposal | null = null;
  /** #780: the LED tool lives in its own lazy chunk; the card owns its loader. */
  _ledEditor: import('../../led-strip-editor').LedStripEditor | null = null;
}

/** Fields whose change redraws the card. */
export const devicesReactiveState = [
  '_selId', '_deviceInbox', '_rulesDialog', '_markerDialog', '_vacFit', '_vacAllCamerasFor',
  '_vacCalConfirm',
] as const satisfies ReadonlyArray<keyof DevicesEditorState>;
