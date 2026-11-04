// The Experience world — a living organism rendered behind every scene.
//
// One crown near the top-centre of the screen; from it, SIX bundles of
// fibres braid downward and outward — the six agents. Pure procedural
// geometry (layered sine / bezier lanes with a rope-twist around each
// lane), hand-rolled WebGL (no libraries). Five bundles wear warm
// ivory-green tints; the sixth — the Auditor — is pure signal lime.
//
// Scroll drives per-bundle state (glow / dim / split / cross / flicker)
// through targets set by the page; everything is LERPed inside the rAF
// loop so the world morphs like something alive, never steps. The
// pointer is a light source (position + velocity lean the fibres), and
// a click fires a spark that races down the fibres from the crown.
//
// Fallbacks: no WebGL → Canvas2D draws the same polylines with the same
// state at reduced fidelity. prefers-reduced-motion → time frozen,
// state snapped, no spark, no pointer light.

const INK = '#0C0C0E'
const LIME = [0.749, 1.0, 0.235] // #BFFF3C

// Bundle base colours, left → right: Dean, Mentor, Teacher, Student,
// Dean's Assistant, Auditor.
const BUNDLE_COLORS = [
  [0.914, 0.961, 0.847], // #E9F5D8
  [0.863, 0.925, 0.796], // #DCECCB
  [0.812, 0.890, 0.737], // #CFE3BC
  [0.737, 0.827, 0.659], // #BCD3A8
  [0.663, 0.769, 0.580], // #A9C494
  LIME, // Auditor
]
const BUNDLE_RADIUS = [0.085, 0.08, 0.125, 0.085, 0.08, 0.075] // Teacher runs wide
const LANE_FRAC = [-0.7, -0.42, -0.14, 0.14, 0.42, 0.7]
const SPLIT_DIR = [-1, -1, -0.55, 0.55, 1, 1]
const CROWN = { x: 0, y: 0.8 }
const HALF_H = 1.18

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const lerp = (a, b, k) => a + (b - a) * k

/* ------------------------------ geometry ------------------------------ */

function cubic(p0, p1, p2, p3, t) {
  const u = 1 - t
  const a = u * u * u
  const b = 3 * u * u * t
  const c = 3 * u * t * t
  const d = t * t * t
  return [
    a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
    a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
  ]
}

