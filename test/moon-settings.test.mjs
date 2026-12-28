import test from 'node:test';
import { UI_LANGUAGES } from '../scripts/i18n-languages.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { copySpaceLighting, newSpaceDialogDraft, spaceDialogSettings } from '../test-build/editors/space-dialog-draft.js';
import { spaceDialogDirty, spaceDialogDraftKey, rememberSpaceDialogBaseline } from '../test-build/editors/space-form-state.js';
import { lightingSpaceOf } from '../test-build/space-lighting-settings.js';
import { restoreWarmDialogBaseline, warmDialogBaseline } from '../test-build/editors/dialog-baseline.js';
import { moonStatusOf, openMoonStatus } from '../test-build/editors/moon-status.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const json = (path) => JSON.parse(read(path));

test('#661 and #2036: the lunar lighting toggle is owned by the current space', () => {
  const dialog = read('src/editors/space-form.ts');
  assert.match(dialog, /id:'lighting'/);
  assert.match(dialog, /id\('moon'\)/);
  assert.match(dialog, /data-moon-status=\$\{moonStatus\.reason\}/);
  const draft = newSpaceDialogDraft('Ground');
  assert.equal(draft.moon, true);
  assert.equal(copySpaceLighting({...draft, moon:false}).moon, true);
  assert.equal(spaceDialogSettings({...draft, moon:false}).moon, false, 'an explicit local off survives saving');
  assert.equal(spaceDialogSettings(draft).moon, true);
  assert.equal(lightingSpaceOf({moon:false}, {moon:true}).moon, false);
  assert.equal(lightingSpaceOf({}, {moon:true}).moon, true);
  assert.equal(lightingSpaceOf({plan_lighting_version:1}, {moon:true}).moon, undefined);
});

test('#661: the settings title and lunar toggle remain translated', () => {
  for (const lang of UI_LANGUAGES) {
    const settings = json(`src/i18n/settings/${lang}.json`);
    for (const key of ['space.section_lighting', 'gs.moon', 'gs.moon_hint']) {
      assert.ok(typeof settings[key] === 'string' && settings[key].trim(), `${lang} ${key}`);
    }
  }
  assert.equal(json('src/i18n/settings/ru.json')['gs.moon'], 'Луна на плане в сумерках и ночью');
  assert.equal(json('src/i18n/settings/en.json')['gs.moon'], 'Moon over the plan at dusk and night');
});

/** #718: the seven keys, RU and EN verbatim from the specification. */
const MOON_KEYS = {
  'gs.moon_hint': {
    ru: 'Видна за планом при любом фоне, от 3° над горизонтом, кроме новолуния; положение считается по координатам дома из Home Assistant.',
    en: 'Shown behind the plan with any background, from 3° above the horizon, except around new moon; computed from the home coordinates in Home Assistant.',
  },
  'gs.moon_status_shown': {
    ru: 'Сейчас: показывается (на {alt}° над горизонтом, освещено {pct}\u00a0%).',
    en: 'Now: shown ({alt}° above the horizon, {pct}% lit).',
  },
  'gs.moon_status_no_home': {
    ru: 'Сейчас: не показывается (в Home Assistant не заданы координаты дома).',
    en: 'Now: not shown (the home location is not set in Home Assistant).',
  },
  'gs.moon_status_day_sun': {
    ru: 'Сейчас: не показывается (Солнце на {sun}° над горизонтом, луна видна, когда оно ниже 6°).',
    en: 'Now: not shown (the sun is {sun}° above the horizon; the moon shows once it is below 6°).',
  },
  'gs.moon_status_day_clock': {
    ru: 'Сейчас: не показывается (день по часам, 08:00\u201318:00: в Home Assistant нет данных sun.sun).',
    en: 'Now: not shown (daytime by the clock, 08:00\u201318:00: Home Assistant has no sun.sun data).',
  },
  'gs.moon_status_low': {
    ru: 'Сейчас: не показывается (луна на высоте {alt}°, видна от 3° над горизонтом).',
    en: 'Now: not shown (the moon is at {alt}°; it shows from 3° above the horizon).',
  },
  'gs.moon_status_new': {
    ru: 'Сейчас: не показывается (новолуние, освещено {pct}\u00a0%, видна от 3\u00a0%).',
    en: 'Now: not shown (new moon, {pct}% lit; it shows from 3%).',
  },
};

