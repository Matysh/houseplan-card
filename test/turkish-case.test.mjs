// #1989: Turkish pairs i/İ and ı/I. Search folds all four into one letter on both
// sides; identifiers never go through a locale, whichever one the browser has.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { filterOpeningEntityCandidates, foldSearch } from '../test-build/logic.js';
import { filterDeviceInbox } from '../test-build/device-inbox.js';
import { refreshSummaryEntityIndex, searchSummaryEntityIndex } from '../test-build/summary-panel-picker.js';

const lower = String.prototype.toLocaleLowerCase, upper = String.prototype.toLocaleUpperCase;
/** Run as a browser whose default locale is Turkish. */
const inTurkish = (run) => {
  String.prototype.toLocaleLowerCase = function (locale) { return lower.call(this, locale ?? 'tr'); };
  String.prototype.toLocaleUpperCase = function (locale) { return upper.call(this, locale ?? 'tr'); };
  try { return run(); } finally {
    String.prototype.toLocaleLowerCase = lower; String.prototype.toLocaleUpperCase = upper;
  }
};

test('#1989 I, ı, İ and i are one search letter and other letters keep their case pair', () => {
  assert.deepEqual(['I', 'ı', 'İ', 'i', 'i\u0307'].map(foldSearch), ['i', 'i', 'i', 'i', 'i']);
  assert.equal(foldSearch('IŞIK Çalışma'), foldSearch('ışık çalışma'));
  assert.equal(foldSearch('Свет ÜST'), 'свет üst');
});

test('#1989 device, entity and opening searches find Turkish and English names by either case', () => {
  const states = Object.fromEntries([['light.living', 'LIVING ROOM'], ['light.salon', 'Salon Işığı'],
    ['switch.isitma', 'İç Isıtma']].map(([id, name]) => [id, { attributes: { friendly_name: name } }]));
  const cases = [['living', 'light.living'], ['LIVING', 'light.living'], ['ışığı', 'light.salon'], ['IŞIĞI', 'light.salon'],
    ['işiği', 'light.salon'], ['iç ısıtma', 'switch.isitma'], ['İÇ ISITMA', 'switch.isitma'], ['SWITCH.ISITMA', 'switch.isitma']];
  inTurkish(() => {
    const index = refreshSummaryEntityIndex(states, null);
    const candidates = Object.entries(states).map(([value, state]) => ({ value, label: state.attributes.friendly_name }));
    const rows = candidates.map(({ value, label }) => ({
      key: value, category: 'available', spaceId: '', searchText: foldSearch(`${label} ${value}`),
    }));
    for (const [query, id] of cases) {
      assert.deepEqual(searchSummaryEntityIndex(index, query).entries.map((entry) => entry.id), [id], `summary ${query}`);
      assert.deepEqual(filterOpeningEntityCandidates(candidates, query).map((entry) => entry.value), [id], `opening ${query}`);
      assert.deepEqual(filterDeviceInbox(rows, 'available', query).map((row) => row.key), [id], `inbox ${query}`);
    }
  });
});

test('#1989 no source lowercases or uppercases by the browser locale', () => {
  const root = new URL('../src/', import.meta.url);
  const offenders = readdirSync(root, { recursive: true }).filter((name) => name.endsWith('.ts'))
    .filter((name) => /\.toLocale(?:Lower|Upper)Case\(\s*\)/.test(readFileSync(new URL(name.replaceAll('\\', '/'), root), 'utf8')));
  assert.deepEqual(offenders, []);
});
