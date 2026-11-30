import { useCallback, useEffect, useState } from 'react'
import { api, getRole } from '../api'
import { PanelState } from '../components/ui'
import PageHead from '../components/PageHead'
import { SectionHead } from '../convo/Watching'
import { ClaimApprovals } from './AuthScreens'
import D2LConnect from './D2LConnect'

// Department setup (beta.22, Part C — first version). Each department
// has its own Dean, and the Dean sets THEIR department up here: its
// name, its classes and who mentors them, its people, who teaches each
// subject, and the department's limits. Everything else in ZeroTape —
// the queues, the rules, Ask, who a stuck case waits on — reads this
// setup, so what is written here is the truth the system works from.
// Plain words throughout; every save goes into the proof record.

const CEILING_FIELDS = [
  ['max_extension_days', 'Extra time a teacher may give', 'the most extra days for a piece of work, before the case has to come to you'],
  ['ta_budget_cap', 'Teaching assistants for one subject', 'the most teaching assistants one subject may have in a term'],
  ['ta_max_weeks', 'Weeks a teaching assistant may stay', 'the longest a teaching assistant may stay on one subject'],
]

const PEOPLE_ROLES = [
  ['teacher', 'Teacher'],
  ['mentor', 'Mentor (a teacher who also looks after a class)'],
  ['assistant', "Dean's Assistant"],
  ['dean', 'Dean'],
]

function roleWord(r) {
  return { teacher: 'Teacher', mentor: 'Mentor', dean: 'Dean', assistant: "Dean's Assistant" }[r] || r
}

