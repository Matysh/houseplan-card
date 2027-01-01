/** One outstanding link pass per viewport. Only the exact prepared frame
 * can enter the normal paint path; floor/camera/asset changes replace it. */
export class Plan3dFirstFrameShaders<Frame extends { complete?: boolean }> {
  private pending?: { frame: Frame };
  private prepared?: Frame;
  private useNativePaint = false;
  private incompleteSubmitted = false;

  /** True while startup owns the paint barrier. Without parallel linking, the
   * caller keeps its native render and error path. */
  wait(frame: Frame, compile: () => Promise<unknown> | undefined, wake: () => void): boolean {
    if (this.useNativePaint) return false;
    // Nobody sees an incomplete frame. The complete one submits its own links
    // at once instead of queueing behind it; shared programs link only once.
    const superseded = this.pending?.frame.complete === false && frame.complete !== false;
    if (this.pending && !superseded || frame.complete === false && this.incompleteSubmitted) return true;
    if (this.prepared === frame) return false;
    const links = compile();
    if (!links) {
      this.pending = undefined;
      this.useNativePaint = true;
      return false;
    }

    this.incompleteSubmitted ||= frame.complete === false;
    const ticket = this.pending = { frame };
    void links.then(
      () => {
        if (this.pending !== ticket) return;
        this.pending = undefined;
        this.prepared = frame;
        wake();
      },
      () => {
        if (this.pending !== ticket) return;
        this.pending = undefined;
        // The real draw still owns shader failure diagnostics and fallback.
        this.useNativePaint = true;
        wake();
      },
    );
    return true;
  }

  reset(): void {
    this.pending = this.prepared = undefined;
    this.incompleteSubmitted = this.useNativePaint = false;
  }
}
