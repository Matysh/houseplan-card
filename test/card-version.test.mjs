// #512: the displayed version is a seam; the product never sets the override.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { displayVersion } from '../test-build/card-version.js';

test('#512 AC2: without an override the displayed version is the real one', () => {
  delete globalThis.__HP_VERSION_OVERRIDE__;
  assert.equal(displayVersion('1.73.0'), '1.73.0');
});

test('#512 AC1: a non-empty string override replaces the displayed version; anything else is ignored', () => {
  try {
    globalThis.__HP_VERSION_OVERRIDE__ = '0.0.0-golden';
    assert.equal(displayVersion('1.73.0'), '0.0.0-golden');
    for (const junk of ['', 7, null, {}, true]) {
      globalThis.__HP_VERSION_OVERRIDE__ = junk;
      assert.equal(displayVersion('1.73.0'), '1.73.0', `override ${JSON.stringify(junk)} must be ignored`);
    }
  } finally {
    delete globalThis.__HP_VERSION_OVERRIDE__;
  }
});

test('#512: displayed versions use the seam; technical version checks keep the literal', () => {
  const card = readFileSync(new URL('../src/houseplan-card.ts', import.meta.url), 'utf8');
  const editor = readFileSync(new URL('../src/houseplan-editor-runtime.ts', import.meta.url), 'utf8');
  const bare = (text) => text.split('\n').filter((line) => line.includes('CARD_VERSION') && !line.includes('displayVersion(CARD_VERSION)'));
  const installedVersionChecks = [
    String.raw`    if (this.panelHost && /^\d+\.\d+\.\d+$/.test(CARD_VERSION))`,
    String.raw`    if (!/^\d+\.\d+\.\d+$/.test(CARD_VERSION) || !this.isConnected || !this.panelHost`,
    '      version: CARD_VERSION, authority, canEdit: this._canEdit,',
    "      request: connected ? operation => source.callWS({ type: 'houseplan/release_notice', version: CARD_VERSION, operation }) : undefined,",
  ];
  const cardBare = bare(card);
  assert.deepEqual(cardBare.filter(line => installedVersionChecks.includes(line)), installedVersionChecks,
    'stable release notice eligibility and requests use the installed version');
  assert.equal(cardBare.filter((line) => /const CARD_VERSION = '/.test(line)).length, 1);
  for (const line of cardBare) {
    if (installedVersionChecks.includes(line)) continue;
    assert.match(line, /const CARD_VERSION = '|hp_retry|^export \{ CARD_VERSION \};$/, `card: bare CARD_VERSION outside the seam: ${line.trim()}`);
  }
  const entry = readFileSync(new URL('../src/houseplan-ha-card-entry.ts', import.meta.url), 'utf8');
  for (const line of bare(entry))
    assert.match(line, /^import \{ HouseplanCard, CARD_VERSION \} from '\.\/houseplan-card';$|console\.info/, `HA entry: unexpected raw version use: ${line.trim()}`);
  const editorBare = bare(editor);
  assert.deepEqual(editorBare.map((line) => line.trim()), [`const CARD_VERSION = '${/const CARD_VERSION = '([^']+)'/.exec(editor)[1]}';`]);
  assert.match(card, /version: displayVersion\(CARD_VERSION\),/, 'PDF footer');
  assert.match(card, /frontendVersion: displayVersion\(CARD_VERSION\),/, 'version-recovery banner');
  assert.match(editor, /gs\.about_version', \{ v: displayVersion\(CARD_VERSION\) \}/, 'about dialog');
  assert.equal((editor.match(/card_version: displayVersion\(CARD_VERSION\)/g) || []).length, 2, 'support preview + backup export');
  const harness = readFileSync(new URL('../demo/golden/harness.mjs', import.meta.url), 'utf8');
  assert.match(harness, /const cardVersion = '0\.0\.0-golden';/);
  assert.match(harness, /window\.__HP_VERSION_OVERRIDE__ = cardVersion;/);
  assert.doesNotMatch(harness, /package\.json/, 'golden no longer reads the package version');
});
