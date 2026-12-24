import { subst } from '../logic';
import type { Lang } from './registry';
import en from './topology/en.json' with { type: 'json' };
import { lazyNamespace, namespaceLanguageRuntime } from './namespace-language';

export type TopologyI18nKey = keyof typeof en;

export const TOPOLOGY_LANGUAGE_RUNTIME = namespaceLanguageRuntime(en, {
  ru: lazyNamespace(import.meta.url, () => import('./topology/topology-ru'), '__HOUSEPLAN_TOPOLOGY_RU_RETRY_ASSET__'),
  de: lazyNamespace(import.meta.url, () => import('./topology/topology-de'), '__HOUSEPLAN_TOPOLOGY_DE_RETRY_ASSET__'),
  fr: lazyNamespace(import.meta.url, () => import('./topology/topology-fr'), '__HOUSEPLAN_TOPOLOGY_FR_RETRY_ASSET__'),
  nl: lazyNamespace(import.meta.url, () => import('./topology/topology-nl'), '__HOUSEPLAN_TOPOLOGY_NL_RETRY_ASSET__'),
  es: lazyNamespace(import.meta.url, () => import('./topology/topology-es'), '__HOUSEPLAN_TOPOLOGY_ES_RETRY_ASSET__'),
  tr: lazyNamespace(import.meta.url, () => import('./topology/topology-tr'), '__HOUSEPLAN_TOPOLOGY_TR_RETRY_ASSET__'),
});

/**
 * Whether the namespace really carries this string (#459).
 *
 * `topologyT` never fails: a missing key comes back as the key itself, so a
 * caller that only looks at the resolved value cannot tell «no translation»
 * from «translated to the word help». Affordances that must fail closed —
 * the contextual help circle is one — ask this instead. English is the
 * fallback layer exactly as in `topologyT`, so a key present in English and
 * missing in one locale still counts as available.
 */
export function hasTopologyTranslation(lang: Lang, key: TopologyI18nKey): boolean {
  const value = TOPOLOGY_LANGUAGE_RUNTIME.dictionary(lang)?.[key] ?? en[key];
  return typeof value === 'string' && value.trim().length > 0;
}

export function topologyT(
  lang: Lang, key: TopologyI18nKey, vars?: Record<string, string | number>,
): string {
  return subst(TOPOLOGY_LANGUAGE_RUNTIME.dictionary(lang)?.[key] ?? en[key] ?? key, vars);
}