test('#718 AC14: seven keys in every dictionary, one placeholder set, RU and EN as specified', () => {
  const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
  for (const [key, expected] of Object.entries(MOON_KEYS)) {
    const reference = placeholders(expected.en);
    for (const lang of UI_LANGUAGES) {
      const text = json(`src/i18n/settings/${lang}.json`)[key];
      assert.ok(typeof text === 'string' && text.trim(), `${lang} ${key}`);
      assert.deepEqual(placeholders(text), reference, `${lang} ${key}: placeholders`);
    }
    assert.equal(json('src/i18n/settings/ru.json')[key], expected.ru, `ru ${key}`);
    assert.equal(json('src/i18n/settings/en.json')[key], expected.en, `en ${key}`);
  }
  // #502: called by literal, never as `gs.moon_status_${reason}`.
  const source = read('src/editors/moon-status.ts');
  for (const reason of ['shown', 'no_home', 'day_sun', 'day_clock', 'low', 'new']) {
    assert.match(source, new RegExp(`'gs\\.moon_status_${reason}'`));
  }
  assert.doesNotMatch(source, /gs\.moon_status_\$\{/);
});

function dialogHost(hass) {
  return {
    hass,
    updates: 0,
    _spaceDialog: { ...newSpaceDialogDraft('Ground'), bgMode: 'static' },
    requestUpdate() { this.updates++; },
  };
}
const NIGHT = { azimuth: 0, elevation: -12, rising: false };
const hassWith = (sun) => ({
  config: { latitude: 55.75, longitude: 37.62 },
  states: sun ? { 'sun.sun': { attributes: sun } } : {},
});
const settle = () => new Promise((done) => setTimeout(done, 300));

test('#718 K7: one snapshot per opening, outside the draft; a closed opening’s result is dropped', async () => {
  const at = new Date('2026-10-21T18:00:00Z');
  const host = dialogHost(hassWith(NIGHT));
  const draftKey = spaceDialogDraftKey(host._spaceDialog);
  // First opening: the chunk is not here yet, and the dialog closes before it arrives.
  openMoonStatus(host, at);
  assert.equal(moonStatusOf(host), undefined, 'no line while the chunk loads');
  host._spaceDialog = null;
  await settle();
  assert.equal(moonStatusOf(host), undefined, 'the closed opening’s result is dropped');
  assert.equal(host.updates, 0);
  // Second opening after the sun rose: its own snapshot, at once (the chunk is here now).
  host._spaceDialog = dialogHost()._spaceDialog;
  host.hass = hassWith({ azimuth: 180, elevation: 40, rising: false });
  openMoonStatus(host, at);
  assert.deepEqual(moonStatusOf(host), { reason: 'day_sun', sun: 40 });
  assert.equal(host.updates, 1);
  // The snapshot is the opening's: a later state update does not change it.
  host.hass = hassWith(NIGHT);
  assert.deepEqual(moonStatusOf(host), { reason: 'day_sun', sun: 40 });
  // The line is not part of the draft: its key is unchanged, the dialog is not dirty.
  assert.equal(spaceDialogDraftKey(host._spaceDialog), draftKey);
  // Night and the switch off in the draft: the status is still what «on» would show.
  host._spaceDialog = { ...host._spaceDialog, moon: false };
  openMoonStatus(host, at);
  assert.deepEqual(moonStatusOf(host), { reason: 'shown', alt: 24, pct: 79 });
  // No sun.sun: the clock decides — midday is day by the clock.
  host.hass = hassWith(null);
  openMoonStatus(host, new Date(2026, 9, 21, 12, 0));
  assert.deepEqual(moonStatusOf(host), { reason: 'day_clock' });
});

test('#731 AC2: a warm revive is a new opening — its own snapshot, nothing carried over, the draft untouched', async () => {
  const at = new Date('2026-10-21T18:00:00Z');
  // The instance Lovelace replaced: opened at night, judged, its draft clean.
  const dead = dialogHost(hassWith(NIGHT));
  rememberSpaceDialogBaseline(dead, dead._spaceDialog);
  openMoonStatus(dead, at);
  await settle();
  assert.deepEqual(moonStatusOf(dead), { reason: 'shown', alt: 24, pct: 79 });
  // Its successor, as `_warmReviveDialog` hands the dialog over — the draft
  // copied, the baseline restored — after the sun has risen.
  const live = dialogHost(hassWith({ azimuth: 180, elevation: 40, rising: false }));
  live._spaceDialog = { ...dead._spaceDialog, busy: false };
  restoreWarmDialogBaseline(live, 'space', warmDialogBaseline(dead, 'space'));
  assert.equal(moonStatusOf(live), undefined, 'the dead opening’s result is not carried over');
  const key = spaceDialogDraftKey(live._spaceDialog);
  assert.equal(spaceDialogDirty(live, live._spaceDialog), false);
  // The revive's own opening (the runtime's `_openMoonStatus`): the snapshot of now.
  openMoonStatus(live, at);
  assert.deepEqual(moonStatusOf(live), { reason: 'day_sun', sun: 40 });
  assert.equal(live.updates, 1);
  assert.equal(spaceDialogDraftKey(live._spaceDialog), key, 'the line stays outside the draft');
  assert.equal(spaceDialogDirty(live, live._spaceDialog), false, 'the line does not make it dirty');
  // A dirty draft travels the same way: the line does not clean it either.
  live._spaceDialog = { ...live._spaceDialog, moon: false };
  openMoonStatus(live, at);
  assert.equal(spaceDialogDirty(live, live._spaceDialog), true);
  // The same element re-attached: its earlier opening is replaced, not reused.
  live.hass = hassWith(NIGHT);
  openMoonStatus(live, at);
  assert.deepEqual(moonStatusOf(live), { reason: 'shown', alt: 24, pct: 79 });
});
