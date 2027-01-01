const SLOW_INTERVAL = 1000 / 55 + .01;
const FAST_INTERVAL = 1000 / 58 + .01;
const TRIAL_MS = 500;
const RETRY_MS = 3000;
const PAUSE_INTERVAL = 200;
const SLOW_STREAK = 3;
const WINDOW = 6;

type ResolutionTrial = {
  direction: 'up' | 'down';
  previous: number;
  baseline: number;
  elapsed: number;
  time: number;
  samples: number;
};

/** Per-viewport quality for actual camera paints. A settled picture always
 * uses the full raster, and keeps its CSS geometry and projection. */
export class Plan3dMotionResolution {
  scale = 1;
  private last?: number;
  private readonly intervals: number[] = [];
  private fast = 0;
  private longStreak = 0;
  private skip = 0;
  private retryAt = 0;
  private trial?: ResolutionTrial;

  reset(): void {
    this.scale = 1;
    this.last = undefined;
    this.intervals.length = 0;
    this.fast = this.skip = this.longStreak = 0;
    this.trial = undefined;
  }

  painted(now: number): void {
    const elapsed = this.last === undefined ? 0 : now - this.last;
    this.last = now;
    if (elapsed <= 0) return;
    if (elapsed >= PAUSE_INTERVAL) {
      // Ignore a pause between short frames, but treat consecutive long
      // paints as their own window so a very slow GPU can still recover.
      if (this.longStreak++ === 0) this.intervals.length = this.fast = 0;
    } else if (this.longStreak) {
      if (this.longStreak < SLOW_STREAK) this.intervals.length = 0;
      this.longStreak = 0;
    }
    if (this.skip) { this.skip--; return; }
    this.intervals.push(elapsed);
    const count = this.intervals.length;
    const window = this.longStreak >= SLOW_STREAK ? SLOW_STREAK : WINDOW;
    if (count < window) return;
    const sum = this.intervals.reduce((total, ms) => total + ms, 0);
    const mean = (sum - Math.min(...this.intervals) - Math.max(...this.intervals)) / (count - 2);
    this.intervals.length = 0;

    const trial = this.trial;
    if (trial) {
      trial.elapsed += mean * count;
      trial.time += mean;
      trial.samples++;
      const up = trial.direction === 'up';
      if (up && mean > SLOW_INTERVAL) {
        this.retryAt = now + RETRY_MS;
        this.change(trial.previous);
        this.trial = undefined;
      } else if (trial.elapsed >= TRIAL_MS) {
        const measured = trial.time / trial.samples;
        if (!up && measured > trial.baseline * .95 && measured > SLOW_INTERVAL) {
          this.retryAt = now + RETRY_MS;
          this.change(trial.previous);
        }
        this.trial = undefined;
      }
      return;
    }

    this.fast = mean <= FAST_INTERVAL ? this.fast + count * mean : 0;
    if (now < this.retryAt) return;
    if (mean > SLOW_INTERVAL && this.scale > .5) {
      const proposed = Math.max(.5, Math.floor(20 * this.scale * Math.sqrt(1000 / (64 * mean))) / 20);
      this.tryScale(proposed, 'down', mean);
    } else if (this.scale < 1 && this.fast >= 999) {
      this.tryScale(Math.min(1, Math.round(100 * (this.scale + .05)) / 100), 'up', mean);
    }
  }

  private tryScale(next: number, direction: ResolutionTrial['direction'], baseline: number): void {
    this.trial = { direction, previous: this.scale, baseline, elapsed: 0, time: 0, samples: 0 };
    this.change(next);
  }

  private change(next: number): void {
    this.scale = next;
    this.fast = 0;
    // A resize and its immediate successor aren't steady samples.
    this.skip = 2;
  }
}
