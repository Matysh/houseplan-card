import { editorHintKey } from '../editor-touch-hints';
/**
 * Lazy dictionary of the plan editors' tools (#780): the furniture library and
 * the LED strip tool and Device-only profile help. Приём #627: строки инструментов администратора живут в
 * ленивом графе редактора, а не в первом кадре View — их перенос из основных
 * словарей освобождает стартовый граф под LED-ленты (ТЗ #780 §13.1).
 *
 * English is static (the synchronous fallback); the others are separate lazy
 * chunks. The editor runtime waits for this runtime before it paints.
 */
import { subst } from '../logic';
import type { Lang } from './registry';
import en from './tools/en.json' with { type: 'json' };
import { lazyNamespace, namespaceLanguageRuntime } from './namespace-language';

export type ToolsI18nKey = keyof typeof en;

export const TOOLS_LANGUAGE_RUNTIME = namespaceLanguageRuntime(en, {
  ru: lazyNamespace(import.meta.url, () => import('./tools/tools-ru'), '__HOUSEPLAN_TOOLS_RU_RETRY_ASSET__'),
  de: lazyNamespace(import.meta.url, () => import('./tools/tools-de'), '__HOUSEPLAN_TOOLS_DE_RETRY_ASSET__'),
  fr: lazyNamespace(import.meta.url, () => import('./tools/tools-fr'), '__HOUSEPLAN_TOOLS_FR_RETRY_ASSET__'),
  nl: lazyNamespace(import.meta.url, () => import('./tools/tools-nl'), '__HOUSEPLAN_TOOLS_NL_RETRY_ASSET__'),
  es: lazyNamespace(import.meta.url, () => import('./tools/tools-es'), '__HOUSEPLAN_TOOLS_ES_RETRY_ASSET__'),
  tr: lazyNamespace(import.meta.url, () => import('./tools/tools-tr'), '__HOUSEPLAN_TOOLS_TR_RETRY_ASSET__'),
});

export function toolsT(
  lang: Lang, key: ToolsI18nKey, vars?: Record<string, string | number>,
): string {
  key = editorHintKey(key, en);
  return subst(TOOLS_LANGUAGE_RUNTIME.dictionary(lang)?.[key] ?? en[key] ?? key, vars);
}
