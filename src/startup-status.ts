/** A template switch or a masked gap shorter than this is still the same wait. */
const SAME_WAIT_MS = 250;

type StatusAnimation = Pick<Animation, 'startTime' | 'finish'> & { readonly animationName?: string };

/** The "Updating plan" pill belongs to several render branches, so one wait can
 * replace its element (#2136). Every replacement continues the same motion. */
export class StartupStatusMotion {
  private shown?: Element;
  private left = -Infinity;

  constructor(private readonly now: () => number = () => performance.now()) {}

  /** The pill is on screen, including the moment its branch is being replaced. */
  get visible(): boolean { return !!this.shown; }

  /** A stable Lit ref: undefined on removal, then the next element. */
  readonly track = (element?: Element): void => {
    if (!element) {
      if (this.shown) this.left = this.now();
      this.shown = undefined;
      return;
    }
    if (element === this.shown) return;
    const continues = !!this.shown || this.now() - this.left < SAME_WAIT_MS;
    this.shown = element;
    // Lit fills a template before inserting it; animations exist only afterwards.
    queueMicrotask(() => { if (this.shown === element) this.join(element, continues); });
  };

  private join(element: Element, continues: boolean): void {
    for (const animation of element.getAnimations?.({ subtree: true }) ?? []) {
      const motion = animation as unknown as StatusAnimation;
      // One origin on the document timeline gives every icon the same angle.
      if (motion.animationName === 'hp-ui-spin') motion.startTime = 0;
      else if (continues && motion.animationName === 'hp-ui-appear') motion.finish();
    }
  }
}
