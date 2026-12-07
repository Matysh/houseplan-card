// #1159: execute the real compiled host callback; never read monolith text.
import { launch, checkAll, finish } from './serve.mjs';

const { page, browser } = await launch({ width: 960, height: 820 });
const report = await page.evaluate(() => {
  const settle = window.__card._settleContinuityFrame;
  const paintReady = window.__card._continuityPaintReady;
  const cachedPanel = window.__card._usingCached3dPanel;
  const out = {}, diagnostics = {};
  const verify = (name, run) => {
    try { run(); out[name] = true; }
    catch (error) { out[name] = false; diagnostics[name] = String(error?.message || error); }
  };
  const expect = (value, message) => { if (!value) throw Error(message); };
  const host = ({ state = 'steady', complete = true, valid = true, assets = true,
    projection = 'flat', webglCopied = true, booting = false, staged = false, refuseGeometryRead = false,
    scoped = false, firstFramePending = false } = {}) => {
    const calls = { geometry: 0, assets: 0, webgl: 0, firstFrame: [], complete: [], barriers: [], updates: 0 };
    const authority = {};
    const value = {
      isConnected: true, _booting: booting, _continuityDataReady: true,
      _mode: 'view', _space: 'floor', _renderProjection: projection, _desiredProjection: projection,
      planHost: { authorityKey: authority, environment: { permissions: { read: true } } },
      _scoped3dHintOwner: scoped ? authority : undefined,
      _warmSlot: scoped ? { planAuthority: authority } : undefined,
      _warmVp: scoped ? { mode: 'view', projection: 'iso', space: 'floor' } : undefined,
      _usingCached3dPanel: cachedPanel,
      _isoSceneRuntime: projection === 'iso' ? {} : null,
      _isoFirstFrame: { pending(mode, nativeScene) {
        calls.firstFrame.push([mode, nativeScene]);
        return firstFramePending;
      } },
      _spatial: { hasCurrentPaint() { calls.webgl++; return webglCopied; } },
      _candidateDeviceSnapshot: staged ? {} : null, _visibleDeviceSnapshot: null, _stagedToken: -1,
      _continuity: {
        state, hasCompleteFrame: complete, token: 7,
        markCompleteFrame: fingerprint => calls.complete.push(fingerprint),
        canAttemptPaint: (_external, ready) => ready,
        candidateReady: token => token === 7,
        commitAfterPaint: (token, ports) => { calls.barriers.push({ token, ports }); return Promise.resolve(false); },
      },
      _continuityStageValid() {
        calls.geometry++;
        if (refuseGeometryRead) throw Error('unnecessary forced layout');
        return valid;
      },
      _continuityAssetsReady() { calls.assets++; return assets; },
      _continuityPaintReady: paintReady,
      _visualFrameFingerprint() { return 'exact-frame'; },
      requestUpdate() { calls.updates++; },
    };
    return { value, calls, releaseFirstFrame() { firstFramePending = false; } };
  };
  verify('compiledHostMethodsAvailable', () => expect([settle, paintReady, cachedPanel].every(fn => typeof fn === 'function'), 'missing actual host methods'));
  verify('frameFingerprintAndFallbackCameraUseTheMeasuredSize', () => {
    const card = window.__card, fingerprint = card._visualFrameFingerprint, aspect = card._stageAspect;
    const value = {
      get _stageEl() { throw Error('read the DOM stage instead of its snapshot'); },
      _renderStageSize: [1000, 500],
      _gestureStage: null,
      _adoption: {
        currentConfigFingerprint: () => 'config',
        currentLayoutFingerprint: () => 'layout',
      },
      _presentation: {},
    };
    const previous = fingerprint.call(value);
    expect(aspect.call(value, [0, 0, 100, 100]) === 2, 'fallback camera ignored the viewport snapshot');
    value._renderStageSize = [600, 400];
    expect(fingerprint.call(value) !== previous, 'new measured size left the frame identity unchanged');
    expect(aspect.call(value, [0, 0, 100, 100]) === 1.5, 'fallback camera ignored the resized viewport');
    value._gestureStage = { width: 900, height: 600 };
    expect(aspect.call(value, [0, 0, 100, 100], [400, 400]) === 1.5, 'gesture lost its measured viewport');
    value._gestureStage = null;
    expect(aspect.call(value, [0, 0, 100, 100], [600, 300]) === 2, 'camera restore ignored the fresh measurement');
    value._renderStageSize = null;
    expect(aspect.call(value, [0, 0, 100, 50]) === 2, 'first provisional camera has the wrong aspect');
  });
  verify('completeSteadyDoesNotMeasureOrPaint', () => {
    const { value, calls } = host({ refuseGeometryRead: true });
    settle.call(value, true);
    expect(calls.geometry === 0 && calls.assets === 0 && calls.webgl === 0 && calls.barriers.length === 0
      && calls.complete.length === 0, 'steady callback did work');
  });
  verify('threeDimensionalCompletionWaitsForCurrentWebGLCopy', () => {
    for (const state of ['steady', 'candidate-ready']) {
      for (const webglCopied of [false, true]) {
        const { value, calls } = host({ state, projection: 'iso', complete: false, webglCopied });
        settle.call(value, true);
        expect(calls.webgl > 0, state + ': did not check the actual canvas port');
        expect(calls.complete.length === Number(state === 'steady' && webglCopied), state + ': wrong completed-frame decision');
        expect(calls.barriers.length === Number(state !== 'steady' && webglCopied), state + ': generic barrier started without a new WebGL frame');
      }
    }
  });
  verify('scopedCachedPanelWaitsForFirstFrameEvenAfterWebGLCopy', () => {
    const { value, calls, releaseFirstFrame } = host({
      complete: false, projection: 'iso', scoped: true, firstFramePending: true, webglCopied: true,
    });
    expect(cachedPanel.call(value), 'fixture did not enter the real scoped recovery branch');
    settle.call(value, true);
    expect(calls.firstFrame.length === 1 && calls.firstFrame[0][0] === 'iso' && calls.firstFrame[0][1] === true,
      'the scoped recovery must consult the native first-frame barrier');
    expect(calls.complete.length === 0 && calls.assets === 0 && calls.webgl === 0,
      'a copied canvas must not publish the scoped cache while its first-frame barrier is pending');
    releaseFirstFrame();
    settle.call(value, true);
    expect(calls.complete.length === 1 && calls.complete[0] === 'exact-frame' && calls.webgl === 1,
      'the valid copied frame should become complete when the barrier opens');
  });
  verify('coldCompletionStillRequiresPositiveStageAndAssets', () => {
    for (const valid of [false, true]) for (const assets of [false, true]) {
      const { value, calls } = host({ complete: false, valid, assets });
      settle.call(value, true);
      expect(calls.geometry === 1, 'cold stage was not measured');
      expect(calls.complete.length === Number(valid && assets), 'cold frame acceptance changed');
      if (calls.complete.length) expect(calls.complete[0] === 'exact-frame', 'foreign fingerprint');
      expect(calls.barriers.length === 0, 'cold completion bypassed existing route');
    }
  });
  verify('pendingStatesKeepGeometryAndPaintBarrier', () => {
    for (const state of ['holding', 'offline-stale', 'overlay-pending', 'overlay-visible', 'candidate-ready']) {
      for (const valid of [false, true]) for (const assets of [false, true]) {
        const { value, calls } = host({ state, valid, assets });
        settle.call(value, true);
        expect(calls.geometry === 1, state + ': missing real stage check');
        expect(calls.barriers.length === Number(valid && assets), state + ': wrong paint admission');
        if (calls.barriers.length) {
          const { token, ports } = calls.barriers[0];
          expect(token === 7 && ports.frameFingerprint() === 'exact-frame', 'paint identity changed');
          expect(ports.stageValid() === true, 'positive stage rejected');
          value.isConnected = false;
          const before = calls.geometry;
          expect(ports.stageValid() === false && calls.geometry === before, 'detach did not short-circuit stage access');
        }
      }
    }
  });
  verify('bootAndStagedOwnershipRemainFenced', () => {
    const boot = host({ booting: true, complete: false });
    settle.call(boot.value, true);
    expect(boot.calls.geometry === 0, 'boot measured stage');
    const staged = host({ state: 'holding', staged: true });
    settle.call(staged.value, true);
    expect(staged.calls.updates === 1 && staged.value._stagedToken === 7
      && staged.calls.barriers.length === 0, 'staged snapshot skipped its render');
  });
  return { out, diagnostics };
});
if (Object.keys(report.diagnostics).length) console.log(JSON.stringify(report.diagnostics));
await finish(browser, checkAll(report.out));
