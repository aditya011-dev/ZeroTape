import { useEffect, useState } from 'react'
import { api, getRole } from '../api'
import { useApi } from '../hooks'
import PageHead from '../components/PageHead'
import { ZTMark } from '../convo/Thread'

// Mail — what ZeroTape has sent (beta.27). beta.26 kept a mailbox
// inside this app; the owner rejected that ("we need it to integrate
// with gmail and send mails there"). So mail is real email now:
// ZeroTape sends through Gmail to each person's own address, and
// replies come back the same way. This page is NOT an inbox — it is
// the oversight record for the Dean, the Dean's Assistant and the
// Controller: what was sent, to whom, which replies came back, what
// is waiting in the tray and why, and the switches. People's own
// mail lives in their own email inbox, and this page says so.

const PURPOSE_WORDS = {
  course_line_teacher: 'A course needs your eye',
  course_line_student: 'About your course',
  decision_settled: 'A decision, settled',
  deadline_reminder: 'A deadline, coming up',
  evidence_flag: "Work that needs a person's eye",
  reply: 'A conversation',
}

const OVERSIGHT = ['dean', 'assistant', 'developer']

function whenWords(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString(undefined, {
    day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
  })
}

function writerWords(m) {
  if (m.writer === 'ai') return 'Written fresh for this person by ZeroTape'
  if (m.writer === 'floor') return "Written with ZeroTape's built-in wording — the AI writer is off"
  if (m.writer === 'centre') return 'Written by ZeroTape in reply'
  return ''
}

function GroupHead({ children }) {
  return (
    <h2 className="mb-[7px] ml-5 mt-9 text-[13px] font-semibold uppercase tracking-[0.035em] text-slate-500 first:mt-0">
      {children}
    </h2>
  )
}

// ---------------------------------------------------------------- one thread

