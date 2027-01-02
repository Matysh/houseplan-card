let gpu = '';

/** Ask a created context once which GPU the browser gave it (#2171). The page
 * cannot choose the GPU, and a generic answer is kept as the browser words it. */
export function rememberPlan3dGpu(gl: WebGL2RenderingContext): void {
  try {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name: unknown = (info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER);
    if (typeof name === 'string' && name.trim()) gpu = name.trim();
  } catch { /* The name is informative. 3D works without it. */ }
}

/** Empty until 3D has started on this page. */
export function plan3dGpu(): string { return gpu; }
