/** #2171: 3D frame rate of the lab. It only reads the card's 3D diagnostics;
 * the plan is never asked to draw, so a settled plan keeps its last value. */
const WINDOW_MS = 1000;
const LONGEST_PAUSE_MS = 2000;
const POLL_MS = 250;

/** Turns the card's count of moving paints into a rate over the last second.
 * Times come from the paints themselves, not from the polling. */
export class FrameRateMeter {
  #run = [];
  #fps;
  last;

  /** @param motion {frames, at, width, height, scale} of the last moving paint */
  sample(motion, now) {
    const newest = this.#run.at(-1);
    if (!motion) { this.#run = []; return undefined; }
    // A new 3D output starts its count again.
    if (newest && motion.frames < newest.frames) this.#run = [];
    // A pause is long compared with the frames of this very movement.
    const pause = this.#fps ? Math.min(LONGEST_PAUSE_MS, Math.max(300, 4000 / this.#fps)) : LONGEST_PAUSE_MS;
    const advanced = !this.#run.length || motion.frames > newest.frames;
    if (!advanced) {
      if (now - motion.at > pause) { this.#run = [this.#run.at(-1)]; this.#fps = undefined; }
      return this.last && { ...this.last, moving: !!this.#fps };
    }
    if (this.#run.length && motion.at - newest.at > pause) { this.#run = []; this.#fps = undefined; }
    this.#run.push({ frames: motion.frames, at: motion.at });
    while (this.#run.length > 2 && motion.at - this.#run[1].at >= WINDOW_MS) this.#run.shift();
    const first = this.#run[0];
    if (motion.at > first.at) {
      this.#fps = (motion.frames - first.frames) * 1000 / (motion.at - first.at);
      this.last = { fps: this.#fps, width: motion.width, height: motion.height, scale: motion.scale };
    }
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
    const value = meter.sample(output?.motion, performance.now());
    badge.hidden = !value || !output;
    if (badge.hidden) return;
    const text = frameRateText(value);
    if (badge.textContent !== text) badge.textContent = text;
    badge.dataset.moving = String(value.moving);
  }, POLL_MS);
  return meter;
}
