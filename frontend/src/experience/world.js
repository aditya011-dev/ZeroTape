// The Experience world — one living organism behind every beat.
//
// A real brain (loaded OBJ mesh when available, procedural displaced
// ellipsoid until then — see brain-source.js) hangs centre-right,
// built from glowing horizontal contour lines + surface fibres. Six
// agent CORES glow on its surface. As the story scrolls, the brain
// UNRAVELS: every vertex carries a rope target, and the whole form
// streams down into six thick braided ROPES (ribbon strips with real
// width + helical fibre wraps), one per agent, each core riding
// inside its rope. Scroll drives per-rope state (glow / dim / fade /
// split / cross / flicker), cores flare on their agent's beat, a
// click fires a spark down the fibres.
//
// Atmosphere: in-shader deep-green radial world, three depths of
// parallax bokeh dust, faint orbital arcs, depth fog on the ropes.
// Hand-rolled WebGL1, no libraries, no post-processing — the bloom
// feel comes from layered additive halo passes.
//
// Brain geometry is swappable at runtime: world.setBrainData(data)
// rebuilds the strand buffers from any BrainData producer.

import { mulberry32 } from './brain-source'

const LIME = [0.749, 1.0, 0.235] // #BFFF3C — the Auditor
const ROPE_COLORS = [
  [0.725, 0.914, 0.525], // Dean — soft chartreuse
  [0.647, 0.871, 0.431], // Mentor
  [0.545, 0.831, 0.314], // Teacher — emerald
  [0.804, 0.898, 0.549], // Student — palest chartreuse #CDE58C
  [0.463, 0.788, 0.29], // Assistant — deep emerald
  LIME, // Auditor — signal lime, brightest
]
const EMERALD = [0.3, 0.82, 0.36] // unified brain green
const SPLIT_DIR = [-1, -0.72, -0.34, 0.34, 0.72, 1]
const CORE_SIZE = [1.75, 1.575, 1.6625, 1.575, 1.4875, 2.31] // ×1.4 again in beta.9 — the orbs are fibre knots now, not dots; Auditor largest
const CORE_HOME_Y = [0.62, 0.18, -0.3, 0.82, -0.68, 0.4]

const ROPE_TOP = 1.62
const ROPE_BOT = -1.78
const ROPE_R = 0.2 // beta.10: wider column — air (darkness) between the ropes
const TWIST = 2.05 // beta.10: longer, looser braid pitch, like hair in water
const SPIN_SPEED = 0.055
const HALF_H = 1.18

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const lerp = (a, b, k) => a + (b - a) * k
const smooth01 = (t) => {
  t = clamp(t, 0, 1)
  return t * t * (3 - 2 * t)
}

// Static rope centreline (before spin/tight/sway, applied in shader):
// returns [dx, dz] offset from the rope axis at height y.
function ropeCentreLocal(i, y) {
  const ang = i * (Math.PI / 3) + 0.5 + y * TWIST
  const r = ROPE_R * (i === 2 ? 1.16 : i === 5 ? 0.94 : 1)
  return [Math.cos(ang) * r, Math.sin(ang) * r]
}

/* ------------------------- the letter Z ------------------------------ */
// Finale formation: every fibre streams to a point on a giant Z drawn
// centre-frame. The Z box is derived ONLY from the viewport aspect, so
// buildStrandData (geometry) and layout() (core anchors) always agree.
function zLayout(aspect) {
  const halfW = aspect * HALF_H
  const s = clamp(halfW / 1.9, 0.34, 1)
  const cx = halfW > 1 ? 0.3 : halfW * 0.16
  return { cx, cy: 0.02, w: 1.24 * s, h: 1.52 * s, s }
}
// Stroke direction at arc parameter t (unit tangent): the top bar
// runs left→right, the diagonal runs down-left, the bottom bar
// left→right. The fibre band spreads perpendicular to this.
function zPathTangent(zl, t) {
  const diag = Math.hypot(zl.w, zl.h)
  const total = zl.w * 2 + diag
  let d = clamp(t, 0, 1) * total
  if (d < zl.w) return [1, 0]
  d -= zl.w
  if (d < diag) return [-zl.w / diag, -zl.h / diag]
  return [1, 0]
}
// Point at arc-length parameter t ∈ [0,1] along the three strokes:
// top bar (left→right), diagonal (top-right→bottom-left), bottom bar.
function zPathPoint(zl, t) {
  const diag = Math.hypot(zl.w, zl.h)
  const total = zl.w * 2 + diag
  let d = clamp(t, 0, 1) * total
  if (d < zl.w) return [zl.cx - zl.w / 2 + d, zl.cy + zl.h / 2]
  d -= zl.w
  if (d < diag) {
    const k = d / diag
    return [zl.cx + zl.w / 2 - k * zl.w, zl.cy + zl.h / 2 - k * zl.h]
  }
  d -= diag
  return [zl.cx - zl.w / 2 + d, zl.cy - zl.h / 2]
}
// Where the six cores rest on the finished letter (stroke corners and
// the diagonal's thirds), in the same agent order as everywhere else.
const Z_ANCHOR_LOCAL = [
  [-0.5, 0.5], // Dean — top-left corner
  [0.5, 0.5], // Mentor — top-right corner (diagonal start)
  [0.167, 0.167], // Teacher — diagonal, first third
  [-0.167, -0.167], // Student — diagonal, second third
  [-0.5, -0.5], // Dean's Assistant — bottom-left corner
  [0.5, -0.5], // Auditor — bottom-right: where the pen lands
]
function zAnchorWorld(zl, i) {
  const a = Z_ANCHOR_LOCAL[i]
  return [zl.cx + a[0] * zl.w, zl.cy + a[1] * zl.h, 0.06]
}

/* ----------------------------- geometry ------------------------------ */
// Strand vertex: aBrain(3) aRope(3) aColor(3) aData(4) aZ(3) aZS(1)
// aMisc(1) = 18. aMisc is a per-strand pulse seed (0 = no pulse):
// rope fibres carry a random seed so each strand pulses on its own
// phase/speed in the shader; everything else passes 0.
// aRope.x/z are offsets FROM THE ROPE AXIS (shader adds uAxisX).
// aData = [stagger, ropeIndex (-1 = static arc), along, sparkDist]
// aZ/aZS = the finale letter: world-space target point + arc parameter.

