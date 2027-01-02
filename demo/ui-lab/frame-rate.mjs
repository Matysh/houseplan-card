/** #2171: 3D frame rate of the lab. It only reads the card's 3D diagnostics;
 * the plan is never asked to draw, so a settled plan keeps its last value. */
const WINDOW_MS = 1000;
const LONGEST_PAUSE_MS = 2000;
const POLL_MS = 250;

/** The camera's paints, or the animation's once the camera has long been still. */
export function movingPaints({ motion, animation } = {}) {
  const animated = animation && (!motion || animation.at - motion.at > LONGEST_PAUSE_MS);
  const paints = animated ? animation : motion;
  return paints && { ...paints, kind: animated ? 'animation' : 'camera' };
}

/** Turns the card's count of moving paints into a rate over the last second.
 * Times come from the paints themselves, not from the polling. One series is
 * one uninterrupted movement with one raster, so a pause is never averaged in. */
export class FrameRateMeter {
  #seen;
  #run = [];
  #fps;
  last;

  #end() { this.#run = []; this.#fps = undefined; }

  /** A pause is long compared with the frames of this very movement. */
  get #pause() {
    return this.#fps ? Math.min(LONGEST_PAUSE_MS, Math.max(200, 3000 / this.#fps)) : LONGEST_PAUSE_MS;
  }

  /** @param paints {kind, series, frames, at, width, height, scale} of the last moving paint */
  sample(paints, now) {
    if (!paints) { this.#seen = undefined; this.#end(); return undefined; }
    const seen = this.#seen;
    // Another movement, raster or 3D output: another series. The card numbers its
    // movements, so even one seen paint is never joined with the next movement.
    if (seen && (paints.frames < seen.frames || ['kind', 'series', 'width', 'height', 'scale'].some(key => paints[key] !== seen[key]))) this.#end();
    const advanced = !seen || paints.frames !== seen.frames || paints.kind !== seen.kind || paints.series !== seen.series;
    this.#seen = { ...paints };
    if (advanced) {
      // Without a still frame, as in a held drag, time tells a pause. Time the new frames do not account for is a pause hidden between two polls.
      const previous = this.#run.at(-1);
      const idle = previous && paints.at - previous.at - (this.#fps ? (paints.frames - previous.frames) * 1000 / this.#fps : 0);
      if (idle > this.#pause) this.#end();
      this.#run.push({ frames: paints.frames, at: paints.at });
      while (this.#run.length > 2 && paints.at - this.#run[1].at >= WINDOW_MS) this.#run.shift();
      const first = this.#run[0];
      if (paints.at > first.at) {
        this.#fps = (paints.frames - first.frames) * 1000 / (paints.at - first.at);
        this.last = { fps: this.#fps, width: paints.width, height: paints.height, scale: paints.scale };
      }
    }
    // The stop ends the series even if its last paint was seen only now.
    if (now - paints.at > this.#pause) this.#end();
    return this.last && { ...this.last, moving: !!this.#fps };
  }
}

export function frameRateText(value) {
  const fps = value.fps < 10 ? value.fps.toFixed(1).replace('.', ',') : String(Math.round(value.fps));
  return `3D ${fps} к/с · ${value.width}×${value.height}${value.scale < 1 ? ` (${Math.round(value.scale * 100)} %)` : ''}${value.moving ? '' : ' · последнее'}`;
}

/** `?fullMotion` and the panel switch keep the full raster during movement. */
export function mountFrameRate(card, { badge, fullMotion, location = globalThis.location, history = globalThis.history }) {
  const meter = new FrameRateMeter();
  const url = new URL(location.href);
  fullMotion.checked = url.searchParams.has('fullMotion');
  card.houseplan3dFullMotion(fullMotion.checked);
  fullMotion.onchange = () => {
    card.houseplan3dFullMotion(fullMotion.checked);
    if (fullMotion.checked) url.searchParams.set('fullMotion', ''); else url.searchParams.delete('fullMotion');
    history.replaceState(history.state, '', url);
  };
  setInterval(() => {
    const { output } = card.houseplan3dDiagnostics();
    const value = meter.sample(movingPaints(output), performance.now());
    badge.hidden = !value || !output;
    if (badge.hidden) return;
    const text = frameRateText(value);
    if (badge.textContent !== text) badge.textContent = text;
    badge.dataset.moving = String(value.moving);
  }, POLL_MS);
  return meter;
}