// Deterministic-ish random per build (Math.random is fine — the world is
// regenerated on resize anyway; no two loads need to match).
function buildWorld(width, height) {
  const aspect = width / height
  const halfW = aspect
  const lanes = LANE_FRAC.map((f) => f * halfW * 1.14)
  const fibresPer = Math.round(72 * clamp(width / 1400, 0.42, 1))
  const ptsPer = width < 700 ? 44 : 56

  const pointVerts = [] // unique points (halo pass)
  const lineVerts = [] // segment pairs (line pass)
  const fibres = [] // CPU polylines for the Canvas2D fallback

  const pushVert = (arr, x, y, color, t, seed, bundle) => {
    arr.push(x, y, color[0], color[1], color[2], t, seed, bundle, SPLIT_DIR[bundle])
  }

  for (let b = 0; b < 6; b++) {
    const lane = lanes[b]
    // Thinner bundles on narrow screens so the six stay distinguishable.
    const radius = BUNDLE_RADIUS[b] * clamp(aspect / 1.6, 0.5, 1)
    const turns = 2.1 + (b % 3) * 0.25
    const dir = b % 2 === 0 ? 1 : -1
    for (let f = 0; f < fibresPer; f++) {
      const seed = Math.random()
      const seed2 = Math.random()
      // Start: a tight disc at the crown.
      const ca = seed * Math.PI * 2
      const cr = 0.085 * Math.sqrt(seed2)
      const start = [CROWN.x + Math.cos(ca) * cr * 1.5, CROWN.y + Math.sin(ca) * cr * 0.75]
      // End: the bundle's lane at the bottom, slightly scattered.
      const end = [lane + (Math.random() - 0.5) * 0.06, -1.42 - Math.random() * 0.24]
      const p1 = [start[0] + (lane - start[0]) * 0.16 + (Math.random() - 0.5) * 0.03, 0.4]
      const p2 = [lane * 0.94 + (Math.random() - 0.5) * 0.03, -0.42]

      const base = BUNDLE_COLORS[b]
      const jitter = 0.92 + Math.random() * 0.16
      const color = [base[0] * jitter, base[1] * jitter, base[2] * jitter]

      const pts = []
      for (let j = 0; j < ptsPer; j++) {
        const t = j / (ptsPer - 1)
        const [bx, by] = cubic(start, p1, p2, end, t)
        // Rope twist around the lane: fibres wind around each other.
        const twistR = radius * Math.pow(Math.sin(Math.PI * Math.min(t * 1.05, 1)), 0.75)
        const ang = seed * Math.PI * 2 + dir * t * turns * Math.PI * 2 + b * 1.3
        const ox = Math.cos(ang) * twistR + 0.012 * Math.sin(t * 20 + seed * 39)
        const oy = Math.sin(ang) * twistR * 0.38
        pts.push([bx + ox, by + oy, t])
      }
      fibres.push({ pts, bundle: b, seed })
      for (let j = 0; j < ptsPer; j++) {
        const [x, y, t] = pts[j]
        pushVert(pointVerts, x, y, color, t, seed, b)
        if (j > 0) {
          const [px, py, pt] = pts[j - 1]
          pushVert(lineVerts, px, py, color, pt, seed, b)
          pushVert(lineVerts, x, y, color, t, seed, b)
        }
      }
    }
  }

  // Dust motes + crown core points (second, tiny program).
  const dust = []
  const nDust = Math.round(170 * clamp(width / 1400, 0.5, 1))
  for (let i = 0; i < nDust; i++) {
    dust.push(
      (Math.random() * 2 - 1) * halfW,
      (Math.random() * 2 - 1) * HALF_H,
      Math.random(),
      0,
    )
  }
  for (let i = 0; i < 22; i++) {
    const a = Math.random() * Math.PI * 2
    const r = 0.1 * Math.sqrt(Math.random())
    dust.push(CROWN.x + Math.cos(a) * r * 1.5, CROWN.y + Math.sin(a) * r * 0.8, Math.random(), 1)
  }

  return {
    halfW,
    pointVerts: new Float32Array(pointVerts),
    lineVerts: new Float32Array(lineVerts),
    dust: new Float32Array(dust),
    fibres,
    pointCount: pointVerts.length / 9,
    lineCount: lineVerts.length / 9,
    dustCount: dust.length / 4,
  }
}

/* ------------------------------- shaders ------------------------------ */

