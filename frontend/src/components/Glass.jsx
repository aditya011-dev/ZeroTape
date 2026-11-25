import { Component } from 'react'
import LiquidGlass from 'liquid-glass-react'

// Liquid Glass (beta.29 polish round, owner's order 2026-11-12:
// "add liquid-glass-react") — Apple's iOS 26 material on the
// console's floating chrome: the tab bar, the composer, the top bar.
// Full displacement renders in Chromium (the owner's Brave); Safari
// and Firefox get the library's frosted blur+saturate fallback.
//
// Two integration facts shape this wrapper:
//  · liquid-glass-react centres itself inside the nearest positioned
//    ancestor (its layers are absolute at 50%/50% with a -50%
//    translate), so every caller wraps it in a relative slot of the
//    surface's height, and the surface's content carries a concrete
//    width (the .zt-*-size classes in index.css) — the library sizes
//    the glass from its content, and a fluid width is circular in it.
//  · If the library ever throws, the error boundary swaps in the
//    caller's fallback (the console's translucent blur styling) —
//    the console must never blank.
// Glass is for the few chrome surfaces only: never on lists of
// cards (performance), and content that must stay pixel-crisp
// (receipts, the record) never sits on it.
class GlassBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { failed: false }
  }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    // The fallback is the report; nothing else to do.
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

const GLASS_PROPS = {
  mode: 'standard',
  displacementScale: 48,
  blurAmount: 0.1,
  saturation: 130,
  aberrationIntensity: 1.5,
  // Hover bug fixed (fixing pass, 2026-11-25): elasticity is the
  // library's mouse-follow deformation — with it on, every glass
  // pill visibly stretched and shifted toward the cursor on hover
  // (the tab bar, the composer, the top-bar capsule all wobbled).
  // The glass LOOK (blur, saturation, static refraction) is
  // unchanged; the surface now sits perfectly still under the
  // pointer, which is how the material should feel. Verified in the
  // rig by measuring each pill's box across a hover sweep — the
  // boxes are pixel-identical before, during and after hover.
  elasticity: 0,
}

export default function Glass({
  dark = false,
  cornerRadius = 28,
  padding = '0px',
  children,
  fallback = null,
}) {
  return (
    <GlassBoundary fallback={fallback}>
      <LiquidGlass
        {...GLASS_PROPS}
        cornerRadius={cornerRadius}
        padding={padding}
        overLight={!dark}
        style={{ position: 'absolute', top: '50%', left: '50%' }}
        className="zt-glass"
      >
        {children}
      </LiquidGlass>
    </GlassBoundary>
  )
}

// A glass layer behind ordinary card content (measured to the
// card's pixels, content painting above it) was TESTED on a course
// tile in this round and rejected on frame evidence: the library's
// backdrop layer paints above a card's unpositioned text and
// blurred it into illegibility (frame console29b/
// 09-tile-glass-test.png). Glass therefore stays on the floating
// chrome, where the content lives INSIDE the component — the status
// widget included, whose in-glass text the frames proved perfectly
// readable. Cards keep the plain lifted shadow (order 2a).
