const INITIAL_QUIET = 5000;
const RESUME_QUIET = 1600;
const POLL = 150;

/** Gates optional work on this document. Navigation never waits on the gate. */
export class Floor3dIdle {
  private work?: { owner: AbortController; current: () => boolean };
  private initialQuiet?: number;
  private resumeAt = 0;
  private attempted = '';
  private key = '';

  constructor(private readonly win: Window) {}

  update(key: string, active: () => boolean, settled: () => boolean, visible: () => boolean,
    prepare: (gate: () => Promise<void>, current: () => boolean) => Promise<void>): void {
    if (!this.win.requestIdleCallback || (this.key === key && this.work?.current())) return;
    this.cancel();
    if (!key || this.attempted === key || !active()) return;
    const owner = new AbortController();
    const current = () => !owner.signal.aborted && active();
    const work = this.work = { owner, current };
    this.key = key;
    const permitted = () => visible() && settled() && this.win.performance.now() >= this.resumeAt;
    const wait = (time: number): Promise<void> => new Promise(resolve => {
      if (!current()) { resolve(); return; }
      const timer = this.win.setTimeout(() => done(), time);
      const aborted = () => { this.win.clearTimeout(timer); done(); };
      const done = () => { owner.signal.removeEventListener('abort', aborted); resolve(); };
      owner.signal.addEventListener('abort', aborted, { once: true });
    });
    const gate = async () => {
      while (current()) {
        if (!permitted()) { await wait(POLL); continue; }
        const budget = await new Promise<number>(resolve => {
          const callback = this.win.requestIdleCallback(deadline => done(deadline.timeRemaining()));
          const aborted = () => { this.win.cancelIdleCallback(callback); done(0); };
          const done = (budget: number) => { owner.signal.removeEventListener('abort', aborted); resolve(budget); };
          owner.signal.addEventListener('abort', aborted, { once: true });
        });
        if (current() && permitted() && budget >= 4) return;
      }
      throw new DOMException('Floor preparation retired', 'AbortError');
    };
    void (async () => {
      try {
        while (current()) {
          if (!permitted()) this.initialQuiet = undefined;
          else {
            const now = this.win.performance.now();
            this.initialQuiet ??= now;
            if (now - this.initialQuiet >= INITIAL_QUIET) {
              await gate();
              await prepare(gate, current);
              break;
            }
          }
          await wait(POLL);
        }
      } catch { /* Optional preparation never owns an error in the visible view. */ }
      finally {
        // One attempt per floor and configuration. A failure would only repeat
        // itself. Retired work has not had its attempt and may start again.
        if (current()) this.attempted = key;
        if (this.work === work) {
          this.work = undefined;
          this.initialQuiet = undefined;
          this.key = '';
        }
      }
    })();
  }

  input(): void {
    this.initialQuiet = undefined;
    this.resumeAt = this.win.performance.now() + RESUME_QUIET;
  }

  cancel(): void {
    this.work?.owner.abort();
    this.work = undefined;
    this.initialQuiet = undefined;
    this.key = '';
  }
}
