import { useState } from 'react'
import CheckingPanel from '../components/CheckingPanel'
import EvidenceIntake from '../components/EvidenceIntake'
import EvidenceQueuePanel from '../components/EvidenceQueue'
import PageHead from '../components/PageHead'

// Check work: assessment checking (beta.44, no answer key) and
// work compared with each other (beta.21), one method at a time,
// never a verdict. A person decides.
export default function EvidencePage() {
  const [queueNonce, setQueueNonce] = useState(0)
  return (
    <div>
      <PageHead
        kicker="Check work"
        title="Check work"
        intro="The AI suggests. You confirm. Corrections are remembered."
      />
      <div className="space-y-5">
        <CheckingPanel kicker="Check work" />
        <EvidenceIntake onCreated={() => setQueueNonce((n) => n + 1)} kicker="Check work" />
        <EvidenceQueuePanel key={queueNonce} />
      </div>
    </div>
  )
}
