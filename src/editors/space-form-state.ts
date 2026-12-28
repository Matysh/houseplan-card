/**
 * #600 К10: существующее пространство сохраняется только при изменениях;
 * при закрытии изменённого черновика требуется подтверждение.
 *
 * Dirty считается сравнением нормализованного черновика со снимком, сделанным
 * при открытии диалога. Ничего не персистится: снимок живёт в памяти рантайма и
 * привязан к хосту. Состояние взаимодействия с формой не входит в сравнение.
 *
 * Модуль лежит в `editors/`, а не в `space-dialog.ts`: тот входит в стартовый
 * граф, а эта логика нужна только открытому диалогу (К8).
 */
import type { SpaceDialogState } from '../space-dialog';
import { activeBackgroundSlots } from '../space-background';
import { strictNumber } from '../space-dialog';
import { dialogDirty, forgetDialogBaseline, rememberDialogBaseline, stableKey } from './dialog-baseline';
import { OPENING_HEIGHT_DEFAULTS, type OpeningHeightDefaultKey } from '../opening-height-defaults';
import { sceneHeightDraftInvalid } from './scene-height-input';
import { ROOM_LABEL_HEIGHT_BOUNDS } from '../iso-projection';

/**
 * Ключи, которые не являются настройками: транзиентные поля пикера файлов,
 * занятость, сырой ввод чисел, копирование, блокировка удаления.
 */
const SPACE_DIALOG_TRANSIENT_KEYS: ReadonlySet<string> = new Set([
  'busy', 'pickSaved', 'saved', 'savedBusy', 'savedAspect',
  'tempMinInput', 'tempMaxInput', 'northDegInput', 'northBadInput', 'wallSectionHeightInput', 'wallSectionHeightInvalid',
  'displayTouched', 'deleteBlockers', 'copy', 'openingDefaultsInput', 'roomLabelHeightInput',
  'titleErrorRevealed', 'backgroundPicker', 'backgroundCopyFrom', 'backgroundCopyResult',
  'lightingCopyFrom', 'lightingCopyResult', 'glowRadiusInput',
]);

/** Нормализованный отпечаток черновика: только настройки, ключи по алфавиту. */
export function spaceDialogDraftKey(d: SpaceDialogState): string {
  const backgroundUploads = activeBackgroundSlots(d.bgMode)
    .flatMap(slot => d.backgroundUploads?.[slot] ? [[slot,d.backgroundUploads[slot]] as const] : [])
    .map(([slot, file]) => [slot, file.name, file.size, file.lastModified]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return stableKey(
    { ...d, planFile: d.planFile ? d.planFile.name : null, backgroundUploads },
    SPACE_DIALOG_TRANSIENT_KEYS,
  );
}

/** Запомнить состояние на момент открытия: вызывается тем, кто открыл диалог. */
export function rememberSpaceDialogBaseline(host: object, d: SpaceDialogState): void {
  rememberDialogBaseline(host, 'space', spaceDialogDraftKey(d));
}

export function forgetSpaceDialogBaseline(host: object): void {
  forgetDialogBaseline(host, 'space');
}

/** End or advance a skipped step for either space-form runtime.
 * Returns the first saved space only when import is finished and drawing can start. */
export function skipSpaceImportStep(host: {
  _spaceDialog: SpaceDialogState | null;
  _importQueue: readonly string[];
  _importTotal: number;
  _serverCfg: { spaces: ReadonlyArray<{ id: string }> } | null;
}, openNext: () => void): string | undefined {
  if (host._spaceDialog?.mode !== 'create' || host._spaceDialog.busy || !host._importTotal) return;
  forgetSpaceDialogBaseline(host);
  host._spaceDialog = null;
  if (host._importQueue.length) {
    openNext();
    return;
  }
  host._importTotal = 0;
  return host._serverCfg?.spaces[0]?.id;
}

/** Есть ли несохранённые изменения (см. `dialog-baseline.ts` о поведении без снимка). */
export function spaceDialogDirty(host: object, d: SpaceDialogState): boolean {
  return dialogDirty(host, 'space', spaceDialogDraftKey(d));
}

/** Creating a valid space is a change even with an untouched HA floor name. */
export function canSaveSpaceDialog(d: Pick<SpaceDialogState, 'mode' | 'busy'>, dirty: boolean, hasProblems: boolean): boolean {
  return (d.mode === 'create' || dirty) && !hasProblems && !d.busy;
}

export interface SpaceDialogProblem {
  /** `id` контрола, к которому ведёт «Review N fields». */
  field: string;
  /** Ключ i18n сообщения. */
  message: 'space.error_title' | 'space.error_plan'
    | 'gs.error_glow_radius' | 'space.error_temp_value' | 'space.error_temp_range' | 'space.error_north' | 'space.error_wall_section_height' | 'scene.height.error';
}

/**
 * Ошибки валидации черновика (К10, §4.3 SPEC.md). Порядок — порядок полей в
 * форме, чтобы «Review N fields» вёл к первому сверху.
 */
export function spaceDialogProblems(
  d: SpaceDialogState,
  idPrefix: string,
  imperial = false,
): SpaceDialogProblem[] {
  const problems: SpaceDialogProblem[] = [];
  if (!d.title.trim()) problems.push({ field: `${idPrefix}-title`, message: 'space.error_title' });
  if (d.source === 'file' && !(d.planFile || d.planUrl)) {
    problems.push({ field: `${idPrefix}-plan`, message: 'space.error_plan' });
  }
  if (d.wallSectionHeightInvalid) {
    problems.push({ field: `${idPrefix}-wall-section-height`, message: 'space.error_wall_section_height' });
  }
  if (sceneHeightDraftInvalid(d.roomLabelHeightInput, false, ROOM_LABEL_HEIGHT_BOUNDS)) {
    problems.push({ field: `${idPrefix}-room-label-height`, message: 'scene.height.error' });
  }
  for (const [key, spec] of Object.entries(OPENING_HEIGHT_DEFAULTS)) {
    if (sceneHeightDraftInvalid(d.openingDefaultsInput?.[key as OpeningHeightDefaultKey], imperial, [spec.min, 600]))
      problems.push({ field: `${idPrefix}-${key}`, message: 'scene.height.error' });
  }
  if (d.fillMode === 'temp') {
    const min = strictNumber(d.tempMinInput ?? String(d.tempMin));
    const max = strictNumber(d.tempMaxInput ?? String(d.tempMax));
    if (min === null) problems.push({ field: `${idPrefix}-temp-min`, message: 'space.error_temp_value' });
    if (max === null) problems.push({ field: `${idPrefix}-temp-max`, message: 'space.error_temp_value' });
    if (min !== null && max !== null && min >= max) {
      problems.push({ field: `${idPrefix}-temp-max`, message: 'space.error_temp_range' });
    }
  }
  if (d.northBadInput || d.northDeg !== null || d.northDegInput?.trim()) {
    const north = strictNumber(d.northDegInput ?? String(d.northDeg));
    if (d.northBadInput || !(north !== null && Number.isInteger(north) && north >= 0 && north <= 359)) {
      problems.push({ field: `${idPrefix}-north-deg`, message: 'space.error_north' });
    }
  }
  if (d.glowRadiusInput !== undefined) {
    const radius = strictNumber(d.glowRadiusInput);
    const radiusCm = radius === null ? NaN : Math.round(radius * (imperial ? 30.48 : 100));
    if (!Number.isFinite(radiusCm) || radiusCm < 10 || radiusCm > 10000)
      problems.push({ field: `${idPrefix}-glow-radius`, message: 'gs.error_glow_radius' });
  }
  return problems;
}
