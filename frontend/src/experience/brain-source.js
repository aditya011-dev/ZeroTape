// brain-source.js — the brain is a SWAPPABLE geometry module.
//
// Everything downstream (world.js) consumes one shape — BrainData:
//
//   {
//     source: 'mesh' | 'procedural',
//     contourSegs: Float32Array,  // flat [x,y,z, x,y,z] segment endpoint pairs
//     fibreSegs:   Float32Array,  // flat segment pairs, short surface fibres
//     points:      Float32Array,  // flat [x,y,z] surface samples (halo pass)
//     coreSpots:   [[x,y,z] ×6],  // agent-core anchors on the surface
//     size:        [sx, sy, sz],  // brain extents in brain-local units
//   }
//
// Brain-local space: centre at origin, +Y up, +Z toward the viewer,
// +X to the viewer's right. Brains are normalised so the X extent is
// BRAIN_W world units; world.js positions/rotates the whole form.
//
// Two producers:
//   brainFromOBJ(text)  — a real anatomical mesh (NIH / CC sources):
//     minimal OBJ parse → axis-rank normalisation → contour loops by
//     intersecting the mesh with horizontal planes → surface fibres +
//     points by area-weighted triangle sampling.
//   proceduralBrain()   — the offline fallback: a displaced ellipsoid
//     (ridged-noise gyri + longitudinal fissure) sampled the same way,
//     so the experience is complete with no asset at all.
//
// When a winning mesh lands, Experience.jsx fetches it and calls
// world.setBrainData(brainFromOBJ(text)) — no other code changes.

export const BRAIN_W = 1.38 // target X extent, world units

/* ------------------------- deterministic rng ------------------------- */
export function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/* --------------------------- 3d value noise -------------------------- */
function hash3(x, y, z) {
  let n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123
  return n - Math.floor(n)
}
const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10)
export function noise3(x, y, z) {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const zi = Math.floor(z)
  const xf = x - xi
  const yf = y - yi
  const zf = z - zi
  const u = smoother(xf)
  const v = smoother(yf)
  const w = smoother(zf)
  const L = (a, b, t) => a + (b - a) * t
  return L(
    L(L(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u), L(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u), v),
    L(L(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u), L(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u), v),
    w,
  )
}
export function fbm3(x, y, z, oct = 4) {
  let s = 0
  let amp = 0.5
  let f = 1
  for (let i = 0; i < oct; i++) {
    s += amp * noise3(x * f, y * f, z * f)
    f *= 2.03
    amp *= 0.5
  }
  return s // ~0..1
}
const ridged = (x, y, z) => 1 - Math.abs(2 * fbm3(x, y, z, 4) - 1) // 0..1, crests ~1

/* --------------------------- core spot pick -------------------------- */
// Six agent anchor directions (brain-local, unit sphere). The Auditor
// faces the viewer dead-on — the most prominent seat in the brain.
const CORE_DIRS = [
  [-0.38, 0.78, 0.5], // Dean — top, left of the fissure
  [0.58, 0.52, 0.52], // Mentor — upper right
  [-0.85, 0.05, 0.42], // Teacher — left flank
  [0.22, -0.28, 0.78], // Student — front, low
  [0.8, -0.02, 0.45], // Dean's Assistant — right flank
  [0.02, 0.3, 0.96], // Auditor — front and centre
]
function pickCoreSpots(samplePts) {
  return CORE_DIRS.map((d) => {
    const dl = Math.hypot(d[0], d[1], d[2])
    const dn = [d[0] / dl, d[1] / dl, d[2] / dl]
    let best = null
    let bestScore = -Infinity
    for (let i = 0; i < samplePts.length; i += 3) {
      const p = [samplePts[i], samplePts[i + 1], samplePts[i + 2]]
      const pl = Math.hypot(p[0], p[1], p[2]) || 1
      // front-upper bias: cores must sit where the viewer can see them,
      // never dripping off the underside
      const score =
        (p[0] * dn[0] + p[1] * dn[1] + p[2] * dn[2]) / pl +
        pl * 0.15 -
        Math.max(0, -p[1]) * 0.9 -
        Math.max(0, -p[2]) * 0.35
      if (score > bestScore) {
        bestScore = score
        best = p
      }
    }
    return best
  })
}