function buildStrandData(brain, W, H) {
  const rand = mulberry32(20240 + brain.contourSegs.length)
  const q = clamp(W / 1400, 0.45, 1)
  const line = []
  const size = brain.size
  const zl = zLayout(W / H)
  const push = (arr, bp, rp, col, stag, rope, along, dist, zp, zs, misc = 0) => {
    arr.push(
      bp[0], bp[1], bp[2],
      rp[0], rp[1], rp[2],
      col[0], col[1], col[2],
      stag, rope, along, dist,
      zp[0], zp[1], zp[2], zs, misc,
    )
  }
  // a Z target at arc parameter s: the point lands anywhere across a
  // BROAD BAND around the stroke — spread perpendicular to the stroke's
  // direction with a triangular falloff (dense core, feathered edges),
  // so the letter reads as a thick ribbon woven from fibres, not a
  // wire. `bandHalf` is the band's half-width in world units; callers
  // scale it by zl.s so the band keeps its proportion to the letter
  // at every viewport size.
  // A point ON the letter at arc parameter s, in a fixed lane
  // (perpendicular offset) at a fixed depth — the building block for
  // strands that run ALONG the strokes instead of ticking across them.
  const zPointAt = (s, off, depth) => {
    const p = zPathPoint(zl, s)
    const tg = zPathTangent(zl, s)
    return [p[0] - tg[1] * off, p[1] + tg[0] * off, depth]
  }
  // tighten the band near the stroke joints: a fibre whose arc
  // parameter sits on a corner must land ON the corner — with the
  // full band width it sprays past the joint (the bottom-right
  // corner dripped fibres below the bottom bar). The perpendicular
  // offset tapers toward the joint; mid-stroke keeps the full fat
  // band. The second joint sits at arc distance w + diag.
  const zTaper = (s, bandHalf) => {
    const diagLen = Math.hypot(zl.w, zl.h)
    const totalLen = zl.w * 2 + diagLen
    const arc = clamp(s, 0, 1) * totalLen
    const dJoint = Math.min(
      arc,
      Math.abs(arc - zl.w),
      Math.abs(arc - (zl.w + diagLen)),
      totalLen - arc,
    )
    return clamp(dJoint / (bandHalf * 1.5), 0.08, 1)
  }
  const zFor = (s, bandHalf) => {
    const p = zPathPoint(zl, s)
    const tg = zPathTangent(zl, s)
    // beta.10 fix: the pure triangular falloff piled most points into
    // the stroke core, where additive blending blew them out to
    // white — blend in a uniform component so the fill spreads
    // across the band and individual strands stay visible
    let off = ((rand() + rand() - 1) * 0.62 + (rand() * 2 - 1) * 0.38) * bandHalf
    off *= zTaper(s, bandHalf)
    return {
      pos: [p[0] - tg[1] * off, p[1] + tg[0] * off, (rand() - 0.5) * 0.09 * zl.s],
      s,
    }
  }
  const ropeTargetFor = (bx, by, bz, jitter) => {
    // which rope claims this brain vertex? by azimuth sector
    const az = Math.atan2(bz, bx)
    let sector = Math.round(((az - 0.5) / (Math.PI / 3)) % 6)
    if (sector < 0) sector += 6
    const ropeY = clamp(-0.2 + by * 2.9, ROPE_BOT + 0.1, ROPE_TOP - 0.05)
    const [dx, dz] = ropeCentreLocal(sector, ropeY)
    const jr = jitter * (0.35 + rand() * 0.65)
    const ja = rand() * Math.PI * 2
    return {
      pos: [dx + Math.cos(ja) * jr, ropeY, dz + Math.sin(ja) * jr * 0.8],
      rope: sector,
    }
  }
  // bottom-first dissolve (material pours out of the underside while
  // the crown keeps its form and rises), in coherent height bands —
  // only a whisper of randomness, so rings leave together, not torn
  const stagFor = (by) => clamp((by / size[1] + 0.5) * 0.78 + rand() * 0.1, 0, 1)

  // -- brain contours + fibres → strands that dissolve into ropes
  const addSegs = (segs, isContour) => {
    for (let s = 0; s < segs.length; s += 6) {
      const a = [segs[s], segs[s + 1], segs[s + 2]]
      const b = [segs[s + 3], segs[s + 4], segs[s + 5]]
      // ONE rope per segment (by midpoint): endpoints that straddle a
      // sector boundary must not tear the segment across two ropes
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]
      const rm = ropeTargetFor(mid[0], mid[1], mid[2], 0.034)
      const ra = { pos: ropeTargetFor(a[0], a[1], a[2], 0.034).pos, rope: rm.rope }
      const rb = { pos: ropeTargetFor(b[0], b[1], b[2], 0.034).pos, rope: rm.rope }
      ra.pos = rm.pos
      rb.pos = [
        rm.pos[0] + (b[0] - a[0]) * 0.35,
        rm.pos[1] + (b[1] - a[1]) * 0.9,
        rm.pos[2] + (b[2] - a[2]) * 0.35,
      ]
      const mkCol = (rope) => {
        const rc = ROPE_COLORS[rope]
        const m = isContour ? 0.34 : 0.42
        return [
          EMERALD[0] + (rc[0] - EMERALD[0]) * m,
          EMERALD[1] + (rc[1] - EMERALD[1]) * m,
          EMERALD[2] + (rc[2] - EMERALD[2]) * m,
        ]
      }
      const da = Math.hypot(a[0], a[1], a[2]) / 0.85
      const db = Math.hypot(b[0], b[1], b[2]) / 0.85
      const sm = stagFor(mid[1]) // one stagger per segment: never torn mid-morph
      // along = -1 flags brain material: it dims hard once it has become
      // rope filler, so the ribbons + rope fibres carry the rope state.
      // Finale: both endpoints share one lane across the band and a
      // short span ALONG the stroke (beta.10 fix: independent zFor
      // calls landed segments as cross-stroke ticks whose dense core
      // stacked to white; a shared lane + an along-path span makes
      // every segment a short run tracing the letter, like the rope
      // strands and the reference letter's fibres). Spans that straddle a
      // joint simply bend around it, following the path.
      const zs = rand()
      const zLane = (rand() + rand() - 1) * 0.088 * zl.s * zTaper(zs, 0.088 * zl.s)
      const zDep = (rand() - 0.5) * 0.09 * zl.s
      const zSpan = 0.014 + rand() * 0.014
      const zsA = clamp(zs - zSpan / 2, 0, 1)
      const zsB = clamp(zs + zSpan / 2, 0, 1)
      const za = { pos: zPointAt(zsA, zLane, zDep), s: zsA }
      const zb = { pos: zPointAt(zsB, zLane, zDep), s: zsB }
      push(line, a, ra.pos, mkCol(ra.rope), sm, ra.rope, -1, da, za.pos, za.s)
      push(line, b, rb.pos, mkCol(rb.rope), sm, rb.rope, -1, db, zb.pos, zb.s)
    }
  }
  addSegs(brain.contourSegs, true)
  addSegs(brain.fibreSegs, false)

  // -- brain surface points (halo texture + core sparkle): stored as
  // zero-length segments so the points pass can reuse this buffer.
  for (let i = 0; i < brain.points.length; i += 3) {
    const p = [brain.points[i], brain.points[i + 1], brain.points[i + 2]]
    const rt = ropeTargetFor(p[0], p[1], p[2], 0.05)
    // underside / brainstem points render dimmer — bright dots hanging
    // below the silhouette read as drips, not anatomy
    const lowDim = p[1] < -0.42 ? 0.35 : 1
    const col = [
      (EMERALD[0] * 0.9 + 0.08) * lowDim,
      (EMERALD[1] * 0.95 + 0.05) * lowDim,
      EMERALD[2] * 0.9 * lowDim,
    ]
    const zp = zFor(rand(), 0.115 * zl.s)
    // pushed TWICE: a true zero-length segment. A single push would
    // pair this vertex with the NEXT point in the LINES draw and
    // string a long chord between two unrelated surface points —
    // invisible inside the brain's volume, glaring once the fibres
    // collapse onto the letter's open strokes.
    push(line, p, rt.pos, col, stagFor(p[1]), rt.rope, -1, Math.hypot(p[0], p[1], p[2]) / 0.85, zp.pos, zp.s)
    push(line, p, rt.pos, col, stagFor(p[1]), rt.rope, -1, Math.hypot(p[0], p[1], p[2]) / 0.85, zp.pos, zp.s)
  }

  // -- rope fibres: long loose strands around each rope's
  // centreline. Three layers (counts from beta.9; beta.10 loosened
  // them toward the reference close-up): main strands on a long pitch, a
  // finer counter-drift layer, and wide slow FLOW strands. Every
  // strand additionally sways across its neighbours and breathes
  // radially (see addWrapLayer), so the rope reads as separate
  // flowing strands with darkness between them. Together: 26 + 16
  // + 8 = 50 individually drawn strands per rope, each with its
  // own colour variance and its own pulse seed (aMisc).
  const anchorFor = (i, jr) => {
    const az = i * (Math.PI / 3) + 0.5
    const dir = [Math.cos(az) * 0.55, -0.82, Math.sin(az) * 0.55 + 0.3]
    const dl = Math.hypot(dir[0], dir[1], dir[2])
    return [
      ((dir[0] / dl) * size[0]) / 2 * 0.94 + (rand() - 0.5) * jr,
      ((dir[1] / dl) * size[1]) / 2 * 0.94 + (rand() - 0.5) * jr,
      ((dir[2] / dl) * size[2]) / 2 * 0.94 + (rand() - 0.5) * jr,
    ]
  }
  const addWrapLayer = (i, per, wr, twistRate, colMul, pts) => {
    for (let f = 0; f < per; f++) {
      const phase = (f / per) * Math.PI * 2 + i * 1.7 + twistRate
      const anchor = anchorFor(i, 0.09)
      const rc = ROPE_COLORS[i]
      // per-strand brightness variance — no two strands alike; the
      // range now reaches well DOWN (beta.10): in the reference study
      // most strands are dim and only a few burn bright
      const vm = colMul * (0.5 + rand() * 0.8)
      const col = [rc[0] * vm, rc[1] * vm, rc[2] * vm]
      const seed = 0.15 + rand() * 0.85 // this strand's pulse seed
      const baseStag = 0.06 + rand() * 0.1 // one stagger per fibre, graded by station below
      // beta.10 — the strand is a long loose curve, not a fixed
      // helical lane: its own radius, a slow S-sway that carries it
      // across its neighbours over long spans, and a gentle radial
      // breathing — the rope opens into separate flowing strands
      // with darkness between them (hair in water, not a tube)
      const rMul = 0.75 + rand() * 0.9
      const swayFreq = 1.3 + rand() * 1.3
      const swayAmp = 0.55 + rand() * 0.85
      const swayPh = rand() * Math.PI * 2
      const breathePh = rand() * Math.PI * 2
      // beta.10 — this fibre's run on the finale letter: an arc span
      // of the Z path that its stations will TRACE in order, in a
      // fixed lane across the bundle at a fixed depth — the letter
      // is built from rope strands flowing along the strokes (the
      // the reference letter construction), with frayed tips (station loop below)
      const zSpan = 0.13 + rand() * 0.11
      const zStart = rand() * (1 - zSpan)
      // beta.10 fix: flatten the lane distribution a touch (same max
      // width) so the strands fill the stroke width instead of
      // piling into its core, where they stacked to white
      const zLane = ((rand() + rand() - 1) * 0.65 + (rand() * 2 - 1) * 0.35) * 0.105 * zl.s
      const zDepth = (rand() - 0.5) * 0.1 * zl.s
      const zLoose = 0.4 + rand() * 0.6
      let prev = null
      for (let j = 0; j < pts; j++) {
        const t = j / (pts - 1)
        const y = ROPE_TOP + (ROPE_BOT - ROPE_TOP) * t
        const [cx, cz] = ropeCentreLocal(i, y)
        // tangent + binormal for the helical wrap
        const e = 0.02
        const [ax, az] = ropeCentreLocal(i, y + e)
        let tx = ax - cx
        let tz = az - cz
        let ty = e
        const tl = Math.hypot(tx, ty, tz)
        tx /= tl
        ty /= tl
        tz /= tl
        // width dir W = normalize(cross(T, +Z)) = (ty, -tx, 0)
        let wx = ty
        let wy = -tx
        const wl = Math.hypot(wx, wy) || 1
        wx /= wl
        wy /= wl
        // binormal B = T × W
        const bx = ty * 0 - tz * wy
        const by = tz * wx - tx * 0
        const bz = tx * wy - ty * wx
        const wa = y * twistRate + phase + Math.sin(y * swayFreq + swayPh) * swayAmp
        const wrT = wr * rMul * (1 + 0.38 * Math.sin(y * 1.15 + breathePh))
        const p = [
          cx + Math.cos(wa) * wrT * wx + Math.sin(wa) * wrT * bx,
          y + Math.cos(wa) * wrT * wy + Math.sin(wa) * wrT * by,
          cz + Math.cos(wa) * wrT * 0 + Math.sin(wa) * wrT * bz,
        ]
        // brain-state form: a short tendril descending from the anchor
        // (per-station stem, like the ribbons) + a stagger that grows
        // along the fibre — mid-morph the fibre stretches along its own
        // length instead of fanning/tearing from a single point
        // the letter target: station t maps IN ORDER onto this
        // fibre's arc span, so the formed letter is traced by long
        // strands running along the strokes. Near the strand's own
        // tips the target frays — the lane widens, the arc jitters,
        // the depth scatters — loose rope ends, like the reference
        // letter's splayed tips.
        const tipK = 1 - clamp(Math.min(t, 1 - t) / 0.14, 0, 1)
        const fray = tipK * tipK * zLoose
        const sRaw = zStart + t * zSpan
        // near the letter's own two ends the strokes run horizontal,
        // so sideways fray piles a strand's last stations into a
        // vertical fountain at the corner — tame the perpendicular
        // scatter there; the tips splay ALONG the stroke instead
        const pe = clamp(Math.min(sRaw, 1 - sRaw) / 0.035, 0, 1)
        const sideFray = fray * (0.15 + 0.85 * pe)
        const zs = clamp(sRaw + (rand() - 0.5) * 0.02 * fray, 0, 1)
        const zOff = zLane * (1 + 0.5 * sideFray) + (rand() - 0.5) * 0.05 * zl.s * sideFray
        const zp = {
          pos: zPointAt(zs, zOff, zDepth + (rand() - 0.5) * 0.03 * zl.s * fray),
          s: zs,
        }
        const vert = {
          bp: [
            anchor[0] * (1 - t * 0.3),
            anchor[1] - t * 0.3,
            anchor[2] * (1 - t * 0.3),
          ],
          pos: p,
          stag: baseStag + t * 0.3,
          along: t,
          dist: t * 1.18,
          zp,
          misc: seed,
        }
        if (prev) {
          push(line, prev.bp, prev.pos, col, prev.stag, i, prev.along, prev.dist, prev.zp.pos, prev.zp.s, prev.misc)
          push(line, vert.bp, vert.pos, col, vert.stag, i, vert.along, vert.dist, vert.zp.pos, vert.zp.s, vert.misc)
        }
        prev = vert
      }
    }
  }
  const ptsMain = W < 700 ? 46 : 64
  const ptsFine = W < 700 ? 36 : 48
  for (let i = 0; i < 6; i++) {
    addWrapLayer(i, Math.round(26 * q), 0.052, 4.8, 1, ptsMain) // main strands — long pitch now
    addWrapLayer(i, Math.round(16 * q), 0.034, -3.6, 0.8, ptsFine) // fine counter-drift
    addWrapLayer(i, Math.round(8 * q), 0.085, 1.5, 0.92, ptsMain) // flow strands — widest, slowest
  }

  // -- orbital arcs: vast faint circles sweeping off-frame (static).
  const arcDefs = [
    { cx: -1.9, cy: 0.3, r: 2.6, a0: -0.4, a1: 1.9 },
    { cx: 2.4, cy: -0.5, r: 3.1, a0: 2.2, a1: 4.4 },
    { cx: 0.4, cy: 1.9, r: 2.9, a0: 3.4, a1: 5.6 },
  ]
  for (const arc of arcDefs) {
    const N = 110
    let prev = null
    for (let j = 0; j <= N; j++) {
      const a = arc.a0 + ((arc.a1 - arc.a0) * j) / N
      const p = [arc.cx + Math.cos(a) * arc.r, arc.cy + Math.sin(a) * arc.r, -0.4]
      if (prev) {
        // arcs are scenery: aZS = 9 means they never join the letter
        push(line, prev, prev, [0.35, 0.75, 0.4], 0, -1, 0, 0, prev, 9)
        push(line, p, p, [0.35, 0.75, 0.4], 0, -1, 0, 0, p, 9)
      }
      prev = p
    }
  }
  return { lineVerts: new Float32Array(line) }
}

