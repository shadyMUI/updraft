// The renderer: plain WebGL2, no library, no image files. The world is one interleaved vertex buffer
// rebuilt whenever a block changes, and only the faces with air in front of them are written into it.
// Each face carries its flat shade in its vertex colour, darkened per corner by the blocks around that
// corner (ambient occlusion), so creases, pits and caverns read as volumes while the faces stay flat.
//
// The grain on top of that is a texture array built at boot from arithmetic alone — sixteen by sixteen
// tiles of brick courses, gravel, hatch lines and ember veins, all in the same white, black and red.
// Each block type names its layer; everything else samples the flat white layer, so one program draws
// the textured world and the untextured moving parts alike. The black edge of the diorama is a second buffer of lines, drawn only where a face's
// border is not shared with another visible face, so a flat white plain stays plain and every crease
// and silhouette gets its one-pixel black line.
//
// Far colours fade into the background (a depth cue that gives the two islands their scale), ember and
// lit TNT add a soft red glow, and shards, coins, tracers, particles and the targeted block's wireframe
// are rebuilt every frame.

import { BLOCKS, AIR, EMBER, SHADE, VIEW, TEX, SHOT } from './config.js';

const TRIANGLES = [
  [0, 1, 2],
  [0, 2, 3],
];

/** The six faces of a unit cube: normal, flat shade, four corners counter-clockwise from outside, and
 * for each of the four edges the in-plane neighbour that would share it. */
const FACES = [
  { n: [1, 0, 0], shade: SHADE.side, v: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], en: [[0, 0, -1], [0, 1, 0], [0, 0, 1], [0, -1, 0]] },
  { n: [-1, 0, 0], shade: SHADE.side, v: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], en: [[0, 0, 1], [0, 1, 0], [0, 0, -1], [0, -1, 0]] },
  { n: [0, 1, 0], shade: SHADE.top, v: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], en: [[-1, 0, 0], [0, 0, 1], [1, 0, 0], [0, 0, -1]] },
  { n: [0, -1, 0], shade: SHADE.bottom, v: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], en: [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]] },
  { n: [0, 0, 1], shade: SHADE.side, v: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], en: [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0]] },
  { n: [0, 0, -1], shade: SHADE.side, v: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], en: [[-1, 0, 0], [0, 1, 0], [1, 0, 0], [0, -1, 0]] },
];

/** Each face's four corners, in the order of FACES[].v, as texture coordinates. */
const FACE_UV = [
  [0, 0],
  [0, 1],
  [1, 1],
  [1, 0],
];

const WHITE = [0.9569, 0.9569, 0.9412];
const BLACK = [0.0314, 0.0314, 0.0392];
const RED = [1.0, 0.1647, 0.1216];
const FOG = [0.0196, 0.0196, 0.0275];

/** How a coin of each kind looks: body, rim, and how big it is. */
const COIN_STYLE = {
  heal: { body: RED, rim: WHITE, scale: 1 },
  ammo: { body: WHITE, rim: BLACK, scale: 1 },
  tnt: { body: BLACK, rim: RED, scale: 1.05 },
  shield: { body: WHITE, rim: RED, scale: 1.2 },
};

const BG_VS = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const BG_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec3 uSky;
out vec4 outColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float d = length(p * vec2(0.82, 1.0));
  vec3 center = vec3(0.0627, 0.0627, 0.0784);
  vec3 edge = vec3(0.0196, 0.0196, 0.0275);
  vec3 c = mix(center, edge, smoothstep(0.0, 0.9, d));
  float vig = 1.0 - 0.6 * smoothstep(0.35, 1.15, d);
  c *= vig;

  // A sky of stars, sliding a little with the camera: one star per cell, most cells empty.
  vec2 sky = vUv * vec2(1.7778, 1.0) + vec2(uSky.x * 0.09, uSky.y * 0.09);
  vec2 cell = floor(sky * 88.0);
  vec2 local = fract(sky * 88.0);
  float h = hash(cell);
  float present = step(0.968, h);
  float radius = 0.05 + 0.13 * hash(cell + 7.0);
  float point = 1.0 - smoothstep(0.0, radius, length(local - 0.5));
  float twinkle = 0.55 + 0.45 * sin(uSky.z * 2.2 + h * 30.0);
  c += vec3(0.86, 0.86, 0.82) * point * present * twinkle;
  c += vec3(1.0, 0.1647, 0.1216) * point * step(0.993, h) * 1.2;

  // A low red haze, the only warmth in the void.
  c += vec3(0.22, 0.04, 0.03) * (1.0 - smoothstep(0.0, 0.4, vUv.y));
  outColor = vec4(c, 1.0);
}`;

/** The post pass: bloom, chromatic aberration, vignette, grain and the red edge of a wound. */
const POST_VS = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const POST_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform vec2 uRes;
uniform float uTime;
uniform float uDamage;
out vec4 outColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec2 c = vUv - 0.5;
  float r2 = dot(c, c);
  float ca = (0.0009 + uDamage * 0.006) * r2 * 2.0;
  vec3 col;
  col.r = texture(uScene, vUv + c * ca).r;
  col.g = texture(uScene, vUv).g;
  col.b = texture(uScene, vUv - c * ca).b;

  // Bloom: eight taps around the pixel, only what is already bright.
  vec3 bloom = vec3(0.0);
  for (int i = 0; i < 8; i += 1) {
    float a = float(i) * 0.785398;
    vec2 o = vec2(cos(a), sin(a)) * (2.6 / uRes.y);
    vec3 s = texture(uScene, vUv + o).rgb;
    bloom += max(s - 0.74, vec3(0.0));
  }
  col += bloom * 0.34;

  float vig = 1.0 - smoothstep(0.22, 0.95, length(c * vec2(1.0, 0.82)));
  col *= mix(0.7, 1.0, vig);
  col += (hash(vUv * uRes + uTime * 60.0) - 0.5) * 0.016;
  col = mix(col, vec3(1.0, 0.1647, 0.1216), uDamage * 0.4 * smoothstep(0.18, 0.85, length(c)));
  outColor = vec4(col, 1.0);
}`;

