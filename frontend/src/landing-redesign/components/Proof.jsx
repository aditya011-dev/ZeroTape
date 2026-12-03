import { useEffect, useState } from 'react'
import SplitWords from './SplitWords'

// "Don't Trust, Verify" (#proof): the hash-chained proof. Real SHA-256,
// computed live in the browser (crypto.subtle; FNV-1a hex fallback in
// non-secure contexts, display-only). Tamper rewrites entry 2: the
// recomputed chain no longer matches the sealed hashes, and every link
// from entry 2 on breaks visibly. Restore puts the original back.
// The entries are sample data.
const ENTRIES = [
  { label: 'Entry 1,201', text: 'Mentor agent proposes a 7-day extension — Data Structures, one student.' },
  { label: 'Entry 1,202', text: 'Auditor objects: check the same mercy was offered in Case 1,187.' },
  { label: 'Entry 1,203', text: 'Mentor counters with the precedent. Objection answered on the record.' },
  { label: 'Entry 1,204', text: 'All six agents vote. Extension committed and carried out.' },
]
const ORIGINAL_ENTRY_2 = ENTRIES[1].text
const TAMPERED_ENTRY_2 = 'Auditor raises no objection. (This line was quietly rewritten later.)'

function sha256(str) {
  if (window.crypto && window.crypto.subtle) {
    return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(str)).then((buf) =>
      Array.prototype.map
        .call(new Uint8Array(buf), (b) => `0${b.toString(16)}`.slice(-2))
        .join(''),
    )
  }
  let h1 = 0x811c9dc5
  for (let i = 0; i < str.length; i++) {
    h1 ^= str.charCodeAt(i)
    h1 = Math.imul(h1, 0x01000193) >>> 0
  }
  return Promise.resolve(`0000000${h1.toString(16)}`.slice(-8).repeat(8).slice(0, 64))
}

async function computeChain(texts) {
  const hashes = []
  let prev = 'GENESIS'
  for (const text of texts) {
    const h = await sha256(`${prev}|${text}`)
    hashes.push(h)
    prev = h
  }
  return hashes
}

const short = (h) => `${h.slice(0, 10)}…${h.slice(-6)}`

export default function Proof() {
  const [texts, setTexts] = useState(ENTRIES.map((e) => e.text))
  const [stored, setStored] = useState([]) // hashes as sealed
  const [brokenFrom, setBrokenFrom] = useState(-1)
  const [tampered, setTampered] = useState(false)
  const [verdict, setVerdict] = useState('Verifying…')
  const [verified, setVerified] = useState(false)
  const [restoredPulse, setRestoredPulse] = useState(false)

  // Seal the chain on mount.
  useEffect(() => {
    let alive = true
    computeChain(ENTRIES.map((e) => e.text)).then((hashes) => {
      if (!alive) return
      setStored(hashes)
      setVerified(true)
      setVerdict('✓ Chain verified — every link intact')
      const heroHash = document.getElementById('proof-hash')
      if (heroHash) heroHash.textContent = short(hashes[3])
    })
    return () => {
      alive = false
    }
  }, [])

  const flash = (bad) => {
    const flashEl = document.getElementById('flash')
    if (!flashEl || !flashEl.animate) return
    flashEl.classList.toggle('ok', !bad)
    flashEl.animate([{ opacity: bad ? 0.28 : 0.2 }, { opacity: 0 }], {
      duration: 600,
      easing: 'cubic-bezier(0.22,1,0.36,1)',
    })
  }

  const onTamper = () => {
    if (!tampered) {
      const nextTexts = texts.slice()
      nextTexts[1] = TAMPERED_ENTRY_2
      setTexts(nextTexts)
      setTampered(true)
      computeChain(nextTexts).then((now) => {
        let broken = -1
        for (let i = 0; i < now.length; i++) {
          if (now[i] !== stored[i]) {
            broken = i
            break
          }
        }
        setBrokenFrom(broken)
        setVerified(false)
        setVerdict(
          `✗ Verification failed — entry ${broken + 1} no longer matches its seal. History has been touched.`,
        )
        window.setTimeout(() => flash(true), 140)
      })
    } else {
      const nextTexts = texts.slice()
      nextTexts[1] = ORIGINAL_ENTRY_2
      setTexts(nextTexts)
      setTampered(false)
      setBrokenFrom(-1)
      setVerified(true)
      setVerdict('✓ Chain verified — every link intact')
      setRestoredPulse(true)
      window.setTimeout(() => setRestoredPulse(false), 850)
      window.setTimeout(() => flash(false), 140)
    }
  }

  return (
    <section id="proof" data-scene>
      <div className="wrap section-pad">
        <div className="sec-head">
          <span className="sec-tag">The proof chain</span>
          <SplitWords text="Sealed means sealed." />
          <p className="sec-lede">
            Every sealed decision is chained to the one before it with a SHA-256 hash. Change a
            single letter in any entry and every link after it breaks.
            <br />
            <strong>Try it below.</strong>
          </p>
        </div>

        <div className={`chain${verified ? ' verified' : ''}`} id="chain">
          {ENTRIES.map((e, i) => {
            const broken = brokenFrom > -1 && i >= brokenFrom
            return (
              <div
                key={e.label}
                className={`chain-block${broken ? ' broken shake' : ''}${restoredPulse ? ' restored' : ''}`}
              >
                {i > 0 && (
                  <span className="link-arrow" aria-hidden="true">
                    →
                  </span>
                )}
                <span className="b-idx">
                  {e.label}
                  {broken ? ' — link broken' : ''}
                </span>
                <p className="b-text">{texts[i]}</p>
                <div className="b-hash">
                  <span className="lbl">SHA-256</span>
                  {stored[i] ? short(stored[i]) : 'computing…'}
                </div>
                <div className="b-hash" style={{ marginTop: 8 }}>
                  <span className="lbl">Sealed with hash of</span>
                  {i === 0 ? 'GENESIS BLOCK' : stored[i - 1] ? short(stored[i - 1]) : '…'}
                </div>
              </div>
            )
          })}
        </div>

        <div className="chain-status">
          <span className={`chain-verdict${verified ? '' : ' bad'}`} id="chain-verdict">
            {verdict}
          </span>
          <button className="btn btn-tamper magnetic" id="tamper-btn" type="button" onClick={onTamper}>
            {tampered ? 'Restore the original entry' : 'Tamper with entry 2'}
          </button>
          <span className="chain-note">
            Real SHA-256, computed live in your browser — the entries are sample data.
          </span>
        </div>
      </div>
    </section>
  )
}
