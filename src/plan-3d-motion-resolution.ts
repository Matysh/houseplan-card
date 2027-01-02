const PAUSE_INTERVAL = 200;
const SLOW_STREAK = 3;
const WINDOW = 6;
const STEP = 20;
/** Stretching the scene costs time of its own, so a smaller step down than this
 * would make a frame slower. */
const FIRST_STEP = .75;
/** A smaller buffer that did not help: a slow display or CPU, not the GPU. */
const NO_GAIN_MS = 60_000;
const RAISE_RETRY_MS = 10_000;
const RAISE_RETRY_LIMIT_MS = 160_000;

/** Linear buffer scale of a moving picture. One gesture keeps one scale, apart
 * from a single reduction when its frames prove slow. What was learned is used
 * from the first frame of the next gesture, and only there can it rise. */
export class Plan3dMotionResolution {
  /** Lowest linear scale of the scene, and the cadence it is chosen for. */
  minimum = .7;
  target = 48;
  /** Scale of the gesture in progress, or of the last one. */
  scale = 1;
  private next = 1;
  private active = false;
  private raised = false;
  private forgotten = false;
  private reduced?: { from: number; interval: number };
  private retryAt = 0;
  private raiseAt = 0;
  private raiseDelay = RAISE_RETRY_MS;
  private last?: number;
  private readonly intervals: number[] = [];
  private longStreak = 0;
  private skip = 0;
  private time = 0;
  private samples = 0;

  private get slow(): number { return 1000 / (this.target * .94); }

  /** Call before every frame of a gesture. */
  move(): void {
    if (this.active) return;
    this.active = true;
    this.forgotten = false;
    this.raised = this.next > this.scale;
    this.scale = Math.max(this.minimum, this.next);
    this.reduced = this.last = undefined;
    this.intervals.length = 0;
    this.longStreak = this.skip = this.time = this.samples = 0;
  }

  /** The camera stopped. Decide how the next gesture starts. */
  rest(now: number): void {
    if (!this.active) return;
    this.active = false;
    if (this.forgotten) return;
    this.next = this.scale;
    const { reduced } = this;
    if (reduced && (this.raised || reduced.from === 1)) {
      this.raiseAt = now + this.raiseDelay;
      this.raiseDelay = Math.min(RAISE_RETRY_LIMIT_MS, this.raiseDelay * 2);
    }
    if (!this.samples) return;
    const mean = this.time / this.samples;
    if (reduced && mean > reduced.interval * .95 && mean > this.slow) {
      this.next = reduced.from;
      this.retryAt = now + NO_GAIN_MS;
    } else if (mean > this.slow) {
      if (now >= this.retryAt) this.next = this.lower(mean);
    } else if (this.scale < 1 && now >= this.raiseAt && mean <= 1000 / (this.target * 1.03)) {
      const fitting = this.fitting(mean);
      // Every change is a longer frame, so below the first step it waits until
      // the time really allows more. Above it lies only the full picture.
      if (this.scale >= FIRST_STEP || fitting >= 1) this.next = 1;
      else if (fitting > this.scale) this.next = Math.min(FIRST_STEP, fitting);
    } else if (this.raised && !reduced) this.raiseDelay = RAISE_RETRY_MS;
  }

  /** Another canvas size says nothing about the previous one. A gesture in
   * progress keeps its scale, but the next one starts afresh. */
  forget(): void {
    this.forgotten = this.active;
    this.next = 1;
    this.retryAt = this.raiseAt = 0;
    this.raiseDelay = RAISE_RETRY_MS;
  }

  painted(now: number): void {
    const elapsed = this.last === undefined ? 0 : now - this.last;
    this.last = now;
    if (elapsed <= 0) return;
    if (elapsed >= PAUSE_INTERVAL) {
      // Ignore a pause between short frames, but treat consecutive long
      // paints as their own window so a very slow GPU can still recover.
      if (this.longStreak++ === 0) this.intervals.length = 0;
    } else if (this.longStreak) {
      if (this.longStreak < SLOW_STREAK) this.intervals.length = 0;
      this.longStreak = 0;
    }
    if (this.skip) { this.skip--; return; }
    this.intervals.push(elapsed);
    const count = this.intervals.length;
    if (count < (this.longStreak >= SLOW_STREAK ? SLOW_STREAK : WINDOW)) return;
    const sum = this.intervals.reduce((total, ms) => total + ms, 0);
    const mean = (sum - Math.min(...this.intervals) - Math.max(...this.intervals)) / (count - 2);
    this.intervals.length = 0;
    if (!this.reduced && mean > this.slow && this.scale > this.minimum && now >= this.retryAt) {
      this.reduced = { from: this.scale, interval: mean };
      this.scale = this.lower(mean);
      this.time = this.samples = 0;
      // A resize and its immediate successor aren't steady samples.
      this.skip = 2;
      return;
    }
    this.time += mean;
    this.samples++;
  }

  private lower(interval: number): number {
    return Math.max(this.minimum, Math.min(FIRST_STEP, this.fitting(interval)));
  }

  private fitting(interval: number): number {
    const scale = this.scale * Math.sqrt(1000 / (this.target * interval));
    return Math.min(1, Math.max(this.minimum, Math.floor(scale * STEP + 1e-6) / STEP));
  }
}
