import SplitWords from './SplitWords'

// The Experience door (restored in beta.42): the closing invitation
// to stop reading and walk through the thing itself. The Experience
// page was never deleted — App.jsx still routes to it — but the
// redesign shipped with no entry point that called onExperience, so
// the door existed with no handle. This band is the handle, drawn in
// the redesign's own language: sec-tag chip, poppable SplitWords
// heading, sec-lede, one gold button (amber is the token of the
// Experience's gold world). It sits after the FAQ, where the old
// landing's Experience band also stood — the last word before the
// finale's console push.
export default function ExperienceBand({ onExperience }) {
  return (
    <section id="experience-entry" data-scene>
      <div className="wrap section-pad">
        <div className="sec-head">
          <span className="sec-tag gold">The experience</span>
          <SplitWords text="Don’t read about it. Scroll through it." />
          <p className="sec-lede">
            A two-minute journey through one semester — the six agents as living light, and
            the five ways things quietly go wrong.
            <br />
            <strong>Caught in the act, every one.</strong>
          </p>
        </div>
        <div className="exp-cta" data-reveal>
          <button
            type="button"
            className="btn btn-gold magnetic"
            onClick={() => {
              if (onExperience) onExperience()
            }}
          >
            Enter the experience&nbsp;↗
          </button>
          <span className="exp-note">Two minutes · One semester · Nothing to install</span>
        </div>
      </div>
    </section>
  )
}
