import { useCallback, useEffect, useState } from 'react'
import { API_BASE } from '../api'
import RingMark from '../landing/RingMark'

// Sign-in, keys, claims and consent (the real ecosystem, beta.34).
// These screens stand in front of the console only when sign-in is
// switched on for this copy of ZeroTape; with sign-in off, the
// console opens exactly as it always has. Every word a person reads
// here is plain: no machinery, no short forms.

export async function authCall(path, { method = 'GET', body } = {}) {
  const res = await fetch(API_BASE + path, {
    method,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    throw new Error((data && data.detail) || 'Something went wrong. Please try again.')
  }
  return data
}

export async function signOut() {
  try {
    await authCall('/auth/logout', { method: 'POST', body: {} })
  } catch {
    // Leaving anyway — the next visit reads the truth from the server.
  }
  window.location.reload()
}

const PART_WORDS = {
  student: 'Student',
  teacher: 'Teacher',
  mentor: 'Mentor',
  assistant: "Dean's Assistant",
  dean: 'Dean',
  developer: 'Developer',
}

function Shell({ children }) {
  return (
    <div className="zt-app flex min-h-[100dvh] flex-col items-center px-4 py-10 font-grotesk text-slate-200">
      <div className="flex items-center gap-2.5">
        <RingMark size={30} spin />
        <span className="text-[19px] font-semibold tracking-[-0.01em] text-slate-50">ZeroTape</span>
      </div>
      <div className="mt-8 w-full max-w-[560px]">{children}</div>
    </div>
  )
}

function Card({ children }) {
  return (
    <div className="rounded-2xl border border-line bg-panel p-6 shadow-xl sm:p-8">{children}</div>
  )
}

const inputCls =
  'w-full rounded-md border border-line bg-ink px-3 py-2.5 text-[15px] text-slate-100 outline-none focus:border-zt-cyan/60'
const selectCls =
  'w-full cursor-pointer rounded-md border border-line bg-panel2 px-3 py-2.5 text-[15px] text-slate-100 outline-none focus:border-zt-cyan/60'
const primaryBtn =
  'rounded-full bg-zt-teal px-5 py-[11px] text-[14.5px] font-semibold text-ink transition hover:brightness-110 disabled:opacity-40'
const quietBtn =
  'rounded-full border border-line px-4 py-[10px] text-[13.5px] font-medium text-slate-200 transition hover:border-zt-teal/50 hover:text-zt-teal disabled:opacity-40'

export function SignInScreen({ status }) {
  return (
    <Shell>
      <Card>
        <h1 className="text-[24px] font-semibold text-slate-50">Sign in to ZeroTape</h1>
        <p className="mt-3 text-[15.5px] leading-relaxed text-slate-300">
          Use the Google account your university knows you by. That account becomes the
          address ZeroTape writes to — there is nothing else to set up.
        </p>
        {status && status.google_connected === false ? (
          <p className="mt-5 rounded-md border border-line bg-ink px-4 py-3 text-[14.5px] leading-relaxed text-slate-300">
            Sign-in is not connected on this copy of ZeroTape yet. The person who looks
            after this copy finishes the connection first — then this page will let you in.
          </p>
        ) : (
          <a
            href={`${API_BASE}/auth/google/login`}
            className="mt-6 inline-block rounded-full bg-zt-teal px-6 py-3 text-[15px] font-semibold text-ink transition hover:brightness-110"
          >
            Continue with Google
          </a>
        )}
        {status && status.provider === 'test' && (
          <p className="mt-5 text-[13.5px] leading-relaxed text-slate-500">
            This copy is in practice mode: the button takes you through the same steps
            with a practice account, so the whole way in can be tried safely.
          </p>
        )}
      </Card>
    </Shell>
  )
}

export function HeldScreen({ me }) {
  return (
    <Shell>
      <Card>
        <h1 className="text-[24px] font-semibold text-slate-50">Your door is being held</h1>
        <p className="mt-3 text-[15.5px] leading-relaxed text-slate-300">{me.hold}</p>
        <button type="button" onClick={signOut} className={`${quietBtn} mt-6`}>
          Sign out
        </button>
      </Card>
    </Shell>
  )
}

export function ConsentScreen({ me }) {
  const isStudent = (me.roles || []).includes('student')
  const [channels, setChannels] = useState(['mail'])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function toggle(ch) {
    setChannels((cs) => (cs.includes(ch) ? cs.filter((c) => c !== ch) : [...cs, ch]))
  }

  async function save() {
    setBusy(true)
    setError('')
    try {
      await authCall('/auth/consent', { method: 'POST', body: { channels } })
      window.location.reload()
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }

  const rows = [
    ['mail', 'Email', 'Letters about your work, in the inbox of the account you signed in with.'],
    ['text', 'Text messages', 'Short messages to your phone when something needs you soon.'],
  ]
  if (!isStudent) {
    rows.push(['call', 'Phone calls', 'A call from ZeroTape when something cannot wait for a letter.'])
  }

  return (
    <Shell>
      <Card>
        <h1 className="text-[24px] font-semibold text-slate-50">How ZeroTape may reach you</h1>
        <p className="mt-3 text-[15.5px] leading-relaxed text-slate-300">
          One question, asked once. ZeroTape only ever reaches you in the ways you choose
          here, and only about your own work.
        </p>
        <div className="mt-6 space-y-3">
          {rows.map(([value, label, line]) => (
            <label
              key={value}
              className="flex cursor-pointer items-start gap-3 rounded-md border border-line bg-ink px-4 py-3.5"
            >
              <input
                type="checkbox"
                checked={channels.includes(value)}
                onChange={() => toggle(value)}
                className="mt-1 h-4 w-4 shrink-0 accent-teal-400"
              />
              <span>
                <span className="block text-[15px] font-medium text-slate-100">{label}</span>
                <span className="block text-[13.5px] leading-relaxed text-slate-400">{line}</span>
              </span>
            </label>
          ))}
        </div>
        {isStudent && (
          <p className="mt-4 text-[14px] leading-relaxed text-slate-400">
            ZeroTape never calls a student — email and text messages only.
          </p>
        )}
        {error && <p className="mt-4 text-[14px] text-zt-rose">{error}</p>}
        <button type="button" onClick={save} disabled={busy} className={`${primaryBtn} mt-6`}>
          Save and carry on
        </button>
      </Card>
    </Shell>
  )
}

const CLAIM_STATUS_WORDS = {
  waiting: 'Waiting for a person to confirm it.',
  verified: 'Confirmed. Your key has been sent — check the email of the account you signed in with, then enter the key above.',
  approved: 'Confirmed. Your key has been sent — check the email of the account you signed in with, then enter the key above.',
  declined: 'This one was turned down.',
}

export function KeyEntryScreen({ me }) {
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [directory, setDirectory] = useState(null)
  const [mine, setMine] = useState([])
  const [part, setPart] = useState('student')
  const [classId, setClassId] = useState('')
  const [deptId, setDeptId] = useState('')

  const loadMine = useCallback(async () => {
    try {
      const out = await authCall('/auth/claims/mine')
      setMine(out.claims || [])
    } catch {
      setMine([])
    }
  }, [])

  useEffect(() => {
    loadMine()
    authCall('/auth/directory')
      .then((d) => {
        setDirectory(d)
        const firstDept = (d.departments || [])[0]
        if (firstDept) {
          setDeptId(firstDept.id)
          if ((firstDept.classes || [])[0]) setClassId(firstDept.classes[0].id)
        }
      })
      .catch(() => setDirectory({ departments: [] }))
  }, [loadMine])

  async function redeem() {
    setBusy(true)
    setError('')
    try {
      await authCall('/auth/redeem', { method: 'POST', body: { key: key.trim() } })
      window.location.reload()
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }

  async function claim() {
    setBusy(true)
    setError('')
    setNote('')
    try {
      const body =
        part === 'student'
          ? { claimed_role: 'student', class_id: classId }
          : { claimed_role: part, department_id: deptId }
      const out = await authCall('/auth/claims', { method: 'POST', body })
      setNote(out.message || '')
      loadMine()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const departments = directory?.departments || []
  const allClasses = departments.flatMap((d) =>
    (d.classes || []).map((c) => ({ ...c, deptName: d.name })),
  )

  return (
    <Shell>
      <Card>
        <h1 className="text-[24px] font-semibold text-slate-50">
          Welcome, {me.user?.name ? me.user.name.split(' ')[0] : 'there'}
        </h1>
        <p className="mt-3 text-[15.5px] leading-relaxed text-slate-300">
          You are signed in. One more step gives you your part in ZeroTape.
        </p>

        <h2 className="mt-7 text-[16px] font-semibold text-slate-100">Have a key?</h2>
        <p className="mt-1 text-[14px] leading-relaxed text-slate-400">
          A key arrives in your email, or is handed to you by your Dean. It works once.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <input
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="Your key"
            aria-label="Your key"
            className={`${inputCls} min-w-[220px] flex-1`}
          />
          <button type="button" onClick={redeem} disabled={busy || !key.trim()} className={primaryBtn}>
            Enter the key
          </button>
        </div>

        <h2 className="mt-9 text-[16px] font-semibold text-slate-100">No key yet?</h2>
        <p className="mt-1 text-[14px] leading-relaxed text-slate-400">
          Tell ZeroTape who you are. If your name is on the record, your key is sent to
          your email at once. If it is not, the person who can confirm you gets one
          question — nothing is given without their word.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-[13px] text-slate-400">I am a</span>
            <select value={part} onChange={(e) => setPart(e.target.value)} className={selectCls}>
              <option value="student">Student</option>
              <option value="teacher">Teacher</option>
              <option value="mentor">Mentor</option>
              <option value="assistant">Dean&rsquo;s Assistant</option>
            </select>
          </label>
          {part === 'student' ? (
            <label className="block">
              <span className="mb-1 block text-[13px] text-slate-400">My class</span>
              <select value={classId} onChange={(e) => setClassId(e.target.value)} className={selectCls}>
                {allClasses.length === 0 && <option value="">No classes are set up yet</option>}
                {allClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} — {c.deptName}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="block">
              <span className="mb-1 block text-[13px] text-slate-400">My department</span>
              <select value={deptId} onChange={(e) => setDeptId(e.target.value)} className={selectCls}>
                {departments.length === 0 && <option value="">No departments are set up yet</option>}
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <button
          type="button"
          onClick={claim}
          disabled={busy || (part === 'student' ? !classId : !deptId)}
          className={`${quietBtn} mt-4`}
        >
          Ask for my key
        </button>
        {note && <p className="mt-4 text-[14.5px] font-medium text-zt-teal">{note}</p>}
        {error && <p className="mt-4 text-[14px] text-zt-rose">{error}</p>}

        {mine.length > 0 && (
          <div className="mt-8 border-t border-line pt-5">
            <h2 className="text-[15px] font-semibold text-slate-100">Your requests</h2>
            <ul className="mt-3 space-y-3">
              {mine.map((c) => (
                <li key={c.id} className="text-[14.5px] leading-relaxed text-slate-300">
                  <span className="font-medium text-slate-100">
                    {PART_WORDS[c.claimed_role] || c.claimed_role}
                  </span>{' '}
                  — {CLAIM_STATUS_WORDS[c.status] || c.status}
                  {c.status === 'declined' && c.note ? ` ${c.note}` : ''}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-8 border-t border-line pt-5">
          <button type="button" onClick={signOut} className={quietBtn}>
            Sign out
          </button>
        </div>
      </Card>
    </Shell>
  )
}

// The approval surface for claims (mentor, Dean, Developer): each
// waiting claim is one question with two answers. Renders nothing
// when sign-in is off or nothing is waiting — the demo console and
// quiet days stay exactly as they are.
export function ClaimApprovals() {
  const [claims, setClaims] = useState([])
  const [notes, setNotes] = useState({})
  const [busy, setBusy] = useState('')

  const load = useCallback(async () => {
    try {
      const status = await authCall('/auth/status')
      if (status.auth !== 'on') return
      const out = await authCall('/auth/claims/waiting')
      setClaims(out.claims || [])
    } catch {
      setClaims([])
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function decide(claim, kind) {
    setBusy(claim.id)
    try {
      await authCall(`/auth/claims/${claim.id}/${kind}`, {
        method: 'POST',
        body: kind === 'decline' ? { note: notes[claim.id] || '' } : {},
      })
      await load()
    } catch {
      // The list reload shows the truth either way.
      await load()
    } finally {
      setBusy('')
    }
  }

  if (claims.length === 0) return null

  return (
    <section aria-label="People waiting for your word" className="mb-8">
      <h2 className="text-[17px] font-semibold text-slate-50">People waiting for your word</h2>
      <p className="mt-1 max-w-[640px] text-[14px] leading-relaxed text-slate-400">
        Each person below signed in and asked for a part. Their name could not be matched
        to the record on its own, so the word is yours. Saying yes sends their key to
        their email.
      </p>
      <ul className="mt-4 space-y-4">
        {claims.map((c) => (
          <li key={c.id} className="rounded-xl border border-line bg-panel p-4">
            <p className="text-[15px] text-slate-100">
              <span className="font-medium">{c.claimant_name}</span> asks to be a{' '}
              {PART_WORDS[c.claimed_role] || c.claimed_role}
              {c.class_name ? ` in ${c.class_name}` : ''}
              {c.department_name ? ` in ${c.department_name}` : ''}.
            </p>
            <p className="mt-0.5 text-[13.5px] text-slate-400">{c.claimant_email}</p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={busy === c.id}
                onClick={() => decide(c, 'approve')}
                className={primaryBtn}
              >
                Yes, send their key
              </button>
              <input
                value={notes[c.id] || ''}
                onChange={(e) => setNotes((n) => ({ ...n, [c.id]: e.target.value }))}
                placeholder="If not, a plain word about why (they will read it)"
                aria-label={`A note for ${c.claimant_name}`}
                className={`${inputCls} min-w-[240px] flex-1`}
              />
              <button
                type="button"
                disabled={busy === c.id}
                onClick={() => decide(c, 'decline')}
                className={quietBtn}
              >
                Turn down
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
