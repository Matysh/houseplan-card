export type Plan3dFailurePhase = 'context' | 'resource' | 'shader-compile' | 'shader-link'
  | 'first-frame' | 'webgl-lost' | 'canvas-lost' | 'interrupted-start';

export class Plan3dRenderError extends Error {
  constructor(readonly phase: Plan3dFailurePhase) { super(phase); }
}

export function plan3dFailurePhase(error: unknown, fallback: Plan3dFailurePhase): Plan3dFailurePhase {
  return error instanceof Plan3dRenderError ? error.phase : fallback;
}

/** Query GL only around allocation and first-frame boundaries. Context loss
 * belongs to the existing restore budget, including when first seen here. */
export function assertPlan3dResources(gl: WebGLRenderingContext | WebGL2RenderingContext): void {
  if (gl.isContextLost()) return;
  const error = gl.getError();
  if (error === gl.OUT_OF_MEMORY || error === gl.INVALID_FRAMEBUFFER_OPERATION)
    throw new Plan3dRenderError('resource');
}

export function assertPlan3dFramebuffer(gl: WebGLRenderingContext | WebGL2RenderingContext): void {
  assertPlan3dResources(gl);
  if (!gl.isContextLost() && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
    throw new Plan3dRenderError('resource');
}
