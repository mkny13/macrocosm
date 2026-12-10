import {
  type Atlas,
  getAtlasImageSize,
  type Sprite,
  type SpriteRenderer,
  sortSprites,
  validateAtlas,
} from './sprites.ts';

const VERT_SRC = `
attribute vec2 a_pos;
attribute vec2 a_uv;
attribute float a_alpha;
uniform vec2 u_resolution;
varying vec2 v_uv;
varying float v_alpha;
void main() {
  vec2 zeroToOne = a_pos / u_resolution;
  vec2 clip = zeroToOne * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  v_uv = a_uv;
  v_alpha = a_alpha;
}
`;

const FRAG_SRC = `
precision mediump float;
uniform sampler2D u_tex;
varying vec2 v_uv;
varying float v_alpha;
void main() {
  vec4 texel = texture2D(u_tex, v_uv);
  gl_FragColor = texel * v_alpha;
}
`;

const FLOATS_PER_VERTEX = 5; // x, y, u, v, alpha
const VERTICES_PER_QUAD = 6;
const FLOATS_PER_QUAD = FLOATS_PER_VERTEX * VERTICES_PER_QUAD;

type GLContext = WebGL2RenderingContext | WebGLRenderingContext;

function compileShader(gl: GLContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createProgram(gl: GLContext): WebGLProgram | null {
  const vert = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  if (!vert) return null;
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!frag) {
    gl.deleteShader(vert);
    return null;
  }
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vert);
    gl.deleteShader(frag);
    return null;
  }
  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  gl.deleteShader(vert);
  gl.deleteShader(frag);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

function writeQuad(
  buf: Float32Array,
  offset: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  alpha: number,
): void {
  // Triangle 1: TL, TR, BL
  buf[offset] = x0;
  buf[offset + 1] = y0;
  buf[offset + 2] = u0;
  buf[offset + 3] = v0;
  buf[offset + 4] = alpha;

  buf[offset + 5] = x1;
  buf[offset + 6] = y0;
  buf[offset + 7] = u1;
  buf[offset + 8] = v0;
  buf[offset + 9] = alpha;

  buf[offset + 10] = x0;
  buf[offset + 11] = y1;
  buf[offset + 12] = u0;
  buf[offset + 13] = v1;
  buf[offset + 14] = alpha;

  // Triangle 2: BL, TR, BR
  buf[offset + 15] = x0;
  buf[offset + 16] = y1;
  buf[offset + 17] = u0;
  buf[offset + 18] = v1;
  buf[offset + 19] = alpha;

  buf[offset + 20] = x1;
  buf[offset + 21] = y0;
  buf[offset + 22] = u1;
  buf[offset + 23] = v0;
  buf[offset + 24] = alpha;

  buf[offset + 25] = x1;
  buf[offset + 26] = y1;
  buf[offset + 27] = u1;
  buf[offset + 28] = v1;
  buf[offset + 29] = alpha;
}

function configureTexture(gl: GLContext, tex: WebGLTexture, filter: number): void {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
}

