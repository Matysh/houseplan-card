export type Plan3dFailurePhase = 'context' | 'resource' | 'shader-compile' | 'shader-link'
  | 'first-frame' | 'webgl-lost' | 'canvas-lost' | 'interrupted-start';

export interface Plan3dShaderDiagnostic {
  readonly linked: boolean;
  readonly linkLog: string;
  readonly vertex: Readonly<{ compiled: boolean; log: string }>;
  readonly fragment: Readonly<{ compiled: boolean; log: string }>;
}

/** Snapshot only driver statuses and bounded logs. Shader sources, scene and
 * uniform values are not part of the diagnostic. */
export function readPlan3dShaderDiagnostic(gl: WebGLRenderingContext | WebGL2RenderingContext, program: WebGLProgram,
  vertex: WebGLShader, fragment: WebGLShader): Plan3dShaderDiagnostic {
  const log = (value: string | null) => (value ?? '').slice(0, 2048)
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').trim();
  const shader = (handle: WebGLShader) => Object.freeze({
    compiled: Boolean(gl.getShaderParameter(handle, gl.COMPILE_STATUS)),
    log: log(gl.getShaderInfoLog(handle)),
  });
  return Object.freeze({ linked: Boolean(gl.getProgramParameter(program, gl.LINK_STATUS)),
    linkLog: log(gl.getProgramInfoLog(program)), vertex: shader(vertex), fragment: shader(fragment) });
}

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
