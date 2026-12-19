import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveDevicePulse } from '../test-build/device-pulse.js';
import { Plan3dPulseRing, pulseStyles, pulseArea } from '../test-build/plan-3d-pulse.js';
import { OrthographicCamera } from 'three';

test('3D contours preserve activity timing, rise from the body midpoint and stop on deadline', () => {
  for (const kind of ['presence', 'running', 'transition']) assert.equal(pulseStyles[kind].period, 3.6);
  assert.equal(pulseStyles.alarm.period, 2.4);
  assert.equal(pulseStyles.event.period, 3.3);
  const ring = new Plan3dPulseRing(40, 20, 1, '#ff0000', [1, 0, 3.3, 1], 5, 10, 4, 6, 'event', [1, 5, 5, 5]);
  const { position, hpTravel } = ring.mesh.geometry.attributes;
  for (let i = 0; i < position.count; i++) assert.equal(position.getY(i), -2);
  assert.ok(Math.abs(hpTravel.getX(0) - .2) < 1e-6);
  const camera = new OrthographicCamera(-100, 100, 100, -100, .1, 1000);
  camera.position.set(0, 100, 100);
  camera.lookAt(0,0,0);
  camera.updateMatrixWorld();
  const area = pulseArea([ring], camera, 800, 800);
  assert.ok(area.width >= 200 && area.width < 800 && area.height > 0);
  for (const t of [500, 1600, 2700]) {
    ring.update(t);
    assert.ok(ring.mesh.visible && ring.mesh.material.opacity > .9);
  }
  ring.update(3300);
  assert.equal(ring.mesh.visible, false);
  ring.dispose();
});

const visual = (status = 'neutral', activity = 'none') => ({
  availability: 'available', status, activity,
});

const resolve = (overrides = {}) => resolveDevicePulse({
  display: 'icon_ripple', visual: visual(), semanticActivity: 'none',
  liveStates: true, effectiveHidden: false, now: 1_000,
  ...overrides,
});

test('pulse priority is hidden/static, alarm, finite event, continuous state', () => {
  assert.equal(resolve({ effectiveHidden: true, visual: visual('alarm') }).kind, 'none');
  assert.equal(resolve({ display: 'static_icon', visual: visual('alarm') }).kind, 'none');
  // #588 AC4: значение внутри маркера не возвращает ему ни тревожную пульсацию,
  // ни обычную — нейтральность принадлежит цвету, а не лицу.
  assert.equal(resolve({ display: 'value_static_icon', visual: visual('alarm') }).kind, 'none');
  assert.equal(resolve({
    display: 'value_static_icon', semanticActivity: 'presence',
  }).kind, 'none');
  assert.equal(resolve({ display: 'badge', visual: visual('alarm') }).kind, 'alarm');
  assert.equal(resolve({
    shortReason: 'event', shortExpiresAt: 2_000, semanticActivity: 'running',
  }).kind, 'short');
  assert.equal(resolve({ semanticActivity: 'presence' }).kind, 'continuous');
});

test('ordinary activity belongs only to icon plus activity mode', () => {
  for (const display of ['badge', 'value']) {
    assert.equal(resolve({ display, semanticActivity: 'running' }).kind, 'none');
  }
  assert.equal(resolve({ display: 'icon_ripple', semanticActivity: 'running' }).kind, 'continuous');
  assert.equal(resolve({ liveStates: false, semanticActivity: 'running' }).kind, 'none');
});

test('critical alarm survives live-state and face-mode gates but not disabled binding', () => {
  assert.equal(resolve({ liveStates: false, visual: visual('alarm') }).kind, 'alarm');
  for (const display of ['badge', 'value']) {
    assert.equal(resolve({ display, liveStates: false, visual: visual('alarm') }).kind, 'alarm');
  }
  assert.equal(resolve({ bindingUnavailable: true, visual: visual('alarm') }).kind, 'none');
});

test('reduced motion replaces ordinary waves with a dot and keeps alarm semantic', () => {
  const ordinary = resolve({
    semanticActivity: 'running', reducedMotion: true,
    color: '#123456', diameterScale: 5,
  });
  assert.equal(ordinary.animated, false);
  assert.equal(ordinary.reducedMotionIndicator, 'dot');
  assert.equal(ordinary.color, '#123456');
  assert.equal(ordinary.diameterScale, 1);
  const short = resolve({
    shortReason: 'event', shortExpiresAt: 2_000, reducedMotion: true,
  });
  assert.equal(short.kind, 'short');
  assert.equal(short.animated, false);
  assert.equal(short.reducedMotionIndicator, 'dot');
  assert.equal(short.diameterScale, 1);
  const alarm = resolve({
    visual: visual('alarm'), reducedMotion: true,
    color: '#123456', diameterScale: 5,
  });
  assert.equal(alarm.kind, 'alarm');
  assert.equal(alarm.animated, false);
  assert.equal(alarm.reducedMotionIndicator, 'none');
  assert.equal(alarm.color, '#F0410C');
  assert.equal(alarm.diameterScale, 1.5);
});

test('package defaults map presence, running and neutral transition to distinct colors', () => {
  const presence = resolve({ semanticActivity: 'presence' });
  assert.equal(presence.color, '#1DC21D');
  assert.equal(presence.diameterScale, 1.5);
  assert.equal(resolve({ semanticActivity: 'running' }).color, '#F0A00C');
  assert.equal(resolve({
    semanticActivity: 'transition', visual: visual('neutral', 'transition'),
  }).color, '#0C82F0');
  assert.equal(resolve({
    semanticActivity: 'presence', color: '#123456', diameterScale: 4,
  }).color, '#123456');
});

test('expired finite runtime never leaves a static ring', () => {
  const pulse = resolve({ shortReason: 'event', shortExpiresAt: 999 });
  assert.equal(pulse.kind, 'none');
});

test('inactive projection retains configured preview colour and diameter', () => {
  const pulse = resolve({
    color: '#123456', diameterScale: 4.25,
  });
  assert.equal(pulse.kind, 'none');
  assert.equal(pulse.color, '#123456');
  assert.equal(pulse.diameterScale, 4.25);
});

test('unknown and unavailable device state cannot retain an activity pulse', () => {
  for (const kind of ['short', 'continuous']) {
    const pulse = resolveDevicePulse({
      display: 'icon_ripple',
      visual: { availability: 'unavailable', status: 'neutral', activity: 'transition' },
      semanticActivity: 'transition',
      shortReason: kind === 'short' ? 'transition' : null,
      shortExpiresAt: kind === 'short' ? Date.now() + 1_000 : null,
      liveStates: true,
      effectiveHidden: false,
    });
    assert.equal(pulse.kind, 'none');
  }
});
