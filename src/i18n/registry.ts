import en from './en.json' with { type: 'json' };
import ru from './ru.json' with { type: 'json' };
import pickerEn from './card-picker/en.json' with { type: 'json' };
import pickerRu from './card-picker/ru.json' with { type: 'json' };
import pickerDe from './card-picker/de.json' with { type: 'json' };
import pickerFr from './card-picker/fr.json' with { type: 'json' };
import pickerNl from './card-picker/nl.json' with { type: 'json' };
import pickerEs from './card-picker/es.json' with { type: 'json' };
import pickerTr from './card-picker/tr.json' with { type: 'json' };
import {
  LanguageRuntime,
  type LanguageRuntimeContract,
  type LazyLanguageModule,
  type LocaleDictionary,
} from './language-runtime';
import { ENTRY_BUILD_FINGERPRINT as BUILD_FINGERPRINT } from '../editor-runtime-loader';

export type PickerCardType = keyof typeof pickerEn;

export interface LanguageEntry {
  code: string;
  nativeLabel: string;
  // The HA picker reads metadata before creating any card or loading a lazy
  // locale. These few short strings are synchronous in every language.
  cardPicker?: typeof pickerEn;
  dictionary?: LocaleDictionary;
  loadDictionary?: (attempt: 0 | 1, fresh?: boolean) => Promise<LazyLanguageModule>;
}

let languageRetrySeq = 0;
const retryQuery = (fresh: boolean): string => fresh ? '?retry=' + (++languageRetrySeq) : '?retry';

/** First attempt: the Rollup edge. Later ones: the exact hashed chunk URL,
 *  written over `retryAsset` by scripts/bundle-manifest.mjs. */
const lazyDictionary = (load: () => Promise<LazyLanguageModule>, retryAsset: string) =>
  async (attempt: 0 | 1, fresh = false): Promise<LazyLanguageModule> => {
    const module = await (attempt === 0 && !fresh ? load()
      : import(/* @vite-ignore */ new URL(`${retryAsset}${retryQuery(fresh)}`, import.meta.url).href));
    return { dictionary: module.dictionary, fingerprint: module.fingerprint };
  };

/**
 * The single runtime registry of shipped UI languages.
 *
 * Keep English first: it is the synchronous fallback. The steps for adding a
 * locale are in CONTRIBUTING.md; `Record<Lang, …>` tables fail to compile and
 * scripts/i18n-languages.mjs follows the JSON files, so none can be forgotten.
 */
export const LANGUAGE_REGISTRY = [
  { code: 'en', nativeLabel: 'English', cardPicker: pickerEn, dictionary: en },
  { code: 'ru', nativeLabel: 'Русский', cardPicker: pickerRu, dictionary: ru },
  { code: 'de', nativeLabel: 'Deutsch', cardPicker: pickerDe,
    loadDictionary: lazyDictionary(() => import('./de'), '__HOUSEPLAN_DE_RETRY_ASSET__') },
  { code: 'fr', nativeLabel: 'Français', cardPicker: pickerFr,
    loadDictionary: lazyDictionary(() => import('./fr'), '__HOUSEPLAN_FR_RETRY_ASSET__') },
  { code: 'nl', nativeLabel: 'Nederlands', cardPicker: pickerNl,
    loadDictionary: lazyDictionary(() => import('./nl'), '__HOUSEPLAN_NL_RETRY_ASSET__') },
  { code: 'es', nativeLabel: 'Español', cardPicker: pickerEs,
    loadDictionary: lazyDictionary(() => import('./es'), '__HOUSEPLAN_ES_RETRY_ASSET__') },
  { code: 'tr', nativeLabel: 'Türkçe', cardPicker: pickerTr,
    loadDictionary: lazyDictionary(() => import('./tr'), '__HOUSEPLAN_TR_RETRY_ASSET__') },
] as const satisfies readonly LanguageEntry[];

export type Lang = (typeof LANGUAGE_REGISTRY)[number]['code'];
export const LANGUAGE_CODES: readonly Lang[] = LANGUAGE_REGISTRY.map(({ code }) => code);

export const FALLBACK_LANGUAGE_CODE: Lang = 'en';
export const FALLBACK_DICTIONARY = en;

/**
 * #354: locale-load failures surface once through this page-scoped listener
 * list. Only the View card subscribes and toasts; every other runtime surface
 * (space card, both GUI editors) stays with the console warning below.
 */
const languageLoadFailureListeners = new Set<(code: string) => void>();

