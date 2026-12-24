// #371/#1989: the lazy locales after German. This smoke pins the wiring of each
// one: automatic selection from a regional HA profile, its own dictionary, one
// chunk per page and an initial graph free of it. The generic failure machinery
// (retry, fallback, render gate, failure toast) is locale-agnostic and stays
// proven by smoke_german_locale.
import { readFileSync } from 'node:fs';
import { LAZY_MAIN_LANGUAGES } from '../scripts/i18n-languages.mjs';
import { launchColdView, checkAll, finish } from './serve.mjs';

const manifest = JSON.parse(readFileSync('dist/houseplan-assets.json', 'utf8'));
const REGIONAL = { fr: 'fr-CA', nl: 'nl-BE', es: 'es-MX', tr: 'tr-TR' };
const chunkOf = (paths, code) => paths.filter((path) => path.split('/').at(-1).startsWith(`${code}-`));

const { page, browser } = await launchColdView();
const requested = [];
page.on('request', (r) => requested.push(new URL(r.url()).pathname));
const out = {};
for (const code of LAZY_MAIN_LANGUAGES.filter((language) => language !== 'de')) {
  const copy = JSON.parse(readFileSync(`src/i18n/${code}.json`, 'utf8'));
  const [chunk, ...extra] = chunkOf(manifest.lazyLocaleFiles, code);
  if (!chunk || extra.length) throw new Error(`${code}: expected one lazy locale chunk`);
  Object.assign(out, await page.evaluate(async ({ code, profile, expected }) => {
    const card = window.__card;
    const waitFor = async (predicate, timeout = 8000) => {
      const started = Date.now();
      while (!predicate() && Date.now() - started < timeout) {
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      return !!predicate();
    };
    // The HA profile alone selects the language; the card config names none.
    card.hass = { ...card.hass, locale: { ...card.hass.locale, language: profile } };
    card.requestUpdate();
    return {
      [`${code}Commits`]: await waitFor(() => card._t('btn.save') === expected.save),
      [`${code}Glossary`]: card._t('space.header') === expected.space,
      [`${code}LangAttr`]: await waitFor(() => card.getAttribute('lang') === code),
    };
  }, { code, profile: REGIONAL[code] ?? code, expected: { save: copy['btn.save'], space: copy['space.header'] } }));
  out[`${code}ChunkRequestedOnce`] = requested.filter((path) => path.endsWith(`/${chunk.split('/').at(-1)}`)).length === 1;
  out[`${code}NotInInitialGraph`] = chunkOf(manifest.initialViewFiles, code).length === 0;
}
checkAll(out);
await finish(browser, out);
