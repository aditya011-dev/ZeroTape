import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { Panel } from '../components/ui'
import { authCall } from './AuthScreens'

// Developer setup (beta.34): the bootstrap surface. It shows whether
// sign-in is connected on this copy — never a secret value — and it
// is the one place the FIRST Dean key for a new department is made.
// After that, each Dean runs her own department.
export default function DeveloperSetup() {
  const [setup, setSetup] = useState(null)
  const [deptName, setDeptName] = useState('')
  const [plainKey, setPlainKey] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      setSetup(await authCall('/developer/setup'))
    } catch {
      setSetup(null) // sign-in off, or not the Developer — the panel stays silent
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  if (!setup) return null

  const c = setup.counts || {}
  const rows = [
    ['Sign-in', setup.auth === 'on' ? 'Switched on' : 'Switched off — the console opens without it'],
    ['How people sign in', setup.sign_in?.provider === 'test' ? 'Practice mode (a test double, no Google account is touched)' : 'Google'],
    ['Google connection', setup.sign_in?.connected ? 'Connected' : 'Not connected yet — the owner adds the connection values on the host'],
    ['Developer accounts', `${setup.sign_in?.developer_emails || 0} written in the host settings`],
    ['Departments', String(c.departments ?? 0)],
    ['People with a part', String(c.people ?? 0)],
    ['Students', String(c.students ?? 0)],
    ['Keys still waiting to be used', String(c.keys_live ?? 0)],
    ['People waiting for a word', String(c.claims_waiting ?? 0)],
  ]

  async function issueFirstDeanKey() {
    setBusy(true)
    setError('')
    setPlainKey('')
    try {
      const out = await api.post('/keys', {
        roles: ['dean'],
        department_name: deptName.trim(),
      })
      setPlainKey(out.plain_key)
      setDeptName('')
      load()
    } catch (e) {
      setError(e.body?.detail || e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel kicker="Developer setup" title="Sign-in, and the first key">
      <dl className="grid max-w-[860px] gap-x-8 gap-y-2.5 sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-4 border-b border-line/50 pb-2">
            <dt className="text-[13.5px] text-slate-400">{label}</dt>
            <dd className="text-right text-[14px] font-medium text-slate-100">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-5 max-w-[640px] text-[14.5px] leading-relaxed text-slate-300">
        A new department starts with one Dean key, made here. The Dean signs in, enters
        the key, and her department opens — she then sets it up and looks after its keys
        herself. People can also ask for their own key after signing in; the Dean&rsquo;s
        keys stay as the other door.
      </p>
      <div className="mt-4 flex max-w-[640px] flex-wrap items-center gap-3">
        <input
          value={deptName}
          onChange={(e) => setDeptName(e.target.value)}
          placeholder="The new department's name"
          aria-label="The new department's name"
          className="min-w-[240px] flex-1 rounded-md border border-line bg-ink px-3 py-2.5 text-[14.5px] text-slate-100 outline-none focus:border-zt-cyan/60"
        />
        <button
          type="button"
          disabled={busy || !deptName.trim()}
          onClick={issueFirstDeanKey}
          className="rounded-full bg-zt-teal px-4 py-2 text-[13.5px] font-semibold text-ink transition hover:brightness-110 disabled:opacity-40"
        >
          Make the first Dean key
        </button>
      </div>
      {plainKey && (
        <div className="mt-4 max-w-[640px] rounded-md border border-zt-teal/40 bg-ink px-4 py-3">
          <p className="text-[14px] leading-relaxed text-slate-300">
            Here is the key. It is shown once and never kept anywhere it can be read
            again — hand it to the Dean now.
          </p>
          <p className="mt-2 select-all text-[19px] font-semibold tracking-[0.08em] text-slate-50">
            {plainKey}
          </p>
        </div>
      )}
      {error && <p className="mt-3 text-[14px] text-zt-rose">{error}</p>}
    </Panel>
  )
}