const FIBRE_VS = `
attribute vec2 aPos;
attribute vec3 aColor;
attribute vec4 aMisc;
uniform float uTime;
uniform vec2 uMouse;
uniform float uMouseOn;
uniform vec2 uVelVec;
uniform float uVel;
uniform float uSparkT;
uniform float uGlobal;
uniform float uOrbitAmp;
uniform float uOrbitA;
uniform float uMode;
uniform float uPx;
uniform float uHalfW;
uniform float uHalfH;
uniform float uGlow[6];
uniform float uDim[6];
uniform float uSplit[6];
uniform float uCross[6];
uniform float uFlicker[6];
varying vec3 vColor;
varying float vBright;
void main() {
  float t = aMisc.x;
  float seed = aMisc.y;
  int b = int(aMisc.z + 0.5);
  vec2 pos = aPos;
  float sway = sin(3.14159 * t);
  pos.x += sin(uTime * 0.40 + t * 2.6 + aMisc.z * 1.7 + seed * 0.7) * 0.016 * sway;
  pos.y += cos(uTime * 0.31 + seed * 3.1 + aMisc.z) * 0.009 * sway;
  pos.x += aMisc.w * uSplit[b] * sway * 0.38;
  pos.x += uCross[b] * sway;
  vec2 dm = uMouse - pos;
  float dist = length(dm * vec2(1.0, 1.35));
  float infl = smoothstep(0.62, 0.0, dist) * uMouseOn;
  pos += uVelVec * infl * 0.085;
  if (dist > 0.001) pos += (dm / dist) * infl * 0.018;
  float bright = uGlobal * uDim[b] * (0.20 + 0.62 * min(uGlow[b], 1.35));
  bright *= 0.85 + 0.15 * sin(uTime * 0.7 + seed * 17.0 + aMisc.z * 2.0);
  // Crown fade: fibres leave the knot dimmer and brighten as they
  // separate, so hundreds of converging passes cannot stack into a
  // white blob at the crown.
  bright *= 0.30 + 0.70 * smoothstep(0.0, 0.16, t);
  bright += infl * (0.45 + uVel * 0.8);
  if (uSparkT >= 0.0) {
    float w = t - uSparkT * 1.12;
    bright += exp(-w * w * 30.0) * 0.95 * max(0.0, 1.0 - uSparkT * 0.5);
  }
  float fl = uFlicker[b];
  bright *= 1.0 - fl * (0.45 + 0.55 * abs(sin(uTime * 26.0 + seed * 43.0)));
  vec2 hot = vec2(cos(uOrbitA) * 0.52, 0.18 + sin(uOrbitA) * 0.34);
  float hd = distance(pos, hot);
  bright += uOrbitAmp * exp(-hd * hd * 5.0) * 0.45;
  bright *= 1.0 - smoothstep(0.88, 1.0, t) * 0.5;
  // The halo pass stays subordinate to the line core.
  if (uMode > 0.5) bright *= 0.75;
  vColor = aColor;
  vBright = bright;
  gl_Position = vec4(pos.x / uHalfW, pos.y / uHalfH, 0.0, 1.0);
  if (uMode > 0.5) {
    gl_PointSize = uPx * (4.5 + 6.5 * min(bright, 1.4) / 1.4) * (0.75 + 0.5 * fract(seed * 7.31));
  }
}
`

const FIBRE_FS = `
precision highp float;
varying vec3 vColor;
varying float vBright;
uniform float uIntensity;
uniform float uMode;
uniform sampler2D uSprite;
void main() {
  float a = 1.0;
  if (uMode > 0.5) a = texture2D(uSprite, gl_PointCoord).a;
  gl_FragColor = vec4(vColor * vBright * uIntensity * a, 1.0);
}
`

const DUST_VS = `
attribute vec2 aPos;
attribute vec2 aMisc2;
uniform float uTime;
uniform float uCore;
uniform float uPx;
uniform float uHalfW;
uniform float uHalfH;
varying float vA;
varying vec3 vC;
void main() {
  float seed = aMisc2.x;
  float kind = aMisc2.y;
  vec2 pos = aPos;
  float tw = 0.5 + 0.5 * sin(uTime * (0.25 + seed * 0.6) + seed * 47.0);
  if (kind < 0.5) {
    pos.x += sin(uTime * 0.05 + seed * 23.0) * 0.035;
    pos.y += cos(uTime * 0.04 + seed * 31.0) * 0.025;
    vA = 0.05 + 0.13 * tw * tw;
    vC = mix(vec3(0.85, 0.92, 0.75), vec3(0.75, 1.0, 0.35), step(0.82, fract(seed * 5.7)));
    gl_PointSize = uPx * (1.1 + 1.8 * fract(seed * 3.3));
  } else {
    float pulse = 0.75 + 0.25 * sin(uTime * 1.3 + seed * 20.0);
    vA = (0.10 + 0.30 * tw) * uCore * pulse;
    vC = mix(vec3(0.96, 0.95, 0.90), vec3(0.75, 1.0, 0.24), 0.45);
    gl_PointSize = uPx * (2.5 + 3.5 * fract(seed * 9.1)) * (0.8 + 0.4 * uCore);
  }
  gl_Position = vec4(pos.x / uHalfW, pos.y / uHalfH, 0.0, 1.0);
}
`

