/**
 * Lazy editor-only dictionaries owned by the editor runtime (#423).
 *
 * #627: English is static (the synchronous fallback); the others are
 * separate lazy chunks, one per language, loaded only for the language on screen.
 */
import { subst } from '../logic';
import type { Lang } from './registry';
import en from './support/en.json' with { type: 'json' };
import { lazyNamespace, namespaceLanguageRuntime } from './namespace-language';

export type SupportI18nKey = keyof typeof en;

export const SUPPORT_LANGUAGE_RUNTIME = namespaceLanguageRuntime(en, {
  ru: lazyNamespace(import.meta.url, () => import('./support/support-ru'), '__HOUSEPLAN_SUPPORT_RU_RETRY_ASSET__'),
  de: lazyNamespace(import.meta.url, () => import('./support/support-de'), '__HOUSEPLAN_SUPPORT_DE_RETRY_ASSET__'),
  fr: lazyNamespace(import.meta.url, () => import('./support/support-fr'), '__HOUSEPLAN_SUPPORT_FR_RETRY_ASSET__'),
  nl: lazyNamespace(import.meta.url, () => import('./support/support-nl'), '__HOUSEPLAN_SUPPORT_NL_RETRY_ASSET__'),
  es: lazyNamespace(import.meta.url, () => import('./support/support-es'), '__HOUSEPLAN_SUPPORT_ES_RETRY_ASSET__'),
  tr: lazyNamespace(import.meta.url, () => import('./support/support-tr'), '__HOUSEPLAN_SUPPORT_TR_RETRY_ASSET__'),
});

/** Translate editor-only copy with the same synchronous English fallback. */
export function supportT(
  lang: Lang,
  key: SupportI18nKey,
  vars?: Record<string, string | number>,
): string {
  return subst(SUPPORT_LANGUAGE_RUNTIME.dictionary(lang)?.[key] ?? en[key] ?? key, vars);
}
