import { useState } from 'react'
import EvidenceIntake from '../components/EvidenceIntake'
import EvidenceQueuePanel from '../components/EvidenceQueue'
import PageHead from '../components/PageHead'

// Check work (beta.21): the evidence intake (pick more files, drop
// them, pick a whole folder — the beta.18 add-flow, kept whole) over
// the queue of checks and the decisions people recorded on them.
// Similarity evidence only, one method at a time — never a verdict.
export default function EvidencePage() {
  const [queueNonce, setQueueNonce] = useState(0)
  return (
    <div>
      <PageHead
        kicker="Check work"
        title="Work that looked alike, checked by a person."
        intro="Send in two or more pieces of work and ZeroTape compares them, one method at a time. The numbers are never mixed into a single “copying score”, and nothing here calls anyone a cheat — a person reads the evidence and decides."
      />
      <div className="space-y-5">
        <EvidenceIntake onCreated={() => setQueueNonce((n) => n + 1)} kicker="Check work" />
        <EvidenceQueuePanel key={queueNonce} />
      </div>
    </div>
  )
}