const DUST_FS = `
precision mediump float;
varying float vA;
varying vec3 vC;
uniform sampler2D uSprite;
void main() {
  float a = texture2D(uSprite, gl_PointCoord).a;
  gl_FragColor = vec4(vC * vA * a, 1.0);
}
`

function compile(gl, type, src) {
  const sh = gl.createShader(type)
  gl.shaderSource(sh, src)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    // eslint-disable-next-line no-console
    console.warn('shader error', gl.getShaderInfoLog(sh))
    return null
  }
  return sh
}

function program(gl, vsSrc, fsSrc) {
  const vs = compile(gl, gl.VERTEX_SHADER, vsSrc)
  const fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc)
  if (!vs || !fs) return null
  const p = gl.createProgram()
  gl.attachShader(p, vs)
  gl.attachShader(p, fs)
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    // eslint-disable-next-line no-console
    console.warn('program link error', gl.getProgramInfoLog(p))
    return null
  }
  return p
}

function makeSprite(gl) {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.25, 'rgba(255,255,255,0.38)')
  g.addColorStop(0.6, 'rgba(255,255,255,0.10)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  const tex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  return tex
}

const zeros6 = () => [0, 0, 0, 0, 0, 0]
const ones6 = () => [1, 1, 1, 1, 1, 1]
const half6 = () => [0.5, 0.5, 0.5, 0.5, 0.5, 0.5]

export function defaultTargets() {
  return {
    glow: half6(),
    dim: ones6(),
    split: zeros6(),
    cross: zeros6(),
    flicker: zeros6(),
    global: 0.9,
    orbitAmp: 0,
    core: 0.6,
    timeScale: 1,
  }
}

/* ------------------------------- engine ------------------------------- */