// Ribbon vertex: aBrain(3) aRope(3) aColor(3) aData(4) aEdge(1) = 14.
function buildRibbonData(brain, W) {
  const rand = mulberry32(777)
  const q = clamp(W / 1400, 0.45, 1)
  const stations = W < 700 ? 72 : 118
  const verts = []
  const ranges = {}
  const size = brain.size
  const anchorFor = (i) => {
    const az = i * (Math.PI / 3) + 0.5
    const dir = [Math.cos(az) * 0.55, -0.82, Math.sin(az) * 0.55 + 0.3]
    const dl = Math.hypot(dir[0], dir[1], dir[2])
    return [
      ((dir[0] / dl) * size[0]) / 2 * 0.9,
      ((dir[1] / dl) * size[1]) / 2 * 0.9,
      ((dir[2] / dl) * size[2]) / 2 * 0.9,
    ]
  }
  const buildLayer = (halfW, key) => {
    const start = verts.length / 14
    for (let i = 0; i < 6; i++) {
      const anchor = anchorFor(i)
      const col = ROPE_COLORS[i]
      const hw = halfW * (i === 2 ? 1.35 : i === 5 ? 1.1 : 1)
      const stag = 0.08 + rand() * 0.12
      let prevL = null
      let prevR = null
      for (let j = 0; j <= stations; j++) {
        const t = j / stations
        const y = ROPE_TOP + (ROPE_BOT - ROPE_TOP) * t
        const [cx, cz] = ropeCentreLocal(i, y)
        const e = 0.02
        const [ax, az] = ropeCentreLocal(i, y + e)
        let tx = ax - cx
        let tz = az - cz
        let ty = e
        const tl = Math.hypot(tx, ty, tz) || 1
        tx /= tl
        ty /= tl
        tz /= tl
        // camera-facing width dir: W = normalize(cross(T, +Z)) = (ty, -tx, 0)
        const wl = Math.hypot(ty, tx) || 1
        const wx = ty / wl
        const wy = -tx / wl
        // width envelope: ropes taper at the very top, swell mid-body
        const env = 0.55 + 0.45 * Math.sin(Math.PI * clamp(t * 1.04, 0, 1))
        const L = [cx - wx * hw * env, y - wy * hw * env, cz]
        const R = [cx + wx * hw * env, y + wy * hw * env, cz]
        // per-station stagger + a "stem" anchor that descends toward the
        // column: the ribbon GROWS out of the brain instead of fanning
        // from a single point mid-morph
        const stagJ = stag + t * 0.3
        const anchorJ = [
          anchor[0] * (1 - t * 0.3),
          anchor[1] - t * 0.32,
          anchor[2] * (1 - t * 0.3),
        ]
        const mk = (p, edge) => [
          anchorJ[0], anchorJ[1], anchorJ[2],
          p[0], p[1], p[2],
          col[0], col[1], col[2],
          stagJ, i, t, t * 1.18, edge,
        ]
        const vL = mk(L, -1)
        const vR = mk(R, 1)
        if (prevL) {
          verts.push(...prevL, ...prevR, ...vL, ...prevR, ...vR, ...vL)
        }
        prevL = vL
        prevR = vR
      }
    }
    ranges[key] = { start, count: verts.length / 14 - start }
  }
  buildLayer(0.115, 'halo')
  buildLayer(0.052, 'core')
  return { verts: new Float32Array(verts), ranges }
}

function buildDust(W) {
  const rand = mulberry32(99)
  const q = clamp(W / 1400, 0.45, 1)
  const pts = []
  const layers = [
    { n: Math.round(80 * q), size: [1.5, 3.2], alpha: [0.08, 0.2], depth: 0.15 },
    { n: Math.round(60 * q), size: [3, 7], alpha: [0.1, 0.25], depth: 0.5 },
    { n: Math.round(26 * q), size: [10, 34], alpha: [0.07, 0.17], depth: 0.9 },
  ]
  for (const L of layers) {
    for (let i = 0; i < L.n; i++) {
      const tint = rand() < 0.12 ? 2 : rand() < 0.45 ? 1 : 0 // rare amber, some pale
      pts.push(
        (rand() * 2 - 1) * 1.15, // x in uv-ish space, scaled by halfW in shader
        (rand() * 2 - 1) * 1.1,
        L.depth,
        L.size[0] + rand() * (L.size[1] - L.size[0]),
        L.alpha[0] + rand() * (L.alpha[1] - L.alpha[0]),
        tint,
        rand(),
      )
    }
  }
  // giant ambient glow motes behind the organism
  for (let i = 0; i < 6; i++) {
    pts.push(0.18 + (rand() - 0.5) * 0.7, (rand() - 0.5) * 0.9, 0.3, 300 + rand() * 200, 0.032 + rand() * 0.02, 3, rand())
  }
  return new Float32Array(pts) // stride 7: pos(2) depth size alpha tint seed
}

/* --------------------------- core knots ------------------------------ */
// Knot vertex: aLocal(3) aInfo(4) = 7 floats.
// aInfo = [coreIndex, loopPhase, alongLoop, brightnessJitter].
// Each agent core is a small spherical bundle of fibre loops —
// dozens of short curved line segments on varied tilted planes
// around the centre — drawn by the KNOT program and positioned
// per-frame from the very corePos the sprite heart uses. At a 100%
// crop a core reads as a woven knot of fibre with a glowing heart
// inside, not a plain glow dot.
function buildKnotData(W) {
  const rand = mulberry32(4242)
  const loopsPer = W < 700 ? 20 : 30
  const SEG = 12
  const verts = []
  for (let i = 0; i < 6; i++) {
    for (let l = 0; l < loopsPer; l++) {
      // a random loop plane: normal n, in-plane basis (u, v)
      const th = rand() * Math.PI * 2
      const zz = rand() * 2 - 1
      const rr = Math.sqrt(Math.max(0, 1 - zz * zz))
      const n = [rr * Math.cos(th), zz, rr * Math.sin(th)]
      const a = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
      let u = [
        a[1] * n[2] - a[2] * n[1],
        a[2] * n[0] - a[0] * n[2],
        a[0] * n[1] - a[1] * n[0],
      ]
      const ul = Math.hypot(u[0], u[1], u[2]) || 1
      u = [u[0] / ul, u[1] / ul, u[2] / ul]
      const v = [
        n[1] * u[2] - n[2] * u[1],
        n[2] * u[0] - n[0] * u[2],
        n[0] * u[1] - n[1] * u[0],
      ]
      const rad = 0.78 + rand() * 0.3 // loop radius jitter — a woven ball, not a wire sphere
      const off = (rand() - 0.5) * 0.16 // loop centre offset from the core centre
      const phase = rand()
      const bri = 0.65 + rand() * 0.55
      let prev = null
      for (let j = 0; j <= SEG; j++) {
        const ang = (j / SEG) * Math.PI * 2
        const ca = Math.cos(ang) * rad
        const sa = Math.sin(ang) * rad
        const p = [
          u[0] * ca + v[0] * sa + n[0] * off,
          u[1] * ca + v[1] * sa + n[1] * off,
          u[2] * ca + v[2] * sa + n[2] * off,
        ]
        const vert = { p, along: j / SEG, bri: bri * (0.9 + rand() * 0.2) }
        if (prev) {
          verts.push(...prev.p, i, phase, prev.along, prev.bri)
          verts.push(...vert.p, i, phase, vert.along, vert.bri)
        }
        prev = vert
      }
    }
  }
  return new Float32Array(verts)
}

/* ------------------------------ shaders ------------------------------ */

const BG_VS = `
attribute vec2 aPos;
varying vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }
`
const BG_FS = `
precision highp float;
varying vec2 vUv;
uniform float uAspect;
void main() {
  vec2 p = vec2(vUv.x * uAspect, vUv.y);
  vec2 c = vec2(0.58 * uAspect, 0.44);
  float d = distance(p, c);
  vec3 centre = vec3(0.082, 0.216, 0.157);
  vec3 mid = vec3(0.035, 0.110, 0.082);
  vec3 edge = vec3(0.010, 0.028, 0.020);
  vec3 col = mix(centre, mid, smoothstep(0.05, 0.62, d));
  col = mix(col, edge, smoothstep(0.55, 1.25, d));
  // faint warm-green bloom behind the organism
  col += vec3(0.012, 0.038, 0.020) * exp(-d * d * 2.6);
  gl_FragColor = vec4(col, 1.0);
}
`

