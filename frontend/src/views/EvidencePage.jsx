import { useState } from 'react'
import CheckingPanel from '../components/CheckingPanel'
import EvidenceIntake from '../components/EvidenceIntake'
import EvidenceQueuePanel from '../components/EvidenceQueue'
import PageHead from '../components/PageHead'

// Check work: two kinds of checking live here. Assessment checking
// (beta.44) — one assessment checked against the teacher's answer
// key, with suggested marks the teacher confirms. And the evidence
// intake (beta.21) — pieces of work compared with each other, one
// method at a time, never a verdict; a person decides.
export default function EvidencePage() {
  const [queueNonce, setQueueNonce] = useState(0)
  return (
    <div>
      <PageHead
        kicker="Check work"
        title="Work checked by the AI, and confirmed by a person."
        intro="Send in an assessment and the AI checks it against the questions — there is no answer key. ZeroTape suggests, you confirm every mark, and your corrections are remembered. Or compare pieces of work with each other, one method at a time — never one mixed “copying score”, and never a verdict."
      />
      <div className="space-y-5">
        <CheckingPanel kicker="Check work" />
        <EvidenceIntake onCreated={() => setQueueNonce((n) => n + 1)} kicker="Check work" />
        <EvidenceQueuePanel key={queueNonce} />
      </div>
    </div>
  )
}