/* ============================ PROCEDURAL ============================= */
// Displaced-ellipsoid brain: two-lobed shading comes from the fissure
// groove along the top + ridged-noise gyri everywhere.
const RADII = [BRAIN_W / 2, 0.52, 0.61] // x, y, z half-extents

function displace(x, y, z) {
  // gyri: broad ridged folds + a finer secondary fold layer
  const g = ridged(x * 2.15 + 13.7, y * 2.15 + 4.1, z * 2.15 + 8.4)
  const g2 = ridged(x * 4.6 + 3.1, y * 4.6 + 9.4, z * 4.6 + 1.2)
  const fine = fbm3(x * 7.5, y * 7.5, z * 7.5, 3)
  const d = (g - 0.52) * 0.095 + (g2 - 0.5) * 0.034 + (fine - 0.5) * 0.026
  const l = Math.hypot(x, y, z) || 1
  let px = x + (x / l) * d
  let py = y + (y / l) * d
  let pz = z + (z / l) * d
  // longitudinal fissure: a groove down the top centreline (x≈0, y>0)
  const fiss = Math.exp(-((px / 0.05) ** 2)) * Math.max(0, Math.min(1, (py - 0.02) / 0.3))
  py -= 0.085 * fiss
  // frontal taper: the front (z+) is a touch narrower than the back
  px *= 1 - 0.06 * Math.max(0, Math.min(1, pz / RADII[2]))
  // gently flatter underside, like a real brain resting on the brainstem
  if (py < -RADII[1] * 0.52) py = -RADII[1] * 0.52 + (py + RADII[1] * 0.52) * 0.72
  return [px, py, pz]
}

function surfPoint(theta, phi) {
  // theta: polar from +Y, phi: azimuth in XZ
  const s = Math.sin(theta)
  return displace(
    RADII[0] * s * Math.cos(phi),
    RADII[1] * Math.cos(theta),
    RADII[2] * s * Math.sin(phi),
  )
}

export function proceduralBrain() {
  const rand = mulberry32(1337)
  const contourSegs = []
  const SLICES = 128
  const SEG = 132
  for (let sIdx = 0; sIdx < SLICES; sIdx++) {
    const y = -RADII[1] * 0.98 + (sIdx / (SLICES - 1)) * RADII[1] * 1.96
    const k = 1 - (y / RADII[1]) ** 2
    if (k <= 0.002) continue
    const a = RADII[0] * Math.sqrt(k)
    const c = RADII[2] * Math.sqrt(k)
    let prev = null
    for (let j = 0; j <= SEG; j++) {
      const phi = (j / SEG) * Math.PI * 2
      const raw = [a * Math.cos(phi), y, c * Math.sin(phi)]
      const p = displace(raw[0], raw[1], raw[2])
      if (prev) contourSegs.push(prev[0], prev[1], prev[2], p[0], p[1], p[2])
      prev = p
    }
  }
  // surface fibres: short arcs hugging the surface along contour flow
  const fibreSegs = []
  const NF = 2000
  for (let i = 0; i < NF; i++) {
    const theta = Math.acos(2 * rand() - 1)
    const phi = rand() * Math.PI * 2
    const len = 0.04 + rand() * 0.055
    const steps = 3
    let prev = null
    for (let sIdx = 0; sIdx <= steps; sIdx++) {
      const p = surfPoint(theta, phi + ((sIdx / steps) * len) / (RADII[0] * Math.sin(theta) + 0.12))
      if (prev) fibreSegs.push(prev[0], prev[1], prev[2], p[0], p[1], p[2])
      prev = p
    }
  }
  // surface points
  const points = []
  const NP = 3200
  for (let i = 0; i < NP; i++) {
    const theta = Math.acos(2 * rand() - 1)
    const phi = rand() * Math.PI * 2
    const p = surfPoint(theta, phi)
    points.push(p[0], p[1], p[2])
  }
  const ptsArr = new Float32Array(points)
  return {
    source: 'procedural',
    contourSegs: new Float32Array(contourSegs),
    fibreSegs: new Float32Array(fibreSegs),
    points: ptsArr,
    coreSpots: pickCoreSpots(ptsArr),
    size: [BRAIN_W, RADII[1] * 2, RADII[2] * 2],
  }
}

