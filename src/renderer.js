// Renderer WebGL2: un solo shader con illuminazione da normal map.
// Ogni vertice porta i due assi locali (direzione mondo di +u e di +v):
// così la normal map, che è nello spazio dell'immagine, viene ruotata
// seguendo la curva → la luce resta coerente mentre l'albero si piega e cade.

const VS = `#version 300 es
in vec2 aPos;
in vec2 aUV;
in vec4 aColor;
in vec2 aAxisU;
in vec2 aAxisV;
uniform vec2 uRes;
out vec2 vUV;
out vec4 vColor;
out vec2 vAxisU;
out vec2 vAxisV;
void main() {
  vec2 c = aPos / uRes * 2.0 - 1.0;
  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
  vUV = aUV;
  vColor = aColor;
  vAxisU = aAxisU;
  vAxisV = aAxisV;
}`;

const FS = `#version 300 es
precision highp float;
in vec2 vUV;
in vec4 vColor;
in vec2 vAxisU;
in vec2 vAxisV;
uniform sampler2D uTex;
uniform sampler2D uNormal;
uniform vec3 uLight;
uniform float uLit;      // 0 = immagine così com'è (foto), 1 = illuminazione da normal map
uniform vec2 uSpec;      // (esponente, intensità) del riflesso
out vec4 outColor;
void main() {
  vec4 base = texture(uTex, vUV);           // premoltiplicato
  if (base.a < 0.002) discard;
  if (uLit < 0.5) { outColor = base * vColor; return; }
  vec3 nm = texture(uNormal, vUV).xyz * 2.0 - 1.0;
  vec3 N = normalize(vec3(nm.x * vAxisU + nm.y * vAxisV, max(nm.z, 0.05)));
  vec3 L = normalize(uLight);

  float d = dot(N, L);
  float wrap = clamp((d + 0.45) / 1.45, 0.0, 1.0);       // diffusa morbida, tipo plastilina
  float fres = pow(1.0 - clamp(N.z, 0.0, 1.0), 2.5);     // bordo luminoso
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(dot(N, H), 0.0), uSpec.x) * uSpec.y;
  float bounce = max(N.y, 0.0) * 0.16;                   // luce di rimbalzo dal basso

  vec3 rgb = base.rgb * (0.42 + 0.72 * wrap + bounce)
           + base.a * (spec + fres * 0.10) * vec3(1.0, 0.97, 1.0);
  rgb = min(rgb, vec3(base.a));
  outColor = vec4(rgb, base.a) * vColor;
}`;

export const FLOATS_PER_VERTEX = 12;

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true });
    if (!gl) throw new Error('WebGL2 non supportato da questo browser');
    this.gl = gl;
    this.canvas = canvas;

    const prog = gl.createProgram();
    gl.attachShader(prog, this._shader(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, this._shader(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    this.uRes = gl.getUniformLocation(prog, 'uRes');
    this.uLight = gl.getUniformLocation(prog, 'uLight');
    this.uLit = gl.getUniformLocation(prog, 'uLit');
    this.uSpec = gl.getUniformLocation(prog, 'uSpec');
    gl.uniform1i(gl.getUniformLocation(prog, 'uTex'), 0);
    gl.uniform1i(gl.getUniformLocation(prog, 'uNormal'), 1);
    this.setLight(-0.45, -0.7, 0.75);

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    const stride = FLOATS_PER_VERTEX * 4;
    const attr = (name, size, offset) => {
      const loc = gl.getAttribLocation(prog, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset);
    };
    attr('aPos', 2, 0);
    attr('aUV', 2, 8);
    attr('aColor', 4, 16);
    attr('aAxisU', 2, 32);
    attr('aAxisV', 2, 40);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  }

  _shader(type, src) {
    const gl = this.gl;
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  // direzione della luce in coordinate schermo (x destra, y giù, z verso chi guarda)
  setLight(x, y, z) { this.gl.uniform3f(this.uLight, x, y, z); }

  resize(cssW, cssH, dpr) {
    const c = this.canvas;
    c.width = Math.round(cssW * dpr);
    c.height = Math.round(cssH * dpr);
    c.style.width = cssW + 'px';
    c.style.height = cssH + 'px';
    this.gl.viewport(0, 0, c.width, c.height);
    this.gl.uniform2f(this.uRes, cssW, cssH);
  }

  // premultiply = true per i colori, false per le normal map
  texture(source, premultiply = true) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    return tex;
  }

  clear() {
    const gl = this.gl;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  // opts: { lit: bool, spec: [esponente, intensità] }
  draw(tex, normalTex, batch, opts = {}) {
    if (batch.count === 0) return;
    const gl = this.gl;
    gl.uniform1f(this.uLit, opts.lit === false ? 0 : 1);
    const sp = opts.spec || [28, 0.22];
    gl.uniform2f(this.uSpec, sp[0], sp[1]);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, normalTex);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, batch.data.subarray(0, batch.count * FLOATS_PER_VERTEX), gl.STREAM_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, batch.count);
  }
}

