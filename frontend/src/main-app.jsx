import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { ConsoleRoot } from './App.jsx'

// The app's own entry (beta.39): this page is the ZeroTape app and
// nothing else — it boots straight into the sign-in and the console,
// with no website around it.
//
// beta.40: the sign-in is Pranjay's login (src/console-login/), and
// the console behind it is the glass console of record (ConsoleRoot
// above). The two were each built as a page of their own — his
// stylesheet styles bare header/h1 elements, and the console's
// shell is built from the same elements — so they can never share
// one document without deforming each other. The door therefore
// hands over with a reload: his login stores the picked seat
// (localStorage 'zt-role') and the flag below, reloads, and this
// entry then boots the console alone. Until the flag is set, only
// the login is loaded (lazily, styles and all); once it is set,
// the login's code and styles are never loaded into the console's
// page. The flag lives in sessionStorage: a new tab signs in again.
const ConsoleLogin = lazy(() => import('./console-login/ConsoleLogin'))

function doorEntered() {
  try {
    return window.sessionStorage.getItem('zt-door') === 'glass'
  } catch {
    return false
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {doorEntered() ? (
      <ConsoleRoot />
    ) : (
      <Suspense fallback={null}>
        <ConsoleLogin />
      </Suspense>
    )}
  </StrictMode>,
)