/* ================================ OBJ ================================ */
export function parseOBJ(text) {
  const pos = []
  const faces = []
  for (const line of text.split('\n')) {
    if (line.startsWith('v ')) {
      const p = line.split(/\s+/)
      pos.push(parseFloat(p[1]), parseFloat(p[2]), parseFloat(p[3]))
    } else if (line.startsWith('f ')) {
      const parts = line
        .split(/\s+/)
        .slice(1)
        .filter(Boolean)
        .map((tok) => {
          let idx = parseInt(tok.split('/')[0], 10)
          if (idx < 0) idx = pos.length / 3 + idx + 1
          return idx - 1
        })
      // fan-triangulate polygons
      for (let i = 1; i + 1 < parts.length; i++) faces.push(parts[0], parts[i], parts[i + 1])
    }
  }
  return { positions: new Float32Array(pos), faces: new Uint32Array(faces) }
}

export function brainFromOBJ(text) {
  const { positions, faces } = parseOBJ(text)
  if (positions.length < 300 || faces.length < 300) throw new Error('OBJ too small to be a brain')
  const rand = mulberry32(4242)

  // --- bounds + anatomical axis detection. Brains are longest
  // front-to-back → the longest extent is Z. Of the other two axes,
  // HEIGHT carries the brainstem: a long thin tail hanging off the
  // cerebrum, which makes its vertex distribution strongly skewed —
  // the width axis (two hemispheres) is near-symmetric by comparison.
  // Signs: the brainstem tail points DOWN (-Y); the cerebellum (found
  // among the lowest vertices) points BACK (-Z). This normalises any
  // export frame — including Z-up whole-body data like BodyParts3D.
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < positions.length; i += 3) {
    for (let a = 0; a < 3; a++) {
      const v = positions[i + a]
      if (v < min[a]) min[a] = v
      if (v > max[a]) max[a] = v
    }
  }
  const ext = [max[0] - min[0], max[1] - min[1], max[2] - min[2]]
  const srcZ = ext.indexOf(Math.max(ext[0], ext[1], ext[2]))
  const rest = [0, 1, 2].filter((a) => a !== srcZ)
  // Height test: the brainstem is a NARROW stalk — the outer 4% of
  // vertices at the height axis's tail end huddle near the midline of
  // the other axis (tiny spread), while a hemisphere wall (the width
  // axis's end) spreads across the whole height. (Skewness proved too
  // fragile: merged asymmetric parts skew the width axis too.)
  const tailSpread = (axisA, axisB, side) => {
    const thr = side < 0 ? min[axisA] + ext[axisA] * 0.04 : max[axisA] - ext[axisA] * 0.04
    let n = 0
    let mean = 0
    for (let i = 0; i < positions.length; i += 3) {
      const a = positions[i + axisA]
      if (side < 0 ? a <= thr : a >= thr) {
        mean += positions[i + axisB]
        n++
      }
    }
    if (!n) return 1
    mean /= n
    let s = 0
    for (let i = 0; i < positions.length; i += 3) {
      const a = positions[i + axisA]
      if (side < 0 ? a <= thr : a >= thr) {
        const d = positions[i + axisB] - mean
        s += d * d
      }
    }
    return Math.sqrt(s / n) / ext[axisB]
  }
  const stalkScore = (c, other) =>
    Math.min(tailSpread(c, other, -1), tailSpread(c, other, 1))
  const srcY = stalkScore(rest[0], rest[1]) < stalkScore(rest[1], rest[0]) ? rest[0] : rest[1]
  const srcX = srcY === rest[0] ? rest[1] : rest[0]
  const srcFor = [srcX, srcY, srcZ]
  // height sign: the stalk end points DOWN
  const signY = tailSpread(srcY, srcX, -1) < tailSpread(srcY, srcX, 1) ? 1 : -1
  // front/back sign: centroid of the lowest fifth of vertices leans
  // toward the cerebellum (back)
  let lowSum = 0
  let lowN = 0
  const yLow = signY > 0 ? min[srcY] + ext[srcY] * 0.2 : max[srcY] - ext[srcY] * 0.2
  for (let i = 0; i < positions.length; i += 3) {
    const yv = positions[i + srcY]
    if (signY > 0 ? yv < yLow : yv > yLow) {
      lowSum += positions[i + srcZ]
      lowN++
    }
  }
  const zC = (min[srcZ] + max[srcZ]) / 2
  const signZ = lowN && lowSum / lowN > zC ? -1 : 1
  const signs = [1, signY, signZ]
  const centre = [0, 1, 2].map((t) => (min[srcFor[t]] + max[srcFor[t]]) / 2)
  // meshes read a touch smaller than the procedural ellipsoid at the
  // same nominal width (flatter flanks, deeper sulci) — compensate a
  // little, and squash Y slightly: a full anatomical height (brainstem
  // included) otherwise towers over the frame
  const scale = (BRAIN_W * 1.04) / ext[srcX]
  const P = new Float32Array(positions.length)
  for (let i = 0; i < positions.length; i += 3) {
    for (let t = 0; t < 3; t++) {
      P[i + t] = (positions[i + srcFor[t]] - centre[t]) * scale * signs[t]
    }
    P[i + 1] *= 0.9
  }
  // Recentre vertically on the cerebrum (percentile band), so a long
  // brainstem doesn't drag the whole form off-centre.
  const hist = new Float32Array(200)
  let pMin = Infinity
  let pMax = -Infinity
  for (let i = 1; i < P.length; i += 3) {
    if (P[i] < pMin) pMin = P[i]
    if (P[i] > pMax) pMax = P[i]
  }
  for (let i = 1; i < P.length; i += 3) {
    hist[Math.min(199, Math.floor(((P[i] - pMin) / (pMax - pMin)) * 200))]++
  }
  const pct = (q) => {
    let acc = 0
    const total = P.length / 3
    for (let b = 0; b < 200; b++) {
      acc += hist[b]
      if (acc / total >= q) return pMin + ((b + 0.5) / 200) * (pMax - pMin)
    }
    return pMax
  }
  const yLo = pct(0.02)
  const yHi = pct(0.995)
  const yMid = (yLo + yHi) / 2
  for (let i = 1; i < P.length; i += 3) P[i] -= yMid
  const size = [ext[srcX] * scale, yHi - yLo, ext[srcZ] * scale]
  // slicing span = the true recentered Y range (brainstem included)
  const yMin = pMin - yMid
  const ySpan = pMax - pMin

  const tri = (f, k) => {
    const vi = faces[f + k] * 3
    return [P[vi], P[vi + 1], P[vi + 2]]
  }

  // --- contour loops: intersect every triangle with horizontal planes.
  // Triangles are bucketed by the planes their Y-extent spans, so even a
  // 200k-tri mesh slices quickly.
  const PLANES = 230
  const buckets = Array.from({ length: PLANES }, () => [])
  for (let f = 0; f < faces.length; f += 3) {
    const a = tri(f, 0)
    const b = tri(f, 1)
    const c = tri(f, 2)
    const lo = Math.min(a[1], b[1], c[1])
    const hi = Math.max(a[1], b[1], c[1])
    const i0 = Math.max(0, Math.floor(((lo - yMin) / ySpan) * PLANES))
    const i1 = Math.min(PLANES - 1, Math.ceil(((hi - yMin) / ySpan) * PLANES))
    for (let i = i0; i <= i1; i++) buckets[i].push(f)
  }
  const cut = (a, b, y, out) => {
    const d = b[1] - a[1]
    if (Math.abs(d) < 1e-9) return
    const t = (y - a[1]) / d
    if (t < 0 || t > 1) return
    out.push(a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t)
  }
  const contourSegs = []
  const MAXSEG_PER_PLANE = 780
  for (let i = 0; i < PLANES; i++) {
    const y = yMin + ((i + 0.5) / PLANES) * ySpan
    const segs = []
    for (const f of buckets[i]) {
      const a = tri(f, 0)
      const b = tri(f, 1)
      const c = tri(f, 2)
      const pts = []
      cut(a, b, y, pts)
      cut(b, c, y, pts)
      cut(c, a, y, pts)
      if (pts.length >= 6) segs.push(pts[0], pts[1], pts[2], pts[3], pts[4], pts[5])
    }
    // thin dense planes down to a cap (keeps the scanline rhythm even)
    if (segs.length / 6 > MAXSEG_PER_PLANE) {
      const stride = Math.ceil(segs.length / 6 / MAXSEG_PER_PLANE)
      for (let s = 0; s < segs.length; s += 6 * stride) contourSegs.push(...segs.slice(s, s + 6))
    } else contourSegs.push(...segs)
  }

  // --- area-weighted surface sampling for points + fibres
  const areas = new Float32Array(faces.length / 3)
  let areaSum = 0
  for (let f = 0, t = 0; f < faces.length; f += 3, t++) {
    const a = tri(f, 0)
    const b = tri(f, 1)
    const c = tri(f, 2)
    const ux = b[0] - a[0]
    const uy = b[1] - a[1]
    const uz = b[2] - a[2]
    const vx = c[0] - a[0]
    const vy = c[1] - a[1]
    const vz = c[2] - a[2]
    const ar = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
    areas[t] = ar
    areaSum += ar
  }
  const sampleTri = () => {
    let r = rand() * areaSum
    let t = 0
    while (t < areas.length - 1 && r > areas[t]) {
      r -= areas[t]
      t++
    }
    return t * 3
  }
  const bary = (f) => {
    const a = tri(f, 0)
    const b = tri(f, 1)
    const c = tri(f, 2)
    let u = rand()
    let v = rand()
    if (u + v > 1) {
      u = 1 - u
      v = 1 - v
    }
    return [
      a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v,
      a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v,
      a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * v,
      a,
      b,
      c,
    ]
  }
  const points = []
  const NP = 6000
  for (let i = 0; i < NP; i++) {
    const p = bary(sampleTri())
    points.push(p[0], p[1], p[2])
  }
  const fibreSegs = []
  const NF = 4200
  for (let i = 0; i < NF; i++) {
    const f = sampleTri()
    const [px, py, pz, a, b, c] = bary(f)
    // face normal
    const ex = b[0] - a[0]
    const ey = b[1] - a[1]
    const ez = b[2] - a[2]
    const fx = c[0] - a[0]
    const fy = c[1] - a[1]
    const fz = c[2] - a[2]
    let nx = ey * fz - ez * fy
    let ny = ez * fx - ex * fz
    let nz = ex * fy - ey * fx
    const nl = Math.hypot(nx, ny, nz) || 1
    nx /= nl
    ny /= nl
    nz /= nl
    // fibres run along the CONTOUR direction — the horizontal tangent
    // tangent = normal × up — so the texture flows with the scanlines
    // instead of scribbling against them
    let dx = -nz
    let dy = 0
    let dz = nx
    const tl = Math.hypot(dx, dy, dz)
    if (tl < 0.15) continue // near-horizontal face: no contour direction
    dx /= tl
    dy /= tl
    dz /= tl
    if (rand() < 0.5) {
      dx = -dx
      dz = -dz
    }
    const half = (0.05 + rand() * 0.05) / 2
    fibreSegs.push(
      px - dx * half, py - dy * half, pz - dz * half,
      px, py, pz,
      px, py, pz,
      px + dx * half, py + dy * half, pz + dz * half,
    )
  }
  const ptsArr = new Float32Array(points)
  return {
    source: 'mesh',
    contourSegs: new Float32Array(contourSegs),
    fibreSegs: new Float32Array(fibreSegs),
    points: ptsArr,
    coreSpots: pickCoreSpots(ptsArr),
    size,
  }
}

export async function loadBrainFromURL(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`brain OBJ fetch failed: ${res.status}`)
  const text = await res.text()
  return brainFromOBJ(text)
}
