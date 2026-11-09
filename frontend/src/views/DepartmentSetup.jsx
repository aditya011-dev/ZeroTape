import { useCallback, useEffect, useState } from 'react'
import { api, getRole } from '../api'
import { PanelState } from '../components/ui'
import PageHead from '../components/PageHead'
import { SectionHead } from '../convo/Watching'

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
        intro="ZeroTape works the way your department is set up here — its classes, who mentors them, who teaches each subject, and the limits the helpers must keep. Change anything and it is saved in the record at once."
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
          <NameSection dept={dept} act={act} />
          <CeilingsSection dept={dept} act={act} />
          <ClassesSection dept={dept} mentors={mentors} act={act} />
          <PeopleSection dept={dept} act={act} />
          <StudentsSection dept={dept} act={act} />
          <SubjectsSection dept={dept} teachers={teachers} mentors={mentors} act={act} />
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