export function subscribeLanguageLoadFailures(
  listener: (code: string) => void,
): () => void {
  languageLoadFailureListeners.add(listener);
  return () => languageLoadFailureListeners.delete(listener);
}

/**
 * Deliver one settled failure to every subscriber. Exported so a unit can
 * prove the delivery itself (#354 r1-M1) — the runtime below wires its
 * `loadFailed` hook straight to this function.
 */
export function notifyLanguageLoadFailures(code: string): void {
  for (const listener of languageLoadFailureListeners) listener(code);
}

/**
 * The production runtime IS the tested class (#354): the previous handwritten
 * object duplicated its logic, so the whole i18n-runtime test suite proved
 * properties of code the card never ran. One page-scoped instance is shared
 * by every card and editor; the warn hook keeps the console line and fans the
 * failure out to subscribers.
 */
export const LANGUAGE_RUNTIME: LanguageRuntimeContract = new LanguageRuntime(
  LANGUAGE_REGISTRY,
  BUILD_FINGERPRINT,
  console.warn,
  notifyLanguageLoadFailures,
);

/** Return a loaded dictionary, falling back synchronously to English. */
export function dictionaryFor(value: unknown): LocaleDictionary {
  const code = languageEntry(value)?.code ?? FALLBACK_LANGUAGE_CODE;
  return LANGUAGE_RUNTIME.dictionary(code) ?? FALLBACK_DICTIONARY;
}

/** Ensure a lazy locale has settled (success or bounded English fallback). */
export function ensureLanguage(value: unknown): Promise<void> {
  const code = languageEntry(value)?.code ?? FALLBACK_LANGUAGE_CODE;
  return LANGUAGE_RUNTIME.ensure(code);
}

/** Normalize HA locale tags for registry lookup. */
export function normalizeLanguageTag(value: unknown): string {
  return typeof value === 'string'
    ? value.trim().replaceAll('_', '-').toLowerCase()
    : '';
}

/** Build a case-insensitive BCP 47 lookup while retaining canonical codes. */
export function buildLanguageLookup<T extends { code: string }>(
  entries: readonly T[],
): ReadonlyMap<string, T> {
  return new Map(entries.map((entry) => [normalizeLanguageTag(entry.code), entry]));
}

const LANGUAGE_BY_CODE = buildLanguageLookup(LANGUAGE_REGISTRY);

/** Return the canonical registry entry for a locale code, if it is shipped. */
export function languageEntry(value: unknown): LanguageEntry | undefined {
  return LANGUAGE_BY_CODE.get(normalizeLanguageTag(value));
}

/**
 * Resolve an explicit setting and HA locale against any registry-shaped code
 * list. The generic form keeps the fallback rules testable with future-locale
 * fixtures without registering a fake production dictionary.
 */
export function resolveLanguageCode<T extends string>(
  explicitLanguage: unknown,
  haLanguage: unknown,
  supportedCodes: readonly T[],
  fallback: T,
): T {
  const supported = new Map<string, T>(
    supportedCodes.map((code) => [normalizeLanguageTag(code), code]),
  );
  const explicit = supported.get(normalizeLanguageTag(explicitLanguage));
  if (explicit) return explicit;

  const locale = normalizeLanguageTag(haLanguage);
  const exact = supported.get(locale);
  if (exact) return exact;
  const primary = supported.get(locale.split('-')[0] || '');
  return primary ?? fallback;
}

export interface LanguageOption {
  value: string;
  label: string;
}

/** Build visual-editor options and preserve an unknown persisted raw value. */
export function languageOptions(
  autoLabel: string,
  currentLanguage?: unknown,
): LanguageOption[] {
  const options: LanguageOption[] = [
    { value: '', label: autoLabel },
    ...LANGUAGE_REGISTRY.map(({ code, nativeLabel }) => ({
      value: code,
      label: nativeLabel,
    })),
  ];
  const raw = typeof currentLanguage === 'string' ? currentLanguage : '';
  if (raw && !options.some((option) => option.value === raw)) {
    options.push({ value: raw, label: languageEntry(raw)?.nativeLabel ?? raw });
  }
  return options;
}

/** Synchronous, page-level card-picker copy; never loads a full lazy locale. */
export function cardPickerText(value: unknown, type: PickerCardType): { name: string; description: string } {
  const entry: LanguageEntry | undefined = languageEntry(value);
  return entry?.cardPicker?.[type] ?? pickerEn[type];
}
