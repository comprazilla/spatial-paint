/**
 * Singleton WebGL / software-rasterizer detection.
 * Avoids spinning up throwaway WebGL2 contexts on every stage mount.
 */

let cachedIsSoftwareGl: boolean | null = null;

function checkRendererString(gl: WebGLRenderingContext | WebGL2RenderingContext | null): boolean {
  if (!gl) return true;
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const r = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      if (/SwiftShader|llvmpipe|Software|Microsoft Basic/i.test(r)) return true;
    }
    const vendorRenderer = `${gl.getParameter(gl.VENDOR) || ''} ${gl.getParameter(gl.RENDERER) || ''}`;
    if (/SwiftShader|llvmpipe|Software|Microsoft Basic/i.test(vendorRenderer)) return true;
    return false;
  } catch {
    return false;
  }
}

export function detectSoftwareWebGL(
  existingGl?: WebGLRenderingContext | WebGL2RenderingContext | null
): boolean {
  if (cachedIsSoftwareGl !== null) return cachedIsSoftwareGl;
  if (existingGl) {
    cachedIsSoftwareGl = checkRendererString(existingGl);
    return cachedIsSoftwareGl;
  }
  if (typeof document === 'undefined') {
    cachedIsSoftwareGl = false;
    return false;
  }
  try {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    cachedIsSoftwareGl = checkRendererString(gl);
    if (gl) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    return cachedIsSoftwareGl;
  } catch {
    cachedIsSoftwareGl = false;
    return false;
  }
}
