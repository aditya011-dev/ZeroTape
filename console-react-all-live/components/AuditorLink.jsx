// The Red-Team Auditor has no sign-in seat — it only blocks unfair
// decisions, it never votes. This link opens the veto view directly
// from the sign-in step (the seat picker), NOT as a seat radio.
// Drop it into the seat step in console-login-react/components/Login.jsx,
// under the "Not sure?" help line, and pass the same onEnter the seat
// picker uses — onEnter('Auditor') opens the console with role 'Auditor'.
//
// Exact prototype copy:
//   <div className="seat-help"><strong>Red-Team Auditor?</strong> It has
//   no sign-in seat — it only blocks unfair decisions, it never votes.
//   <button className="link-btn" type="button">Open the Auditor veto
//   view →</button></div>
//
// .seat-help and .link-btn already live in ConsoleLogin.css.

import React from 'react'

export default function AuditorLink({ onEnter }) {
  return (
    <div className="seat-help">
      <strong>Red-Team Auditor?</strong> It has no sign-in seat — it only blocks unfair decisions, it never votes.{' '}
      <button className="link-btn" type="button" onClick={() => onEnter('Auditor')}>
        Open the Auditor veto view →
      </button>
    </div>
  )
}
