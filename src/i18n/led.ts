/**
 * Lazy dictionary of the LED strip tool (#780). English is static in the LED
 * editor chunk (the synchronous fallback), other languages are lazy chunks;
 * the LED editor waits for this runtime before it paints its copy. Nothing
 * of it reaches the initial View graph or the editor runtime graph.
 */
import { subst } from '../logic';
import type { Lang } from './registry';
import en from './led/en.json' with { type: 'json' };
import { lazyNamespace, namespaceLanguageRuntime } from './namespace-language';

export type LedI18nKey = keyof typeof en;

export const LED_LANGUAGE_RUNTIME = namespaceLanguageRuntime(en, {
  ru: lazyNamespace(import.meta.url, () => import('./led/led-ru'), '__HOUSEPLAN_LED_RU_RETRY_ASSET__'),
  de: lazyNamespace(import.meta.url, () => import('./led/led-de'), '__HOUSEPLAN_LED_DE_RETRY_ASSET__'),
  fr: lazyNamespace(import.meta.url, () => import('./led/led-fr'), '__HOUSEPLAN_LED_FR_RETRY_ASSET__'),
  nl: lazyNamespace(import.meta.url, () => import('./led/led-nl'), '__HOUSEPLAN_LED_NL_RETRY_ASSET__'),
  es: lazyNamespace(import.meta.url, () => import('./led/led-es'), '__HOUSEPLAN_LED_ES_RETRY_ASSET__'),
  tr: lazyNamespace(import.meta.url, () => import('./led/led-tr'), '__HOUSEPLAN_LED_TR_RETRY_ASSET__'),
});

export function ledT(
  lang: Lang, key: LedI18nKey, vars?: Record<string, string | number>,
): string {
  return subst(LED_LANGUAGE_RUNTIME.dictionary(lang)?.[key] ?? en[key] ?? key, vars);
}
