/** A cached program links in a few milliseconds, even on a tablet. Building
 * one exact-shadow receiver from source takes a second or more. */
const COLD_LINK_MS = 400;
const POLL_MS = 16;

export interface Plan3dProbeClock {
  now(): number;
  setTimeout(callback: () => void, delay: number): unknown;
}

/** Tell from one link whether this browser already has the plan's programs.
 * Only a link still seen running after the limit is cold: a busy page that
 * could not look in time proves nothing and keeps the exact first frame. */
export class Plan3dShaderProbe {
  /** Undefined until the link has finished or outlived the limit. */
  cold?: boolean;
  readonly settled: Promise<boolean>;

  constructor(ready: () => boolean, clock: Plan3dProbeClock) {
    const start = clock.now();
    this.settled = new Promise(resolve => {
      const look = () => {
        if (ready()) this.cold = false;
        else if (clock.now() - start >= COLD_LINK_MS) this.cold = true;
        if (this.cold === undefined) clock.setTimeout(look, POLL_MS);
        else resolve(this.cold);
      };
      look();
    });
  }
}
