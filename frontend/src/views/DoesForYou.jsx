import { CanDoPanel } from '../components/Seamless'
import { WatchingStrip } from '../convo/Watching'
import PageHead from '../components/PageHead'
import D2LConnect from './D2LConnect'

// What ZeroTape does for you (beta.29): the breadth, on its own page.
// Until now two brochure blocks — "what ZeroTape is watching" and
// "what ZeroTape can do" — sat under every role's home conversation,
// explaining the product instead of running it. The de-complexity
// law moved them here: one page, linked from More, that says the
// whole breadth once, plainly.
export default function DoesForYou() {
  return (
    <div>
      <PageHead
        title="What ZeroTape does for you"
        intro="What ZeroTape watches, and everything it can do — on one page."
      />
      <div className="space-y-10">
        <WatchingStrip />
        <CanDoPanel openByDefault />
        <D2LConnect />
      </div>
    </div>
  )
}
