/**
 * Shipped UI languages for build scripts, demos and tests: the main frontend
 * dictionaries `src/i18n/<code>.json`. TypeScript derives `Lang` from
 * src/i18n/registry.ts; test/i18n.test.mjs holds the two lists equal.
 */
import { readdirSync } from 'node:fs';

/** Static in the entry graph: the fallback and Russian; the rest are lazy chunks. */
const STATIC_LANGUAGES = ['en', 'ru'];

const files = readdirSync(new URL('../src/i18n/', import.meta.url))
  .filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -'.json'.length)).sort();

export const UI_LANGUAGES = [...STATIC_LANGUAGES, ...files.filter((code) => !STATIC_LANGUAGES.includes(code))];
/** Languages whose main dictionary is a lazy chunk `src/i18n/<code>.ts`. */
export const LAZY_MAIN_LANGUAGES = UI_LANGUAGES.filter((code) => !STATIC_LANGUAGES.includes(code));

const allBut = (...codes) => UI_LANGUAGES.filter((code) => !codes.includes(code));
/** Lazy languages per dictionary namespace; the omitted ones are static there. */
export const LAZY_NAMESPACES = {
  settings: allBut('en'),
  support: allBut('en'),
  topology: allBut('en'),
  tools: allBut('en'),
  led: allBut('en'),
  properties: allBut('en', 'ru', 'de', 'fr'),
};
