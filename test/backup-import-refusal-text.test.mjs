// #1864: a refused backup explains itself, while an ordinary save keeps its shared text.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
globalThis.window = Object.assign(new EventTarget(), { customCards: [] });
after(() => {
  if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow); else delete globalThis.window;
});
const { HouseplanEditorRuntime } = await import('../test-build/houseplan-editor-runtime.js');
const { TOOLS_LANGUAGE_RUNTIME } = await import('../test-build/i18n/tools.js');
const { ensureLanguage } = await import('../test-build/i18n/registry.js');
const { t } = await import('../test-build/i18n.js');

const REFUSALS = ['unsupported_export_version', 'future_model', 'invalid_config'];
const NEXT_STEP = { en: /Update House Plan|another backup/, ru: /Обновите House Plan|другую копию/,
  de: /Aktualisieren Sie House Plan|andere Sicherung/, fr: /Mettez House Plan à jour|autre sauvegarde/ };
const UNCHANGED = { en: /current plan is unchanged/, ru: /Текущий план не изменён/,
  de: /aktuelle Plan ist unverändert/, fr: /plan actuel est inchangé/ };

function textOf(language) {
  const host = { _presentation: { language, locale: { language } }, _config: { language },
    _t: (key) => t(language, key) };
  const runtime = Object.create(HouseplanEditorRuntime.prototype, { host: { value: host } });
  return (error, importing) => runtime._backupErrorText(error, importing);
}

test('every named refusal states that the plan is unchanged and what to do, in four languages', async () => {
  for (const language of Object.keys(NEXT_STEP)) {
    await ensureLanguage(language);
    await TOOLS_LANGUAGE_RUNTIME.ensure(language);
    const text = textOf(language);
    for (const code of REFUSALS) {
      for (const error of [{ code }, { error: code }]) {
        assert.match(text(error, true), UNCHANGED[language], `${language} ${code}`);
        assert.match(text(error, true), NEXT_STEP[language], `${language} ${code}`);
      }
    }
  }
});

test('ordinary commands and other import errors keep the shared table', () => {
  const text = textOf('en');
  for (const code of REFUSALS) assert.doesNotMatch(text({ code }), UNCHANGED.en, code);
  for (const code of ['not_plan_transfer', 'unsupported-transfer', 'conflict'])
    assert.equal(text({ code }, true), text({ code }), code);
});

test('a pre-graph backup points to the specific bridge release in every supported language', async () => {
  for (const language of Object.keys(UNCHANGED)) {
    await ensureLanguage(language);
    const message = textOf(language)({ code: 'obsolete_plan_format' }, true);
    assert.match(message, UNCHANGED[language], language);
    assert.match(message, /v1\.84\.0.*v2\.2\.0/, language);
  }
});
