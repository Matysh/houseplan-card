type Clock = Pick<Window, 'requestAnimationFrame' | 'cancelAnimationFrame' | 'setTimeout' | 'clearTimeout'>;

/** Separate one heavy first geometry submission from the DOM update that
 * requested it. A paint opportunity comes before the geometry task, and
 * only the latest request for this host is executed. */
export class Plan3dStartupGeometry {
  private frame?: number;
  private timer?: number;
  private pending?: () => void;

  constructor(private readonly clock: Clock, private readonly hidden: () => boolean) {}

  submit(work: () => void): void {
    this.pending = work;
    this.visibilityChanged();
  }

  visibilityChanged(): void {
    if (this.hidden()) {
      this.cancelTurn();
      return;
    }
    if (!this.pending || this.frame !== undefined || this.timer !== undefined) return;
    this.frame = this.clock.requestAnimationFrame(() => {
      this.frame = undefined;
      if (this.hidden()) return;
      this.timer = this.clock.setTimeout(() => {
        this.timer = undefined;
        if (this.hidden()) return;
        const work = this.pending;
        this.pending = undefined;
        work?.();
      }, 0);
    });
  }

  cancel(): void {
    this.pending = undefined;
    this.cancelTurn();
  }

  private cancelTurn(): void {
    if (this.frame !== undefined) this.clock.cancelAnimationFrame(this.frame);
    if (this.timer !== undefined) this.clock.clearTimeout(this.timer);
    this.frame = this.timer = undefined;
  }
}
