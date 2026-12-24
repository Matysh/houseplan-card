export const PLAN_3D_RESTORE_VISIBLE_MS = 4000;

export interface RestoreClock {
  now(): number;
  setTimeout(callback: () => void, delay: number): number;
  clearTimeout(id: number): void;
}

/** A physical interruption spends visible time only. Repeated notifications
 * cannot extend the same interruption; a full paint ends it. */
export class Plan3dRestoreBudget {
  private remaining = 0;
  private since?: number;
  private timer?: number;
  private active = false;
  private workLeft = 0;

  constructor(private readonly clock: RestoreClock, private readonly expired: () => void,
    private readonly duration = PLAN_3D_RESTORE_VISIBLE_MS, private readonly workLimit = 0) {}

  begin(visible: boolean): void {
    if (this.active) return;
    this.active = true;
    this.remaining = this.duration;
    this.workLeft = this.workLimit;
    this.visibility(visible);
  }

  /** The page itself was busy for this long just now. That is progress, not
   * waiting, so it is given back, up to the limit of one interruption. Call it
   * in the same task as the work: an overdue timer has not run yet. */
  worked(ms: number): void {
    if (this.timer === undefined || this.since === undefined) return;
    const credit = Math.min(Math.max(0, ms), this.workLeft);
    if (!credit) return;
    this.workLeft -= credit;
    this.remaining = Math.max(0, this.remaining + credit - (this.clock.now() - this.since));
    this.cancelTimer();
    this.visibility(true);
  }

  visibility(visible: boolean): void {
    if (!this.active) return;
    if (!visible) {
      if (this.since !== undefined) this.remaining = Math.max(0, this.remaining - (this.clock.now() - this.since));
      this.cancelTimer();
      return;
    }
    if (this.timer !== undefined) return;
    this.since = this.clock.now();
    this.timer = this.clock.setTimeout(() => {
      this.finish();
      this.expired();
    }, this.remaining);
  }

  finish(): void {
    this.active = false;
    this.cancelTimer();
  }

  private cancelTimer(): void {
    if (this.timer !== undefined) this.clock.clearTimeout(this.timer);
    this.timer = this.since = undefined;
  }
}
