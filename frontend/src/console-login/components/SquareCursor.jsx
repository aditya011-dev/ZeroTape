import { useEffect, useRef } from 'react'

// Square cursor trailer — 38px thin square outline, ported from the prototype.
// Hover: springs to 1.35x and turns green over interactive elements.
// Press: snaps to 0.55x, fills green, held for a minimum 170ms even on a
// quick tap, then springs back. Desktop pointer only; off on touch and
// under prefers-reduced-motion. Native cursor is left intact.
// No npm dependencies: plain requestAnimationFrame + a velocity spring.

const PRESS_SCALE = 0.55
const HOVER_SCALE = 1.35
const MIN_PRESS_MS = 170
const HOVER_SEL =
  'a,button,input,textarea,select,label,.seat,.c-tab,.mini-btn,.step-btn,.c-signout,.theme-btn,[role="radio"]'

export default function SquareCursor() {
  const ringRef = useRef(null)

  useEffect(() => {
    if (
      !window.matchMedia('(pointer:fine)').matches ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return undefined
    }
    const ring = ringRef.current
    if (!ring) return undefined

    let mx = window.innerWidth / 2
    let my = window.innerHeight / 2
    let rx = mx
    let ry = my
    let sc = 1
    let sv = 0
    let shown = false
    let hovering = false
    let pressing = false
    let pressStart = 0
    let releaseTimer = null
    let raf = 0

    const targetScale = () => (pressing ? PRESS_SCALE : hovering ? HOVER_SCALE : 1)

    function endPress() {
      releaseTimer = null
      pressing = false
      ring.classList.remove('pressed')
    }
    function startPress() {
      if (releaseTimer) {
        window.clearTimeout(releaseTimer)
        releaseTimer = null
      }
      pressing = true
      pressStart = Date.now()
      ring.classList.add('pressed')
      // Snap most of the way to the pressed size in the event itself.
      sc = PRESS_SCALE + (sc - PRESS_SCALE) * 0.15
    }
    function releasePress() {
      if (!pressing) return
      const wait = MIN_PRESS_MS - (Date.now() - pressStart)
      if (wait > 0) {
        if (!releaseTimer) releaseTimer = window.setTimeout(endPress, wait)
      } else {
        endPress()
      }
    }
    function setHover(e) {
      const t = e.target
      hovering = !!(t && t.closest && t.closest(HOVER_SEL))
      ring.classList.toggle('on', hovering)
      ring.classList.toggle('over-art', !!(t && t.closest && t.closest('.art-side')))
    }
    function onMove(e) {
      mx = e.clientX
      my = e.clientY
      setHover(e)
      if (!shown) {
        rx = mx
        ry = my
        shown = true
        ring.style.opacity = '1'
      }
    }
    function onLeave() {
      shown = false
      ring.style.opacity = '0'
    }
    function onPointerOut(e) {
      if (!e.relatedTarget) {
        hovering = false
        ring.classList.remove('on')
      }
    }
    function onCancel() {
      if (releaseTimer) window.clearTimeout(releaseTimer)
      endPress()
    }

    document.addEventListener('pointermove', onMove)
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseover', setHover)
    document.addEventListener('pointerover', setHover)
    document.addEventListener('pointerout', onPointerOut)
    document.addEventListener('pointerdown', startPress, true)
    document.addEventListener('pointerup', releasePress, true)
    document.addEventListener('pointercancel', onCancel, true)
    document.documentElement.addEventListener('mouseleave', onLeave)
    window.addEventListener('blur', onCancel)

    function loop() {
      const tSc = targetScale()
      rx += (mx - rx) * 0.18
      ry += (my - ry) * 0.18
      if (pressing) {
        // Press keeps its own fast path — snap to 0.55x, never springy.
        sv = 0
        sc += (tSc - sc) * 0.6
        if (Math.abs(tSc - sc) < 0.004) sc = tSc
      } else {
        // Hover: Framer-Motion-style velocity spring, target re-read every frame.
        sv += (tSc - sc) * 0.16
        sv *= 0.74
        sc += sv
        if (Math.abs(tSc - sc) < 0.002 && Math.abs(sv) < 0.002) {
          sc = tSc
          sv = 0
        }
      }
      ring.style.transform = `translate(${rx}px,${ry}px) scale(${sc.toFixed(3)})`
      raf = window.requestAnimationFrame(loop)
    }
    raf = window.requestAnimationFrame(loop)

    return () => {
      window.cancelAnimationFrame(raf)
      if (releaseTimer) window.clearTimeout(releaseTimer)
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseover', setHover)
      document.removeEventListener('pointerover', setHover)
      document.removeEventListener('pointerout', onPointerOut)
      document.removeEventListener('pointerdown', startPress, true)
      document.removeEventListener('pointerup', releasePress, true)
      document.removeEventListener('pointercancel', onCancel, true)
      document.documentElement.removeEventListener('mouseleave', onLeave)
      window.removeEventListener('blur', onCancel)
    }
  }, [])

  return <div className="cursor-square" ref={ringRef} aria-hidden="true" />
}
