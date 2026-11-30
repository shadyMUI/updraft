// The renderer: plain WebGL2, no library, no texture and no UV. The world is one interleaved vertex
// buffer rebuilt whenever a block changes, and only the faces with air in front of them are written
// into it. Each face carries its flat shade in its vertex colour, darkened per corner by the blocks
// around that corner (ambient occlusion), so creases, pits and caverns read as volumes while the faces
// stay flat. The black edge of the diorama is a second buffer of lines, drawn only where a face's
// border is not shared with another visible face, so a flat white plain stays plain and every crease
// and silhouette gets its one-pixel black line.
//
// Far colours fade into the background (a depth cue that gives the two islands their scale), ember and
// lit TNT add a soft red glow, and shards, coins, tracers, particles and the targeted block's wireframe
// are rebuilt every frame.

import { BLOCKS, AIR, EMBER, SHADE, VIEW } from './config.js';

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
out vec4 outColor;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float d = length(p * vec2(0.82, 1.0));
  vec3 center = vec3(0.0627, 0.0627, 0.0784);
  vec3 edge = vec3(0.0196, 0.0196, 0.0275);
  vec3 c = mix(center, edge, smoothstep(0.0, 0.9, d));
  float vig = 1.0 - 0.6 * smoothstep(0.35, 1.15, d);
  outColor = vec4(c * vig, 1.0);
}`;

const COLOR_VS = `#version 300 es
in vec3 aPos;
in vec3 aColor;
uniform mat4 uMVP;
uniform float uPointSize;
out vec3 vColor;
out float vDepth;
void main() {
  gl_Position = uMVP * vec4(aPos, 1.0);
  gl_PointSize = uPointSize;
  vColor = aColor;
  vDepth = gl_Position.w;
}`;

const COLOR_FS = `#version 300 es
precision highp float;
in vec3 vColor;
in float vDepth;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uFogAmount;
uniform float uAlpha;
out vec4 outColor;
void main() {
  float d = clamp((vDepth - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
  vec3 c = mix(vColor, uFogColor, d * uFogAmount);
  outColor = vec4(c, uAlpha);
}`;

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

  vert(x, y, z, r, g, b) {
    this.need(6);
    const a = this.data;
    const i = this.n;
    a[i] = x;
    a[i + 1] = y;
    a[i + 2] = z;
    a[i + 3] = r;
    a[i + 4] = g;
    a[i + 5] = b;
    this.n = i + 6;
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
  const bgPos = gl.getAttribLocation(bgProgram, 'aPos');
  const colorPos = gl.getAttribLocation(colorProgram, 'aPos');
  const colorAttrib = gl.getAttribLocation(colorProgram, 'aColor');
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
    gl.uniform1f(uFogNear, 26);
    gl.uniform1f(uFogFar, 150);
    gl.uniform1f(uFogAmount, fogAmount ?? 0);
    gl.uniform1f(uAlpha, alpha ?? 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(colorPos);
    gl.vertexAttribPointer(colorPos, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(colorAttrib);
    gl.vertexAttribPointer(colorAttrib, 3, gl.FLOAT, false, 24, 12);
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
                worldTris.vert(x + p[0], y + p[1], z + p[2], base[0] * f, base[1] * f, base[2] * f);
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
    worldTriCount = worldTris.n / 6;
    worldLineCount = worldLines.n / 6;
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

  /** A red eye on the cube face that looks at the player. */
  function pushEye(tris, cx, cy, cz, size, toward) {
    const h = size / 2;
    let face;
    if (Math.abs(toward[0]) >= Math.abs(toward[2])) {
      face = toward[0] >= 0 ? FACES[0] : FACES[1];
    } else {
      face = toward[2] >= 0 ? FACES[4] : FACES[5];
    }
    const v0 = face.v[0];
    const v1 = face.v[1];
    const v3 = face.v[3];
    const t1 = [v1[0] - v0[0], v1[1] - v0[1], v1[2] - v0[2]];
    const t2 = [v3[0] - v0[0], v3[1] - v0[1], v3[2] - v0[2]];
    const c = [
      cx - h + ((v0[0] + face.v[2][0]) / 2) * size + face.n[0] * 0.012,
      cy - h + ((v0[1] + face.v[2][1]) / 2) * size + face.n[1] * 0.012,
      cz - h + ((v0[2] + face.v[2][2]) / 2) * size + face.n[2] * 0.012,
    ];
    const s = size * 0.16;
    const corners = [
      [c[0] - t1[0] * s - t2[0] * s, c[1] - t1[1] * s - t2[1] * s, c[2] - t1[2] * s - t2[2] * s],
      [c[0] + t1[0] * s - t2[0] * s, c[1] + t1[1] * s - t2[1] * s, c[2] + t1[2] * s - t2[2] * s],
      [c[0] + t1[0] * s + t2[0] * s, c[1] + t1[1] * s + t2[1] * s, c[2] + t1[2] * s + t2[2] * s],
      [c[0] - t1[0] * s + t2[0] * s, c[1] - t1[1] * s + t2[1] * s, c[2] - t1[2] * s + t2[2] * s],
    ];
    for (const tri of TRIANGLES) {
      for (const k of tri) {
        const p = corners[k];
        tris.vert(p[0], p[1], p[2], RED[0], RED[1], RED[2]);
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

    gl.viewport(0, 0, VIEW.width, VIEW.height);
    gl.clearColor(0.0196, 0.0196, 0.0275, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(bgProgram);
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
    for (const shard of game.enemies.list) {
      const center = [shard.x, shard.y + shard.size / 2, shard.z];
      const body = shard.flash > 0 ? WHITE : BLACK;
      pushCube(dynTris, dynLines, center[0], center[1], center[2], shard.size, body, WHITE);
      pushEye(dynTris, center[0], center[1], center[2], shard.size, [eye[0] - shard.x, 0, eye[2] - shard.z]);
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
    drawColor(dynTriBuffer, dynTris.n / 6, gl.TRIANGLES, mvp, 1, 1);
    gl.depthMask(false);
    drawColor(dynLineBuffer, dynLines.n / 6, gl.LINES, mvp, 1, 0);

    // The motes of the world's own gravity, and the sparks a death or a blast throws off.
    points.reset();
    for (const p of game.ambient) points.vert(p.x, p.y, p.z, WHITE[0], WHITE[1], WHITE[2]);
    upload(pointBuffer, points);
    drawColor(pointBuffer, points.n / 6, gl.POINTS, mvp, 2.4, 0.6);

    bursts.reset();
    for (const p of game.bursts) {
      const c = p.color;
      bursts.vert(p.x, p.y, p.z, c[0], c[1], c[2]);
    }
    upload(burstBuffer, bursts);
    drawColor(burstBuffer, bursts.n / 6, gl.POINTS, mvp, 3.4, 0.4);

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
      drawColor(glowBuffer, glow.n / 6, gl.POINTS, mvp, 38, 0, 0.8);
      gl.disable(gl.BLEND);
    }

    gl.depthMask(true);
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
