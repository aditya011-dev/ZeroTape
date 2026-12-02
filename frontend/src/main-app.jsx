import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import ConsoleLogin from './console-login/ConsoleLogin'

// The app's own entry (beta.39): this page is the ZeroTape app and
// nothing else — it boots straight into the sign-in and the console,
// with no website around it.
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ConsoleLogin />
  </StrictMode>,
)