export function createWorld(canvas, { reduced = false } = {}) {
  // A canvas holds exactly one context type — WebGL must be asked first;
  // the 2D context is only requested if WebGL is unavailable.
  let gl = null
  try {
    gl =
      canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false }) ||
      canvas.getContext('experimental-webgl')
  } catch (e) {
    gl = null
  }
  const ctx2d = gl ? null : canvas.getContext('2d')

  let W = 0
  let H = 0
  let dpr = 1
  let world = null
  let destroyed = false
  let raf = 0
  let visible = true

  const targets = defaultTargets()
  const cur = defaultTargets()
  cur.glow = half6()
  let time = Math.random() * 40 // start mid-breath, not at a phase edge
  let last = performance.now()
  let orbitA = 0

  // pointer state
  let mouse = { x: 0, y: 0, on: 0, onTarget: 0, lastMove: 0 }
  let vel = { x: 0, y: 0 }
  let prevMouse = null
  let sparkStart = -1

  /* ---- GL resources ---- */
  let fibreProg = null
  let dustProg = null
  let sprite = null
  let bufPoints = null
  let bufLines = null
  let bufDust = null
  let locs = null
  let dustLocs = null

  function initGL() {
    fibreProg = program(gl, FIBRE_VS, FIBRE_FS)
    dustProg = program(gl, DUST_VS, DUST_FS)
    if (!fibreProg || !dustProg) {
      gl = null
      return
    }
    sprite = makeSprite(gl)
    bufPoints = gl.createBuffer()
    bufLines = gl.createBuffer()
    bufDust = gl.createBuffer()
    const L = (p, n) => gl.getUniformLocation(p, n)
    locs = {
      uTime: L(fibreProg, 'uTime'),
      uMouse: L(fibreProg, 'uMouse'),
      uMouseOn: L(fibreProg, 'uMouseOn'),
      uVelVec: L(fibreProg, 'uVelVec'),
      uVel: L(fibreProg, 'uVel'),
      uSparkT: L(fibreProg, 'uSparkT'),
      uGlobal: L(fibreProg, 'uGlobal'),
      uOrbitAmp: L(fibreProg, 'uOrbitAmp'),
      uOrbitA: L(fibreProg, 'uOrbitA'),
      uMode: L(fibreProg, 'uMode'),
      uPx: L(fibreProg, 'uPx'),
      uHalfW: L(fibreProg, 'uHalfW'),
      uHalfH: L(fibreProg, 'uHalfH'),
      uIntensity: L(fibreProg, 'uIntensity'),
      uSprite: L(fibreProg, 'uSprite'),
      uGlow: L(fibreProg, 'uGlow[0]'),
      uDim: L(fibreProg, 'uDim[0]'),
      uSplit: L(fibreProg, 'uSplit[0]'),
      uCross: L(fibreProg, 'uCross[0]'),
      uFlicker: L(fibreProg, 'uFlicker[0]'),
      aPos: gl.getAttribLocation(fibreProg, 'aPos'),
      aColor: gl.getAttribLocation(fibreProg, 'aColor'),
      aMisc: gl.getAttribLocation(fibreProg, 'aMisc'),
    }
    dustLocs = {
      uTime: L(dustProg, 'uTime'),
      uCore: L(dustProg, 'uCore'),
      uPx: L(dustProg, 'uPx'),
      uHalfW: L(dustProg, 'uHalfW'),
      uHalfH: L(dustProg, 'uHalfH'),
      uSprite: L(dustProg, 'uSprite'),
      aPos: gl.getAttribLocation(dustProg, 'aPos'),
      aMisc2: gl.getAttribLocation(dustProg, 'aMisc2'),
    }
    uploadGeometry()
  }

  function uploadGeometry() {
    if (!gl || !world) return
    gl.bindBuffer(gl.ARRAY_BUFFER, bufPoints)
    gl.bufferData(gl.ARRAY_BUFFER, world.pointVerts, gl.STATIC_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, bufLines)
    gl.bufferData(gl.ARRAY_BUFFER, world.lineVerts, gl.STATIC_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, bufDust)
    gl.bufferData(gl.ARRAY_BUFFER, world.dust, gl.STATIC_DRAW)
  }

  function bindFibreAttribs(buf) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.enableVertexAttribArray(locs.aPos)
    gl.vertexAttribPointer(locs.aPos, 2, gl.FLOAT, false, 36, 0)
    gl.enableVertexAttribArray(locs.aColor)
    gl.vertexAttribPointer(locs.aColor, 3, gl.FLOAT, false, 36, 8)
    gl.enableVertexAttribArray(locs.aMisc)
    gl.vertexAttribPointer(locs.aMisc, 4, gl.FLOAT, false, 36, 20)
  }

  function drawGL(now) {
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(0.047, 0.047, 0.055, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    gl.disable(gl.DEPTH_TEST)

    const sparkT = sparkStart < 0 ? -1 : (now - sparkStart) / 1000
    const velMag = Math.min(Math.hypot(vel.x, vel.y), 2.5)

    gl.useProgram(fibreProg)
    gl.uniform1f(locs.uTime, time)
    gl.uniform2f(locs.uMouse, mouse.x, mouse.y)
    gl.uniform1f(locs.uMouseOn, reduced ? 0 : mouse.on)
    gl.uniform2f(locs.uVelVec, vel.x, vel.y)
    gl.uniform1f(locs.uVel, velMag)
    gl.uniform1f(locs.uSparkT, sparkT > 1.3 ? -1 : sparkT)
    gl.uniform1f(locs.uGlobal, cur.global)
    gl.uniform1f(locs.uOrbitAmp, cur.orbitAmp)
    gl.uniform1f(locs.uOrbitA, orbitA)
    gl.uniform1f(locs.uHalfW, world.halfW)
    gl.uniform1f(locs.uHalfH, HALF_H)
    gl.uniform1f(locs.uPx, dpr * (H / 900))
    gl.uniform1fv(locs.uGlow, cur.glow)
    gl.uniform1fv(locs.uDim, cur.dim)
    gl.uniform1fv(locs.uSplit, cur.split)
    gl.uniform1fv(locs.uCross, cur.cross)
    gl.uniform1fv(locs.uFlicker, cur.flicker)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, sprite)
    gl.uniform1i(locs.uSprite, 0)

    // Halo pass — soft points under the lines.
    gl.uniform1f(locs.uMode, 1)
    gl.uniform1f(locs.uIntensity, 0.034)
    bindFibreAttribs(bufPoints)
    gl.drawArrays(gl.POINTS, 0, world.pointCount)
    // Core pass — the fibres themselves.
    gl.uniform1f(locs.uMode, 0)
    gl.uniform1f(locs.uIntensity, 0.105)
    bindFibreAttribs(bufLines)
    gl.drawArrays(gl.LINES, 0, world.lineCount)

    gl.useProgram(dustProg)
    gl.uniform1f(dustLocs.uTime, time)
    gl.uniform1f(dustLocs.uCore, cur.core)
    gl.uniform1f(dustLocs.uPx, dpr * (H / 900))
    gl.uniform1f(dustLocs.uHalfW, world.halfW)
    gl.uniform1f(dustLocs.uHalfH, HALF_H)
    gl.uniform1i(dustLocs.uSprite, 0)
    gl.bindBuffer(gl.ARRAY_BUFFER, bufDust)
    gl.enableVertexAttribArray(dustLocs.aPos)
    gl.vertexAttribPointer(dustLocs.aPos, 2, gl.FLOAT, false, 16, 0)
    gl.enableVertexAttribArray(dustLocs.aMisc2)
    gl.vertexAttribPointer(dustLocs.aMisc2, 2, gl.FLOAT, false, 16, 8)
    gl.drawArrays(gl.POINTS, 0, world.dustCount)
  }

  /* ---- Canvas2D fallback ---- */
  function draw2D() {
    if (!ctx2d || !world) return
    const sx = (x) => ((x / world.halfW) * 0.5 + 0.5) * W
    const sy = (y) => (0.5 - y / HALF_H / 2) * H
    ctx2d.fillStyle = INK
    ctx2d.fillRect(0, 0, W, H)
    ctx2d.lineWidth = 1
    for (const f of world.fibres) {
      const b = f.bundle
      const bright = clamp(cur.global * cur.dim[b] * (0.12 + 0.55 * cur.glow[b]), 0, 0.8)
      if (bright < 0.02) continue
      const c = BUNDLE_COLORS[b]
      ctx2d.strokeStyle = `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(
        c[2] * 255,
      )},${bright.toFixed(3)})`
      ctx2d.beginPath()
      for (let j = 0; j < f.pts.length; j++) {
        const [x, y, t] = f.pts[j]
        const sway = Math.sin(Math.PI * t)
        const ox =
          SPLIT_DIR[b] * cur.split[b] * sway * 0.38 +
          cur.cross[b] * sway +
          Math.sin(time * 0.4 + t * 2.6 + b * 1.7 + f.seed * 0.7) * 0.016 * sway
        const px = sx(x + ox)
        const py = sy(y)
        if (j === 0) ctx2d.moveTo(px, py)
        else ctx2d.lineTo(px, py)
      }
      ctx2d.stroke()
    }
    // Crown glow.
    const g = ctx2d.createRadialGradient(sx(0), sy(CROWN.y), 0, sx(0), sy(CROWN.y), H * 0.09)
    g.addColorStop(0, `rgba(230,255,190,${0.13 * cur.core})`)
    g.addColorStop(1, 'rgba(230,255,190,0)')
    ctx2d.fillStyle = g
    ctx2d.fillRect(0, 0, W, H)
  }

  /* ---- main loop ---- */
  function frame(now) {
    if (destroyed) return
    raf = requestAnimationFrame(frame)
    if (!visible || document.hidden) {
      last = now
      return
    }
    const dt = Math.min((now - last) / 1000, 0.05)
    last = now

    // Lerp state toward targets (snap under reduced motion).
    const kFast = reduced ? 1 : 1 - Math.exp(-dt * 8)
    const kMid = reduced ? 1 : 1 - Math.exp(-dt * 3.4)
    const kSlow = reduced ? 1 : 1 - Math.exp(-dt * 2.6)
    for (let i = 0; i < 6; i++) {
      cur.glow[i] = lerp(cur.glow[i], targets.glow[i], kMid)
      cur.dim[i] = lerp(cur.dim[i], targets.dim[i], kMid)
      cur.split[i] = lerp(cur.split[i], targets.split[i], kSlow)
      cur.cross[i] = lerp(cur.cross[i], targets.cross[i], kSlow)
      cur.flicker[i] = lerp(cur.flicker[i], targets.flicker[i], kFast)
    }
    cur.global = lerp(cur.global, targets.global, kMid)
    cur.orbitAmp = lerp(cur.orbitAmp, targets.orbitAmp, kSlow)
    cur.core = lerp(cur.core, targets.core, kMid)
    cur.timeScale = lerp(cur.timeScale, targets.timeScale, kSlow)

    if (!reduced) {
      time += dt * cur.timeScale
      orbitA += dt * 0.45 * cur.timeScale
    }
    // Pointer presence decays if the mouse goes quiet.
    if (now - mouse.lastMove > 3000) mouse.onTarget = 0
    mouse.on = lerp(mouse.on, mouse.onTarget, 1 - Math.exp(-dt * 5))
    vel.x *= Math.exp(-dt * 3.2)
    vel.y *= Math.exp(-dt * 3.2)

    if (gl && world) drawGL(now)
    else draw2D()
  }

  /* ---- sizing ---- */
  let resizeTimer = 0
  function resize() {
    const w = window.innerWidth
    const h = window.innerHeight
    if (w === W && h === H && world) return
    W = w
    H = h
    dpr = Math.min(window.devicePixelRatio || 1, 1.75)
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    canvas.style.width = `${w}px`
    canvas.style.height = `${h}px`
    if (ctx2d && !gl) ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0)
    // World is built in CSS pixels; the GL viewport uses device pixels
    // via canvas.width — projection is normalised, so only counts and
    // point sizes care about the real size.
    world = buildWorld(w, h)
    if (gl) uploadGeometry()
  }
  function onResize() {
    window.clearTimeout(resizeTimer)
    resizeTimer = window.setTimeout(resize, 180)
  }

  /* ---- pointer ---- */
  function toWorld(e) {
    const aspect = W / H || 1
    return {
      x: ((e.clientX / W) * 2 - 1) * aspect,
      y: (1 - (e.clientY / H) * 2) * HALF_H,
    }
  }
  function onMove(e) {
    if (reduced) return
    const p = toWorld(e)
    if (prevMouse) {
      vel.x = lerp(vel.x, clamp((p.x - prevMouse.x) * 6, -1.6, 1.6), 0.5)
      vel.y = lerp(vel.y, clamp((p.y - prevMouse.y) * 6, -1.6, 1.6), 0.5)
    }
    prevMouse = p
    mouse.x = p.x
    mouse.y = p.y
    mouse.onTarget = 1
    mouse.lastMove = performance.now()
  }
  function onDown() {
    if (reduced) return
    sparkStart = performance.now()
    mouse.onTarget = 1
    mouse.lastMove = performance.now()
  }
  function onVis() {
    visible = !document.hidden
  }

  if (gl) initGL()
  resize()
  raf = requestAnimationFrame(frame)
  window.addEventListener('resize', onResize)
  window.addEventListener('pointermove', onMove, { passive: true })
  window.addEventListener('pointerdown', onDown, { passive: true })
  document.addEventListener('visibilitychange', onVis)

  return {
    isWebGL: !!gl,
    setTargets(next) {
      Object.assign(targets, next)
    },
    fireSpark() {
      if (!reduced) sparkStart = performance.now()
    },
    destroy() {
      destroyed = true
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      document.removeEventListener('visibilitychange', onVis)
      if (gl) {
        const ext = gl.getExtension('WEBGL_lose_context')
        if (ext) ext.loseContext()
      }
    },
  }
}
