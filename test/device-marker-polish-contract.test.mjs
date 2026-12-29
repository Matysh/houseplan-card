import { modeEditorOwnsMarkers } from '../test-build/editor-registry.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { readAllStylesSource } from './styles-source.mjs';
import { readHouseplanProductionSource } from './houseplan-source.mjs';

// #266: styles.ts is being split into surface files — style greps must
// see the whole sheet, other sources keep the direct read.
const source = (name) => name === 'styles.ts'
  ? readAllStylesSource()
  : name === 'houseplan-card.ts'
    ? readHouseplanProductionSource()
  : readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');

test('issue 213 resolves the effective base before the face without a late visual factor', () => {
  const styles = source('styles.ts');
  assert.doesNotMatch(styles, /--device-visual-factor/);
  assert.match(
    styles,
    /--dev-size:\s*calc\(\s*var\(--device-base-size,\s*2\.25cqw\)\s*\*\s*var\(--dev-scale,\s*1\)\s*\)/,
  );
  assert.match(styles, /width:\s*max\(44px,\s*var\(--device-shell-size\)\)/);
  assert.match(
    styles,
    /--puck-size:\s*calc\(\s*var\(--device-base-size,\s*2\.25cqw\)\s*\*\s*0\.8\s*\)/,
  );
  assert.match(styles, /--mdc-icon-size:\s*calc\([^;]*var\(--dev-size[^;]*\*\s*0\.55\)/);
});

test('issue 213 gives the visual shell a shared-centre frame that owns capsule input', () => {
  const styles = source('styles.ts');
  const face = source('device-face.ts');
  assert.match(face, /class="device-shell-frame"/);
  assert.match(styles, /\.device-shell-frame\s*\{[\s\S]*inset:\s*calc\(var\(--device-shell-inset\)\s*\/\s*-1\)/);
  assert.match(styles, /\.device-shell-frame\s*\{[\s\S]*pointer-events:\s*auto/);
  assert.match(styles, /\.device-shell\s*\{[\s\S]*padding:\s*0/);
});

test('issue 362 makes the whole device package inert only in Background', () => {
  const styles = source('styles.ts');
  const card = source('houseplan-card.ts');

  assert.match(
    styles,
    /\.stage\.mode-decor \.devlayer,\s*\.stage\.mode-decor \.devlayer \*,\s*\.stage\.mode-decor \.dev::before\s*\{\s*pointer-events:\s*none/,
    'the scoped boundary must beat the core, pseudo hit area and capsule auto rules',
  );

  const click = card.slice(card.indexOf('private _clickDevice('), card.indexOf('private _showUnavailableToggleTargets('));
  assert.match(card, /get _markersInteractive\(\): boolean \{ return this\._mode === 'view' \|\| modeEditorOwnsMarkers\(this\._mode\); \}/);
  assert.deepEqual(['plan', 'devices', 'decor'].filter(modeEditorOwnsMarkers), ['devices']);
  const modeGuard = click.indexOf('if (!this._markersInteractive) return;');
  const stop = click.indexOf('ev.stopPropagation();');
  // #893 adds a read-only retirement refusal between these two boundaries.
  // Background must still return before propagation/actions; adjacency is not
  // that contract, and would reject an additional fail-closed check.
  assert.ok(
    modeGuard >= 0 && stop > modeGuard,
    'the fail-closed guard must run before propagation is stopped',
  );
  assert.doesNotMatch(click.slice(modeGuard, stop),
    /callService|callWS|_showToast|_infoCard|_startDevicePressFeedback|_openMarkerDialog/,
    'the interval before propagation is owned must not perform a device action');
  const down = card.slice(card.indexOf('private _pointerDown('), card.indexOf('private _showToast('));
  assert.match(down, /private _pointerDown[\s\S]*!this\._markersInteractive/);
  assert.match(down, /private _pointerMove[\s\S]*this\._modeEditor\?\.markers\?\.moveDevice/);
  // #847: release cancellation is behavioral evidence in view-hold.test.mjs
  // and smoke_view_hold_lifecycle, not a frozen spelling of the old timer.

  const render = card.slice(card.indexOf('private _renderDevice('), card.indexOf('private _roomArea('));
  assert.match(render, /@pointerover=\$\{[\s\S]*!this\._markersInteractive/);
  assert.match(render, /@pointermove=\$\{[\s\S]*!this\._markersInteractive/);
});

test('issue 381 consumes an explicit no-op before any action side effect', () => {
  const card = source('houseplan-card.ts');
  const click = card.slice(
    card.indexOf('private _clickDevice('),
    card.indexOf('private _showUnavailableToggleTargets('),
  );
  const stop = click.indexOf('ev.stopPropagation();');
  const live = click.indexOf('const actionDevice = this._displayDevices.find');
  const projection = click.indexOf('const action = projectedTapAction(');
  const noOp = click.indexOf("if (action === 'none') return;");
  const guard = click.indexOf('const guarded =');
  const toggle = click.indexOf("if (action === 'toggle')");
  assert.ok(stop >= 0 && live > stop && projection > live);
  assert.ok(noOp > projection && guard > noOp && toggle > guard);
  assert.doesNotMatch(click.slice(projection, noOp), /callService|callWS|_showToast|_infoCard|_startDevicePressFeedback/);
});

test('issue 213 projects opening locks through the compact package layers', () => {
  const styles = source('styles.ts');
  const card = source('houseplan-card.ts');
  assert.match(styles, /--oplock-size:\s*calc\(var\(--icon-size,\s*2\.5cqw\)\s*\*\s*0\.62\)/);
  assert.match(styles, /--oplock-core-size:\s*calc\(var\(--oplock-size\)\s*\/\s*1\.26875\)/);
  assert.match(styles, /\.oplock ha-icon\s*\{[\s\S]*--mdc-icon-size:[^;]*\*\s*0\.55/);
  assert.match(card, /class="oplock \$\{deviceThemeClass\(this\._renderPlanHass\)\}/);
  assert.match(card, /class="oplock-shell"[\s\S]*class="oplock-core"/);
});

test('issue 219 gives locks red-open green-closed and themes every colored glyph', () => {
  const styles = source('styles.ts');
  const card = source('houseplan-card.ts');
  for (const [selector, background] of [
    ['oplock\\.locked', '#66D17A'],
    ['oplock\\.unlocked', '#F0410C'],
    ['dev\\.lock-locked', '#66D17A'],
    ['dev\\.lock-unlocked', '#F0410C'],
  ]) {
    const block = styles.match(new RegExp(`\\.${selector}\\s*\\{([\\s\\S]*?)\\}`))?.[1] || '';
    assert.match(block, new RegExp(`(?:core|face)-bg:\\s*${background}`));
    assert.match(block, new RegExp(`shell-stroke:\\s*${background}`));
    assert.match(block, /(?:core|face)-fg:\s*light-dark\(#fff, #252525\)/);
  }

  const open = styles.match(/\.dev\.open\s*\{([\s\S]*?)\}/)?.[1] || '';
  assert.match(open, /--device-face-bg:\s*var\(--hp-open\)/);
  assert.match(open, /--device-face-fg:\s*light-dark\(#fff, #252525\)/);
  assert.doesNotMatch(open, /#4a2800/i);

  for (const state of ['on', 'open', 'lock-locked', 'lock-unlocked']) {
    assert.match(styles, new RegExp(`\\.dev\\.theme-light\\.${state.replace('-', '\\-')}[^}]*#fff`));
    assert.match(styles, new RegExp(`\\.dev\\.theme-dark\\.${state.replace('-', '\\-')}[\\s\\S]*?--device-face-fg:\\s*#252525`));
  }
  for (const state of ['locked', 'unlocked']) {
    assert.match(styles, new RegExp(`\\.oplock\\.theme-light\\.${state}[^}]*#fff`));
    assert.match(styles, new RegExp(`\\.oplock\\.theme-dark\\.${state}[\\s\\S]*?--oplock-core-fg:\\s*#252525`));
  }

  assert.match(card, /locked \? 'mdi:lock' : known \? 'mdi:lock-open-variant'/);
  for (const name of ['houseplan-card.ts', 'hp-device-preview.ts', 'space-card.ts']) {
    assert.match(source(name), /cardStyles/, `${name} must keep the shared state palette`);
  }
});

test('issue 212 Text value uses a stadium radius based on height', () => {
  const styles = source('styles.ts');
  const rule = styles.match(/\.dev\.valonly \.device-core\s*\{([\s\S]*?)\}/)?.[1] || '';
  assert.match(rule, /border-radius:\s*calc\(var\(--dev-size[^;]*\/\s*2\)/);
  assert.doesNotMatch(rule, /border-radius:\s*50%/);
});

test('issue 217 keeps the Text shell stadium while icon-only stays circular', () => {
  const styles = source('styles.ts');
  const frame = styles.match(/\.device-shell-frame\s*\{([\s\S]*?)\}/)?.[1] || '';
  const circle = styles.match(
    /\.device-shell:not\(\.with-values\):not\(\.text-shell\) \.device-shell-frame\s*\{([\s\S]*?)\}/,
  )?.[1] || '';

  assert.match(frame, /border-radius:\s*9999px/);
  assert.match(circle, /border-radius:\s*50%/);
  assert.doesNotMatch(
    styles,
    /\.device-shell:not\(\.with-values\) \.device-shell-frame\s*\{[\s\S]*?border-radius:\s*50%/,
    'the circular override must not capture a wide Text shell',
  );
});

test('issue 212 feedback is owned by actual dispatch and lasts 200 ms', () => {
  const card = source('houseplan-card.ts');
  assert.match(card, /private _startDevicePressFeedback\(/);
  assert.match(card, /duration:\s*200/);
  assert.ok(
    card.match(/_startDevicePressFeedback\(actionDevice\.id\)/g)?.length >= 2,
    'HA and virtual/run dispatch paths must all opt into the same feedback owner',
  );
  assert.match(card, /private _cancelDevicePressFeedback\(/);
});

test('issue 212 removes the global touch latch and gates every shared hover selector', () => {
  const card = source('houseplan-card.ts');
  const styles = source('styles.ts');
  assert.doesNotMatch(card, /private static _touchSeen/);
  assert.match(card, /PointerModalityController/);
  assert.match(card, /_clearTransientHover/);
  assert.match(
    card,
    /POINTER_HOVER_TARGET_SELECTOR\s*=\s*'[^']*hp-device-preview[^']*'/,
    'device preview must receive the card-owned pointer hover gate',
  );
  assert.match(
    styles,
    /:host\(\[data-pointer-hover\]\)\s+\.dev:not\(\.unavail\)\[data-hp-device-hover\]\s*,\s*\.stage\.mode-devices \.dev\.sel:not\(\.unavail\):not\(\.alarm\):not\(\.ghost\)\s*\{/,
    'semantic device hover paint must remain gated by the current pointer modality',
  );

  for (const name of [
    'styles.ts',
    'hp-dialog.ts',
    'hp-help.ts',
    'hp-color-opacity.ts',
    'hp-device-preview.ts',
    'space-card.ts',
  ]) {
    const text = source(name);
    const selectors = [...text.matchAll(/(^|\})([^{}]+)\{/gm)].map((match) => match[2]);
    const naked = selectors.flatMap((selector) => {
        let depth = 0, start = 0; const parts = [];
        for (let index = 0; index < selector.length; index++) {
          if (selector[index] === '(' || selector[index] === '[') depth++;
          if (selector[index] === ')' || selector[index] === ']') depth--;
          if (selector[index] === ',' && depth === 0) { parts.push(selector.slice(start, index)); start = index + 1; }
        }
        parts.push(selector.slice(start)); return parts;
      })
      .map((selector) => selector.trim())
      .filter((selector) => selector.includes(':hover'))
      .filter((selector) => !/:host\([^)]*\[data-pointer-hover\][^)]*\)/.test(selector));
    assert.deepEqual(naked, [], `${name} has ungated hover selectors: ${naked.join(' | ')}`);
  }
});

test('#2019 without an HA theme flag a neutral device has the glyph colours of the matching theme', () => {
  const styles = source('styles.ts');
  const ink = (selector) => styles.match(new RegExp(`\\n    ${selector} \\{[\\s\\S]*?\\n    \\}`))?.[0]
    .match(/--device-core-fg:[^;]*;(?![\s\S]*--device-core-fg:)/)?.[0].replace(/^--device-core-fg:\s*|;$/g, '');
  const [light, dark] = [ink('\\.dev\\.theme-light'), ink('\\.dev\\.theme-dark')];
  assert.match(light, /^#/);
  assert.match(dark, /^#/);
  assert.equal(ink('\\.dev'), `light-dark(${light}, ${dark})`);
});
