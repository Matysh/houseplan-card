/**
 * #600 К10 для «Общих настроек»: снимок при открытии, dirty, валидация.
 * Состояние `_settingsDialog` не получает новых ключей — снимок живёт здесь.
 */
import type { HouseplanEditorHostPort } from '../houseplan-editor-runtime';
import { acceptDialogBaseline, dialogDirty, forgetDialogBaseline, rememberDialogBaseline, stableKey } from './dialog-baseline';

export type GeneralSettingsDraft = NonNullable<HouseplanEditorHostPort['_settingsDialog']>;

/** The backend has one undo slot. Never offer two independent undo operations. */
export function settingsUndoVisibility(kind: string | null | undefined, available: boolean): { fullImport: boolean; optimization: boolean } {
  return { fullImport: available && kind === 'import', optimization: kind !== 'import' };
}

const TRANSIENT: ReadonlySet<string> = new Set(['busy']);

export function generalDraftKey(d: GeneralSettingsDraft): string {
  return stableKey(d as unknown as Record<string, unknown>, TRANSIENT);
}

export function rememberGeneralBaseline(host: object, d: GeneralSettingsDraft): void {
  rememberDialogBaseline(host, 'settings', generalDraftKey(d));
}

export function acceptGeneralBaseline(host: object, d: GeneralSettingsDraft, owner: object | undefined): boolean {
  return acceptDialogBaseline(host, 'settings', generalDraftKey(d), owner);
}

export function forgetGeneralBaseline(host: object): void {
  forgetDialogBaseline(host, 'settings');
}

export function generalDirty(host: object, d: GeneralSettingsDraft): boolean {
  return dialogDirty(host, 'settings', generalDraftKey(d));
}