const COLOR_VS = `#version 300 es
in vec3 aPos;
in vec3 aColor;
in vec2 aUv;
in float aLayer;
uniform mat4 uMVP;
uniform float uPointSize;
out vec3 vColor;
out vec2 vUv;
out float vLayer;
out float vDepth;
void main() {
  gl_Position = uMVP * vec4(aPos, 1.0);
  gl_PointSize = uPointSize;
  vColor = aColor;
  vUv = aUv;
  vLayer = aLayer;
  vDepth = gl_Position.w;
}`;

const COLOR_FS = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec3 vColor;
in vec2 vUv;
in float vLayer;
in float vDepth;
uniform sampler2DArray uAtlas;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uFogAmount;
uniform float uAlpha;
out vec4 outColor;
void main() {
  float d = clamp((vDepth - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
  vec3 grain = texture(uAtlas, vec3(vUv, vLayer)).rgb;
  vec3 c = mix(vColor * grain, uFogColor, d * uFogAmount);
  outColor = vec4(c, uAlpha);
}`;

/**
 * The atlas, drawn by arithmetic: eight sixteen-pixel layers, each a value to multiply a block's colour
 * by. Nothing here is an image file, and every pattern stays inside the game's three colours.
 */
function buildAtlas(gl) {
  const SIZE = 16;
  const LAYERS = 8;
  const data = new Uint8Array(SIZE * SIZE * 4 * LAYERS);
  const hash = (x, y, s) => {
    const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };

  for (let layer = 0; layer < LAYERS; layer += 1) {
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        let v = 255;
        if (layer === TEX.turf) {
          const h = hash(x, y, 1);
          v = h < 0.08 ? 194 : h < 0.22 ? 222 : 246 + Math.round(hash(x, y, 9) * 8);
        } else if (layer === TEX.clay) {
          const row = Math.floor(y / 8);
          const joint = (x + row * 8) % 16;
          v = y % 8 === 0 || joint === 0 ? 196 : 244 + Math.round(hash(x, y, 3) * 10);
        } else if (layer === TEX.slate) {
          v = (x + y) % 8 < 2 ? 200 : 244 + Math.round(hash(x, y, 5) * 10);
        } else if (layer === TEX.grit) {
          v = 204 + Math.round(hash(Math.floor(x / 2), Math.floor(y / 2), 7) * 48);
        } else if (layer === TEX.ember) {
          v = (x * 3 + y * 5) % 11 === 0 ? 118 : 230 + Math.round(hash(x, y, 11) * 24);
        } else if (layer === TEX.rind) {
          v = hash(x, y, 13) < 0.5 ? 148 : 208;
        } else if (layer === 7) {
          v = (x + y) % 4 === 0 ? 208 : 255;
        }
        const i = ((layer * SIZE + y) * SIZE + x) * 4;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = 255;
      }
    }
  }

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
  gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, SIZE, SIZE, LAYERS, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
  return tex;
}

class FloatBuilder {
  constructor(capacity) {
    this.data = new Float32Array(capacity);
    this.n = 0;
  }

  reset() {
    this.n = 0;
  }

  need(k) {
    if (this.n + k <= this.data.length) return;
    let cap = this.data.length;
    while (cap < this.n + k) cap *= 2;
    const next = new Float32Array(cap);
    next.set(this.data.subarray(0, this.n));
    this.data = next;
  }

  /** Position, colour, texture coordinate and atlas layer. Untextured geometry samples the flat layer. */
  vert(x, y, z, r, g, b, u = 0.5, v = 0.5, layer = 0) {
    this.need(9);
    const a = this.data;
    const i = this.n;
    a[i] = x;
    a[i + 1] = y;
    a[i + 2] = z;
    a[i + 3] = r;
    a[i + 4] = g;
    a[i + 5] = b;
    a[i + 6] = u;
    a[i + 7] = v;
    a[i + 8] = layer;
    this.n = i + 9;
  }

  view() {
    return this.data.subarray(0, this.n);
  }
}

// ---------------------------------------------------------------- matrices, written out by hand

function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = (far + near) / (near - far);
  m[11] = -1;
  m[14] = (2 * far * near) / (near - far);
  return m;
}

function lookAt(eye, target, up) {
  let zx = eye[0] - target[0];
  let zy = eye[1] - target[1];
  let zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len;
  zy /= len;
  zz /= len;
  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len;
  xy /= len;
  xz /= len;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  const m = new Float32Array(16);
  m[0] = xx;
  m[1] = yx;
  m[2] = zx;
  m[4] = xy;
  m[5] = yy;
  m[6] = zy;
  m[8] = xz;
  m[9] = yz;
  m[10] = zz;
  m[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  m[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  m[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  m[15] = 1;
  return m;
}

function multiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c += 1) {
    for (let r = 0; r < 4; r += 1) {
      o[c * 4 + r] =
        a[r] * b[c * 4] +
        a[4 + r] * b[c * 4 + 1] +
        a[8 + r] * b[c * 4 + 2] +
        a[12 + r] * b[c * 4 + 3];
    }
  }
  return o;
}

// ---------------------------------------------------------------- the renderer

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, depth: true });
  if (!gl) {
    showUnsupported();
    return { failed: true, draw() {} };
  }

  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(`Updraft: shader: ${gl.getShaderInfoLog(shader)}`);
    }
    return shader;
  };
  const link = (vsSource, fsSource) => {
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vsSource));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fsSource));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Updraft: program: ${gl.getProgramInfoLog(program)}`);
    }
    return program;
  };

  const bgProgram = link(BG_VS, BG_FS);
  const colorProgram = link(COLOR_VS, COLOR_FS);
  const postProgram = link(POST_VS, POST_FS);
  const uSky = gl.getUniformLocation(bgProgram, 'uSky');
  const uScene = gl.getUniformLocation(postProgram, 'uScene');
  const uPostRes = gl.getUniformLocation(postProgram, 'uRes');
  const uPostTime = gl.getUniformLocation(postProgram, 'uTime');
  const uPostDamage = gl.getUniformLocation(postProgram, 'uDamage');

  // The scene is drawn into an offscreen colour target, and the post pass reads it back: without this
  // the bloom, the aberration and the vignette would each need their own geometry.
  const sceneTexture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, sceneTexture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, VIEW.width, VIEW.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const sceneDepth = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, sceneDepth);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, VIEW.width, VIEW.height);
  const sceneFbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneTexture, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, sceneDepth);
  const postReady = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;

  // The scene keeps its antialiasing: it is drawn into a multisampled buffer and blitted into the
  // texture the post pass reads. Without MSAA the world's black edges would comb.
  const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 1);
  const msaaFbo = gl.createFramebuffer();
  const msaaColor = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, msaaColor);
  gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, VIEW.width, VIEW.height);
  const msaaDepth = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, msaaDepth);
  gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, VIEW.width, VIEW.height);
  gl.bindFramebuffer(gl.FRAMEBUFFER, msaaFbo);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, msaaColor);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, msaaDepth);
  const msaaReady = samples > 1 && postReady && gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const bgPos = gl.getAttribLocation(bgProgram, 'aPos');
  const colorPos = gl.getAttribLocation(colorProgram, 'aPos');
  const colorAttrib = gl.getAttribLocation(colorProgram, 'aColor');
  const colorUv = gl.getAttribLocation(colorProgram, 'aUv');
  const colorLayer = gl.getAttribLocation(colorProgram, 'aLayer');
  const uAtlas = gl.getUniformLocation(colorProgram, 'uAtlas');
  const atlas = buildAtlas(gl);
  const uMVP = gl.getUniformLocation(colorProgram, 'uMVP');
  const uPointSize = gl.getUniformLocation(colorProgram, 'uPointSize');
  const uFogColor = gl.getUniformLocation(colorProgram, 'uFogColor');
  const uFogNear = gl.getUniformLocation(colorProgram, 'uFogNear');
  const uFogFar = gl.getUniformLocation(colorProgram, 'uFogFar');
  const uFogAmount = gl.getUniformLocation(colorProgram, 'uFogAmount');
  const uAlpha = gl.getUniformLocation(colorProgram, 'uAlpha');

  const bgBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, bgBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  const worldTriBuffer = gl.createBuffer();
  const worldLineBuffer = gl.createBuffer();
  const dynTriBuffer = gl.createBuffer();
  const dynLineBuffer = gl.createBuffer();
  const pointBuffer = gl.createBuffer();
  const burstBuffer = gl.createBuffer();
  const glowBuffer = gl.createBuffer();

  const worldTris = new FloatBuilder(1 << 19);
  const worldLines = new FloatBuilder(1 << 17);
  const dynTris = new FloatBuilder(1 << 15);
  const dynLines = new FloatBuilder(1 << 13);
  const points = new FloatBuilder(1 << 11);
  const bursts = new FloatBuilder(1 << 11);
  const glow = new FloatBuilder(1 << 10);

  let meshVersion = -1;
  let worldTriCount = 0;
  let worldLineCount = 0;
  const emberCells = [];

  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.disable(gl.CULL_FACE);

  function upload(buffer, builder) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, builder.view(), gl.DYNAMIC_DRAW);
  }

  function drawColor(buffer, count, mode, mvp, size, fogAmount, alpha) {
    if (count === 0) return;
    gl.useProgram(colorProgram);
    gl.uniformMatrix4fv(uMVP, false, mvp);
    gl.uniform1f(uPointSize, size);
    gl.uniform3f(uFogColor, FOG[0], FOG[1], FOG[2]);
    gl.uniform1f(uFogNear, 34);
    gl.uniform1f(uFogFar, 210);
    gl.uniform1f(uFogAmount, fogAmount ?? 0);
    gl.uniform1f(uAlpha, alpha ?? 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, atlas);
    gl.uniform1i(uAtlas, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(colorPos);
    gl.vertexAttribPointer(colorPos, 3, gl.FLOAT, false, 36, 0);
    gl.enableVertexAttribArray(colorAttrib);
    gl.vertexAttribPointer(colorAttrib, 3, gl.FLOAT, false, 36, 12);
    gl.enableVertexAttribArray(colorUv);
    gl.vertexAttribPointer(colorUv, 2, gl.FLOAT, false, 36, 24);
    gl.enableVertexAttribArray(colorLayer);
    gl.vertexAttribPointer(colorLayer, 1, gl.FLOAT, false, 36, 32);
    gl.drawArrays(mode, 0, count);
  }

  /** Rebuild the two world buffers: visible faces, and only the black edges those faces own. */
  function buildWorld(world) {
    worldTris.reset();
    worldLines.reset();
    emberCells.length = 0;
    const ao = [1, 1, 1, 1];
    for (let y = 0; y < world.sy; y += 1) {
      for (let z = 0; z < world.sz; z += 1) {
        for (let x = 0; x < world.sx; x += 1) {
          const id = world.get(x, y, z);
          if (id === AIR) continue;
          if (id === EMBER) emberCells.push([x + 0.5, y + 0.5, z + 0.5]);
          const def = BLOCKS[id];
          const ember = id === EMBER;
          const base = def.color;
          const layer = def.tex ?? TEX.flat;
          for (const face of FACES) {
            const n = face.n;
            if (world.get(x + n[0], y + n[1], z + n[2]) !== AIR) continue;
            const shade = ember ? 1 : face.shade;

            // Ambient occlusion: darken each corner by the blocks touching it in front of the face.
            for (let k = 0; k < 4; k += 1) {
              const e1 = face.en[(k + 3) % 4];
              const e2 = face.en[k];
              const s1 = world.solid(x + n[0] + e1[0], y + n[1] + e1[1], z + n[2] + e1[2]);
              const s2 = world.solid(x + n[0] + e2[0], y + n[1] + e2[1], z + n[2] + e2[2]);
              const corner = world.solid(x + n[0] + e1[0] + e2[0], y + n[1] + e1[1] + e2[1], z + n[2] + e1[2] + e2[2]);
              let occlusion = 0;
              if (s1) occlusion += 1;
              if (s2) occlusion += 1;
              if (s1 && s2) occlusion = 3;
              else if (corner) occlusion += 1;
              ao[k] = ember ? 1 : Math.max(0.55, 1 - occlusion * 0.15);
            }

            for (const tri of TRIANGLES) {
              for (const k of tri) {
                const p = face.v[k];
                const f = shade * ao[k];
                worldTris.vert(
                  x + p[0],
                  y + p[1],
                  z + p[2],
                  base[0] * f,
                  base[1] * f,
                  base[2] * f,
                  FACE_UV[k][0],
                  FACE_UV[k][1],
                  layer,
                );
              }
            }
            const ox = x + n[0] * 0.006;
            const oy = y + n[1] * 0.006;
            const oz = z + n[2] * 0.006;
            const side = n[1] === 0;
            for (let e = 0; e < 4; e += 1) {
              // A side wall keeps its horizontal creases and its rim, but not the vertical seam of every
              // step in the outline: those would comb the whole island into stripes.
              if (side && (e === 0 || e === 2)) continue;
              const en = face.en[e];
              if (world.get(x + en[0], y + en[1], z + en[2]) !== AIR) continue;
              const a = face.v[e];
              const c = face.v[(e + 1) % 4];
              worldLines.vert(ox + a[0], oy + a[1], oz + a[2], BLACK[0], BLACK[1], BLACK[2]);
              worldLines.vert(ox + c[0], oy + c[1], oz + c[2], BLACK[0], BLACK[1], BLACK[2]);
            }
          }
        }
      }
    }
    upload(worldTriBuffer, worldTris);
    upload(worldLineBuffer, worldLines);
    worldTriCount = worldTris.n / 9;
    worldLineCount = worldLines.n / 9;
  }

  function pushCube(tris, lines, cx, cy, cz, size, color, outline) {
    const h = size / 2;
    for (const face of FACES) {
      const shade = face.shade;
      const r = color[0] * shade;
      const g = color[1] * shade;
      const b = color[2] * shade;
      for (const tri of TRIANGLES) {
        for (const k of tri) {
          const p = face.v[k];
          tris.vert(cx - h + p[0] * size, cy - h + p[1] * size, cz - h + p[2] * size, r, g, b);
        }
      }
      if (outline === null) continue;
      const n = face.n;
      for (let e = 0; e < 4; e += 1) {
        const a = face.v[e];
        const c = face.v[(e + 1) % 4];
        lines.vert(
          cx - h + a[0] * size + n[0] * 0.004,
          cy - h + a[1] * size + n[1] * 0.004,
          cz - h + a[2] * size + n[2] * 0.004,
          outline[0],
          outline[1],
          outline[2],
        );
        lines.vert(
          cx - h + c[0] * size + n[0] * 0.004,
          cy - h + c[1] * size + n[1] * 0.004,
          cz - h + c[2] * size + n[2] * 0.004,
          outline[0],
          outline[1],
          outline[2],
        );
      }
    }
  }

  /**
   * A coin: an eight-sided disc standing on edge and turning about its vertical axis, so it shows its
   * face and then its thin rim as it spins. The rim carries the coin's colour, which is what makes it
   * readable at a distance.
   */
  function pushCoin(tris, lines, cx, cy, cz, radius, spin, body, rim) {
    const sides = 8;
    const half = radius * 0.2;
    const cs = Math.cos(spin);
    const sn = Math.sin(spin);
    const at = (angle, depth) => {
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      return [cx + x * cs + depth * sn, cy + y, cz - x * sn + depth * cs];
    };

    for (let k = 0; k < sides; k += 1) {
      const a0 = (k / sides) * Math.PI * 2;
      const a1 = ((k + 1) / sides) * Math.PI * 2;
      for (const [depth, shade] of [[half, 1], [-half, 0.7]]) {
        const center = [cx + depth * sn, cy, cz + depth * cs];
        const p0 = at(a0, depth);
        const p1 = at(a1, depth);
        tris.vert(center[0], center[1], center[2], body[0] * shade, body[1] * shade, body[2] * shade);
        tris.vert(p0[0], p0[1], p0[2], body[0] * shade, body[1] * shade, body[2] * shade);
        tris.vert(p1[0], p1[1], p1[2], body[0] * shade, body[1] * shade, body[2] * shade);
      }

      // The edge between the two faces, in the coin's own colour.
      const f0 = at(a0, half);
      const f1 = at(a1, half);
      const b0 = at(a0, -half);
      const b1 = at(a1, -half);
      for (const p of [f0, f1, b0, f0, b1, b0]) {
        tris.vert(p[0], p[1], p[2], rim[0] * 0.9, rim[1] * 0.9, rim[2] * 0.9);
      }
      lines.vert(f0[0], f0[1], f0[2], rim[0], rim[1], rim[2]);
      lines.vert(f1[0], f1[1], f1[2], rim[0], rim[1], rim[2]);
      lines.vert(f0[0], f0[1], f0[2], rim[0], rim[1], rim[2]);
      lines.vert(b0[0], b0[1], b0[2], rim[0], rim[1], rim[2]);
    }
  }

  /** One box of a shard's body: centred on (cx, cy, cz), sized, and turned to the shard's heading. */
  function pushBox(tris, lines, cx, cy, cz, sx, sy, sz, yaw, color, outline) {
    const cs = Math.cos(yaw);
    const sn = Math.sin(yaw);
    const at = (p) => {
      const lx = (p[0] - 0.5) * sx;
      const lz = (p[2] - 0.5) * sz;
      return [cx + lx * cs + lz * sn, cy + (p[1] - 0.5) * sy, cz - lx * sn + lz * cs];
    };
    for (const face of FACES) {
      const shade = face.shade;
      const r = color[0] * shade;
      const g = color[1] * shade;
      const b = color[2] * shade;
      for (const tri of TRIANGLES) {
        for (const k of tri) {
          const p = at(face.v[k]);
          tris.vert(p[0], p[1], p[2], r, g, b);
        }
      }
      if (outline === null) continue;
      for (let e = 0; e < 4; e += 1) {
        const a = at(face.v[e]);
        const c = at(face.v[(e + 1) % 4]);
        lines.vert(a[0], a[1], a[2], outline[0], outline[1], outline[2]);
        lines.vert(c[0], c[1], c[2], outline[0], outline[1], outline[2]);
      }
    }
  }

  /** A pyramid: base of width w at p, apex h above it — the bosses' crowns and the splitters' spikes. */
  function pushPyramid(tris, lines, p, w, hh, yaw, color, outline) {
    const cs = Math.cos(yaw);
    const sn = Math.sin(yaw);
    const half = w / 2;
    const base = [
      [p[0] - half * cs - half * sn, p[1], p[2] + half * sn - half * cs],
      [p[0] + half * cs - half * sn, p[1], p[2] - half * sn - half * cs],
      [p[0] + half * cs + half * sn, p[1], p[2] - half * sn + half * cs],
      [p[0] - half * cs + half * sn, p[1], p[2] + half * sn + half * cs],
    ];
    const apex = [p[0], p[1] + hh, p[2]];
    const shade = 0.85;
    for (let i = 0; i < 4; i += 1) {
      const a = base[i];
      const b = base[(i + 1) % 4];
      const r = color[0] * shade;
      const g = color[1] * shade;
      const bl = color[2] * shade;
      tris.vert(a[0], a[1], a[2], r, g, bl);
      tris.vert(b[0], b[1], b[2], r, g, bl);
      tris.vert(apex[0], apex[1], apex[2], color[0], color[1], color[2]);
      if (outline === null) continue;
      for (const q of [a, b, apex]) lines.vert(q[0], q[1], q[2], outline[0], outline[1], outline[2]);
      lines.vert(a[0], a[1], a[2], outline[0], outline[1], outline[2]);
      lines.vert(b[0], b[1], b[2], outline[0], outline[1], outline[2]);
    }
  }

  /**
   * A shard, assembled from boxes — every type has its own silhouette, drawn at `visY` so a climb is
   * animated rather than teleported. Black body, white outline, one red eye, turning toward its heading.
   */
  function drawEnemy(tris, lines, shard, eye, time) {
    const yaw = shard.face ?? 0;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const x = shard.x;
    const z = shard.z;
    const y = shard.visY ?? shard.y;
    const s = shard.size;
    const h = shard.height;
    const body = shard.flash > 0 ? WHITE : BLACK;
    const at = (forward, up, side) => [x + fx * forward + fz * side, y + up, z + fz * forward - fx * side];
    const box = (forward, up, side, sx, sy, sz, color = body, rot = yaw, outline = WHITE) => {
      const p = at(forward, up, side);
      pushBox(tris, lines, p[0], p[1], p[2], sx, sy, sz, rot, color, outline);
    };
    const eyeBox = (forward, up, wide = 0.17, tall = 0.17) => {
      const p = at(forward, up, 0);
      pushBox(tris, lines, p[0], p[1], p[2], wide, tall, 0.09, yaw, RED, null);
    };
    const swing = Math.sin(shard.walk * 2.4 + shard.phase) * 0.12;

    switch (shard.type) {
      case 'skitter': {
        box(0, h * 0.52, 0, s * 0.95, h * 0.72, s * 1.05);
        for (let i = 0; i < 6; i += 1) {
          const side = i < 3 ? -1 : 1;
          const front = (i % 3) - 1;
          const step = Math.sin(shard.walk * 4 + i * 1.9) * 0.09;
          box(front * s * 0.3 + step, h * 0.2, side * s * 0.48, s * 0.11, h * 0.46, s * 0.11);
        }
        eyeBox(s * 0.32, h * 0.62, 0.12, 0.12);
        break;
      }

      case 'darter': {
        box(0, h * 0.5, 0, s * 0.62, h * 0.9, s * 1.0);
        box(s * 0.28, h * 0.8, 0, s * 0.55, h * 0.28, s * 0.6);
        box(s * 0.62, h * 0.8, 0, s * 0.3, h * 0.1, s * 0.24);
        for (const side of [-1, 1]) box(-s * 0.1, h * 0.16, side * s * 0.3, s * 0.12, h * 0.34, s * 0.12);
        eyeBox(s * 0.3, h * 0.83, 0.15, 0.13);
        break;
      }

      case 'brute': {
        box(0, h * 0.42, 0, s * 0.78, h * 0.62, s * 0.74);
        for (const side of [-1, 1]) {
          box(0, h * 0.78, side * s * 0.42, s * 0.34, h * 0.34, s * 0.34);
          box(s * 0.42, h * 0.24, side * s * 0.46, s * 0.3, h * 0.24, s * 0.3, body);
        }
        for (const side of [-1, 1]) box(-s * 0.1, h * 0.12, side * s * 0.26, s * 0.16, h * 0.22, s * 0.16);
        eyeBox(s * 0.42, h * 0.55, 0.3, 0.18);
        break;
      }

      case 'leaper': {
        const squash = shard.state === 'wind' ? 0.62 : shard.state === 'air' ? 1.16 : 1;
        const lift = shard.state === 'wind' ? 0.18 : 0;
        box(0, h * 0.5 * squash + lift, 0, s * 1.05, h * 0.72 * squash, s * 0.95);
        for (const side of [-1, 1]) {
          for (const front of [-1, 1]) {
            const fold = shard.state === 'air' ? s * 0.34 : s * 0.18;
            box(front * s * 0.36, h * 0.2, side * s * 0.44, s * 0.13, h * 0.4, s * 0.13 + fold);
          }
        }
        for (let i = -1; i <= 1; i += 1) eyeBox(s * 0.46, h * 0.66 * squash + lift, 0.1, 0.1);
        break;
      }

      case 'charger': {
        box(0, h * 0.5, 0, s * 0.8, h * 0.85, s * 0.7);
        box(s * 0.45, h * 0.55, 0, s * 0.5, h * 0.5, s * 0.55);
        for (const side of [-1, 1]) {
          box(s * 0.66, h * 0.78, side * s * 0.22, s * 0.1, h * 0.12, s * 0.42);
          box(-s * 0.1, h * 0.12, side * s * 0.28, s * 0.14, h * 0.24, s * 0.14);
        }
        if (shard.state === 'wind') box(0, h * 0.95, 0, s * 0.5, 0.08, s * 0.5, RED, yaw, null);
        eyeBox(s * 0.55, h * 0.62, 0.14, 0.12);
        break;
      }

      case 'splitter': {
        const pulse = 1 + Math.sin(time * 5 + shard.phase) * 0.03;
        for (const side of [-1, 1]) {
          box(0, h * 0.5, side * s * 0.26 * pulse, s * 0.5, h * 0.92, s * 0.52);
        }
        box(0, h * 0.5, 0, s * 0.12, h * 0.9, s * 0.86, RED, yaw, null);
        for (const side of [-1, 1]) eyeBox(s * 0.48, h * 0.6, 0.1, 0.12);
        break;
      }

      case 'drone': {
        box(0, h * 0.5, 0, s * 0.7, h * 0.8, s * 0.7);
        box(0, h * 0.88, 0, s * 0.36, h * 0.32, s * 0.36);
        for (const rotor of [0, Math.PI / 2]) {
          const span = rotor === 0 ? 1 : 0.85;
          const rotorYaw = time * 9 + rotor;
          box(0, h * 1.02, 0, s * 1.7 * span, 0.05, 0.12, body, rotorYaw);
        }
        box(0, h * 0.42, 0, 0.2, 0.2, 0.14, RED, yaw, null);
        break;
      }

      case 'spore': {
        const pulse = 1 + Math.sin(time * 7 + shard.phase) * 0.07;
        box(0, h * 0.5, 0, s * pulse, h * 0.56, s * pulse);
        box(0, h * 0.16, 0, s * 0.6, h * 0.36, s * 0.6);
        box(0, h * 0.66, 0, s * 1.02, 0.1, s * 1.02, RED, yaw, null);
        for (let i = 0; i < 4; i += 1) {
          const a = shard.phase + (i * Math.PI) / 2;
          box(Math.cos(a) * s * 0.5, h * 0.3, Math.sin(a) * s * 0.5, s * 0.14, h * 0.2, s * 0.14);
        }
        eyeBox(s * 0.32, h * 0.42, 0.14, 0.14);
        break;
      }

      case 'sniper': {
        box(0, h * 0.5, 0, s * 0.66, h * 0.6, s * 0.66);
        box(0, h * 0.86, 0, s * 0.24, h * 0.14, s * 0.24);
        box(s * 0.5, h * 0.52, 0, s * 0.13, h * 0.13, s * 1.15);
        for (const side of [-1, 1]) box(0, h * 0.36, side * s * 0.44, s * 0.27, h * 0.14, s * 0.36);
        eyeBox(s * 0.34, h * 0.56, 0.13, 0.11);
        break;
      }

      case 'warden': {
        box(0, h * 0.34, 0, s * 0.36, h * 0.34, s * 0.34);
        box(0, h * 0.56, 0, s * 0.82, h * 0.36, s * 0.7);
        for (const side of [-1, 1]) {
          box(0, h * 0.78, side * s * 0.42, s * 0.3, h * 0.28, s * 0.3);
          box(s * 0.46, h * 0.3, side * s * 0.42, s * 0.24, h * 0.26, s * 0.26);
          box(-s * 0.06, h * 0.11, side * s * 0.26, s * 0.18, h * 0.22, s * 0.18);
        }
        for (let i = -1; i <= 1; i += 1) {
          const p = at(0, h * 0.9, i * s * 0.26);
          pushPyramid(tris, lines, p, s * 0.2, h * 0.16, yaw, body, WHITE);
        }
        eyeBox(s * 0.44, h * 0.58, 0.4, 0.18);
        break;
      }

      case 'monolith': {
        box(0, h * 0.34, 0, s * 0.52, h * 0.56, s * 0.52);
        box(0, h * 0.74, 0, s * 0.32, h * 0.3, s * 0.32);
        const apex = at(0, h * 0.98, 0);
        pushPyramid(tris, lines, apex, s * 0.34, h * 0.22, yaw, body, WHITE);
        for (const ringY of [0.42, 0.66]) {
          const rot = time * 1.3 + ringY * 11;
          for (let i = 0; i < 4; i += 1) {
            const a = rot + (i * Math.PI) / 2;
            const px = x + Math.cos(a) * s * 0.62;
            const pz = z + Math.sin(a) * s * 0.62;
            pushBox(tris, lines, px, y + h * ringY, pz, s * 0.34, 0.09, s * 0.1, a, body, WHITE);
          }
        }
        box(0, h * 0.5, 0, s * 0.22, s * 0.22, s * 0.22, RED, yaw, null);
        break;
      }

      default: {
        // The crawler: a squat body on four splayed legs that swing as it walks.
        box(0, h * 0.64, 0, s * 0.82, h * 0.6, s * 0.92);
        for (const side of [-1, 1]) {
          for (const front of [-1, 1]) {
            const step = front * swing;
            box(front * s * 0.26 + step, h * 0.26, side * s * 0.4, s * 0.15, h * 0.52, s * 0.18, body, yaw + side * 0.45);
          }
        }
        eyeBox(s * 0.42, h * 0.68, 0.16, 0.14);
        break;
      }
    }
  }

  function draw(game) {
    const world = game.world;
    if (meshVersion !== world.version) {
      buildWorld(world);
      meshVersion = world.version;
    }

    const cam = game.camera();
    const aspect = VIEW.width / VIEW.height;
    const proj = perspective((cam.fov * Math.PI) / 180, aspect, 0.06, 300);
    const cy = Math.cos(cam.yaw);
    const sy = Math.sin(cam.yaw);
    const cp = Math.cos(cam.pitch);
    const sp = Math.sin(cam.pitch);
    const forward = [sy * cp, sp, -cy * cp];
    const right = [cy, 0, sy];
    const up0 = [-sy * sp, cp, cy * sp];
    const roll = cam.roll;
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    const up = [
      up0[0] * cr + right[0] * sr,
      up0[1] * cr + right[1] * sr,
      up0[2] * cr + right[2] * sr,
    ];
    const view = lookAt(cam.eye, [cam.eye[0] + forward[0], cam.eye[1] + forward[1], cam.eye[2] + forward[2]], up);
    const mvp = multiply(proj, view);

    if (postReady) gl.bindFramebuffer(gl.FRAMEBUFFER, msaaReady ? msaaFbo : sceneFbo);
    gl.viewport(0, 0, VIEW.width, VIEW.height);
    gl.clearColor(0.0196, 0.0196, 0.0275, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(bgProgram);
    gl.uniform3f(uSky, cam.yaw, cam.pitch, game.state.time);
    gl.bindBuffer(gl.ARRAY_BUFFER, bgBuffer);
    gl.enableVertexAttribArray(bgPos);
    gl.vertexAttribPointer(bgPos, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    drawColor(worldTriBuffer, worldTriCount, gl.TRIANGLES, mvp, 1, 1);

    gl.depthMask(false);
    drawColor(worldLineBuffer, worldLineCount, gl.LINES, mvp, 1, 0);

    // The frame's moving things: shards, coins, lit TNT, tracers and the targeted block's wireframe.
    dynTris.reset();
    dynLines.reset();
    const eye = cam.eye;
    for (const shard of game.enemies.list) drawEnemy(dynTris, dynLines, shard, eye, game.state.time);

    // Enemy shots: a red core in a black skin, so they read against a white island.
    for (const shot of game.enemies.shots) {
      pushBox(dynTris, dynLines, shot.x, shot.y, shot.z, SHOT.size, SHOT.size, SHOT.size, 0, RED, BLACK);
    }

    // The pieces a killed shard leaves: small boxes turning over as they fall.
    for (const p of game.debris) {
      const fade = Math.min(1, p.life * 2.4);
      pushBox(
        dynTris,
        dynLines,
        p.x,
        p.y,
        p.z,
        p.size,
        p.size,
        p.size,
        p.rot,
        [p.color[0] * fade, p.color[1] * fade, p.color[2] * fade],
        null,
      );
    }

    // A ring on the floor for a death or a slam: it grows and goes out.
    for (const r of game.rings) {
      const fade = Math.max(0, r.life / r.maxLife);
      const col = [WHITE[0] * fade, WHITE[1] * fade * 0.7, WHITE[2] * fade * 0.6];
      const sides = 20;
      for (let i = 0; i < sides; i += 1) {
        const a0 = (i / sides) * Math.PI * 2;
        const a1 = ((i + 1) / sides) * Math.PI * 2;
        dynLines.vert(r.x + Math.cos(a0) * r.r, r.y, r.z + Math.sin(a0) * r.r, col[0], col[1], col[2]);
        dynLines.vert(r.x + Math.cos(a1) * r.r, r.y, r.z + Math.sin(a1) * r.r, col[0], col[1], col[2]);
      }
    }
    for (const coin of game.pickups.list) {
      const style = COIN_STYLE[coin.type] ?? COIN_STYLE.ammo;
      if (coin.age > 26 && Math.floor(coin.age * 6) % 2 === 0) continue;
      const bob = coin.settled ? Math.sin(coin.age * 2.6 + coin.spin) * 0.12 : 0;
      const size = 0.22 * style.scale;
      pushCoin(dynTris, dynLines, coin.x, coin.y + bob, coin.z, size, coin.spin, style.body, style.rim);
    }
    for (const tnt of game.tnts) {
      const flashing = Math.floor(tnt.fuse * 10) % 2 === 0;
      const color = flashing ? RED : WHITE;
      pushCube(dynTris, dynLines, tnt.x, tnt.y, tnt.z, tnt.size, color, BLACK);
    }
    for (const tracer of game.tracers) {
      // A white tracer over a white island disappears: give it the same black edge as the blocks, a
      // pair of offset lines just behind the white core.
      const a = tracer.a;
      const b = tracer.b;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const dz = b[2] - a[2];
      const len = Math.hypot(dx, dy, dz) || 1;
      let px = (dy / len) * forward[2] - (dz / len) * forward[1];
      let py = (dz / len) * forward[0] - (dx / len) * forward[2];
      let pz = (dx / len) * forward[1] - (dy / len) * forward[0];
      const plen = Math.hypot(px, py, pz);
      if (plen < 1e-5) {
        px = 0;
        py = 1;
        pz = 0;
      } else {
        px /= plen;
        py /= plen;
        pz /= plen;
      }
      const o = 0.035;
      for (const s of [-1, 1]) {
        dynLines.vert(a[0] + px * o * s, a[1] + py * o * s, a[2] + pz * o * s, BLACK[0], BLACK[1], BLACK[2]);
        dynLines.vert(b[0] + px * o * s, b[1] + py * o * s, b[2] + pz * o * s, BLACK[0], BLACK[1], BLACK[2]);
      }
      dynLines.vert(a[0], a[1], a[2], WHITE[0], WHITE[1], WHITE[2]);
      dynLines.vert(b[0], b[1], b[2], WHITE[0], WHITE[1], WHITE[2]);
    }
    const target = game.state.target;
    if (target && game.state.mode === 'play') {
      const { x, y, z } = target.block;
      const e = 0.008;
      const corners = [
        [x - e, y - e, z - e],
        [x + 1 + e, y - e, z - e],
        [x + 1 + e, y - e, z + 1 + e],
        [x - e, y - e, z + 1 + e],
        [x - e, y + 1 + e, z - e],
        [x + 1 + e, y + 1 + e, z - e],
        [x + 1 + e, y + 1 + e, z + 1 + e],
        [x - e, y + 1 + e, z + 1 + e],
      ];
      const edges = [
        [0, 1], [1, 2], [2, 3], [3, 0],
        [4, 5], [5, 6], [6, 7], [7, 4],
        [0, 4], [1, 5], [2, 6], [3, 7],
      ];
      for (const [a, b] of edges) {
        dynLines.vert(corners[a][0], corners[a][1], corners[a][2], BLACK[0], BLACK[1], BLACK[2]);
        dynLines.vert(corners[b][0], corners[b][1], corners[b][2], BLACK[0], BLACK[1], BLACK[2]);
      }
    }
    upload(dynTriBuffer, dynTris);
    upload(dynLineBuffer, dynLines);
    // Solid shards, coins and TNT write depth like the world does, or the far side of a cube shows
    // through the near one; their outlines then go over the top of them.
    gl.depthMask(true);
    drawColor(dynTriBuffer, dynTris.n / 9, gl.TRIANGLES, mvp, 1, 1);
    gl.depthMask(false);
    drawColor(dynLineBuffer, dynLines.n / 9, gl.LINES, mvp, 1, 0);

    // The motes of the world's own gravity, and the sparks a death or a blast throws off.
    points.reset();
    for (const p of game.ambient) points.vert(p.x, p.y, p.z, WHITE[0], WHITE[1], WHITE[2]);
    upload(pointBuffer, points);
    drawColor(pointBuffer, points.n / 9, gl.POINTS, mvp, 2.4, 0.6);

    bursts.reset();
    for (const p of game.bursts) {
      const c = p.color;
      bursts.vert(p.x, p.y, p.z, c[0], c[1], c[2]);
    }
    upload(burstBuffer, bursts);
    drawColor(burstBuffer, bursts.n / 9, gl.POINTS, mvp, 3.4, 0.4);

    // Ember and lit TNT: a soft red glow, added to whatever is already there.
    glow.reset();
    const pulse = 0.6 + Math.sin(game.state.time * 3.4) * 0.25;
    for (const cell of emberCells) {
      glow.vert(cell[0], cell[1], cell[2], RED[0] * pulse, RED[1] * pulse * 0.5, RED[2] * pulse * 0.42);
    }
    for (const tnt of game.tnts) {
      const heat = 1 - Math.max(0, Math.min(1, tnt.fuse / 1.2));
      glow.vert(tnt.x, tnt.y, tnt.z, RED[0] * (0.5 + heat * 0.6), RED[1] * 0.22, RED[2] * 0.2);
    }
    if (glow.n > 0) {
      upload(glowBuffer, glow);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      drawColor(glowBuffer, glow.n / 9, gl.POINTS, mvp, 38, 0, 0.8);
      gl.disable(gl.BLEND);
    }

    gl.depthMask(true);

    // The post pass: read the scene back from the offscreen target and paint it with bloom, aberration,
    // vignette, grain and a red edge that grows with the damage taken.
    if (postReady) {
      if (msaaReady) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaaFbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, sceneFbo);
        gl.blitFramebuffer(
          0, 0, VIEW.width, VIEW.height,
          0, 0, VIEW.width, VIEW.height,
          gl.COLOR_BUFFER_BIT, gl.NEAREST,
        );
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, VIEW.width, VIEW.height);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.disable(gl.BLEND);
      gl.useProgram(postProgram);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneTexture);
      gl.uniform1i(uScene, 0);
      gl.uniform2f(uPostRes, VIEW.width, VIEW.height);
      gl.uniform1f(uPostTime, game.state.time);
      const hurt = Math.min(1, Math.max(0, (35 - game.state.health) / 35) * 0.55 + game.state.damageFlash * 0.9);
      gl.uniform1f(uPostDamage, hurt);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthMask(true);
      gl.enable(gl.DEPTH_TEST);
    }
  }

  return { failed: false, draw };
}

function showUnsupported() {
  const ui = document.getElementById('ui');
  const div = document.createElement('div');
  div.className = 'webgl-error';
  div.textContent = 'WEBGL2 NON DISPONIBILE: QUESTO BROWSER NON PUÒ DISEGNARE UPDRAFT.';
  if (ui) ui.appendChild(div);
}