function ThreadPane({ id, onBack }) {
  const q = useApi(`/mail/threads/${id}`)
  const t = q.data

  return (
    <div>
      <button type="button" onClick={onBack}
        className="mb-4 text-[15px] font-medium text-zt-teal transition hover:brightness-110">
        ‹ Everything ZeroTape has sent
      </button>
      {!t ? (
        <p className="text-[15px] text-slate-400">Opening the record…</p>
      ) : (
        <>
          <h3 className="text-[19px] font-semibold text-slate-50">{t.subject}</h3>
          <p className="mt-1 text-[13px] text-slate-500">
            {PURPOSE_WORDS[t.purpose] || 'A conversation'} · With {t.person}
            {t.person_email ? ` · ${t.person_email}` : ' · no email address written down yet'}
          </p>
          <div className="mt-6 space-y-7">
            {t.messages.map((m) =>
              m.direction === 'out' ? (
                <div key={m.id} className="flex gap-3">
                  <div className="mt-0.5 shrink-0"><ZTMark size={26} /></div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium text-slate-400">
                      ZeroTape · {whenWords(m.created_at)}
                    </p>
                    {m.subject && m.subject !== t.subject && (
                      <p className="mt-1 text-[15px] font-semibold text-slate-100">{m.subject}</p>
                    )}
                    <div className="mt-1 space-y-3">
                      {String(m.body || '').split('\n\n').map((p, i) => (
                        <p key={i} className="whitespace-pre-line text-[15.5px] leading-[1.6] text-slate-200">{p}</p>
                      ))}
                    </div>
                    <p className="mt-2 text-[12px] text-slate-600">
                      {writerWords(m)}
                      {m.delivery?.status === 'sent' && (
                        <> · Sent by email{m.delivery.sent_to ? ` to ${m.delivery.sent_to}` : ''}</>
                      )}
                      {m.delivery?.status === 'held' && (
                        <> · <span className="text-zt-rose">Waiting in the tray — {m.delivery.reason}</span></>
                      )}
                    </p>
                  </div>
                </div>
              ) : (
                <div key={m.id} className="ml-10 rounded-[12px] bg-panel2 px-4 py-3">
                  <p className="text-[13px] font-medium text-slate-400">
                    {t.person} · replied by email · {whenWords(m.created_at)}
                  </p>
                  <p className="mt-1 whitespace-pre-line text-[15.5px] leading-[1.6] text-slate-100">{m.body}</p>
                </div>
              ),
            )}
          </div>

          {t.has_pending && (
            <p className="mt-7 rounded-[12px] bg-zt-yellow/10 px-4 py-3 text-[14.5px] leading-relaxed text-zt-yellow">
              ZeroTape asked {t.person} a question in its last letter and is waiting for
              their yes or no — they answer by email, and the answer is carried out here on
              the record.
            </p>
          )}
          <p className="mt-7 text-[13px] leading-relaxed text-slate-600">
            This is the record of the conversation, kept for oversight. {t.person} reads and
            answers these letters in their own email inbox — there is nothing to reply to here.
          </p>
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- the tray

function Tray() {
  const q = useApi('/mail/outbox')
  const [cap, setCap] = useState('')
  const [quietStart, setQuietStart] = useState('')
  const [quietEnd, setQuietEnd] = useState('')
  const [redirect, setRedirect] = useState('')
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState(null)
  const settings = q.data?.settings
  const rows = q.data?.outbox || []

  useEffect(() => {
    if (!settings) return
    setCap(String(settings.daily_cap))
    setQuietStart(String(settings.quiet_start))
    setQuietEnd(String(settings.quiet_end))
    setRedirect(settings.test_redirect || '')
  }, [settings?.daily_cap, settings?.quiet_start, settings?.quiet_end,
      settings?.test_redirect])

  async function save(body, label, done) {
    setBusy(label)
    setNote(null)
    try {
      await api.put('/mail/settings', body)
      setNote(done || 'Saved — and anything waiting in the tray was tried again.')
      q.refresh()
    } catch (e) {
      setNote(e.message || 'That did not save.')
    } finally {
      setBusy('')
    }
  }

  async function checkNow() {
    setBusy('check')
    setNote(null)
    try {
      const out = await api.post('/mail/check', {})
      setNote(`Looked just now: wrote ${out.created} new message${out.created === 1 ? '' : 's'} — ${out.sent} sent, ${out.held} held in the tray.`)
      q.refresh()
    } catch (e) {
      setNote(e.message || 'The check did not run.')
    } finally {
      setBusy('')
    }
  }

  async function inboxNow() {
    setBusy('inbox')
    setNote(null)
    try {
      const out = await api.post('/mail/inbox/check', {})
      if (!out.configured) {
        setNote(out.note)
      } else if (out.error) {
        setNote(`The inbox could not be checked just now — ${out.error} It will be tried again on its own.`)
      } else if (out.paused) {
        setNote(`Checked the inbox: ${out.new} new repl${out.new === 1 ? 'y' : 'ies'} recorded. Answers are paused — the kill switch is on — and will go out when it is switched off.`)
      } else {
        setNote(`Checked the inbox: ${out.new} new repl${out.new === 1 ? 'y' : 'ies'}, ${out.answered} answered.`)
      }
      q.refresh()
    } catch (e) {
      setNote(e.message || 'The inbox check did not run.')
    } finally {
      setBusy('')
    }
  }

  if (!settings) return <p className="text-[15px] text-slate-400">Opening the tray…</p>
  const held = rows.filter((r) => r.status === 'held')
  const sent = rows.filter((r) => r.status === 'sent')
  const gmail = settings.transport?.gmail || {}
  const hourOptions = Array.from({ length: 24 }, (_, h) => h)

  return (
    <div>
      <GroupHead>Waiting in the tray ({held.length})</GroupHead>
      {held.length === 0 ? (
        <p className="px-1 text-[14.5px] text-slate-400">Nothing is waiting. Everything written has been sent.</p>
      ) : (
        <div className="ios-shadow divide-y divide-line overflow-hidden rounded-[14px] border border-line bg-panel px-4">
          {held.map((r) => (
            <div key={r.id} className="py-3">
              <p className="text-[15px] text-slate-100">
                To {r.person} — {r.subject || PURPOSE_WORDS[r.purpose] || 'A message'}
              </p>
              <p className="mt-0.5 text-[13.5px] text-zt-rose">Held: {r.reason}</p>
            </div>
          ))}
        </div>
      )}

      <GroupHead>Sent ({sent.length})</GroupHead>
      {sent.length === 0 ? (
        <p className="px-1 text-[14.5px] text-slate-400">Nothing sent yet.</p>
      ) : (
        <div className="ios-shadow divide-y divide-line overflow-hidden rounded-[14px] border border-line bg-panel px-4">
          {sent.map((r) => (
            <div key={r.id} className="flex flex-wrap items-baseline justify-between gap-2 py-3">
              <p className="text-[15px] text-slate-100">
                To {r.person} — {r.subject || PURPOSE_WORDS[r.purpose] || 'A message'}
              </p>
              <p className="text-[12.5px] text-slate-500">
                By email{r.sent_to ? ` to ${r.sent_to}` : ''} · {whenWords(r.created_at)}
              </p>
            </div>
          ))}
        </div>
      )}

      <GroupHead>Mail settings</GroupHead>
      <div className="ios-shadow rounded-[14px] border border-line bg-panel p-5">
      <p className="max-w-[62ch] text-[14.5px] leading-relaxed text-slate-400">
        Everything ZeroTape sends waits in the tray first. Before anything is sent, the tray
        checks: the kill switch, whether the person asked not to be written to, the quiet
        hours, and the daily limit. Anything held waits above with its reason in plain words —
        nothing is quietly dropped.
      </p>

      <div className="mt-5 rounded-[12px] bg-panel2 px-4 py-3">
        <p className="text-[14.5px] font-medium text-slate-100">
          {gmail.configured
            ? `Email is connected — sending through Gmail from ${gmail.sender}`
            : 'Email is not connected yet'}
        </p>
        <p className="mt-1 text-[13.5px] leading-relaxed text-slate-400">{gmail.note}</p>
        {gmail.configured && (
          <p className="mt-1 text-[13.5px] leading-relaxed text-slate-400">
            Sending as “{gmail.sender_name}”. The app password is set, and kept only in the
            backend's own settings file — never in this app. ZeroTape also checks this inbox
            for replies on its own, every few minutes.
          </p>
        )}
      </div>

      <div className="mt-5 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={busy === 'kill'}
            onClick={() => save({ kill_switch: !settings.kill_switch }, 'kill')}
            className={`rounded-full px-4 py-2 text-[13.5px] font-semibold transition disabled:opacity-40 ${
              settings.kill_switch
                ? 'bg-zt-rose text-ink hover:brightness-110'
                : 'border border-line text-slate-200 hover:text-slate-50'
            }`}>
            {settings.kill_switch ? 'Kill switch is ON — all mail stopped. Tap to switch it off'
              : 'Kill switch is off — tap to stop all mail at once'}
          </button>
          <button type="button" disabled={busy === 'check'} onClick={checkNow}
            className="rounded-full border border-line px-4 py-2 text-[13.5px] font-medium text-slate-200 transition hover:text-slate-50 disabled:opacity-40">
            {busy === 'check' ? 'Looking…' : 'Look for news now'}
          </button>
          <button type="button" disabled={busy === 'inbox'} onClick={inboxNow}
            className="rounded-full border border-line px-4 py-2 text-[13.5px] font-medium text-slate-200 transition hover:text-slate-50 disabled:opacity-40">
            {busy === 'inbox' ? 'Checking…' : 'Check the inbox now'}
          </button>
        </div>

        <div className="flex flex-wrap items-end gap-4">
          <label className="block">
            <span className="mb-1 block text-[12.5px] text-slate-500">Messages to one person, per day</span>
            <input value={cap} onChange={(e) => setCap(e.target.value)} inputMode="numeric"
              className="w-24 rounded-[10px] border border-line bg-ink px-3 py-2 text-[14px] text-slate-100 outline-none focus:border-zt-cyan/60" />
          </label>
          <label className="block">
            <span className="mb-1 block text-[12.5px] text-slate-500">Quiet hours begin (24-hour clock)</span>
            <select value={quietStart} onChange={(e) => setQuietStart(e.target.value)}
              className="rounded-[10px] border border-line bg-ink px-3 py-2 text-[14px] text-slate-100 outline-none">
              {hourOptions.map((h) => <option key={h} value={h}>{h}:00</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[12.5px] text-slate-500">Quiet hours end</span>
            <select value={quietEnd} onChange={(e) => setQuietEnd(e.target.value)}
              className="rounded-[10px] border border-line bg-ink px-3 py-2 text-[14px] text-slate-100 outline-none">
              {hourOptions.map((h) => <option key={h} value={h}>{h}:00</option>)}
            </select>
          </label>
          <button type="button" disabled={busy === 'limits'}
            onClick={() => save({ daily_cap: Number(cap) || 0, quiet_start: Number(quietStart), quiet_end: Number(quietEnd) }, 'limits')}
            className="rounded-full bg-zt-teal px-4 py-2 text-[13.5px] font-semibold text-ink transition hover:brightness-110 disabled:opacity-40">
            Save the limits
          </button>
        </div>
        <p className="text-[13px] text-slate-500">
          {settings.quiet_start === settings.quiet_end
            ? 'The quiet hours are switched off right now — the beginning and the end are the same hour.'
            : `Quiet hours right now: ${settings.quiet_words}.`}{' '}
          Replies a person asked for are never held back by the daily limit.
        </p>

        <div className="rounded-[12px] bg-panel2 px-4 py-3">
          <p className="text-[14.5px] font-medium text-slate-100">Send all test mail to</p>
          <p className="mt-1 max-w-[62ch] text-[13.5px] leading-relaxed text-slate-400">
            For testing only: while an address is written here, every letter ZeroTape sends
            goes to this one inbox instead — with the person it was really for named at the
            top of the message — so all the mail can be watched in one place. Leave it empty
            and mail goes to each person's own address.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="mb-1 block text-[12.5px] text-slate-500">One inbox for all test mail</span>
              <input value={redirect} onChange={(e) => setRedirect(e.target.value)}
                placeholder="Leave empty to send to people's own addresses"
                className="w-72 rounded-[10px] border border-line bg-ink px-3 py-2 text-[14px] text-slate-100 outline-none focus:border-zt-cyan/60" />
            </label>
            <button type="button" disabled={busy === 'redirect'}
              onClick={() => save({ test_redirect: redirect.trim() }, 'redirect',
                redirect.trim()
                  ? 'Saved — from now on, all mail goes to that one inbox, with the person it was for named at the top.'
                  : 'Saved — mail goes to each person’s own address again.')}
              className="rounded-full border border-line px-4 py-2 text-[13.5px] font-medium text-slate-200 transition hover:text-slate-50 disabled:opacity-40">
              Save
            </button>
          </div>
          {settings.test_redirect && (
            <p className="mt-2 text-[13px] font-medium text-zt-yellow">
              Test mail is being sent to {settings.test_redirect} right now.
            </p>
          )}
        </div>
        {note && <p className="text-[14.5px] font-medium text-zt-teal">{note}</p>}
      </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- the page

export default function MailPage() {
  const role = getRole()
  const oversight = OVERSIGHT.includes(role)
  const threadsQ = useApi(oversight ? '/mail/threads' : null)
  const [sel, setSel] = useState(null)
  const threads = threadsQ.data?.threads || []

  if (!oversight) {
    return (
      <div>
        <PageHead title="Mail"
          sub="ZeroTape writes to you by email, at your own email address — and answers there when you write back." />
        <p className="max-w-[62ch] text-[15.5px] leading-relaxed text-slate-300">
          There is no mailbox inside this app. When ZeroTape sees something that concerns
          you — a course crossing its line, a decision that touches you, a deadline coming
          close — it writes to you in your own email inbox, in your own context, and you can
          answer in the same thread. The record of everything ZeroTape has sent is kept by
          the Dean, the Dean's Assistant and the Controller.
        </p>
      </div>
    )
  }

  return (
    <div>
      <PageHead title="Mail — what ZeroTape has sent"
        sub="The oversight record: every letter ZeroTape has sent by email, the replies that came back, and what is waiting. This is not an inbox — people's own mail lives in their email." />
      {sel ? (
        <ThreadPane id={sel} onBack={() => { setSel(null); threadsQ.refresh() }} />
      ) : (
        <>
          {threadsQ.loading && !threadsQ.data ? (
            <p className="text-[15px] text-slate-400">Opening the record…</p>
          ) : threads.length === 0 ? (
            <p className="max-w-[62ch] text-[15.5px] leading-relaxed text-slate-300">
              Nothing has been written yet. When ZeroTape sees something a person should
              hear about, it writes to them by email — and the letter, and any reply, will
              be recorded here.
            </p>
          ) : (
            <div className="ios-shadow divide-y divide-line overflow-hidden rounded-[14px] border border-line bg-panel px-4">
              {threads.map((t) => (
                <button key={t.id} type="button" onClick={() => setSel(t.id)}
                  className="block w-full py-4 text-left transition hover:bg-panel2/60">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="text-[15.5px] font-semibold text-slate-50">{t.subject}</span>
                    <span className="shrink-0 text-[12px] text-slate-600">{whenWords(t.updated_at)}</span>
                  </span>
                  <span className="mt-0.5 block text-[13px] text-slate-500">
                    With {t.person}
                    {t.person_email ? ` · ${t.person_email}` : ' · no email address written down yet'}
                    {' '}· {PURPOSE_WORDS[t.purpose] || 'A conversation'} · By email
                  </span>
                  <span className="mt-1 block truncate text-[14.5px] text-slate-400">
                    {t.last_from === 'ZeroTape' ? 'ZeroTape: ' : `${t.person}: `}{t.preview}
                  </span>
                </button>
              ))}
            </div>
          )}
          <Tray />
        </>
      )}
    </div>
  )
}