const STRAND_VS = `
attribute vec3 aBrain;
attribute vec3 aRope;
attribute vec3 aColor;
attribute vec4 aData;
attribute vec3 aZ;
attribute float aZS;
attribute float aMisc;
uniform float uTime;
uniform float uUnravel;
uniform vec2 uMouse;
uniform float uMouseOn;
uniform vec2 uVelVec;
uniform float uSparkT;
uniform float uGlobal;
uniform vec2 uBrainC;
uniform float uRise;
uniform vec2 uRot;
uniform float uAxisX;
uniform float uSpin;
uniform float uTight;
uniform float uOrbitAmp;
uniform float uOrbitA;
uniform float uMode;
uniform float uPx;
uniform float uHalfW;
uniform float uHalfH;
uniform float uBrainBoost;
uniform float uBrainScale;
uniform float uGlow[6];
uniform float uDim[6];
uniform float uFade[6];
uniform float uSplit[6];
uniform float uCross[6];
uniform float uFlicker[6];
uniform float uSplitDir[6];
uniform float uXOff;
uniform float uZ;
uniform float uZDraw;
uniform float uZGlow;
uniform vec3 uBurnPos;
uniform float uBurn;
uniform float uBurnRad;
varying vec3 vColor;
varying float vBright;
varying float vFog;
vec3 rotY(vec3 p, float a) {
  float c = cos(a); float s = sin(a);
  return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
}
vec3 rotX(vec3 p, float a) {
  float c = cos(a); float s = sin(a);
  return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z);
}
void main() {
  float rope = aData.y;
  float u = smoothstep(aData.x * 0.6, aData.x * 0.6 + 0.55, uUnravel * 1.15);
  vec3 pos;
  float bright;
  float bodyMask = 0.0;
  if (rope < -0.5) {
    pos = aRope;
    bright = 0.11 * uGlobal;
  } else {
    int r = int(rope + 0.5);
    // brain form
    vec3 bp = aBrain * uBrainScale * (1.0 + 0.012 * sin(uTime * 0.55));
    bp = rotY(bp, uRot.x);
    bp = rotX(bp, uRot.y);
    vec3 brainW = bp + vec3(uBrainC, 0.0);
    brainW.y += uUnravel * uRise;
    // rope form
    vec3 rp = aRope;
    float cs = cos(uSpin);
    float sn = sin(uSpin);
    vec2 dxz = vec2(rp.x, rp.z) * (1.0 - 0.30 * uTight);
    rp.x = cs * dxz.x - sn * dxz.y;
    rp.z = sn * dxz.x + cs * dxz.y;
    float env = sin(3.14159 * aData.z);
    rp.x += uSplitDir[r] * uSplit[r] * env * 0.4;
    rp.x += uCross[r] * env;
    rp.x += sin(uTime * 0.35 + rp.y * 1.4 + rope * 1.9) * 0.014;
    rp.z += cos(uTime * 0.28 + rp.y * 1.1 + rope * 2.6) * 0.010;
    vec3 ropeW = vec3(uAxisX + rp.x, rp.y, rp.z);
    pos = mix(brainW, ropeW, u);
    // curved flight: sag + pull toward the axis mid-morph — the brain
    // POURS into the strands instead of streaking in straight lines
    float sagW = sin(u * 3.14159);
    pos.y -= sagW * (0.10 + distance(brainW, ropeW) * 0.16);
    pos.x += sagW * (uAxisX - brainW.x) * 0.22;
    // brightness
    float fadeEff = mix(1.0, max(uFade[r], 0.03), u);
    bright = uGlobal * uDim[r] * (0.17 + 0.92 * uGlow[r]) * fadeEff;
    // rope fibres stay quiet inside the brain (their dangling tendrils
    // must not comb out below the silhouette); brain material does not
    float brainMatPre = step(aData.z, -0.5);
    bright *= mix(mix(0.45, 1.0, u), 0.9, brainMatPre);
    // brain material is texture in the brain and mere filler inside the
    // ropes — dim it hard as the morph completes (keeps the column from
    // saturating into a solid mass; the ribbons carry the rope read)
    float brainMat = brainMatPre;
    bright *= mix(1.0, 0.11, u * brainMat);
    // hero presence: brain material burns brighter while it is still
    // brain (fades out across the morph; rope fibres never see it)
    bright *= 1.0 + uBrainBoost * brainMat * (1.0 - u);
    bodyMask = brainMat * (1.0 - u);
    bright *= 0.86 + 0.14 * sin(uTime * 0.6 + aData.x * 31.0 + rope * 2.0);
    float fl = uFlicker[r];
    bright *= 1.0 - fl * (0.45 + 0.55 * abs(sin(uTime * 25.0 + aData.x * 47.0)));
    // broad travelling shimmer shared by the whole rope — kept
    // faint in beta.10 so individual strands stay separate
    bright += pow(0.5 + 0.5 * sin(aData.w * 30.0 - uTime * 2.3 + rope * 2.1), 8.0) * 0.05 * u;
    // per-strand light pulses — the signature move: a bright dash
    // racing along ONE strand, every strand on its own phase and
    // speed (aMisc is the strand's seed; 0 = no pulse). Rope fibres
    // only (along >= 0); they wake as the brain unravels (× u).
    // Beta.10: tighter and stronger — the dashes must read against
    // the darker, ribbon-free rope.
    if (aMisc > 0.001 && aData.z > -0.5) {
      float pph = fract(aMisc * 7.31) * 6.28318;
      float psp = 1.2 + fract(aMisc * 3.77) * 1.4;
      float pu = pow(0.5 + 0.5 * sin(aData.w * 24.0 - uTime * psp + pph), 16.0);
      bright += pu * 0.95 * u;
    }
    // orbiting hotspot in the resolution
    vec2 hot = uBrainC + vec2(cos(uOrbitA) * 0.55, sin(uOrbitA) * 0.4);
    bright += uOrbitAmp * exp(-pow(distance(pos.xy, hot), 2.0) * 4.0) * 0.35;
  }
  // pointer light
  vec2 dm = uMouse - pos.xy;
  float dist = length(dm * vec2(1.0, 1.3));
  float infl = smoothstep(0.66, 0.0, dist) * uMouseOn;
  pos.xy += uVelVec * infl * 0.06;
  if (dist > 0.001) pos.xy += (dm / dist) * infl * 0.014;
  bright += infl * 0.5;
  // click / scripted spark racing from crown to roots
  if (uSparkT >= 0.0) {
    float w = aData.w - uSparkT * 1.45;
    bright += exp(-w * w * 26.0) * 1.05 * max(0.0, 1.0 - uSparkT * 0.45);
  }
  // finale: stream into the letter Z (all non-arc material; aZS = 9
  // marks scenery that never joins). Formation is scroll-driven:
  // a fibre lands once the draw head has passed its arc parameter.
  float zMixF = 0.0;
  if (uZ > 0.001 && rope > -0.5) {
    // pen front: uZDraw runs 8% long so the LAST fibres (aZS = 1)
    // still land fully — a smoothstep window centred on aZS would
    // leave the letter's tail forever half-formed
    float fw = clamp((uZDraw * 1.08 - aZS) / 0.07, 0.0, 1.0);
    float formed = fw * fw * (3.0 - 2.0 * fw);
    zMixF = uZ * formed;
    if (zMixF > 0.001) {
      pos = mix(pos, aZ, zMixF);
      // beta.10 fix: the letter blew out to hot white — every vertex
      // carried the same ~1.0 brightness while three populations
      // (rope strand runs, brain-material runs, surface points)
      // stack additively across the band. Cap the base, vary it per
      // strand, and run the dense brain-material filler (aData.z
      // < 0) much dimmer than the rope strands that trace the
      // strokes — green strands stay countable across the full
      // stroke width, like the reference letter. The draw-head flash is
      // tamed to a shimmer so the pen front never blows out either.
      float zVar = 0.8 + 0.4 * fract(aData.x * 7.31 + aZS * 3.7);
      float zPop = mix(0.34, 1.0, step(-0.5, aData.z));
      float zb = uGlobal * uZGlow * 0.42 * zPop * zVar
        * (0.9 + 0.18 * sin(uTime * 0.7 + aZS * 24.0));
      float head = exp(-pow((uZDraw * 1.08 - aZS) * 7.0, 2.0)) * step(aZS, uZDraw * 1.08 + 0.04);
      // the head is centred past the path's end (1.08), so at full
      // draw it would otherwise leave a permanent hot spot on the
      // letter's tail — fade it out as the draw completes
      zb += head * 0.5 * uZ * (1.0 - smoothstep(0.97, 1.0, uZDraw));
      bright = mix(bright, zb, zMixF);
    }
  }
  // the burn: fibres near the flaring core catch fire — distance
  // falloff keeps it a local fire inside a green world
  float bw = 0.0;
  if (uBurn > 0.001) {
    float bd = distance(pos, uBurnPos);
    bw = uBurn * (1.0 - smoothstep(uBurnRad * 0.3, uBurnRad, bd));
    bright *= 1.0 + bw * 0.9;
  }
  // depth shading + fog
  bright *= 0.36 + 0.88 * smoothstep(-1.05, 1.05, pos.z);
  // body pass (uMode 2): only brain material, only while it is brain
  if (uMode > 1.5) bright *= bodyMask;
  vFog = smoothstep(0.12, -0.85, pos.z);
  // gentle perspective
  pos.xy *= 1.0 + pos.z * 0.085;
  vColor = aColor;
  if (zMixF > 0.001) {
    vec3 zGrad = mix(vec3(0.30, 0.82, 0.36), vec3(0.749, 1.0, 0.235), aZS);
    // beta.10 fix: gentler gradient mix — at full strength the
    // tail's lime (high red) stacked into a pale yellow-white
    // channel; the letter should stay green like the reference
    vColor = mix(vColor, zGrad, zMixF * 0.27);
  }
  if (bw > 0.001) {
    vec3 burnRamp = mix(vec3(1.0, 0.50, 0.10), vec3(1.0, 0.20, 0.02), clamp(bw * 1.35, 0.0, 1.0));
    vColor = mix(vColor, burnRamp, clamp(bw, 0.0, 1.0) * 0.95);
  }
  vBright = bright;
  gl_Position = vec4(pos.x / uHalfW + uXOff, pos.y / uHalfH, 0.0, 1.0);
  if (uMode > 0.5) {
    float ps = uPx * (3.2 + 6.0 * min(bright, 1.3) / 1.3) * (0.7 + 0.6 * fract(aData.x * 7.31));
    if (aData.y > -0.5) {
      ps *= mix(1.0, 0.45, u * step(aData.z, -0.5));
      // brain state: smaller, tighter dots — fine striations that read
      // as individual fibres, not a soft halo (glow stays in the lines)
      ps *= 1.0 - 0.44 * step(aData.z, -0.5) * (1.0 - u);
      // beta.10: rope fibres shed their soft glow dots as they form —
      // thin lines carry the rope now, not haloes (the darkness
      // between strands lives here as much as in the geometry)
      if (aData.z > -0.5) ps *= mix(1.0, 0.5, u);
      // beta.10 fix: in the letter the points pass piles soft glow
      // into the stroke cores — shrink the sprites as fibres form
      // so the LINES carry the letter, not a halo stack
      ps *= 1.0 - 0.5 * zMixF;
    }
    gl_PointSize = ps;
  }
}
`

const STRAND_FS = `
precision highp float;
varying vec3 vColor;
varying float vBright;
varying float vFog;
uniform float uIntensity;
uniform float uMode;
uniform vec3 uTint;
uniform sampler2D uSprite;
void main() {
  float a = 1.0;
  if (uMode > 0.5) a = texture2D(uSprite, gl_PointCoord).a;
  vec3 col = mix(vColor * uTint, vec3(0.05, 0.16, 0.11), vFog * 0.5);
  gl_FragColor = vec4(col * vBright * uIntensity * a * (1.0 - vFog * 0.3), 1.0);
}
`

const RIBBON_VS = `
attribute vec3 aBrain;
attribute vec3 aRope;
attribute vec3 aColor;
attribute vec4 aData;
attribute float aEdge;
uniform float uTime;
uniform float uUnravel;
uniform vec2 uMouse;
uniform float uMouseOn;
uniform float uSparkT;
uniform float uGlobal;
uniform vec2 uBrainC;
uniform float uRise;
uniform vec2 uRot;
uniform float uAxisX;
uniform float uSpin;
uniform float uTight;
uniform float uHalfW;
uniform float uHalfH;
uniform float uBrainScale;
uniform float uGlow[6];
uniform float uDim[6];
uniform float uFade[6];
uniform float uSplit[6];
uniform float uCross[6];
uniform float uFlicker[6];
uniform float uSplitDir[6];
uniform float uXOff;
uniform float uZ;
uniform float uZDraw;
uniform vec3 uBurnPos;
uniform float uBurn;
uniform float uBurnRad;
varying vec3 vColor;
varying float vBright;
varying float vFog;
varying float vEdge;
vec3 rotY(vec3 p, float a) {
  float c = cos(a); float s = sin(a);
  return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
}
vec3 rotX(vec3 p, float a) {
  float c = cos(a); float s = sin(a);
  return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z);
}
void main() {
  int r = int(aData.y + 0.5);
  float u = smoothstep(aData.x * 0.6, aData.x * 0.6 + 0.55, uUnravel * 1.15);
  vec3 bp = aBrain * uBrainScale * (1.0 + 0.012 * sin(uTime * 0.55));
  bp = rotY(bp, uRot.x);
  bp = rotX(bp, uRot.y);
  vec3 brainW = bp + vec3(uBrainC, 0.0);
  brainW.y += uUnravel * uRise;
  vec3 rp = aRope;
  float cs = cos(uSpin);
  float sn = sin(uSpin);
  vec2 dxz = vec2(rp.x, rp.z) * (1.0 - 0.30 * uTight);
  rp.x = cs * dxz.x - sn * dxz.y;
  rp.z = sn * dxz.x + cs * dxz.y;
  float env = sin(3.14159 * aData.z);
  rp.x += uSplitDir[r] * uSplit[r] * env * 0.4;
  rp.x += uCross[r] * env;
  rp.x += sin(uTime * 0.35 + rp.y * 1.4 + aData.y * 1.9) * 0.014;
  vec3 ropeW = vec3(uAxisX + rp.x, rp.y, rp.z);
  // width collapses while the ribbon still lives inside the brain
  vec3 pos = mix(brainW, ropeW, u);
  float sagR = sin(u * 3.14159);
  pos.y -= sagR * (0.10 + distance(brainW, ropeW) * 0.16);
  pos.x += sagR * (uAxisX - brainW.x) * 0.22;
  float fadeEff = mix(1.0, max(uFade[r], 0.03), u);
  float bright = uGlobal * uDim[r] * (0.15 + 0.95 * uGlow[r]) * fadeEff;
  bright *= 1.0 - uFlicker[r] * (0.45 + 0.55 * abs(sin(uTime * 25.0 + aData.x * 47.0)));
  if (uSparkT >= 0.0) {
    float w = aData.w - uSparkT * 1.45;
    bright += exp(-w * w * 26.0) * 0.8 * max(0.0, 1.0 - uSparkT * 0.45);
  }
  // finale: the ribbons yield as the fibre letter takes over
  bright *= 1.0 - uZ * (0.3 + 0.7 * uZDraw) * 1.0;
  // the burn reaches the ribbons too (weaker — they are the thick core)
  float bw = 0.0;
  if (uBurn > 0.001) {
    float bd = distance(pos, uBurnPos);
    bw = uBurn * (1.0 - smoothstep(uBurnRad * 0.3, uBurnRad, bd));
    bright *= 1.0 + bw * 0.7;
  }
  bright *= 0.36 + 0.88 * smoothstep(-1.05, 1.05, pos.z);
  vFog = smoothstep(0.12, -0.85, pos.z);
  pos.xy *= 1.0 + pos.z * 0.085;
  vColor = aColor;
  if (bw > 0.001) {
    vec3 burnRamp = mix(vec3(1.0, 0.50, 0.10), vec3(1.0, 0.20, 0.02), clamp(bw * 1.35, 0.0, 1.0));
    vColor = mix(vColor, burnRamp, clamp(bw, 0.0, 1.0) * 0.9);
  }
  vBright = bright;
  vEdge = aEdge;
  gl_Position = vec4(pos.x / uHalfW + uXOff, pos.y / uHalfH, 0.0, 1.0);
}
`