// Accumula triangoli prima di una draw call.
export class Batch {
  constructor(capacity = 8192) {
    this.data = new Float32Array(capacity * FLOATS_PER_VERTEX);
    this.count = 0;
  }
  reset() { this.count = 0; }
  _ensure(n) {
    const need = (this.count + n) * FLOATS_PER_VERTEX;
    if (need <= this.data.length) return;
    const d = new Float32Array(Math.max(need, this.data.length * 2));
    d.set(this.data);
    this.data = d;
  }
  // assi: direzione mondo di +u (ux,uy) e di +v (vx,vy)
  vert(x, y, u, v, r, g, b, a, ux = 1, uy = 0, vx = 0, vy = 1) {
    this._ensure(1);
    const d = this.data, i = this.count * FLOATS_PER_VERTEX;
    d[i] = x; d[i + 1] = y; d[i + 2] = u; d[i + 3] = v;
    d[i + 4] = r * a; d[i + 5] = g * a; d[i + 6] = b * a; d[i + 7] = a;
    d[i + 8] = ux; d[i + 9] = uy; d[i + 10] = vx; d[i + 11] = vy;
    this.count++;
  }
  // quad da 4 angoli (tl, tr, bl, br) con rettangolo uv
  quad(x0, y0, x1, y1, x2, y2, x3, y3, uv, r, g, b, a, ax = [1, 0, 0, 1]) {
    const [u0, v0, u1, v1] = uv;
    const [ux, uy, vx, vy] = ax;
    this.vert(x0, y0, u0, v0, r, g, b, a, ux, uy, vx, vy);
    this.vert(x1, y1, u1, v0, r, g, b, a, ux, uy, vx, vy);
    this.vert(x2, y2, u0, v1, r, g, b, a, ux, uy, vx, vy);
    this.vert(x1, y1, u1, v0, r, g, b, a, ux, uy, vx, vy);
    this.vert(x3, y3, u1, v1, r, g, b, a, ux, uy, vx, vy);
    this.vert(x2, y2, u0, v1, r, g, b, a, ux, uy, vx, vy);
  }
  // punto morbido centrato; add = true → additivo (alone luminoso)
  glow(x, y, rad, uv, r, g, b, a, add = false) {
    const start = this.count;
    this.quad(x - rad, y - rad, x + rad, y - rad, x - rad, y + rad, x + rad, y + rad, uv, r, g, b, a);
    if (add) for (let i = start; i < this.count; i++) this.data[i * FLOATS_PER_VERTEX + 7] = 0;
  }
  // segmento spesso: u lungo il segmento, v attraverso (per il tubo dei fili)
  line(ax, ay, bx, by, w, uv, r, g, b, a) {
    const dx = bx - ax, dy = by - ay;
    const d = Math.hypot(dx, dy) || 1;
    const tx = dx / d, ty = dy / d;
    const px = -ty * w * 0.5, py = tx * w * 0.5;
    this.quad(ax + px, ay + py, bx + px, by + py, ax - px, ay - py, bx - px, by - py, uv, r, g, b, a, [tx, ty, ty, -tx]);
  }
}
