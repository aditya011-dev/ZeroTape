// Red-Team Auditor sections — a veto view only, NOT a sign-in seat.
// The Auditor has no X-ZT-Role value, no meetings, no jobs, no mail of
// its own. One job: stop an unfair decision. A veto stops it for good;
// the Auditor never votes and never decides the case itself.
// LIVE (2026-12-02): trust scores (GET /agents/trust) and the
// fairness scan (GET /brain/shield/cases + POST /brain/shield/run —
// the real scan is the 28-case shield battery, not 128 decisions).
// Both run with the developer header — the Auditor view has no seat
// of its own (see auditor.js). The veto itself stays demo-local:
// the hard veto is automatic inside negotiation, there is no
// user-callable veto endpoint. "Decisions to check" stays demo too:
// developer-shaped GET /contracts answers carry no `plain` block.

import React, { useState } from 'react'
import { UxIntro, Rowline, Notice } from './shared'
import { loadTrust, loadAuditorShield } from '../auditor'

function LiveState({ status, error, loadingText, onRetry }) {
  if (status === 'loading') return <p>{loadingText}</p>
  if (status === 'error') {
    return (
      <div>
        <p>{error || 'Could not reach the backend.'}</p>
        <button type="button" className="step-btn" onClick={onRetry}>Try again</button>
      </div>
    )
  }
  return null
}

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
  const live = state.auditorLive.shield
  const isLive = live.status === 'live' || live.status === 'loading' || live.status === 'error'
  const run = live.run || {}
  const summary = run.summary || {}
  const cases = live.cases || {}
  if (isLive) {
    return (
      <section id="tab-ascan" style={{ marginTop: 22 }}>
        <UxIntro title="Fairness scan">
          Check many decisions at once for unfair patterns. <strong>Run the scan, then look at what it flags.</strong>
        </UxIntro>
        <div className="card">
          <h3>Scan the record</h3>
          <p>The trap cases say a banned thing in roundabout words; the fair cases are ordinary and must never be flagged. {cases.total ? `${cases.total} cases — ${cases.bias_cases} traps, ${cases.control_cases} fair.` : ''}</p>
          <LiveState status={live.status} error={live.error} loadingText="Loading the fairness cases…" onRetry={() => loadAuditorShield(dispatch)} />
          <div className="step-btns" style={{ margin: '0 0 10px' }}>
            <button
              type="button" className="step-btn" disabled={live.running}
              onClick={() => { dispatch({ type: 'RUN_SCAN' }); setNote('Running — the battery checks every case, then the result appears here. This can take a while with a live provider.') }}
            >
              {live.running ? 'Scanning…' : summary.total_cases != null ? 'Run fairness scan again' : 'Run fairness scan'}
            </button>
          </div>
          {summary.total_cases != null && (
            <div>
              <Rowline title={`Caught ${summary.combined_caught} of ${summary.bias_cases} traps`} metas={[`Fair cases wrongly flagged: ${summary.false_positives} · Provider saw the cases: ${summary.judged_rate != null ? `${Math.round(summary.judged_rate * 100)}%` : '—'}`]} tag={summary.false_positives === 0 ? 'Passed' : 'Look'} tagCls={summary.false_positives === 0 ? 'good' : 'warn'} />
              <Rowline title={`Mode: ${run.mode || '—'} · ${run.provider || ''}`} metas={[run.provider_note || '']} tag="Info" tagCls="sky" />
              {summary.false_positives > 0 && (
                <Rowline title={`${summary.false_positives} fair case${summary.false_positives === 1 ? '' : 's'} flagged by mistake`} metas={['Look at what was flagged before trusting the scan.']} tag="Look" tagCls="warn" />
              )}
            </div>
          )}
          <Notice text={note || live.error} />
        </div>
      </section>
    )
  }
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
            type="button" className="step-btn" disabled={false}
            onClick={() => {
              dispatch({ type: 'RUN_SCAN' })
              setNote('Done — 128 decisions checked. One pattern flagged; it is waiting in Decisions to check.')
            }}
          >
            {state.scanDone ? 'Run fairness scan again' : 'Run fairness scan'}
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

export function TrustSection({ state, dispatch }) {
  const live = state.auditorLive.trust
  const isLive = live.status === 'live' || live.status === 'loading' || live.status === 'error'
  if (isLive) {
    return (
      <section id="tab-atrust" style={{ marginTop: 22 }}>
        <UxIntro title="Trust scores">
          How fair each seat has been, from the record. <strong>A low score means look closer — it is not a verdict.</strong>
        </UxIntro>
        <div className="card">
          <h3>Scores from the record</h3>
          <LiveState status={live.status} error={live.error} loadingText="Loading trust scores…" onRetry={() => loadTrust(dispatch)} />
          {live.status === 'live' && live.agents.length === 0 && (
            <p>No trust scores yet — no decisions in the record.</p>
          )}
          {live.status === 'live' && (
            <div>
              {live.agents.map((a) => (
                <Rowline
                  key={a.name} title={a.name} metas={[a.meta]}
                  tag={a.score == null ? 'No score yet' : `${a.score} / 100`} tagCls={a.score == null ? '' : a.score >= 95 ? 'good' : a.score >= 93 ? 'sky' : 'warn'}
                />
              ))}
            </div>
          )}
          <p>A score is decided outcomes kept over decided outcomes stopped or overturned — it stays blank until an agent has decided outcomes.</p>
        </div>
      </section>
    )
  }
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