const RIBBON_FS = `
precision highp float;
varying vec3 vColor;
varying float vBright;
varying float vFog;
varying float vEdge;
uniform float uIntensity;
uniform vec3 uTint;
void main() {
  float soft = 1.0 - vEdge * vEdge * 0.62;
  vec3 col = mix(vColor * uTint, vec3(0.05, 0.16, 0.11), vFog * 0.5);
  gl_FragColor = vec4(col * vBright * uIntensity * soft * (1.0 - vFog * 0.3), 1.0);
}
`

const DUST_VS = `
attribute vec2 aPos;
attribute vec4 aPrm;
attribute float aSeed;
uniform float uTime;
uniform vec2 uMouseN;
uniform float uMouseOn;
uniform float uPx;
uniform float uHalfW;
uniform float uHalfH;
varying float vA;
varying vec3 vC;
void main() {
  float depth = aPrm.x;
  float size = aPrm.y;
  float alpha = aPrm.z;
  float tint = aPrm.w;
  vec2 pos = aPos * vec2(uHalfW * 1.02, uHalfH * 1.02);
  pos.x += sin(uTime * 0.045 + aSeed * 23.0) * 0.045 * (0.4 + depth);
  pos.y += cos(uTime * 0.036 + aSeed * 31.0) * 0.035 * (0.4 + depth);
  pos += uMouseN * (0.012 + depth * 0.085) * uMouseOn;
  float tw = 0.72 + 0.28 * sin(uTime * (0.22 + aSeed * 0.5) + aSeed * 43.0);
  vA = alpha * tw;
  if (tint < 0.5) vC = vec3(0.62, 0.85, 0.5);
  else if (tint < 1.5) vC = vec3(0.85, 0.93, 0.72);
  else if (tint < 2.5) vC = vec3(0.92, 0.76, 0.5);
  else vC = vec3(0.35, 0.75, 0.42);
  gl_Position = vec4(pos.x / uHalfW, pos.y / uHalfH, 0.0, 1.0);
  gl_PointSize = size * uPx;
}
`
const DUST_FS = `
precision highp float;
varying float vA;
varying vec3 vC;
uniform sampler2D uSprite;
void main() {
  float a = texture2D(uSprite, gl_PointCoord).a;
  gl_FragColor = vec4(vC * vA * a, 1.0);
}
`

const CORE_VS = `
attribute vec2 aPos;
attribute vec3 aColor;
attribute vec3 aPrm;
uniform float uPx;
uniform float uHalfW;
uniform float uHalfH;
varying vec3 vC;
varying float vA;
void main() {
  vC = aColor;
  vA = aPrm.y;
  gl_Position = vec4(aPos.x / uHalfW, aPos.y / uHalfH, 0.0, 1.0);
  gl_PointSize = aPrm.x * uPx;
}
`
const CORE_FS = `
precision highp float;
varying vec3 vC;
varying float vA;
uniform sampler2D uSprite;
void main() {
  float a = texture2D(uSprite, gl_PointCoord).a;
  gl_FragColor = vec4(vC * vA * a, 1.0);
}
`

const KNOT_VS = `
attribute vec3 aLocal;
attribute vec4 aInfo;
uniform float uTime;
uniform float uHalfW;
uniform float uHalfH;
uniform vec3 uCorePos[6];
uniform vec3 uCoreCol[6];
uniform vec4 uCorePrm[6];
varying vec3 vC;
varying float vB;
vec3 rotYK(vec3 p, float a) {
  float c = cos(a); float s = sin(a);
  return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
}
vec3 rotXK(vec3 p, float a) {
  float c = cos(a); float s = sin(a);
  return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z);
}
void main() {
  int idx = int(aInfo.x + 0.5);
  vec4 prm = uCorePrm[idx]; // x radius · y alpha · z burn · w spare
  float ph = aInfo.y;
  // slow tumble, every loop on its own rate — the knot feels alive
  vec3 lp = aLocal;
  lp = rotYK(lp, uTime * (0.22 + fract(ph * 7.0) * 0.25) + ph * 39.0);
  lp = rotXK(lp, uTime * (0.16 + fract(ph * 3.0) * 0.2) + ph * 21.0);
  vec3 cpos = uCorePos[idx];
  vec3 pos = cpos + lp * prm.x * (1.0 + 0.05 * sin(uTime * 0.9 + ph * 40.0));
  float tw = 0.7 + 0.3 * sin(uTime * (1.0 + ph) + ph * 43.0 + aInfo.z * 6.28318);
  float depth = 0.45 + 0.75 * smoothstep(-1.05, 1.05, cpos.z + lp.z * prm.x);
  // a burning core's own fibres catch the fire (they sit at distance
  // ~0 from the burn centre, so they take the core's full ramp) and
  // brighten hard with it
  vB = prm.y * tw * aInfo.w * depth * (1.0 + prm.z * 0.9);
  vC = uCoreCol[idx];
  pos.xy *= 1.0 + pos.z * 0.085;
  gl_Position = vec4(pos.x / uHalfW, pos.y / uHalfH, 0.0, 1.0);
}
`
const KNOT_FS = `
precision highp float;
varying vec3 vC;
varying float vB;
uniform float uIntensity;
void main() {
  gl_FragColor = vec4(vC * vB * uIntensity, 1.0);
}
`

const RING_VS = `
attribute vec2 aPos;
uniform float uHalfW;
uniform float uHalfH;
void main() { gl_Position = vec4(aPos.x / uHalfW, aPos.y / uHalfH, 0.0, 1.0); }
`
const RING_FS = `
precision highp float;
uniform vec3 uColor;
uniform float uAlpha;
void main() { gl_FragColor = vec4(uColor * uAlpha, 1.0); }
`

