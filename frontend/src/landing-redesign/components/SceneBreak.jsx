// Scene-break strip between sections ("01 · Why ZeroTape", …).
// The .inview class (added by Landing's IntersectionObserver) fills the
// green bar and slides the label in; without JS it stays readable.
export default function SceneBreak({ label }) {
  return (
    <div className="scene-break" aria-hidden="true">
      <span>{label}</span>
      <span className="sb-bar"></span>
      <span className="sb-next">Next ↓</span>
    </div>
  )
}