export function createWebGLRenderer(
  canvas: HTMLCanvasElement,
  onContextLost: () => void,
): SpriteRenderer | null {
  const attrs: WebGLContextAttributes = {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
  };
  let gl: GLContext | null = null;
  try {
    gl = (canvas.getContext('webgl2', attrs) ??
      canvas.getContext('webgl', attrs)) as GLContext | null;
  } catch {
    return null;
  }
  if (!gl) return null;

  const program = createProgram(gl);
  if (!program) return null;

  const aPos = gl.getAttribLocation(program, 'a_pos');
  const aUv = gl.getAttribLocation(program, 'a_uv');
  const aAlpha = gl.getAttribLocation(program, 'a_alpha');
  const uResolution = gl.getUniformLocation(program, 'u_resolution');
  const uTex = gl.getUniformLocation(program, 'u_tex');
  const vbo = gl.createBuffer();
  const staticFbo = gl.createFramebuffer();
  const staticTex = gl.createTexture();

  if (
    aPos < 0 ||
    aUv < 0 ||
    aAlpha < 0 ||
    !uResolution ||
    !uTex ||
    !vbo ||
    !staticFbo ||
    !staticTex
  ) {
    gl.deleteProgram(program);
    if (vbo) gl.deleteBuffer(vbo);
    if (staticFbo) gl.deleteFramebuffer(staticFbo);
    if (staticTex) gl.deleteTexture(staticTex);
    return null;
  }

  let atlas: Atlas | null = null;
  let atlasWidth = 1;
  let atlasHeight = 1;
  let atlasTex: WebGLTexture | null = null;
  let staticSprites: Sprite[] = [];
  let hasStaticContent = false;
  let fboWidth = 0;
  let fboHeight = 0;
  let disposed = false;

  let quadCapacity = 256;
  let vertexData = new Float32Array(quadCapacity * FLOATS_PER_QUAD);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, vertexData.byteLength, gl.DYNAMIC_DRAW);

  const bindProgram = gl.useProgram.bind(gl, program);
  const stride = FLOATS_PER_VERTEX * 4;
  bindProgram();
  gl.uniform1i(uTex, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  function bindVertexAttributes(): void {
    if (!gl) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(aUv);
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, stride, 8);
    gl.enableVertexAttribArray(aAlpha);
    gl.vertexAttribPointer(aAlpha, 1, gl.FLOAT, false, stride, 16);
  }

  function ensureQuadCapacity(count: number): void {
    if (!gl || count <= quadCapacity) return;
    while (quadCapacity < count) quadCapacity *= 2;
    const grown = new Float32Array(quadCapacity * FLOATS_PER_QUAD);
    grown.set(vertexData); // keep quads already written this frame
    vertexData = grown;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, vertexData.byteLength, gl.DYNAMIC_DRAW);
  }

  /** Writes quads for `sprites` into `vertexData` starting at quad `firstQuad`; returns the count. */
  function writeSpriteQuads(sprites: readonly Sprite[], firstQuad: number): number {
    if (!atlas) return 0;
    ensureQuadCapacity(firstQuad + sprites.length);
    let quadCount = 0;
    for (const sprite of sprites) {
      const alpha = sprite.alpha ?? 1;
      if (alpha <= 0) continue;
      const frame = atlas.frames[sprite.frame];
      if (!frame) continue;

      const x0 = sprite.x - frame.ax;
      const y0 = sprite.y - frame.ay;
      const u0 = frame.x / atlasWidth;
      const v0 = frame.y / atlasHeight;
      const u1 = (frame.x + frame.w) / atlasWidth;
      const v1 = (frame.y + frame.h) / atlasHeight;
      const offset = (firstQuad + quadCount) * FLOATS_PER_QUAD;
      writeQuad(vertexData, offset, x0, y0, x0 + frame.w, y0 + frame.h, u0, v0, u1, v1, alpha);
      quadCount++;
    }
    return quadCount;
  }

  /** One upload, then one draw per texture: the buffer is never rewritten mid-frame, which
   * would make the driver wait for the GPU (or copy the buffer) before the second draw. */
  function uploadQuads(totalQuads: number): void {
    if (!gl) return;
    bindVertexAttributes();
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, vertexData.subarray(0, totalQuads * FLOATS_PER_QUAD));
  }

  function drawQuads(tex: WebGLTexture, firstQuad: number, quadCount: number): void {
    if (!gl || quadCount === 0) return;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.drawArrays(gl.TRIANGLES, firstQuad * VERTICES_PER_QUAD, quadCount * VERTICES_PER_QUAD);
  }

  function uploadAndDrawSprites(sprites: readonly Sprite[]): void {
    if (!gl || !atlasTex || sprites.length === 0) return;
    const quadCount = writeSpriteQuads(sprites, 0);
    if (quadCount === 0) return;
    uploadQuads(quadCount);
    drawQuads(atlasTex, 0, quadCount);
  }

  function ensureStaticFboSize(width: number, height: number): void {
    if (!gl || width <= 0 || height <= 0) return;
    if (fboWidth === width && fboHeight === height) return;
    fboWidth = width;
    fboHeight = height;
    configureTexture(gl, staticTex!, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, staticFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, staticTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function rebuildStaticCache(): void {
    if (!gl || disposed) return;
    const w = canvas.width;
    const h = canvas.height;
    if (w <= 0 || h <= 0) {
      hasStaticContent = false;
      return;
    }

    ensureStaticFboSize(w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, staticFbo);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (atlas && atlasTex && staticSprites.length > 0) {
      bindProgram();
      gl.uniform2f(uResolution, w, h);
      uploadAndDrawSprites(staticSprites);
      hasStaticContent = true;
    } else {
      hasStaticContent = false;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function handleContextLost(event: Event): void {
    event.preventDefault();
    if (disposed) return;
    disposeInternal();
    onContextLost();
  }

  function disposeInternal(): void {
    if (disposed) return;
    disposed = true;
    canvas.removeEventListener('webglcontextlost', handleContextLost);
    if (gl && !gl.isContextLost()) {
      if (atlasTex) gl.deleteTexture(atlasTex);
      gl.deleteTexture(staticTex);
      gl.deleteFramebuffer(staticFbo);
      gl.deleteBuffer(vbo);
      gl.deleteProgram(program);
    }
    atlas = null;
    atlasTex = null;
    staticSprites = [];
  }

  canvas.addEventListener('webglcontextlost', handleContextLost);

  return {
    kind: 'webgl',

    setAtlas(nextAtlas: Atlas): void {
      if (disposed || !gl) return;
      validateAtlas(nextAtlas);
      atlas = nextAtlas;
      const size = getAtlasImageSize(nextAtlas.image);
      atlasWidth = size.width;
      atlasHeight = size.height;

      if (!atlasTex) {
        atlasTex = gl.createTexture();
      }
      if (atlasTex) {
        configureTexture(gl, atlasTex, gl.LINEAR);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, nextAtlas.image);
      }
      rebuildStaticCache();
    },

    setStatic(sprites: readonly Sprite[]): void {
      if (disposed) return;
      staticSprites = sortSprites(sprites);
      rebuildStaticCache();
    },

    drawFrame(movingSprites: readonly Sprite[]): void {
      if (disposed || !gl) return;
      const w = canvas.width;
      const h = canvas.height;
      if (w <= 0 || h <= 0) return;

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      bindProgram();
      gl.uniform2f(uResolution, w, h);

      const staticQuads = hasStaticContent ? 1 : 0;
      if (staticQuads) writeQuad(vertexData, 0, 0, 0, w, h, 0, 1, 1, 0, 1);
      const movingQuads =
        atlas && atlasTex && movingSprites.length > 0
          ? writeSpriteQuads(sortSprites(movingSprites), staticQuads)
          : 0;
      if (staticQuads + movingQuads === 0) return;
      uploadQuads(staticQuads + movingQuads);
      if (staticQuads) drawQuads(staticTex!, 0, 1);
      if (atlasTex) drawQuads(atlasTex, staticQuads, movingQuads);
    },

    resize(width: number, height: number): void {
      if (disposed) return;
      canvas.width = width;
      canvas.height = height;
      rebuildStaticCache();
    },

    dispose(): void {
      disposeInternal();
    },
  };
}