/* ------------------------------ GL utils ----------------------------- */
function compile(gl, type, src) {
  const sh = gl.createShader(type)
  gl.shaderSource(sh, src)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.warn('shader error', gl.getShaderInfoLog(sh))
    return null
  }
  return sh
}
function makeProgram(gl, vsSrc, fsSrc, extraUniforms = []) {
  const vs = compile(gl, gl.VERTEX_SHADER, vsSrc)
  const fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc)
  if (!vs || !fs) return null
  const p = gl.createProgram()
  gl.attachShader(p, vs)
  gl.attachShader(p, fs)
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    console.warn('program link error', gl.getProgramInfoLog(p))
    return null
  }
  const U = {}
  const names = [
    'uTime', 'uUnravel', 'uMouse', 'uMouseOn', 'uVelVec', 'uSparkT', 'uGlobal',
    'uBrainC', 'uRise', 'uRot', 'uAxisX', 'uSpin', 'uTight', 'uOrbitAmp', 'uOrbitA',
    'uMode', 'uPx', 'uHalfW', 'uHalfH', 'uIntensity', 'uSprite', 'uTint', 'uXOff',
    'uBrainBoost', 'uBrainScale',
    'uZ', 'uZDraw', 'uZGlow', 'uBurnPos', 'uBurn', 'uBurnRad',
    'uCorePos[0]', 'uCoreCol[0]', 'uCorePrm[0]',
    'uAspect', 'uMouseN', 'uColor', 'uAlpha',
    'uGlow[0]', 'uDim[0]', 'uFade[0]', 'uSplit[0]', 'uCross[0]', 'uFlicker[0]', 'uSplitDir[0]',
    ...extraUniforms,
  ]
  for (const n of names) U[n.replace('[0]', '')] = gl.getUniformLocation(p, n)
  const A = {}
  for (const n of ['aPos', 'aBrain', 'aRope', 'aColor', 'aData', 'aEdge', 'aPrm', 'aSeed', 'aZ', 'aZS', 'aMisc', 'aLocal', 'aInfo']) {
    A[n] = gl.getAttribLocation(p, n)
  }
  return { p, U, A }
}
function makeSprite(gl) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.18, 'rgba(255,255,255,0.5)')
  g.addColorStop(0.45, 'rgba(255,255,255,0.14)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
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
const half6 = () => [0.55, 0.55, 0.55, 0.55, 0.55, 0.55]

export function defaultTargets() {
  return {
    unravel: 0,
    glow: half6(),
    dim: ones6(),
    fade: ones6(),
    split: zeros6(),
    cross: zeros6(),
    flicker: zeros6(),
    coreGlow: [0.85, 0.85, 0.85, 0.85, 0.85, 0.9],
    coreFlare: zeros6(),
    global: 0.92,
    timeScale: 1,
    tight: 0,
    orbitAmp: 0,
    zForm: 0, // finale: 0 = ropes, 1 = fibres formed into the letter Z
    zDraw: 0, // finale: progressive draw of the letter, 0..1 by arc length
    zGlow: 1, // finale: letter brightness (dims to a backdrop for the guide)
  }
}

/* ------------------------------- engine ------------------------------ */
export function createWorld(canvas, { reduced = false, brainData } = {}) {
  let gl = null
  try {
    gl =
      canvas.getContext('webgl', { antialias: true, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' }) ||
      canvas.getContext('experimental-webgl')
  } catch (e) {
    gl = null
  }
  const ctx2d = gl ? null : canvas.getContext('2d')

  let W = 0
  let H = 0
  let dpr = 1
  let brain = brainData
  let strand = null
  let ribbons = null
  let dust = null
  let knot = null
  let destroyed = false
  let raf = 0
  let visible = true

  const targets = defaultTargets()
  const cur = defaultTargets()
  let time = Math.random() * 40
  let spin = 0
  let orbitA = 0
  let last = performance.now()
  let sparkStart = -1

  let mouse = { x: 0, y: 0, on: 0, onTarget: 0, lastMove: 0 }
  let vel = { x: 0, y: 0 }
  let prevMouse = null

  // cores
  const pulseT = [9, 9, 9, 9, 9, 9] // seconds since pulse; large = idle
  const corePos = Array.from({ length: 6 }, () => [0, 0, 0])
  const trails = Array.from({ length: 6 }, () => [])
  const rings = [] // {i, t}
  // the burn: follows the strongest flare (featured core), smoothed
  let burnS = 0
  let burnPos = [0, 0, 0]
  let burnRad = 0.55

  /* GL resources */
  let progs = null
  let sprite = null
  let bufStrand = null
  let bufRibbon = null
  let bufDust = null
  let bufKnot = null
  let bufCore = null
  let bufRing = null
  let bufBg = null

  function layout() {
    const aspect = W / H || 1.6
    const halfW = aspect * HALF_H
    const axisX = halfW > 1 ? 0.46 : halfW * 0.24
    const brainC = [axisX - 0.22, -0.02]
    // hero presence: the brain form renders ~21% larger on desktop
    // (≈46% of frame width); phone keeps close to the original crop
    const brainScale = W < 700 ? 1.04 : 1.21
    return { aspect, halfW, axisX, brainC, brainScale, zl: zLayout(aspect) }
  }

  function buildAll() {
    if (!brain) return
    strand = buildStrandData(brain, W, H)
    ribbons = buildRibbonData(brain, W)
    dust = buildDust(W)
    knot = buildKnotData(W)
    if (gl) upload()
  }
  function upload() {
    gl.bindBuffer(gl.ARRAY_BUFFER, bufStrand)
    gl.bufferData(gl.ARRAY_BUFFER, strand.lineVerts, gl.STATIC_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, bufRibbon)
    gl.bufferData(gl.ARRAY_BUFFER, ribbons.verts, gl.STATIC_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, bufDust)
    gl.bufferData(gl.ARRAY_BUFFER, dust, gl.STATIC_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, bufKnot)
    gl.bufferData(gl.ARRAY_BUFFER, knot, gl.STATIC_DRAW)
  }

  function initGL() {
    const bg = makeProgram(gl, BG_VS, BG_FS)
    const st = makeProgram(gl, STRAND_VS, STRAND_FS)
    const rb = makeProgram(gl, RIBBON_VS, RIBBON_FS)
    const du = makeProgram(gl, DUST_VS, DUST_FS)
    const co = makeProgram(gl, CORE_VS, CORE_FS)
    const kn = makeProgram(gl, KNOT_VS, KNOT_FS)
    const ri = makeProgram(gl, RING_VS, RING_FS)
    if (!bg || !st || !rb || !du || !co || !kn || !ri) {
      gl = null
      return
    }
    progs = { bg, st, rb, du, co, kn, ri }
    sprite = makeSprite(gl)
    bufStrand = gl.createBuffer()
    bufRibbon = gl.createBuffer()
    bufDust = gl.createBuffer()
    bufKnot = gl.createBuffer()
    bufCore = gl.createBuffer()
    bufRing = gl.createBuffer()
    bufBg = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, bufBg)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  }

  function setWorldUniforms(prog, lay) {
    const U = prog.U
    gl.uniform1f(U.uTime, time)
    gl.uniform1f(U.uUnravel, cur.unravel)
    gl.uniform2f(U.uMouse, mouse.x, mouse.y)
    gl.uniform1f(U.uMouseOn, reduced ? 0 : mouse.on)
    if (U.uVelVec) gl.uniform2f(U.uVelVec, vel.x, vel.y)
    const sparkT = sparkStart < 0 ? -1 : (performance.now() - sparkStart) / 1150
    gl.uniform1f(U.uSparkT, sparkT > 1.15 ? -1 : sparkT)
    gl.uniform1f(U.uGlobal, cur.global)
    gl.uniform2f(U.uBrainC, lay.brainC[0], lay.brainC[1])
    gl.uniform1f(U.uRise, 0.72)
    gl.uniform2f(U.uRot, rot.x, rot.y)
    if (U.uBrainScale) gl.uniform1f(U.uBrainScale, lay.brainScale)
    if (U.uBrainBoost) gl.uniform1f(U.uBrainBoost, 0.5)
    gl.uniform1f(U.uAxisX, lay.axisX)
    gl.uniform1f(U.uSpin, spin)
    gl.uniform1f(U.uTight, cur.tight)
    if (U.uOrbitAmp) gl.uniform1f(U.uOrbitAmp, cur.orbitAmp)
    if (U.uOrbitA) gl.uniform1f(U.uOrbitA, orbitA)
    gl.uniform1f(U.uHalfW, lay.halfW)
    gl.uniform1f(U.uHalfH, HALF_H)
    gl.uniform1f(U.uPx, dpr * (H / 900))
    if (U.uZ) gl.uniform1f(U.uZ, cur.zForm)
    if (U.uZDraw) gl.uniform1f(U.uZDraw, cur.zDraw)
    // phone: the same fibre count lands in a much smaller letter —
    // damp the letter's brightness so the strokes don't saturate
    if (U.uZGlow) gl.uniform1f(U.uZGlow, cur.zGlow * (W < 700 ? 0.34 : 1))
    if (U.uBurnPos) gl.uniform3f(U.uBurnPos, burnPos[0], burnPos[1], burnPos[2])
    if (U.uBurn) gl.uniform1f(U.uBurn, burnS)
    if (U.uBurnRad) gl.uniform1f(U.uBurnRad, burnRad)
    gl.uniform1fv(U.uGlow, cur.glow)
    gl.uniform1fv(U.uDim, cur.dim)
    gl.uniform1fv(U.uFade, cur.fade)
    gl.uniform1fv(U.uSplit, cur.split)
    gl.uniform1fv(U.uCross, cur.cross)
    gl.uniform1fv(U.uFlicker, cur.flicker)
    if (U.uSplitDir) gl.uniform1fv(U.uSplitDir, SPLIT_DIR)
  }

  /* ------- core choreography (CPU mirror of the shader math) ------- */
  const rot = { x: 0, y: 0 }
  function brainSpotWorld(i, lay) {
    const s = brain.coreSpots[i]
    const br = lay.brainScale * (1 + 0.012 * Math.sin(time * 0.55))
    let [x, y, z] = [s[0] * br, s[1] * br, s[2] * br]
    // rotY then rotX, same order as the shader
    let c = Math.cos(rot.x)
    let sn = Math.sin(rot.x)
    ;[x, z] = [c * x + sn * z, -sn * x + c * z]
    c = Math.cos(rot.y)
    sn = Math.sin(rot.y)
    ;[y, z] = [c * y - sn * z, sn * y + c * z]
    return [x + lay.brainC[0], y + lay.brainC[1] + cur.unravel * 0.72, z]
  }
  function ropeHomeWorld(i, lay) {
    const hy = CORE_HOME_Y[i] + Math.sin(time * 0.11 + i * 1.7) * 0.16
    let [dx, dz] = ropeCentreLocal(i, hy)
    const cs = Math.cos(spin)
    const sn = Math.sin(spin)
    const ts = 1 - 0.3 * cur.tight
    const rx = (cs * dx * ts - sn * dz * ts)
    const rz = (sn * dx * ts + cs * dz * ts)
    const along = (ROPE_TOP - hy) / (ROPE_TOP - ROPE_BOT)
    const env = Math.sin(Math.PI * along)
    let x = lay.axisX + rx + SPLIT_DIR[i] * cur.split[i] * env * 0.4 + cur.cross[i] * env
    x += Math.sin(time * 0.35 + hy * 1.4 + i * 1.9) * 0.014
    const z = rz + Math.cos(time * 0.28 + hy * 1.1 + i * 2.6) * 0.01
    return [x, hy, z]
  }
  function updateCores(lay) {
    for (let i = 0; i < 6; i++) {
      const u = smooth01((cur.unravel - 0.1 - i * 0.05) / 0.55)
      const spot = brainSpotWorld(i, lay)
      const home = ropeHomeWorld(i, lay)
      let pos
      if (u <= 0) pos = spot
      else if (u >= 1) pos = home
      else {
        const gate = [
          lay.brainC[0] + (lay.axisX - lay.brainC[0]) * 0.4,
          lay.brainC[1] - brain.size[1] * 0.62 + cur.unravel * 0.3,
          0.25,
        ]
        const p1 = [spot[0], spot[1] - 0.3, spot[2] + 0.15]
        const p2 = [
          gate[0] + (home[0] - gate[0]) * 0.25,
          gate[1] + 0.35,
          gate[2] + (home[2] - gate[2]) * 0.25,
        ]
        const e = u * u * (3 - 2 * u)
        const w0 = (1 - e) ** 3
        const w1 = 3 * (1 - e) ** 2 * e
        const w2 = 3 * (1 - e) * e * e
        const w3 = e ** 3
        pos = [
          w0 * spot[0] + w1 * p1[0] + w2 * p2[0] + w3 * home[0],
          w0 * spot[1] + w1 * p1[1] + w2 * p2[1] + w3 * home[1],
          w0 * spot[2] + w1 * p1[2] + w2 * p2[2] + w3 * home[2],
        ]
      }
      // finale: glide from the rope home onto the letter's anchors
      if (cur.zForm > 0.001) {
        const zw = smooth01(clamp(cur.zForm * 1.12 - i * 0.02, 0, 1))
        const za = zAnchorWorld(lay.zl, i)
        pos = [
          pos[0] + (za[0] - pos[0]) * zw,
          pos[1] + (za[1] - pos[1]) * zw,
          pos[2] + (za[2] - pos[2]) * zw,
        ]
      }
      corePos[i] = pos
      // trail
      const tr = trails[i]
      const lastP = tr[tr.length - 1]
      if (!lastP || Math.hypot(pos[0] - lastP[0], pos[1] - lastP[1]) > 0.006) {
        tr.push([pos[0], pos[1], pos[2]])
        if (tr.length > 14) tr.shift()
      }
    }
  }
  function flareEnv(i) {
    const t = pulseT[i]
    if (t > 1.2) return cur.coreFlare[i]
    const ph = t / 1.2
    // attack with overshoot, long settle — choreographed, never linear
    const hump = Math.sin(Math.min(ph * 3.4, Math.PI)) * (1 - ph) ** 1.15
    return clamp(hump * 1.15 + cur.coreFlare[i], 0, 1.3)
  }
  // the burn ramp for a core's own colour: agent green → orange →
  // hot red-orange as the flare (b: 0..1) rises; cools back as it falls
  function burnColFor(base, b) {
    if (b <= 0.02) return base
    const t = Math.min(1, b * 1.1)
    return [
      base[0] + (1.0 - base[0]) * t,
      base[1] + (0.5 - 0.3 * b - base[1]) * t,
      base[2] + (0.1 - 0.08 * b - base[2]) * t,
    ]
  }

  /* ------------------------------ drawing ---------------------------- */
  function bindStrandAttribs(A) {
    gl.bindBuffer(gl.ARRAY_BUFFER, bufStrand)
    gl.enableVertexAttribArray(A.aBrain)
    gl.vertexAttribPointer(A.aBrain, 3, gl.FLOAT, false, 72, 0)
    gl.enableVertexAttribArray(A.aRope)
    gl.vertexAttribPointer(A.aRope, 3, gl.FLOAT, false, 72, 12)
    gl.enableVertexAttribArray(A.aColor)
    gl.vertexAttribPointer(A.aColor, 3, gl.FLOAT, false, 72, 24)
    gl.enableVertexAttribArray(A.aData)
    gl.vertexAttribPointer(A.aData, 4, gl.FLOAT, false, 72, 36)
    gl.enableVertexAttribArray(A.aZ)
    gl.vertexAttribPointer(A.aZ, 3, gl.FLOAT, false, 72, 52)
    gl.enableVertexAttribArray(A.aZS)
    gl.vertexAttribPointer(A.aZS, 1, gl.FLOAT, false, 72, 64)
    gl.enableVertexAttribArray(A.aMisc)
    gl.vertexAttribPointer(A.aMisc, 1, gl.FLOAT, false, 72, 68)
  }
  function bindRibbonAttribs(A) {
    gl.bindBuffer(gl.ARRAY_BUFFER, bufRibbon)
    gl.enableVertexAttribArray(A.aBrain)
    gl.vertexAttribPointer(A.aBrain, 3, gl.FLOAT, false, 56, 0)
    gl.enableVertexAttribArray(A.aRope)
    gl.vertexAttribPointer(A.aRope, 3, gl.FLOAT, false, 56, 12)
    gl.enableVertexAttribArray(A.aColor)
    gl.vertexAttribPointer(A.aColor, 3, gl.FLOAT, false, 56, 24)
    gl.enableVertexAttribArray(A.aData)
    gl.vertexAttribPointer(A.aData, 4, gl.FLOAT, false, 56, 36)
    gl.enableVertexAttribArray(A.aEdge)
    gl.vertexAttribPointer(A.aEdge, 1, gl.FLOAT, false, 56, 52)
  }

  function drawGL(now) {
    const lay = layout()
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.disable(gl.DEPTH_TEST)
    // background
    gl.useProgram(progs.bg.p)
    gl.uniform1f(progs.bg.U.uAspect, lay.aspect)
    gl.bindBuffer(gl.ARRAY_BUFFER, bufBg)
    gl.enableVertexAttribArray(progs.bg.A.aPos)
    gl.vertexAttribPointer(progs.bg.A.aPos, 2, gl.FLOAT, false, 8, 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    gl.activeTexture(gl.TEXTURE0)

    const strandCount = strand.lineVerts.length / 18

    // the burn tracks the strongest flare right now; corePos lags one
    // frame (cores update after the strands) — invisible at 60 fps
    let bi = -1
    let bf = 0
    for (let i = 0; i < 6; i++) {
      const fe = flareEnv(i)
      if (fe > bf) {
        bf = fe
        bi = i
      }
    }
    burnS = lerp(burnS, bi >= 0 ? clamp(bf / 1.1, 0, 1) : 0, 0.4)
    if (bi >= 0) {
      burnPos = corePos[bi]
      burnRad = bi === 5 ? 0.46 : 0.4
    }

    // ribbons: halo fringe ×2 → halo → core
    gl.useProgram(progs.rb.p)
    setWorldUniforms(progs.rb, lay)
    gl.uniform1i(progs.rb.U.uSprite, 0)
    bindRibbonAttribs(progs.rb.A)
    const haloR = ribbons.ranges.halo
    const coreR = ribbons.ranges.core
    // beta.10: the ribbon BODY is nearly off — that luminous tube
    // was what made our ropes read as glowing mass instead of
    // strands. What remains is a whisper of depth behind the lines;
    // the strands (and their pulses) carry the picture now.
    gl.uniform3f(progs.rb.U.uTint, 0.55, 1.05, 0.8)
    gl.uniform1f(progs.rb.U.uXOff, -0.0075 / lay.halfW)
    gl.uniform1f(progs.rb.U.uIntensity, 0.007)
    gl.drawArrays(gl.TRIANGLES, haloR.start, haloR.count)
    gl.uniform3f(progs.rb.U.uTint, 1.05, 0.95, 0.55)
    gl.uniform1f(progs.rb.U.uXOff, 0.0075 / lay.halfW)
    gl.drawArrays(gl.TRIANGLES, haloR.start, haloR.count)
    gl.uniform3f(progs.rb.U.uTint, 1, 1, 1)
    gl.uniform1f(progs.rb.U.uXOff, 0)
    gl.uniform1f(progs.rb.U.uIntensity, 0.011)
    gl.drawArrays(gl.TRIANGLES, haloR.start, haloR.count)
    gl.uniform1f(progs.rb.U.uIntensity, 0.05)
    gl.drawArrays(gl.TRIANGLES, coreR.start, coreR.count)

    // strands: lines, then halo points
    gl.useProgram(progs.st.p)
    setWorldUniforms(progs.st, lay)
    gl.bindTexture(gl.TEXTURE_2D, sprite)
    gl.uniform1i(progs.st.U.uSprite, 0)
    gl.uniform3f(progs.st.U.uTint, 1, 1, 1)
    gl.uniform1f(progs.st.U.uXOff, 0)
    bindStrandAttribs(progs.st.A)
    gl.uniform1f(progs.st.U.uMode, 0)
    gl.uniform1f(progs.st.U.uIntensity, 0.185)
    gl.drawArrays(gl.LINES, 0, strandCount)
    // body pass: brain material only (masked in-shader), adds the
    // luminous mass behind the contour lines while the brain is
    // whole — dimmed a touch in beta.10 to match the darker mood
    gl.uniform1f(progs.st.U.uMode, 2)
    gl.uniform1f(progs.st.U.uIntensity, 0.055)
    gl.drawArrays(gl.LINES, 0, strandCount)
    gl.uniform1f(progs.st.U.uMode, 1)
    gl.uniform1f(progs.st.U.uIntensity, 0.024)
    gl.drawArrays(gl.POINTS, 0, strandCount)

    // dust
    gl.useProgram(progs.du.p)
    gl.uniform1f(progs.du.U.uTime, time)
    gl.uniform2f(progs.du.U.uMouseN, mouse.x / lay.halfW, mouse.y / HALF_H)
    gl.uniform1f(progs.du.U.uMouseOn, reduced ? 0 : mouse.on)
    gl.uniform1f(progs.du.U.uPx, dpr * (H / 900))
    gl.uniform1f(progs.du.U.uHalfW, lay.halfW)
    gl.uniform1f(progs.du.U.uHalfH, HALF_H)
    gl.uniform1i(progs.du.U.uSprite, 0)
    gl.bindBuffer(gl.ARRAY_BUFFER, bufDust)
    gl.enableVertexAttribArray(progs.du.A.aPos)
    gl.vertexAttribPointer(progs.du.A.aPos, 2, gl.FLOAT, false, 28, 0)
    gl.enableVertexAttribArray(progs.du.A.aPrm)
    gl.vertexAttribPointer(progs.du.A.aPrm, 4, gl.FLOAT, false, 28, 8)
    gl.enableVertexAttribArray(progs.du.A.aSeed)
    gl.vertexAttribPointer(progs.du.A.aSeed, 1, gl.FLOAT, false, 28, 24)
    gl.drawArrays(gl.POINTS, 0, dust.length / 7)

    drawCoresAndRings(lay, now)
  }

  function drawCoresAndRings(lay, now) {
    updateCores(lay)
    // fibre knots first (the sprite heart draws over their centre):
    // woven loop bundles riding the same corePos, sized by CORE_SIZE,
    // coloured by the same burn ramp as everything else core-bound
    if (knot && progs.kn) {
      const posArr = new Float32Array(18)
      const colArr = new Float32Array(18)
      const prmArr = new Float32Array(24)
      for (let i = 0; i < 6; i++) {
        const fl = flareEnv(i)
        const flN = Math.min(fl, 1.2)
        const burnB = clamp(fl, 0, 1)
        posArr.set(corePos[i], i * 3)
        colArr.set(burnColFor(ROPE_COLORS[i], burnB), i * 3)
        const coreSizeB = 1 + 0.15 * (1 - cur.unravel)
        prmArr[i * 4] = 0.05 * CORE_SIZE[i] * (1 + 0.9 * flN) * coreSizeB
        prmArr[i * 4 + 1] = (0.5 + 0.5 * flN) * cur.coreGlow[i] * (1 + 0.25 * (1 - cur.unravel))
        prmArr[i * 4 + 2] = burnB
        prmArr[i * 4 + 3] = 0
      }
      gl.useProgram(progs.kn.p)
      gl.uniform1f(progs.kn.U.uTime, time)
      gl.uniform1f(progs.kn.U.uHalfW, lay.halfW)
      gl.uniform1f(progs.kn.U.uHalfH, HALF_H)
      gl.uniform1f(progs.kn.U.uIntensity, 0.85)
      gl.uniform3fv(progs.kn.U.uCorePos, posArr)
      gl.uniform3fv(progs.kn.U.uCoreCol, colArr)
      gl.uniform4fv(progs.kn.U.uCorePrm, prmArr)
      gl.bindBuffer(gl.ARRAY_BUFFER, bufKnot)
      gl.enableVertexAttribArray(progs.kn.A.aLocal)
      gl.vertexAttribPointer(progs.kn.A.aLocal, 3, gl.FLOAT, false, 28, 0)
      gl.enableVertexAttribArray(progs.kn.A.aInfo)
      gl.vertexAttribPointer(progs.kn.A.aInfo, 4, gl.FLOAT, false, 28, 12)
      gl.drawArrays(gl.LINES, 0, knot.length / 7)
    }
    const verts = []
    const pushPt = (x, y, z, col, size, alpha) => {
      const persp = 1 + z * 0.085
      verts.push(x * persp, y * persp, col[0], col[1], col[2], size, alpha, 0)
    }
    for (let i = 0; i < 6; i++) {
      const fl = flareEnv(i)
      const flN = Math.min(fl, 1.2)
      const presence = cur.coreGlow[i]
      const [x, y, z] = corePos[i]
      // a flaring core BURNS: its colour ramps green → orange → hot
      // red-orange with the flare envelope, cooling back as it falls
      const burnB = clamp(fl, 0, 1)
      const col = burnColFor(ROPE_COLORS[i], burnB)
      const sm = CORE_SIZE[i]
      // featured-beat flare must be unmissable in a still frame:
      // the whole sprite swells ×~2.5 at full flare (Auditor biggest),
      // and resting on the letter adds a gentle breathing pulse
      const zPulse = cur.zForm > 0.5 ? 1 + 0.09 * Math.sin(time * 1.3 + i * 1.1) : 1
      const grow = (1 + 1.6 * flN) * zPulse
      // trail first (under the core)
      const tr = trails[i]
      for (let j = 0; j < tr.length; j++) {
        const k = j / Math.max(tr.length - 1, 1)
        pushPt(tr[j][0], tr[j][1], tr[j][2], col, (5 + 20 * k) * sm, 0.05 + 0.1 * k * (0.4 + fl))
      }
      // halo / mid / hot centre — the SPRITE is now just the glowing
      // heart inside the fibre knot, so the halo and mid run smaller
      // and softer than the old plain-dot era; cores still glow
      // stronger while they sit on the brain (boosts are exactly 1
      // once unravelled, so rope-state choreography is untouched)
      const coreBoost = 1 + 0.4 * (1 - cur.unravel)
      const coreMid = 1 + 0.25 * (1 - cur.unravel)
      const coreSize = 1 + 0.15 * (1 - cur.unravel)
      pushPt(x, y, z, col, (128 + 104 * fl) * sm * coreSize * grow, (0.08 + 0.4 * flN) * presence * coreBoost)
      pushPt(x, y, z, col, (46 + 28 * fl) * sm * grow, (0.36 + 0.46 * flN) * presence * coreMid)
      pushPt(
        x, y, z,
        // near-white hot centre, warming as the burn peaks
        [1.0, 1.0 - 0.07 * burnB, 0.94 - 0.14 * burnB],
        (15 + 8 * fl) * sm * grow,
        Math.min(1, 0.8 + 0.35 * flN) * presence,
      )
    }
    gl.useProgram(progs.co.p)
    gl.uniform1f(progs.co.U.uPx, dpr * (H / 900))
    gl.uniform1f(progs.co.U.uHalfW, lay.halfW)
    gl.uniform1f(progs.co.U.uHalfH, HALF_H)
    gl.uniform1i(progs.co.U.uSprite, 0)
    gl.bindBuffer(gl.ARRAY_BUFFER, bufCore)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.DYNAMIC_DRAW)
    gl.enableVertexAttribArray(progs.co.A.aPos)
    gl.vertexAttribPointer(progs.co.A.aPos, 2, gl.FLOAT, false, 32, 0)
    gl.enableVertexAttribArray(progs.co.A.aColor)
    gl.vertexAttribPointer(progs.co.A.aColor, 3, gl.FLOAT, false, 32, 8)
    gl.enableVertexAttribArray(progs.co.A.aPrm)
    gl.vertexAttribPointer(progs.co.A.aPrm, 3, gl.FLOAT, false, 32, 20)
    gl.drawArrays(gl.POINTS, 0, verts.length / 8)

    // shockwave rings
    gl.useProgram(progs.ri.p)
    gl.uniform1f(progs.ri.U.uHalfW, lay.halfW)
    gl.uniform1f(progs.ri.U.uHalfH, HALF_H)
    for (let ri2 = rings.length - 1; ri2 >= 0; ri2--) {
      const ring = rings[ri2]
      if (ring.t > 1) {
        rings.splice(ri2, 1)
        continue
      }
      const [cx, cy, cz] = corePos[ring.i]
      const rad = (0.06 + (1 - (1 - ring.t) ** 3) * 0.5) * (ring.i === 5 ? 1.45 : 1)
      const persp = 1 + cz * 0.085
      const pts = []
      const SEG = 44
      for (let j = 0; j <= SEG; j++) {
        const a = (j / SEG) * Math.PI * 2
        pts.push((cx + Math.cos(a) * rad) * persp, (cy + Math.sin(a) * rad * 0.82) * persp)
      }
      gl.uniform3f(progs.ri.U.uColor, ...burnColFor(ROPE_COLORS[ring.i], clamp(flareEnv(ring.i), 0, 1)))
      gl.uniform1f(progs.ri.U.uAlpha, (1 - ring.t) * 0.5)
      gl.bindBuffer(gl.ARRAY_BUFFER, bufRing)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.DYNAMIC_DRAW)
      gl.enableVertexAttribArray(progs.ri.A.aPos)
      gl.vertexAttribPointer(progs.ri.A.aPos, 2, gl.FLOAT, false, 8, 0)
      gl.drawArrays(gl.LINE_STRIP, 0, SEG + 1)
    }
  }

  /* ------------------------- Canvas2D fallback ----------------------- */
  let last2D = 0
  function draw2D(now) {
    if (!ctx2d || !brain || now - last2D < 33) return
    last2D = now
    const lay = layout()
    const sx = (x) => ((x / lay.halfW) * 0.5 + 0.5) * W
    const sy = (y) => (0.5 - y / HALF_H / 2) * H
    const grad = ctx2d.createRadialGradient(W * 0.58, H * 0.44, 0, W * 0.58, H * 0.44, W * 0.75)
    grad.addColorStop(0, '#143527')
    grad.addColorStop(0.55, '#0a1f18')
    grad.addColorStop(1, '#030805')
    ctx2d.fillStyle = grad
    ctx2d.fillRect(0, 0, W, H)
    ctx2d.lineWidth = 1
    const segs = brain.contourSegs
    ctx2d.strokeStyle = 'rgba(110,220,120,0.5)'
    ctx2d.beginPath()
    const step = Math.max(1, Math.floor(segs.length / 6 / 9000))
    for (let s = 0; s < segs.length; s += 6 * step) {
      const stag = clamp((0.5 - segs[s + 1] / brain.size[1]) * 0.72, 0, 1)
      const u = smooth01((cur.unravel * 1.15 - stag * 0.6) / 0.55)
      if (u > 0.03) continue // fallback keeps the brain; ropes need WebGL
      ctx2d.moveTo(sx(segs[s] + lay.brainC[0]), sy(segs[s + 1] + lay.brainC[1]))
      ctx2d.lineTo(sx(segs[s + 3] + lay.brainC[0]), sy(segs[s + 4] + lay.brainC[1]))
    }
    ctx2d.stroke()
    // cores
    updateCores(lay)
    for (let i = 0; i < 6; i++) {
      const [x, y] = corePos[i]
      const col = ROPE_COLORS[i]
      const r = 26 * CORE_SIZE[i]
      const g = ctx2d.createRadialGradient(sx(x), sy(y), 0, sx(x), sy(y), r)
      const rgb = `${Math.round(col[0] * 255)},${Math.round(col[1] * 255)},${Math.round(col[2] * 255)}`
      g.addColorStop(0, `rgba(255,255,250,${0.9 * cur.coreGlow[i]})`)
      g.addColorStop(0.25, `rgba(${rgb},${0.55 * cur.coreGlow[i]})`)
      g.addColorStop(1, `rgba(${rgb},0)`)
      ctx2d.fillStyle = g
      ctx2d.beginPath()
      ctx2d.arc(sx(x), sy(y), r, 0, Math.PI * 2)
      ctx2d.fill()
    }
  }

  /* ------------------------------ loop ------------------------------- */
  function frame(now) {
    if (destroyed) return
    raf = requestAnimationFrame(frame)
    if (!visible || document.hidden) {
      last = now
      return
    }
    const dt = Math.min((now - last) / 1000, 0.25)
    last = now

    const kFast = reduced ? 1 : 1 - Math.exp(-dt * 9)
    const kMid = reduced ? 1 : 1 - Math.exp(-dt * 3.6)
    const kSlow = reduced ? 1 : 1 - Math.exp(-dt * 2.4)
    cur.unravel = lerp(cur.unravel, targets.unravel, kSlow)
    for (let i = 0; i < 6; i++) {
      cur.glow[i] = lerp(cur.glow[i], targets.glow[i], kMid)
      cur.dim[i] = lerp(cur.dim[i], targets.dim[i], kMid)
      cur.fade[i] = lerp(cur.fade[i], targets.fade[i], kMid)
      cur.split[i] = lerp(cur.split[i], targets.split[i], kSlow)
      cur.cross[i] = lerp(cur.cross[i], targets.cross[i], kSlow)
      cur.flicker[i] = lerp(cur.flicker[i], targets.flicker[i], kFast)
      cur.coreGlow[i] = lerp(cur.coreGlow[i], targets.coreGlow[i], kMid)
      cur.coreFlare[i] = lerp(cur.coreFlare[i], targets.coreFlare[i], kFast)
      pulseT[i] += dt
    }
    cur.global = lerp(cur.global, targets.global, kMid)
    cur.timeScale = lerp(cur.timeScale, targets.timeScale, kSlow)
    cur.tight = lerp(cur.tight, targets.tight, kSlow)
    cur.orbitAmp = lerp(cur.orbitAmp, targets.orbitAmp, kSlow)
    cur.zForm = lerp(cur.zForm, targets.zForm, kSlow)
    cur.zDraw = lerp(cur.zDraw, targets.zDraw, kMid)
    cur.zGlow = lerp(cur.zGlow, targets.zGlow, kMid)

    for (const ring of rings) ring.t += dt / 1.5

    if (!reduced) {
      time += dt * cur.timeScale
      spin += dt * SPIN_SPEED * cur.timeScale * (cur.unravel > 0.02 ? 1 : 0.25)
      orbitA += dt * 0.5 * cur.timeScale
    }
    // brain rotation: a held 3/4 hero view. In this shader's
    // convention, yaw +30° swings the frontal pole screen-right and
    // brings the near flank forward, while pitch +12° tips the crown
    // toward the viewer — dome, frontal taper, cerebellum and stem
    // all read at a glance (angle chosen by screenshot sweep, not by
    // sign convention). Slow idle sway ±3° + mouse parallax (shared
    // with the CPU core mirror).
    const sway = reduced ? 0 : 1
    rot.x = 0.52 + Math.sin(time * 0.07) * 0.05 * sway + (reduced ? 0 : mouse.x * 0.05 * mouse.on)
    rot.y = 0.21 + Math.cos(time * 0.052) * 0.035 * sway + (reduced ? 0 : -mouse.y * 0.035 * mouse.on)

    if (now - mouse.lastMove > 3000) mouse.onTarget = 0
    mouse.on = lerp(mouse.on, mouse.onTarget, 1 - Math.exp(-dt * 5))
    vel.x *= Math.exp(-dt * 3.2)
    vel.y *= Math.exp(-dt * 3.2)

    if (gl && progs && strand) drawGL(now)
    else draw2D(now)
  }

  /* ----------------------------- sizing ------------------------------ */
  let resizeTimer = 0
  function resize() {
    const w = window.innerWidth
    const h = window.innerHeight
    if (w === W && h === H && strand) return
    W = w
    H = h
    dpr = Math.min(window.devicePixelRatio || 1, 1.75)
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    canvas.style.width = `${w}px`
    canvas.style.height = `${h}px`
    if (ctx2d && !gl) ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0)
    buildAll()
  }
  function onResize() {
    window.clearTimeout(resizeTimer)
    resizeTimer = window.setTimeout(resize, 180)
  }

  /* ----------------------------- pointer ----------------------------- */
  function toWorld(e) {
    const lay = layout()
    return {
      x: ((e.clientX / W) * 2 - 1) * lay.halfW,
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
  if (!gl) {
    // WebGL died during program setup — fall back to 2D on the same canvas
    // (getContext('2d') after a failed webgl attempt returns null on some
    // browsers; in that case the CSS gradient still carries the page).
    try {
      // eslint-disable-next-line no-param-reassign
      // (best effort only)
    } catch (e) { /* noop */ }
  }
  resize()
  raf = requestAnimationFrame(frame)
  window.addEventListener('resize', onResize)
  window.addEventListener('pointermove', onMove, { passive: true })
  window.addEventListener('pointerdown', onDown, { passive: true })
  document.addEventListener('visibilitychange', onVis)

  return {
    isWebGL: !!gl,
    getSource: () => (brain ? brain.source : 'none'),
    setTargets(next) {
      Object.assign(targets, next)
    },
    fireSpark() {
      if (!reduced) sparkStart = performance.now()
    },
    pulseCore(i, withRing = true) {
      if (pulseT[i] > 0.55) {
        pulseT[i] = 0
        if (withRing && !reduced) rings.push({ i, t: 0 })
      }
    },
    setBrainData(data) {
      brain = data
      buildAll()
    },
    destroy() {
      destroyed = true
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      document.removeEventListener('visibilitychange', onVis)
      // NOTE: no loseContext() here — React StrictMode remounts effects
      // in dev, and a lost context can never be recovered on the same
      // canvas. Cancelling the loop + listeners is enough; the GC and
      // the browser reclaim the GL resources with the canvas.
    },
  }
}
