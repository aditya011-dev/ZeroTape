// Red-Team Auditor sections — a veto view only, NOT a sign-in seat.
// The Auditor has no X-ZT-Role value, no meetings, no jobs, no mail of
// its own. One job: stop an unfair decision. A veto stops it for good;
// the Auditor never votes and never decides the case itself.
// DEMO-LOCAL: the veto, the fairness scan and the trust scores have no
// contracted endpoint yet (see data.js ENDPOINTS).

import React, { useState } from 'react'
import { UxIntro, Rowline, Notice } from './shared'

export function VetoSection({ state, dispatch }) {
  const [note, setNote] = useState('')
  return (
    <section id="tab-aveto" style={{ marginTop: 22 }}>
      <UxIntro title="Decisions to check">
        Your one job: stop an unfair decision. <strong>A veto stops it for good — you never vote.</strong>
      </UxIntro>
      <div className="card">
        <h3>Needs a fairness look</h3>
        <p>Checked against earlier similar decisions. Similarity to a fair precedent is shown — the call is still yours.</p>
        <div>
          {state.vetoItems.map((v) => (
            <div className="rowline" key={v.id}>
              <div className="grow">
                <b>{v.title}</b>
                <div className="meta">{v.meta}</div>
              </div>
              <span className="tag sky">{v.flag}</span>
              <span className={v.cls ? `tag ${v.cls}` : 'tag'}>{v.status}</span>
              {!v.acted && (
                <>
                  <button type="button" className="mini-btn" onClick={() => { dispatch({ type: 'VETO_DECISION', id: v.id, decision: 'veto' }); setNote(`Vetoed — “${v.title}” is stopped. It cannot go ahead unless it is set up again fairly.`) }}>Veto — stop it</button>
                  <button type="button" className="mini-btn" onClick={() => { dispatch({ type: 'VETO_DECISION', id: v.id, decision: 'fair' }); setNote(`Left to run — “${v.title}” matches the earlier fair decisions.`) }}>Looks fair</button>
                </>
              )}
            </div>
          ))}
        </div>
        <Notice text={note} />
      </div>
    </section>
  )
}

export function ScanSection({ state, dispatch }) {
  const [note, setNote] = useState('')
  const [scanning, setScanning] = useState(false)
  return (
    <section id="tab-ascan" style={{ marginTop: 22 }}>
      <UxIntro title="Fairness scan">
        Check many decisions at once for unfair patterns. <strong>Run the scan, then look at what it flags.</strong>
      </UxIntro>
      <div className="card">
        <h3>Scan the record</h3>
        <p>Looks for the same kind of request getting different answers for different students.</p>
        <div className="step-btns" style={{ margin: '0 0 10px' }}>
          <button
            type="button" className="step-btn" disabled={scanning}
            onClick={() => {
              setScanning(true)
              dispatch({ type: 'RUN_SCAN' })
              setNote('Done — 128 decisions checked. One pattern flagged; it is waiting in Decisions to check.')
              setScanning(false)
            }}
          >
            {scanning ? 'Scanning…' : state.scanDone ? 'Run fairness scan again' : 'Run fairness scan'}
          </button>
        </div>
        {state.scanDone && (
          <div>
            <Rowline title="128 decisions checked" metas={['Extensions, re-sits, waivers and allocations — this term']} tag="Done" tagCls="good" />
            <Rowline title="1 pattern flagged" metas={['TA helpers shared out unevenly — it is in Decisions to check']} tag="Look" tagCls="warn" />
            <Rowline title="Everything else matched precedent" metas={['Same kind of request, same kind of answer']} tag="Fair" tagCls="good" />
          </div>
        )}
        <Notice text={note} />
      </div>
    </section>
  )
}

export function TrustSection({ state }) {
  return (
    <section id="tab-atrust" style={{ marginTop: 22 }}>
      <UxIntro title="Trust scores">
        How fair each seat has been, from the record. <strong>A low score means look closer — it is not a verdict.</strong>
      </UxIntro>
      <div className="card">
        <h3>Scores from the record</h3>
        <div>
          {state.trustScores.map(([name, score, meta]) => (
            <Rowline
              key={name} title={name} metas={[meta]}
              tag={`${score} / 100`} tagCls={score >= 95 ? 'good' : score >= 93 ? 'sky' : 'warn'}
            />
          ))}
        </div>
      </div>
    </section>
  )
}