export default function DepartmentSetup() {
  const role = getRole()
  const [deptId, setDeptId] = useState(null)
  const [deptList, setDeptList] = useState([])
  const [dept, setDept] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState('')

  const load = useCallback(async (id) => {
    setLoading(true)
    setError(null)
    try {
      const list = await api.get('/departments')
      setDeptList(Array.isArray(list) ? list : [])
      const pick = id || (Array.isArray(list) && list[0] ? list[0].id : null)
      setDeptId(pick)
      setDept(pick ? await api.get(`/departments/${pick}`) : null)
    } catch (e) {
      setError(e)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load(null) }, [load])

  async function act(promise, words) {
    setSaved('')
    try {
      const out = await promise
      if (out && out.id) setDept(out)
      setSaved(words)
    } catch (e) {
      setError(e)
    }
  }

  if (role !== 'dean') {
    return (
      <div>
        <PageHead kicker="Department setup" title="This page belongs to the Dean." />
        <p className="max-w-[640px] text-[16px] leading-relaxed text-slate-300">
          A department is set up by its own Dean — its classes, its mentors, who teaches what, and
          its limits. Switch to the Dean to see and change this department&rsquo;s setup.
        </p>
      </div>
    )
  }

  const mentors = (dept?.people || []).filter((p) => p.role === 'mentor' || p.role === 'teacher')
  const teachers = (dept?.people || []).filter((p) => p.role === 'teacher' || p.role === 'mentor')

  return (
    <div>
      <PageHead
        kicker="Department setup"
        title="Your department, set up by you."
        intro="Your department as ZeroTape knows it — classes, mentors, subject teachers, and the helpers' limits. Changes save to the record at once."
      />
      <PanelState loading={loading} error={error} empty={!loading && !error && !dept}
        emptyText="No department has been set up yet." onRetry={() => load(deptId)} />
      {saved && <p className="mb-6 text-[14.5px] font-medium text-zt-teal">{saved}</p>}

      {deptList.length > 1 && (
        <div className="mb-8 flex flex-wrap items-center gap-3 text-[14px] text-slate-400">
          <label htmlFor="dept-pick">Department</label>
          <select id="dept-pick" value={deptId || ''}
            onChange={(e) => load(e.target.value)}
            className="cursor-pointer rounded-full border border-line bg-panel2 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-zt-cyan/60">
            {deptList.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
      )}

      {dept && (
        <div className="space-y-14">
          <ClaimApprovals />
          <NameSection dept={dept} act={act} />
          <CeilingsSection dept={dept} act={act} />
          <ClassesSection dept={dept} mentors={mentors} act={act} />
          <PeopleSection dept={dept} act={act} />
          <StudentsSection dept={dept} act={act} />
          <SubjectsSection dept={dept} teachers={teachers} mentors={mentors} act={act} />
          <KeysSection dept={dept} />
          <D2LConnect />
          <NewDepartment act={act} load={load} />
        </div>
      )}
    </div>
  )
}

function NameSection({ dept, act }) {
  const [name, setName] = useState(dept.name)
  useEffect(() => { setName(dept.name) }, [dept.name])
  return (
    <section aria-label="The department's name">
      <SectionHead kicker="The department" title="Its name." />
      <div className="flex max-w-[640px] flex-wrap items-center gap-3">
        <input value={name} onChange={(e) => setName(e.target.value)}
          className="min-w-[280px] flex-1 rounded-md border border-line bg-ink px-3 py-2.5 text-[15px] text-slate-100 outline-none focus:border-zt-cyan/60"
          aria-label="Department name" />
        <button type="button"
          onClick={() => act(api.patch(`/departments/${dept.id}`, { name }), 'The name is saved.')}
          className="rounded-full bg-zt-teal px-4 py-2 text-[13.5px] font-semibold text-ink transition hover:brightness-110">
          Save the name
        </button>
      </div>
    </section>
  )
}

function CeilingsSection({ dept, act }) {
  const [vals, setVals] = useState({})
  useEffect(() => { setVals(dept.ceilings || {}) }, [dept.ceilings])
  return (
    <section aria-label="The department's limits">
      <SectionHead kicker="The limits" title="The lines the helpers must keep." tone="text-zt-yellow" />
      <p className="mb-5 max-w-[640px] text-[15px] leading-relaxed text-slate-400">
        These are your department&rsquo;s limits. A teacher may give extra time on their own up to
        the limit — past it, the case comes to a person. A teacher may also set a tighter working
        limit for their own subject.
      </p>
      <div className="grid max-w-[860px] gap-5 sm:grid-cols-3">
        {CEILING_FIELDS.map(([key, label, line]) => (
          <label key={key} className="block">
            <span className="block text-[14px] font-medium text-slate-100">{label}</span>
            <span className="mt-0.5 block text-[13px] leading-relaxed text-slate-500">{line}</span>
            <input type="number" min="0" value={vals[key] ?? ''}
              onChange={(e) => setVals((v) => ({ ...v, [key]: e.target.value }))}
              className="mt-2 w-full rounded-md border border-line bg-ink px-3 py-2 text-[15px] text-slate-100 outline-none focus:border-zt-cyan/60" />
          </label>
        ))}
      </div>
      <button type="button"
        onClick={() => {
          const ceilings = {}
          for (const [key] of CEILING_FIELDS) ceilings[key] = Number(vals[key] || 0)
          act(api.put(`/departments/${dept.id}/policy`, { ceilings }), 'The limits are saved — the helpers follow them from now on.')
        }}
        className="mt-5 rounded-full bg-zt-teal px-4 py-2 text-[13.5px] font-semibold text-ink transition hover:brightness-110">
        Save the limits
      </button>
    </section>
  )
}

function ClassesSection({ dept, mentors, act }) {
  const [name, setName] = useState('')
  const [pathway, setPathway] = useState('')
  return (
    <section aria-label="Classes">
      <SectionHead kicker="Classes" title="The classes in this department." tone="text-zt-cyan" />
      <ul className="max-w-[760px] divide-y divide-line/70">
        {(dept.classes || []).map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
            <span className="min-w-0 flex-1">
              <span className="block text-[15.5px] font-medium text-slate-100">{c.name}</span>
              <span className="block text-[13px] text-slate-500">
                {c.pathway ? `${c.pathway} · ` : ''}{c.students} student{c.students === 1 ? '' : 's'}
              </span>
            </span>
            <label className="flex items-center gap-2 text-[13px] text-slate-400">
              Mentor
              <select value={c.mentor_id || ''}
                onChange={(e) => act(api.patch(`/departments/${dept.id}/classes/${c.id}`, { mentor_id: e.target.value || null }),
                  `The mentor for ${c.name} is saved.`)}
                className="cursor-pointer rounded-full border border-line bg-panel2 px-3 py-1.5 text-[13px] text-slate-100 outline-none focus:border-zt-cyan/60">
                <option value="">No mentor yet</option>
                {mentors.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex max-w-[760px] flex-wrap items-center gap-3">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New class — its name"
          className="min-w-[220px] flex-1 rounded-md border border-line bg-ink px-3 py-2.5 text-[14.5px] text-slate-100 outline-none focus:border-zt-cyan/60" />
        <input value={pathway} onChange={(e) => setPathway(e.target.value)} placeholder="Pathway, if it has one"
          className="min-w-[180px] rounded-md border border-line bg-ink px-3 py-2.5 text-[14.5px] text-slate-100 outline-none focus:border-zt-cyan/60" />
        <button type="button" disabled={!name.trim()}
          onClick={() => { act(api.post(`/departments/${dept.id}/classes`, { name, pathway: pathway || null }), 'The class is added.'); setName(''); setPathway('') }}
          className="rounded-full border border-zt-teal/50 px-4 py-2 text-[13.5px] font-semibold text-zt-teal transition hover:bg-zt-teal/10 disabled:opacity-40">
          Add the class
        </button>
      </div>
    </section>
  )
}

// One row's email address, written down inline (beta.27): the
// address ZeroTape's letters go to, and the address its replies are
// matched by. Empty means no address yet — mail for that person
// waits in the tray and says why.
function EmailField({ value, onSave, label }) {
  const [text, setText] = useState(value || '')
  useEffect(() => { setText(value || '') }, [value])
  const dirty = text.trim() !== (value || '')
  return (
    <span className="flex items-center gap-2">
      <input value={text} onChange={(e) => setText(e.target.value)}
        placeholder="No email address yet" aria-label={label}
        className="w-56 rounded-md border border-line bg-ink px-2.5 py-1.5 text-[13px] text-slate-100 outline-none focus:border-zt-cyan/60" />
      <button type="button" disabled={!dirty}
        onClick={() => onSave(text.trim())}
        className="rounded-full border border-line px-3 py-1.5 text-[12.5px] font-medium text-slate-200 transition hover:text-slate-50 disabled:opacity-40">
        Save
      </button>
    </span>
  )
}

function PeopleSection({ dept, act }) {
  const [name, setName] = useState('')
  const [role, setRole] = useState('teacher')
  const [email, setEmail] = useState('')
  return (
    <section aria-label="People">
      <SectionHead kicker="People" title="Who works in this department." />
      <p className="mb-2 max-w-[640px] text-[14px] leading-relaxed text-slate-500">
        The email address is where ZeroTape writes to each person — and the address their
        replies are recognised by. A person with no address written down is not written to;
        their letters wait in the tray and say why.
      </p>
      <ul className="max-w-[860px] divide-y divide-line/70">
        {(dept.people || []).map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
            <span className="min-w-[180px] flex-1">
              <span className="block text-[15.5px] text-slate-100">{p.name}</span>
              <span className="block text-[13px] text-slate-500">{roleWord(p.role)}</span>
            </span>
            <EmailField value={p.email} label={`Email address for ${p.name}`}
              onSave={(addr) => act(api.patch(`/departments/${dept.id}/people/${p.id}`, { email: addr || null }),
                addr ? `${p.name}'s email address is saved.` : `${p.name}'s email address is cleared.`)} />
          </li>
        ))}
      </ul>
      <div className="mt-5 flex max-w-[860px] flex-wrap items-center gap-3">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="A person's name"
          className="min-w-[180px] flex-1 rounded-md border border-line bg-ink px-3 py-2.5 text-[14.5px] text-slate-100 outline-none focus:border-zt-cyan/60" />
        <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Their email address (can wait)"
          className="min-w-[180px] flex-1 rounded-md border border-line bg-ink px-3 py-2.5 text-[14.5px] text-slate-100 outline-none focus:border-zt-cyan/60" />
        <select value={role} onChange={(e) => setRole(e.target.value)}
          className="cursor-pointer rounded-full border border-line bg-panel2 px-3 py-2 text-[13.5px] text-slate-100 outline-none focus:border-zt-cyan/60">
          {PEOPLE_ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <button type="button" disabled={!name.trim()}
          onClick={() => { act(api.post(`/departments/${dept.id}/people`, { name, role, email: email.trim() || null }), 'The person is added.'); setName(''); setEmail('') }}
          className="rounded-full border border-zt-teal/50 px-4 py-2 text-[13.5px] font-semibold text-zt-teal transition hover:bg-zt-teal/10 disabled:opacity-40">
          Add the person
        </button>
      </div>
    </section>
  )
}

function StudentsSection({ dept, act }) {
  const [students, setStudents] = useState(null)
  useEffect(() => {
    let live = true
    api.get('/students')
      .then((rows) => { if (live) setStudents(Array.isArray(rows) ? rows : []) })
      .catch(() => { if (live) setStudents([]) })
    return () => { live = false }
  }, [])
  const classIds = new Set((dept.classes || []).map((c) => c.id))
  const mine = (students || []).filter((s) => classIds.has(s.class_id))
  return (
    <section aria-label="Students and their email addresses">
      <SectionHead kicker="Students" title="The students in this department's classes." tone="text-zt-cyan" />
      <p className="mb-2 max-w-[640px] text-[14px] leading-relaxed text-slate-500">
        Students are written to by email and text message — never by phone call. The address
        here is the one ZeroTape uses, and the one their replies are recognised by.
      </p>
      {students === null ? (
        <p className="text-[14.5px] text-slate-400">Reading the students…</p>
      ) : mine.length === 0 ? (
        <p className="text-[14.5px] text-slate-400">No students are in this department's classes yet.</p>
      ) : (
        <ul className="max-w-[860px] divide-y divide-line/70">
          {mine.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 py-3">
              <span className="min-w-[180px] flex-1">
                <span className="block text-[15.5px] text-slate-100">{s.alias}</span>
                <span className="block text-[13px] text-slate-500">{s.cohort}</span>
              </span>
              <EmailField value={s.email} label={`Email address for ${s.alias}`}
                onSave={async (addr) => {
                  await act(api.patch(`/students/${s.id}/email`, { email: addr || null }),
                    addr ? `${s.alias}'s email address is saved.` : `${s.alias}'s email address is cleared.`)
                  setStudents((rows) => (rows || []).map((r) => (r.id === s.id ? { ...r, email: addr || null } : r)))
                }} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function SubjectsSection({ dept, teachers, mentors, act }) {
  return (
    <section aria-label="Subjects and who teaches them">
      <SectionHead kicker="Subjects" title="Who teaches each subject." tone="text-zt-cyan" />
      <ul className="max-w-[860px] divide-y divide-line/70">
        {(dept.subjects || []).map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
            <span className="min-w-[180px] flex-1">
              <span className="block text-[15.5px] font-medium text-slate-100">{s.id} — {s.name}</span>
              <span className="block text-[13px] text-slate-500">
                {s.teachers.length > 0 ? `Taught by ${s.teachers.join(', ')}` : 'No teacher set yet'}
                {s.mentor ? ` · Mentor: ${s.mentor}` : ''}
              </span>
            </span>
            <label className="flex items-center gap-2 text-[13px] text-slate-400">
              Teacher
              <select value={s.teacher_ids[0] || ''}
                onChange={(e) => act(api.patch(`/departments/${dept.id}/subjects/${s.id}`, { teacher_id: e.target.value || null }),
                  `Who teaches ${s.id} is saved.`)}
                className="cursor-pointer rounded-full border border-line bg-panel2 px-3 py-1.5 text-[13px] text-slate-100 outline-none focus:border-zt-cyan/60">
                <option value="">Choose…</option>
                {teachers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          </li>
        ))}
      </ul>
      <p className="mt-4 max-w-[640px] text-[14px] leading-relaxed text-slate-500">
        New subjects are added on the Courses page. Who teaches a subject matters: a stuck case
        about a subject waits on its teacher, and deadlines for a subject are its teacher&rsquo;s
        own job.
      </p>
    </section>
  )
}

// Keys (beta.34): the Dean's other door. People can ask for their
// own key after signing in — the claim at the top of this page — and
// the Dean can also hand a key to a person directly. A key works
// once, is shown once, and can be paused, carried on, or retired.
const KEY_STATUS_WORDS = {
  live: 'Waiting to be used',
  used: 'Used — the part is live',
  paused: 'Paused — the door is held',
  expired: 'Run out of time',
  retired: 'Retired',
}

function KeysSection({ dept }) {
  const [keys, setKeys] = useState(null)
  const [part, setPart] = useState('teacher')
  const [personId, setPersonId] = useState('')
  const [classId, setClassId] = useState('')
  const [days, setDays] = useState(7)
  const [plainKey, setPlainKey] = useState('')
  const [error, setError] = useState('')
  const [upgradePerson, setUpgradePerson] = useState('')
  const [upgradePart, setUpgradePart] = useState('teacher')
  const [upgradeNote, setUpgradeNote] = useState('')

  const load = useCallback(async () => {
    try {
      const out = await api.get(`/keys?department_id=${dept.id}`)
      setKeys(out.keys || [])
    } catch {
      setKeys([]) // sign-in off on this copy — the section stays empty and honest
    }
  }, [dept.id])

  useEffect(() => { load() }, [load])

  async function issue() {
    setError('')
    setPlainKey('')
    try {
      const out = await api.post('/keys', {
        roles: [part],
        department_id: dept.id,
        person_id: part !== 'student' && personId ? personId : null,
        class_id: part === 'student' && classId ? classId : null,
        expires_days: Number(days) || 7,
      })
      setPlainKey(out.plain_key)
      load()
    } catch (e) {
      setError(e.body?.detail || e.message)
    }
  }

  async function keyAct(id, action) {
    try {
      await api.post(`/keys/${id}/${action}`, {})
      load()
    } catch (e) {
      setError(e.body?.detail || e.message)
    }
  }

  async function upgrade() {
    setUpgradeNote('')
    try {
      const out = await api.post('/keys/upgrade', {
        person_id: upgradePerson,
        add_role: upgradePart,
      })
      setUpgradeNote(
        `${out.name} now holds: ${out.roles.map((r) => roleWord(r)).join(' and ')}.`,
      )
    } catch (e) {
      setUpgradeNote(e.body?.detail || e.message)
    }
  }

  const peopleById = Object.fromEntries((dept.people || []).map((p) => [p.id, p]))
  const classesById = Object.fromEntries((dept.classes || []).map((c) => [c.id, c]))

  return (
    <section aria-label="Keys">
      <SectionHead kicker="Keys" title="The keys for this department." tone="text-zt-cyan" />
      <p className="mb-5 max-w-[640px] text-[15px] leading-relaxed text-slate-400">
        A person signs in with Google, then enters a key once to take up their part.
        Most people ask for their own key after signing in and get it by email — a key
        you make here is the other door, for a person you hand it to yourself.
      </p>

      <div className="flex max-w-[860px] flex-wrap items-center gap-3">
        <select value={part} onChange={(e) => setPart(e.target.value)}
          className="cursor-pointer rounded-full border border-line bg-panel2 px-3 py-2 text-[13.5px] text-slate-100 outline-none focus:border-zt-cyan/60"
          aria-label="The part this key gives">
          <option value="teacher">Teacher</option>
          <option value="mentor">Mentor</option>
          <option value="assistant">Dean&rsquo;s Assistant</option>
          <option value="student">Student</option>
        </select>
        {part !== 'student' ? (
          <select value={personId} onChange={(e) => setPersonId(e.target.value)}
            className="cursor-pointer rounded-full border border-line bg-panel2 px-3 py-2 text-[13.5px] text-slate-100 outline-none focus:border-zt-cyan/60"
            aria-label="The person this key is for">
            <option value="">For whoever enters it</option>
            {(dept.people || []).map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        ) : (
          <select value={classId} onChange={(e) => setClassId(e.target.value)}
            className="cursor-pointer rounded-full border border-line bg-panel2 px-3 py-2 text-[13.5px] text-slate-100 outline-none focus:border-zt-cyan/60"
            aria-label="The class this key joins">
            <option value="">Choose the class</option>
            {(dept.classes || []).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        )}
        <label className="flex items-center gap-2 text-[13.5px] text-slate-400">
          Days it stays good
          <input type="number" min="1" max="90" value={days}
            onChange={(e) => setDays(e.target.value)}
            className="w-20 rounded-md border border-line bg-ink px-2.5 py-2 text-[14px] text-slate-100 outline-none focus:border-zt-cyan/60" />
        </label>
        <button type="button" onClick={issue}
          disabled={part === 'student' && !classId}
          className="rounded-full border border-zt-teal/50 px-4 py-2 text-[13.5px] font-semibold text-zt-teal transition hover:bg-zt-teal/10 disabled:opacity-40">
          Make a key
        </button>
      </div>
      {plainKey && (
        <div className="mt-4 max-w-[640px] rounded-md border border-zt-teal/40 bg-panel px-4 py-3">
          <p className="text-[14px] leading-relaxed text-slate-300">
            Here is the key. It is shown once and never kept anywhere it can be read
            again — hand it to the person now.
          </p>
          <p className="mt-2 select-all text-[19px] font-semibold tracking-[0.08em] text-slate-50">
            {plainKey}
          </p>
        </div>
      )}
      {error && <p className="mt-3 text-[14px] text-zt-rose">{error}</p>}

      {keys === null ? (
        <p className="mt-6 text-[14.5px] text-slate-400">Reading the keys…</p>
      ) : keys.length === 0 ? (
        <p className="mt-6 text-[14.5px] text-slate-400">No keys have been made for this department yet.</p>
      ) : (
        <ul className="mt-6 max-w-[860px] divide-y divide-line/70">
          {keys.map((k) => (
            <li key={k.id} className="flex flex-wrap items-center gap-3 py-3">
              <span className="min-w-[220px] flex-1">
                <span className="block text-[15px] text-slate-100">
                  {k.roles.map((r) => roleWord(r)).join(' and ')}
                  {k.person_id && peopleById[k.person_id] ? ` — for ${peopleById[k.person_id].name}` : ''}
                  {k.class_id && classesById[k.class_id] ? ` — ${classesById[k.class_id].name}` : ''}
                </span>
                <span className="block text-[13px] text-slate-500">
                  {KEY_STATUS_WORDS[k.status] || k.status}
                  {k.status === 'live' && k.expires_at ? ` · good until ${k.expires_at.slice(0, 10)}` : ''}
                </span>
              </span>
              {(k.status === 'live' || k.status === 'used') && (
                <button type="button" onClick={() => keyAct(k.id, 'pause')}
                  className="rounded-full border border-line px-3.5 py-1.5 text-[12.5px] font-medium text-slate-200 transition hover:text-slate-50">
                  Pause
                </button>
              )}
              {k.status === 'paused' && (
                <button type="button" onClick={() => keyAct(k.id, 'resume')}
                  className="rounded-full border border-zt-teal/50 px-3.5 py-1.5 text-[12.5px] font-semibold text-zt-teal transition hover:bg-zt-teal/10">
                  Carry on
                </button>
              )}
              {k.status !== 'retired' && k.status !== 'used' && (
                <button type="button" onClick={() => keyAct(k.id, 'retire')}
                  className="rounded-full border border-line px-3.5 py-1.5 text-[12.5px] font-medium text-slate-400 transition hover:text-zt-rose">
                  Retire
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <h3 className="mt-10 text-[16px] font-semibold text-slate-100">Give a person another part</h3>
      <p className="mt-1 max-w-[640px] text-[14px] leading-relaxed text-slate-500">
        A mentor who also teaches, a teacher who takes on a class — the person keeps one
        sign-in and one home; the part is added to who they already are.
      </p>
      <div className="mt-4 flex max-w-[860px] flex-wrap items-center gap-3">
        <select value={upgradePerson} onChange={(e) => setUpgradePerson(e.target.value)}
          className="cursor-pointer rounded-full border border-line bg-panel2 px-3 py-2 text-[13.5px] text-slate-100 outline-none focus:border-zt-cyan/60"
          aria-label="The person">
          <option value="">Choose the person</option>
          {(dept.people || []).map((p) => (
            <option key={p.id} value={p.id}>{p.name} — {roleWord(p.role)}</option>
          ))}
        </select>
        <select value={upgradePart} onChange={(e) => setUpgradePart(e.target.value)}
          className="cursor-pointer rounded-full border border-line bg-panel2 px-3 py-2 text-[13.5px] text-slate-100 outline-none focus:border-zt-cyan/60"
          aria-label="The part to add">
          <option value="teacher">Teacher</option>
          <option value="mentor">Mentor</option>
        </select>
        <button type="button" onClick={upgrade} disabled={!upgradePerson}
          className="rounded-full border border-zt-teal/50 px-4 py-2 text-[13.5px] font-semibold text-zt-teal transition hover:bg-zt-teal/10 disabled:opacity-40">
          Add the part
        </button>
      </div>
      {upgradeNote && <p className="mt-3 text-[14px] text-slate-300">{upgradeNote}</p>}
    </section>
  )
}

function NewDepartment({ load }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <section aria-label="A new department">
      <SectionHead kicker="Another department" title="A different part of the university." />
      <p className="mb-4 max-w-[640px] text-[15px] leading-relaxed text-slate-400">
        Every department has its own Dean and its own setup. Adding one here starts it empty —
        its Dean fills in its classes, people and subjects the same way.
      </p>
      <div className="flex max-w-[640px] flex-wrap items-center gap-3">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="The new department's name"
          className="min-w-[240px] flex-1 rounded-md border border-line bg-ink px-3 py-2.5 text-[14.5px] text-slate-100 outline-none focus:border-zt-cyan/60" />
        <button type="button" disabled={!name.trim() || busy}
          onClick={async () => {
            setBusy(true)
            try {
              const out = await api.post('/departments', { name })
              setName('')
              load(out.id)
            } finally { setBusy(false) }
          }}
          className="rounded-full border border-line px-4 py-2 text-[13.5px] font-semibold text-slate-200 transition hover:border-zt-teal/50 hover:text-zt-teal disabled:opacity-40">
          Set up a new department
        </button>
      </div>
    </section>
  )
}
