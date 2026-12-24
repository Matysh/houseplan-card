/**
 * Lazy copy of the properties panel, the 3D model library and its upload
 * errors (#1989). en/ru/de/fr are static beside their owners (`strings.ts`,
 * `lab-model-editor.ts`, `model-upload-errors.ts`); every later language is one
 * chunk here, so it costs the editor graph a loader line. A new entry of `Lang`
 * does not compile until its loader is listed.
 */
import type { PropertiesOwnKey } from '../editors/properties/strings';
import type { ModelLabel } from '../lab-model-editor';
import type { UploadCopyKey } from '../model-upload-errors';
import type { Lang } from './registry';
import { lazyNamespace, languageRuntimeOf, type NamespaceLoader } from './namespace-language';

export type PropertiesDictionary =
  Record<PropertiesOwnKey | `model.${ModelLabel}` | `upload.${UploadCopyKey}`, string>;
export type StaticCopyLang = 'en' | 'ru' | 'de' | 'fr';

const loaders: Record<Exclude<Lang, StaticCopyLang>, NamespaceLoader> = {
  nl: lazyNamespace(import.meta.url, () => import('./properties/properties-nl'), '__HOUSEPLAN_PROPERTIES_NL_RETRY_ASSET__'),
  es: lazyNamespace(import.meta.url, () => import('./properties/properties-es'), '__HOUSEPLAN_PROPERTIES_ES_RETRY_ASSET__'),
  tr: lazyNamespace(import.meta.url, () => import('./properties/properties-tr'), '__HOUSEPLAN_PROPERTIES_TR_RETRY_ASSET__'),
};
const statics: Record<StaticCopyLang, Record<string, string>> = { en: {}, ru: {}, de: {}, fr: {} };

export const PROPERTIES_LANGUAGE_RUNTIME = languageRuntimeOf(statics, loaders);

/** Copy of a lazily loaded language; undefined for a static one or before it loads. */
export const lazyPropertiesCopy = (lang: string, key: keyof PropertiesDictionary): string | undefined =>
  PROPERTIES_LANGUAGE_RUNTIME.dictionary(lang)?.[key];
