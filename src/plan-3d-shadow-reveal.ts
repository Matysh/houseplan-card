import type { Camera } from 'three';

export const SHADOW_REVEAL_MS = 700;

const viewOf = (camera: Camera) => [...camera.matrixWorld.elements, ...camera.projectionMatrix.elements];

/** Crossfades the display canvas from the image without exact shadows to the
 * one with them. Works on finished pixels, so the GPU scene is not repainted
 * and its shaders need no blend. A moved camera or a resize ends it at once. */
export class Plan3dShadowReveal {
  private before?: HTMLCanvasElement;
  private after?: HTMLCanvasElement;
  private view: readonly number[] = [];
  private start = 0;
  private request = 0;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly context: CanvasRenderingContext2D) {}

  get active(): boolean { return !!this.before; }

  /** Call while the canvas still shows the old image. */
  begin(camera: Camera): void {
    this.cancel();
    this.before = this.copy();
    this.view = viewOf(camera);
    this.start = 0;
  }

  /** Call after every complete copy to the canvas. */
  painted(camera: Camera): void {
    if (!this.before) return;
    const view = viewOf(camera);
    if (this.canvas.width !== this.before.width || this.canvas.height !== this.before.height
        || view.some((value, i) => value !== this.view[i])) {
      this.cancel();
      return;
    }
    this.after = this.copy(this.after);
    if (this.after) this.compose();
  }

  /** The canvas keeps whatever it shows now. */
  cancel(): void {
    this.canvas.ownerDocument.defaultView?.cancelAnimationFrame(this.request);
    this.request = 0;
    for (const canvas of [this.before, this.after]) if (canvas) canvas.width = canvas.height = 0;
    this.before = this.after = undefined;
  }

  private copy(target = this.canvas.ownerDocument.createElement('canvas')): HTMLCanvasElement | undefined {
    const context = target.getContext('2d');
    if (!context) return undefined;
    if (target.width !== this.canvas.width) target.width = this.canvas.width;
    if (target.height !== this.canvas.height) target.height = this.canvas.height;
    context.globalCompositeOperation = 'copy';
    context.drawImage(this.canvas, 0, 0);
    return target;
  }

  private compose(): void {
    const window = this.canvas.ownerDocument.defaultView;
    if (!window || !this.before || !this.after) return;
    const now = window.performance.now();
    this.start ||= now;
    const t = Math.min(1, (now - this.start) / SHADOW_REVEAL_MS);
    const { context } = this;
    context.save();
    // A weighted sum, not one image over the other: a translucent pixel, such
    // as the soft shadow around the home, would start with both layers.
    const share = t * t * (3 - 2 * t);
    context.globalCompositeOperation = 'copy';
    context.globalAlpha = share;
    context.drawImage(this.after, 0, 0);
    context.globalCompositeOperation = 'lighter';
    context.globalAlpha = 1 - share;
    if (t < 1) context.drawImage(this.before, 0, 0);
    context.restore();
    if (t >= 1) { this.cancel(); return; }
    this.request ||= window.requestAnimationFrame(() => {
      this.request = 0;
      this.compose();
    });
  }
}
