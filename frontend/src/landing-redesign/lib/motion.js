// Motion loader — GSAP + ScrollTrigger + Lenis, loaded the React way.
//
// The exported page used the three libraries from a CDN. In the real
// frontend they are npm packages (see README.md for the install list).
// They are imported dynamically, inside a try/catch, so the page still
// works — statically, with every section visible — if a package is
// missing or fails to load. Nothing here is required for the content:
// the demo, proof chain, tabs, FAQ and marquees are all vanilla React.
//
// prefers-reduced-motion: no GSAP/Lenis motion at all; the page renders
// in its final state (stage cards all lit, headings un-blurred).

const REDUCED =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

let cached = null

export function loadMotion() {
  if (cached) return cached
  cached = (async () => {
    if (REDUCED) return { gsap: null, ScrollTrigger: null, Lenis: null }
    try {
      const gsapMod = await import('gsap')
      const gsap = gsapMod.default || gsapMod
      const stMod = await import('gsap/ScrollTrigger')
      const ScrollTrigger = stMod.ScrollTrigger || stMod.default
      if (gsap && ScrollTrigger) gsap.registerPlugin(ScrollTrigger)
      let Lenis = null
      try {
        const lenisMod = await import('lenis')
        Lenis = lenisMod.default || lenisMod
      } catch {
        Lenis = null // smooth scroll is optional; native scrolling takes over
      }
      return { gsap, ScrollTrigger, Lenis }
    } catch {
      // gsap (or its plugin) unavailable: every animation below is skipped
      // and the page is fully usable without it.
      return { gsap: null, ScrollTrigger: null, Lenis: null }
    }
  })()
  return cached
}

export function prefersReducedMotion() {
  return REDUCED
}
