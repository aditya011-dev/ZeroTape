// Finale (#enter) + footer.
//
// The source finale headline used tape-cut wording, which does not
// appear anywhere in the React files (conversion brief). The finale
// now reads "Zero tape." —
// same shape, same red full stop, hollow first word — and the hero
// headline's static "ZERO TAPE." highlight is unchanged.
export function Finale() {
  return (
    <section id="enter" data-scene>
      <div className="wrap">
        <p className="finale-type" aria-label="Zero tape.">
          <span className="hollow" aria-hidden="true">
            Zero
          </span>
          <span aria-hidden="true">
            tape<span style={{ color: '#e2482a' }}>.</span>
          </span>
        </p>
        <p className="finale-sub">
          Every decision argued in public, voted on, and sealed with proof.
          <br />
          Open the console and watch one happen live.
        </p>
        <div className="finale-ctas">
          <a
            className="btn btn-ink magnetic"
            href="https://github.com/aditya011-dev/ZeroTape"
            target="_blank"
            rel="noopener"
          >
            Enter The Console&nbsp;→
          </a>
          <a
            className="btn btn-ghost2 magnetic"
            href="https://github.com/aditya011-dev/ZeroTape"
            target="_blank"
            rel="noopener"
          >
            See it on GitHub&nbsp;↗
          </a>
          <a className="btn btn-ghost2 magnetic" href="#negotiation">
            Replay the negotiation&nbsp;↑
          </a>
        </div>
      </div>
    </section>
  )
}

export function Footer() {
  return (
    <footer>
      <div className="wrap">
        <div className="f-main">
          <span className="f-brand">
            ZeroTape<em>.</em>
          </span>
          <span className="f-badge">Beta · v2.0.0-beta.39</span>
        </div>
        <p className="f-lines">
          No auto grades <span className="sep">·</span> No misconduct verdicts{' '}
          <span className="sep">·</span> Students email-only <span className="sep">·</span>{' '}
          Synthetic data only
        </p>
        <p className="f-meta">
          Built at Chitkara University. Source &amp; record:{' '}
          <a href="https://github.com/aditya011-dev/ZeroTape" target="_blank" rel="noopener">
            ZeroTape on GitHub&nbsp;↗
          </a>
        </p>
      </div>
    </footer>
  )
}
