import assert from 'node:assert/strict';
import test from 'node:test';
import { ModePresentation } from '../test-build/mode-presentation.js';

/** An element whose inline style and `style` attribute are one thing, as in a browser. */
function surface(text) {
  const rows = new Map();
  const parse = value => { rows.clear(); for (const row of (value ?? '').split(';')) { const [name, ...rest] = row.split(':'); if (rest.length) rows.set(name.trim(), rest.join(':').trim()); } };
  parse(text);
  return {
    style: { get length() { return rows.size; }, item: index => [...rows.keys()][index],
      getPropertyValue: name => rows.get(name) ?? '', getPropertyPriority: () => '',
      setProperty(name, value) { rows.set(name, value); }, removeProperty(name) { rows.delete(name); } },
    getAttribute: () => rows.size ? [...rows].map(([name, value]) => `${name}: ${value}`).join('; ') : null,
    setAttribute(_name, value) { parse(value); }, removeAttribute() { rows.clear(); },
  };
}
const LIVE = ['transform', 'will-change', 'clip-path'];

test('a surface first captured under a live camera does not get its styles back (#2078)', () => {
  const styles = new ModePresentation();
  const layer = surface('transform: translate(1px); will-change: transform; clip-path: inset(0)');
  styles.set(layer, 'opacity', '0.5');
  for (const name of LIVE) layer.style.removeProperty(name); // the camera settles
  styles.forgetTransient(layer, LIVE);
  styles.set(layer, 'clip-path', 'inset(-25%)');
  styles.set(layer, 'will-change', 'auto');
  styles.clear();
  assert.equal(layer.getAttribute(), null);
});

test('authored styles come back after a mode change', () => {
  const styles = new ModePresentation();
  const layer = surface('color: red; opacity: 0.8');
  styles.set(layer, 'opacity', '0.5');
  styles.forgetTransient(layer, LIVE);
  styles.set(layer, 'will-change', 'auto');
  styles.clear();
  assert.equal(layer.getAttribute(), 'color: red; opacity: 0.8');
});
