/** Cached programs load one after another in a few milliseconds each, even on
 * a tablet. Building one exact-shadow receiver takes a second or more. */
const COLD_LINK_MS = 400;
const POLL_MS = 16;

export interface Plan3dProbeClock {
  now(): number;
  setTimeout(callback: () => void, delay: number): unknown;
}

/** Tell from running links whether this browser already has their programs.
 * They are cold when none of them finishes for the whole limit. A page too
 * busy to look in time proves nothing if something finished meanwhile. */
export class Plan3dShaderProbe {
  /** Undefined until every link has finished or the limit has passed. */
  cold?: boolean;
  readonly settled: Promise<boolean>;

  constructor(unfinished: () => number, clock: Plan3dProbeClock) {
    let left = unfinished(), since = clock.now();
    this.settled = new Promise(resolve => {
      const look = () => {
        const count = unfinished(), now = clock.now();
        if (count !== left) { left = count; since = now; }
        if (!count) this.cold = false;
        else if (now - since >= COLD_LINK_MS) this.cold = true;
        if (this.cold === undefined) clock.setTimeout(look, POLL_MS);
        else resolve(this.cold);
      };
      look();
    });
  }
}
