import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  Activity, AlertTriangle, ArrowRight, ArrowUpRight, Bell, BookOpen,
  Bot, Check, CheckCircle2, ChevronDown, ChevronRight, Circle, Clock3, Command,
  Copy, Download, FileCheck2, FileText, Fingerprint, GraduationCap, Inbox, LayoutDashboard,
  Menu, MessageSquareText, Network, Pause, Play, Plus, Search,
  Settings2, ShieldCheck, Sparkles, Users, X,
} from 'lucide-react'
import {
  chartRanges, contractsSeed, roleCopy, studentsSeed, telemetrySeed,
  type Contract, type ContractStatus, type PageId, type Role,
} from './data'

const roles: Role[] = ['Dean', 'Assistant', 'Teacher', 'Mentor', 'Student', 'Developer']
const pageAccess: Record<Role, PageId[]> = {
  Dean: ['command', 'decisions', 'students', 'audit'],
  Assistant: ['command', 'decisions', 'audit'],
  Teacher: ['command', 'decisions', 'students', 'audit'],
  Mentor: ['command', 'decisions', 'students'],
  Student: ['command', 'decisions'],
  Developer: ['command', 'decisions', 'students', 'audit', 'system'],
}

const pageMeta: Record<PageId, { label: string; icon: typeof LayoutDashboard }> = {
  command: { label: 'Command', icon: LayoutDashboard },
  decisions: { label: 'Decisions', icon: Inbox },
  students: { label: 'Students', icon: Users },
  audit: { label: 'Audit trail', icon: Fingerprint },
  system: { label: 'System', icon: Settings2 },
}

type Toast = { id: number; title: string; detail?: string }

function ZeroTapeMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="brand" aria-label="ZeroTape home">
      <span className="brand-mark" aria-hidden="true"><i /><i /><b /></span>
      {!compact && <span className="brand-word">zero<span>tape</span><small>.ai</small></span>}
    </div>
  )
}

function StatusBadge({ status }: { status: ContractStatus | string }) {
  const key = status.toLowerCase()
  return <span className={`status status-${key}`}><i />{status}</span>
}

function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`panel ${className}`}>{children}</section>
}

function IconButton({ label, children, onClick, active = false }: { label: string; children: ReactNode; onClick: () => void; active?: boolean }) {
  return <button className={`icon-button ${active ? 'active' : ''}`} aria-label={label} title={label} onClick={onClick}>{children}</button>
}

function MiniArea({ range }: { range: keyof typeof chartRanges }) {
  const values = chartRanges[range]
  const width = 720
  const height = 210
  const max = Math.max(...values) + 6
  const points = values.map((v, i) => ({ x: (i / (values.length - 1)) * width, y: height - (v / max) * 174 - 10 }))
  const line = points.map((p, i) => `${i ? 'L' : 'M'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
  const area = `${line} L ${width} ${height} L 0 ${height} Z`
  return (
    <div className="area-chart" aria-label={`${range} negotiation activity chart`}>
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img">
        <defs>
          <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2dd4bf" stopOpacity=".25" />
            <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[42, 92, 142, 192].map(y => <line key={y} x1="0" x2={width} y1={y} y2={y} className="chart-grid" />)}
        <path d={area} fill="url(#areaFill)" />
        <path d={line} className="chart-line" />
        {points.map((p, i) => i === points.length - 1 && <g key={i}><circle cx={p.x} cy={p.y} r="8" className="chart-pulse" /><circle cx={p.x} cy={p.y} r="3.5" className="chart-dot" /></g>)}
      </svg>
      <div className="chart-labels"><span>00:00</span><span>04:00</span><span>08:00</span><span>12:00</span><span>16:00</span><span>Now</span></div>
    </div>
  )
}

function MetricStrip({ role, contracts }: { role: Role; contracts: Contract[] }) {
  const open = contracts.filter(c => c.status === 'AWAITING').length
  const metrics = role === 'Student'
    ? [['Courses in progress', '6', 'On track'], ['Upcoming deadlines', '4', '1 collision'], ['Actions for you', '2', 'Both verified'], ['Analytics', 'On', 'Essential + support']]
    : role === 'Teacher' || role === 'Mentor'
      ? [['Students to review', '5', '2 high priority'], ['Active cohorts', '3', '18 learners'], ['Lessons drafted', '4', '1 awaiting review'], ['Interventions', '12', 'This month']]
      : [['Open contracts', String(open + 9), '3 high priority'], ['Committed today', '28', '+18% vs. avg.'], ['Students supported', '17', '7 interventions'], ['AI spend', '$4.82', '$25 daily cap']]
  return (
    <div className="metric-strip">
      {metrics.map(([label, value, note], i) => (
        <div className="metric" key={label}>
          <div className="metric-label">{label}<span>0{i + 1}</span></div>
          <div className="metric-value">{value}</div>
          <div className="metric-note">{i === 1 && role !== 'Student' ? <ArrowUpRight size={13} /> : <Circle size={6} fill="currentColor" />}{note}</div>
        </div>
      ))}
    </div>
  )
}

function AgentNetwork() {
  const agents = [
    { name: 'Dean', angle: -90, color: 'yellow' }, { name: 'Teacher', angle: -30, color: 'cyan' },
    { name: 'Mentor', angle: 30, color: 'teal' }, { name: 'Student', angle: 90, color: 'cyan' },
    { name: 'Assistant', angle: 150, color: 'teal' }, { name: 'Auditor', angle: 210, color: 'yellow' },
  ]
  return (
    <div className="network-wrap">
      <div className="network-graph" aria-label="Six agents connected to the consensus core">
        <svg viewBox="0 0 260 220" aria-hidden="true">
          <ellipse cx="130" cy="110" rx="91" ry="77" className="orbit" />
          {agents.map(a => {
            const r = a.angle * Math.PI / 180
            const x = 130 + 91 * Math.cos(r), y = 110 + 77 * Math.sin(r)
            return <line key={a.name} x1="130" y1="110" x2={x} y2={y} className={`network-line line-${a.color}`} />
          })}
        </svg>
        <div className="network-core"><Network size={19} /><strong>6 / 6</strong><span>online</span></div>
        {agents.map(a => {
          const r = a.angle * Math.PI / 180
          const left = 50 + 35 * Math.cos(r), top = 50 + 35 * Math.sin(r)
          return <div key={a.name} className={`agent-node node-${a.color}`} style={{ left: `${left}%`, top: `${top}%` }} title={`${a.name} agent online`}><Bot size={13} /><span>{a.name}</span></div>
        })}
      </div>
      <div className="network-foot"><span><i className="live-dot" />Consensus protocol active</span><span>42 ms</span></div>
    </div>
  )
}

function CommandDashboard({ role, contracts, onSelect, onNavigate, onToast }: {
  role: Role; contracts: Contract[]; onSelect: (c: Contract) => void; onNavigate: (p: PageId) => void; onToast: (title: string, detail?: string) => void
}) {
  const [range, setRange] = useState<keyof typeof chartRanges>('24h')
  const copy = roleCopy[role]
  const priority = contracts.filter(c => c.status === 'AWAITING' || c.status === 'ESCALATED').slice(0, 3)
  return (
    <>
      <div className="page-heading">
        <div><div className="eyebrow">{copy.label} <span>/</span> 30 OCT 2026</div><h1>{copy.greeting}</h1><p>{copy.subtitle}</p></div>
        <button className="button button-primary" onClick={() => onNavigate('decisions')}>Review decisions <ArrowRight size={16} /></button>
      </div>
      <MetricStrip role={role} contracts={contracts} />
      {role === 'Student' ? <StudentHome contracts={contracts} onSelect={onSelect} onToast={onToast} /> : (
        <>
          <div className="dashboard-grid">
            <Panel className="activity-panel">
              <div className="panel-heading"><div><span className="section-kicker">NEGOTIATION ACTIVITY</span><h2>Decisions, without the drift.</h2></div><div className="segmented">{(['24h', '7d', '30d'] as const).map(r => <button key={r} className={range === r ? 'selected' : ''} onClick={() => setRange(r)}>{r}</button>)}</div></div>
              <div className="chart-summary"><strong>{range === '24h' ? '28' : range === '7d' ? '184' : '742'}</strong><span>contracts committed</span><em><ArrowUpRight size={13} /> 18.2%</em></div>
              <MiniArea range={range} />
            </Panel>
            <Panel className="swarm-panel">
              <div className="panel-heading"><div><span className="section-kicker">AGENT NETWORK</span><h2>Swarm status</h2></div><StatusBadge status="LIVE" /></div>
              <AgentNetwork />
            </Panel>
          </div>
          <div className="dashboard-grid lower-grid">
            <Panel className="queue-panel">
              <div className="panel-heading"><div><span className="section-kicker">PRIORITY QUEUE</span><h2>Needs a human</h2></div><button className="text-button" onClick={() => onNavigate('decisions')}>View all <ArrowRight size={14} /></button></div>
              <div className="contract-list">
                {priority.map(c => <button className="contract-row" key={c.id} onClick={() => onSelect(c)}>
                  <span className={`priority-mark priority-${c.priority.toLowerCase()}`} />
                  <span className="contract-main"><span className="contract-id">{c.id} · ROUND {c.round}/3</span><strong>{c.title}</strong><small>{c.module}</small></span>
                  <span className="contract-side"><StatusBadge status={c.status} /><small>{c.updated}</small></span><ChevronRight size={16} />
                </button>)}
              </div>
            </Panel>
            <Panel className="telemetry-panel">
              <div className="panel-heading"><div><span className="section-kicker">LIVE TELEMETRY</span><h2>Thought stream</h2></div><Activity size={18} /></div>
              <div className="telemetry-list">
                {telemetrySeed.slice(0, 4).map(t => <div className="telemetry-item" key={t.time}><span className={`telemetry-dot dot-${t.tone}`} /><div><p><strong>{t.agent}</strong> {t.text}</p><span>{t.time} · {t.kind}</span></div></div>)}
              </div>
              <button className="telemetry-link" onClick={() => onToast('Telemetry stream is live', 'Six synthetic agents are reporting normally.')}>Open full stream <ArrowRight size={14} /></button>
            </Panel>
          </div>
          <div className="integrity-band">
            <div><ShieldCheck size={22} /><span><strong>Fairness Firewall</strong><small>19 / 19 disguised-bias probes caught</small></span></div>
            <div><Fingerprint size={22} /><span><strong>Audit chain intact</strong><small>1,284 records · last verified 10:40</small></span></div>
            <div><FileCheck2 size={22} /><span><strong>Human in the loop</strong><small>0 actions without a verifiable receipt</small></span></div>
          </div>
        </>
      )}
    </>
  )
}

function StudentHome({ contracts, onSelect, onToast }: { contracts: Contract[]; onSelect: (c: Contract) => void; onToast: (t: string, d?: string) => void }) {
  const own = contracts.filter(c => c.student?.startsWith('Aisha') || c.id === 'ZT-2041').slice(0, 3)
  const [fileName, setFileName] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  return (
    <div className="student-grid">
      <Panel className="collision-card">
        <div className="panel-heading"><div><span className="section-kicker">COLLISION RADAR</span><h2>One clash. Already handled.</h2></div><AlertTriangle size={20} /></div>
        <div className="deadline-timeline">
          <div><span>MON 02</span><strong>CS304 project</strong><small>23:59 · Distributed Systems</small></div>
          <div><span>TUE 03</span><strong>CS201 lab report</strong><small>11:00 · Data Structures</small></div>
          <div><span>TUE 03</span><strong>MA202 assignment</strong><small>16:00 · Linear Algebra</small></div>
        </div>
        <button className="button button-primary" onClick={() => onSelect(contracts[1])}>Review proposed extension <ArrowRight size={16} /></button>
      </Panel>
      <Panel>
        <div className="panel-heading"><div><span className="section-kicker">YOUR WEEK</span><h2>Workload</h2></div><span className="big-score">72<small>/100</small></span></div>
        <div className="load-bars">{[42, 58, 50, 76, 92, 68, 32].map((v, i) => <div key={i}><span style={{ height: `${v}%` }} className={v > 85 ? 'hot' : ''} /><small>{['M', 'T', 'W', 'T', 'F', 'S', 'S'][i]}</small></div>)}</div>
        <p className="panel-note">Friday is your peak. The proposed extension brings your load back inside your usual baseline.</p>
      </Panel>
      <Panel className="student-receipts">
        <div className="panel-heading"><div><span className="section-kicker">ACTIONS & RECEIPTS</span><h2>What ZeroTape did for you</h2></div></div>
        {own.map(c => <button className="simple-row" key={c.id} onClick={() => onSelect(c)}><FileText size={17} /><span><strong>{c.title}</strong><small>{c.id} · {c.updated}</small></span><StatusBadge status={c.status} /><ChevronRight size={16} /></button>)}
        <input ref={fileInput} className="sr-only" type="file" accept=".pdf,.zip" aria-label="Choose coursework file" onChange={e => { const file = e.target.files?.[0]; if (file) { setFileName(file.name); onToast('Coursework selected', `${file.name} is ready for evidence review in this frontend preview.`) } }} />
        {fileName && <div className="selected-file"><FileCheck2 size={15} /><span>{fileName}</span><button aria-label="Remove selected file" onClick={() => { setFileName(''); if (fileInput.current) fileInput.current.value = '' }}><X size={14} /></button></div>}
        <button className="text-button upload-link" onClick={() => fileInput.current?.click()}><Plus size={15} /> Upload coursework</button>
      </Panel>
    </div>
  )
}

function DecisionsPage({ contracts, setContracts, onSelect, onToast, role }: {
  contracts: Contract[]; setContracts: (c: Contract[]) => void; onSelect: (c: Contract) => void; onToast: (t: string, d?: string) => void; role: Role
}) {
  const [filter, setFilter] = useState<'ALL' | ContractStatus>('ALL')
  const [query, setQuery] = useState('')
  const filtered = contracts.filter(c => (filter === 'ALL' || c.status === filter) && `${c.id} ${c.title} ${c.module}`.toLowerCase().includes(query.toLowerCase()))
  const decideNext = () => {
    const next = contracts.find(c => c.status === 'AWAITING')
    if (next) {
      setContracts(contracts.map(c => c.id === next.id ? { ...c, status: 'COMMITTED' as ContractStatus, updated: 'Just now' } : c))
      onToast(`${next.id} approved`, 'The action was committed and a verifiable receipt was created.')
    } else onToast('Queue clear', 'There are no awaiting contracts.')
  }
  return (
    <>
      <div className="page-heading compact-heading"><div><div className="eyebrow">CONTRACT PROTOCOL <span>/</span> HUMAN DECISION QUEUE</div><h1>{role === 'Student' ? 'Your receipts' : 'Every decision, explained.'}</h1><p>{role === 'Student' ? 'See what affected you, why it happened, and how to verify it.' : 'Review agent consensus, inspect the evidence, then make the final call.'}</p></div>{role !== 'Student' && <button className="button button-primary" onClick={decideNext}><Check size={16} /> Approve next</button>}</div>
      <div className="decision-summary">
        {(['ALL', 'AWAITING', 'COMMITTED', 'ESCALATED', 'REJECTED'] as const).map(f => <button key={f} className={filter === f ? 'active' : ''} onClick={() => setFilter(f)}><span>{f === 'ALL' ? 'All contracts' : f.toLowerCase()}</span><strong>{f === 'ALL' ? contracts.length : contracts.filter(c => c.status === f).length}</strong></button>)}
      </div>
      <Panel className="table-panel">
        <div className="table-tools"><div className="search-field"><Search size={16} /><input aria-label="Search contracts" placeholder="Search ID, action, module…" value={query} onChange={e => setQuery(e.target.value)} />{query && <button aria-label="Clear search" onClick={() => setQuery('')}><X size={14} /></button>}</div><span>{filtered.length} records</span></div>
        <div className="data-table-wrap"><table className="data-table"><thead><tr><th>Contract</th><th>Proposer</th><th>Status</th><th>Round</th><th>Updated</th><th><span className="sr-only">Open</span></th></tr></thead><tbody>
          {filtered.map(c => <tr key={c.id} onClick={() => onSelect(c)} tabIndex={0} onKeyDown={e => { if (e.key === 'Enter') onSelect(c) }}><td><div className="table-contract"><span className={`priority-mark priority-${c.priority.toLowerCase()}`} /><div><strong>{c.title}</strong><small>{c.id} · {c.module}</small></div></div></td><td>{c.proposer.replace(' Agent', '')}</td><td><StatusBadge status={c.status} /></td><td><span className="round-dots">{[1, 2, 3].map(n => <i key={n} className={n <= c.round ? 'filled' : ''} />)}<small>{c.round}/3</small></span></td><td className="muted-cell">{c.updated}</td><td><ChevronRight size={16} /></td></tr>)}
        </tbody></table></div>
        {filtered.length === 0 && <div className="empty-state"><Search size={24} /><strong>No matching contracts</strong><p>Try a different status or search term.</p><button className="text-button" onClick={() => { setFilter('ALL'); setQuery('') }}>Clear filters</button></div>}
      </Panel>
    </>
  )
}

function StudentsPage({ onToast }: { onToast: (t: string, d?: string) => void }) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<typeof studentsSeed[number] | null>(null)
  const filtered = studentsSeed.filter(s => `${s.name} ${s.id} ${s.program}`.toLowerCase().includes(query.toLowerCase()))
  return (
    <>
      <div className="page-heading compact-heading"><div><div className="eyebrow">EARLY SUPPORT <span>/</span> EXPLAINABLE LOAD SCORES</div><h1>Intervene before it’s urgent.</h1><p>Signals are explainable, protected attributes are excluded, and every action requires a contract.</p></div><button className="button button-primary" onClick={() => onToast('Intervention draft created', 'The Mentor Agent will prepare a contract for review.')}><Plus size={16} /> New intervention</button></div>
      <div className="student-stat-row"><div><span>High priority</span><strong>02</strong><small>Both have active contracts</small></div><div><span>Watchlist</span><strong>02</strong><small>Improving week over week</small></div><div><span>Support sent</span><strong>17</strong><small>Email only · no calls or texts</small></div></div>
      <Panel className="table-panel">
        <div className="table-tools"><div><span className="section-kicker">AT-RISK STUDENTS</span><h2>Support queue</h2></div><div className="search-field"><Search size={16} /><input aria-label="Search students" placeholder="Search students…" value={query} onChange={e => setQuery(e.target.value)} /></div></div>
        <div className="student-list">{filtered.map(s => <button className="student-row" key={s.id} onClick={() => setSelected(s)}>
          <span className="avatar">{s.initials}</span><span className="student-name"><strong>{s.name}</strong><small>{s.id} · {s.program}</small></span>
          <span className="risk-factors">{s.factors.slice(0, 2).map(f => <small key={f}>{f}</small>)}</span>
          <span className={`risk-score risk-${s.risk.toLowerCase()}`}><strong>{s.score}</strong><span><i style={{ width: `${s.score}%` }} /></span><small>{s.risk} · {s.trend}</small></span>
          <span className="last-action"><small>Last action</small>{s.lastAction}</span><ChevronRight size={16} />
        </button>)}</div>
      </Panel>
      {selected && <div className="modal-layer" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setSelected(null) }}><aside className="drawer" role="dialog" aria-modal="true" aria-label={`${selected.name} support details`}>
        <div className="drawer-head"><div><span className="section-kicker">STUDENT SUPPORT · {selected.id}</span><h2>{selected.name}</h2></div><IconButton label="Close student details" onClick={() => setSelected(null)}><X size={19} /></IconButton></div>
        <div className="student-profile"><span className="avatar large">{selected.initials}</span><div><strong>{selected.program}</strong><small>{selected.email}</small></div><span className={`risk-number risk-${selected.risk.toLowerCase()}`}>{selected.score}</span></div>
        <div className="drawer-section"><h3>Why this score</h3>{selected.factors.map(f => <div className="factor-row" key={f}><Activity size={15} /><span>{f}</span></div>)}<p className="explanation">The score compares current workload and learning signals with this student’s own baseline. It never uses gender, caste, religion, disability, nationality, or other protected attributes.</p></div>
        <div className="drawer-section"><h3>Latest action</h3><div className="action-note"><CheckCircle2 size={17} /><span><strong>{selected.lastAction}</strong><small>Recorded in the audit trail · synthetic preview</small></span></div></div>
        <div className="drawer-actions"><button className="button button-primary" onClick={() => { onToast('Support contract drafted', `A reviewable email-only intervention was drafted for ${selected.name}.`); setSelected(null) }}>Draft support contract <ArrowRight size={15} /></button><button className="button button-secondary" onClick={() => setSelected(null)}>Close</button></div>
      </aside></div>}
    </>
  )
}

function AuditPage({ contracts, onSelect, onToast }: { contracts: Contract[]; onSelect: (c: Contract) => void; onToast: (t: string, d?: string) => void }) {
  const [verifying, setVerifying] = useState(false)
  const [verifiedAt, setVerifiedAt] = useState('10:40:22')
  const verify = () => {
    setVerifying(true)
    window.setTimeout(() => { setVerifying(false); setVerifiedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })); onToast('Audit chain verified', '1,284 records recomputed successfully. No broken hashes found.') }, 900)
  }
  const exportAudit = () => {
    const blob = new Blob([JSON.stringify({ synthetic: true, verifiedAt, records: contracts }, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'zerotape-synthetic-audit.json'; a.click(); URL.revokeObjectURL(url)
    onToast('Audit exported', 'The synthetic audit records were downloaded as JSON.')
  }
  return (
    <>
      <div className="page-heading compact-heading"><div><div className="eyebrow">TAMPER-EVIDENT RECORDS <span>/</span> SHA-256 HASH CHAIN</div><h1>Proof, not promises.</h1><p>Every proposal, vote, and action is sealed into one independently verifiable chain.</p></div><button className="button button-secondary" onClick={exportAudit}><Download size={16} /> Export audit</button></div>
      <Panel className="verification-hero">
        <div className="verify-seal"><Fingerprint size={42} /><span><Check size={15} /></span></div><div><span className="section-kicker">CHAIN INTEGRITY</span><h2>{verifying ? 'Recomputing 1,284 records…' : 'The chain is intact.'}</h2><p>Last verified today at {verifiedAt} · Genesis to latest record</p></div><div className="verify-stats"><span><strong>1,284</strong>records</span><span><strong>0</strong>broken links</span></div><button className="button button-primary" disabled={verifying} onClick={verify}>{verifying ? <span className="spinner" /> : <ShieldCheck size={16} />}{verifying ? 'Verifying' : 'Verify chain'}</button>
      </Panel>
      <Panel className="table-panel">
        <div className="panel-heading"><div><span className="section-kicker">LATEST RECEIPTS</span><h2>Sealed contract records</h2></div><span className="hash-prefix">SHA-256</span></div>
        <div className="audit-list">{contracts.map((c, i) => <button className="audit-row" key={c.id} onClick={() => onSelect(c)}><span className="chain-node"><Check size={13} /></span><span className="audit-contract"><strong>{c.title}</strong><small>{c.id} · Record #{1284 - i}</small></span><code>{c.hash.slice(0, 10)}…{c.hash.slice(-6)}</code><StatusBadge status={c.status} /><ChevronRight size={16} /></button>)}</div>
      </Panel>
    </>
  )
}

function SystemPage({ onToast }: { onToast: (t: string, d?: string) => void }) {
  const [paused, setPaused] = useState(false)
  const [safe, setSafe] = useState(false)
  const [agents, setAgents] = useState<Record<string, boolean>>({ Dean: true, Teacher: true, Mentor: true, Student: true, Assistant: true, Auditor: true })
  return (
    <>
      <div className="page-heading compact-heading"><div><div className="eyebrow">SYSTEM CONTROLLER <span>/</span> DEVELOPER ACCESS</div><h1>Control the swarm.</h1><p>Pause automation, enforce cached-only mode, and inspect every agent from one place.</p></div><StatusBadge status={paused ? 'PAUSED' : 'OPERATIONAL'} /></div>
      <div className="system-grid">
        <Panel className="system-controls"><div className="panel-heading"><div><span className="section-kicker">GLOBAL CONTROLS</span><h2>Safety first</h2></div><Settings2 size={18} /></div>
          <div className="control-row"><span className="control-icon">{paused ? <Play size={19} /> : <Pause size={19} />}</span><span><strong>Pause all agents</strong><small>Stop new proposals and actions immediately</small></span><button role="switch" aria-checked={paused} className={`switch ${paused ? 'on' : ''}`} onClick={() => { setPaused(!paused); onToast(paused ? 'Swarm resumed' : 'Swarm paused', paused ? 'Agents can propose new actions.' : 'No new autonomous actions will run.') }}><i /></button></div>
          <div className="control-row"><span className="control-icon"><ShieldCheck size={19} /></span><span><strong>Safe mode</strong><small>Use cached deterministic reasoning only</small></span><button role="switch" aria-checked={safe} className={`switch ${safe ? 'on' : ''}`} onClick={() => { setSafe(!safe); onToast(safe ? 'Safe mode off' : 'Safe mode enabled', safe ? 'Live advisory reviews are available.' : 'External advisory providers are bypassed.') }}><i /></button></div>
          <div className="system-note"><AlertTriangle size={16} /><p>Guardrails remain active in every mode. The Auditor’s hard veto cannot be disabled.</p></div>
        </Panel>
        <Panel><div className="panel-heading"><div><span className="section-kicker">SERVICE HEALTH</span><h2>All dependencies</h2></div><span className="health-score">100%</span></div><div className="health-list">{[['Contract engine', '18 ms'], ['Audit chain', '24 ms'], ['Policy compiler', '12 ms'], ['Local provider', 'Ready'], ['Telemetry socket', 'Connected']].map(([n, v]) => <div key={n}><span><i className="live-dot" />{n}</span><strong>{v}</strong></div>)}</div></Panel>
      </div>
      <Panel className="agent-table-panel"><div className="panel-heading"><div><span className="section-kicker">PER-AGENT CONTROLS</span><h2>Six role-specific agents</h2></div><span>Trust calibration · 30 days</span></div><div className="agent-control-list">{Object.entries(agents).map(([name, on], i) => <div key={name}><span className="agent-avatar"><Bot size={17} /></span><span className="agent-name"><strong>{name} Agent</strong><small>{['Coordinates final decisions', 'Detects learning patterns', 'Monitors sustained workload', 'Represents student needs', 'Routes tasks and incidents', 'Enforces fairness guardrails'][i]}</small></span><span className="trust-score"><small>TRUST</small><strong>{[96, 92, 94, 91, 97, 99][i]}%</strong></span><StatusBadge status={on ? 'ACTIVE' : 'OFF'} /><button role="switch" aria-label={`${on ? 'Disable' : 'Enable'} ${name} agent`} aria-checked={on} disabled={name === 'Auditor'} className={`switch ${on ? 'on' : ''}`} onClick={() => { setAgents({ ...agents, [name]: !on }); onToast(`${name} agent ${on ? 'disabled' : 'enabled'}`) }}><i /></button></div>)}</div></Panel>
    </>
  )
}

function ContractDrawer({ contract, role, onClose, onDecision, onToast }: { contract: Contract; role: Role; onClose: () => void; onDecision: (id: string, status: ContractStatus) => void; onToast: (t: string, d?: string) => void }) {
  const drawerRef = useRef<HTMLElement>(null)
  useEffect(() => { drawerRef.current?.focus() }, [])
  const copyHash = async () => { try { await navigator.clipboard.writeText(contract.hash); onToast('Audit hash copied') } catch { onToast('Hash ready', contract.hash) } }
  const downloadReceipt = () => {
    const text = `ZEROTAPE SYNTHETIC RECEIPT\n${contract.id}\n${contract.title}\nStatus: ${contract.status}\n\nWhy: ${contract.rationale}\n\nPolicy: ${contract.policy}\nAudit: ${contract.hash}\n`
    const blob = new Blob([text], { type: 'text/plain' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = `${contract.id}-receipt.txt`; a.click(); URL.revokeObjectURL(url); onToast('Receipt downloaded', `${contract.id} was saved as a plain-language receipt.`)
  }
  return <div className="modal-layer" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}><aside className="drawer contract-drawer" role="dialog" aria-modal="true" aria-label={`Contract ${contract.id}`} tabIndex={-1} ref={drawerRef}>
    <div className="drawer-head"><div><span className="section-kicker">CONTRACT · {contract.id}</span><h2>{contract.title}</h2></div><IconButton label="Close contract" onClick={onClose}><X size={19} /></IconButton></div>
    <div className="drawer-meta"><StatusBadge status={contract.status} /><span>Round {contract.round} of 3</span><span>{contract.updated}</span></div>
    <div className="drawer-section"><h3>What & why</h3><p className="contract-rationale">{contract.rationale}</p><div className="module-label"><BookOpen size={15} />{contract.module}</div>{contract.student && <div className="module-label"><GraduationCap size={15} />{contract.student}</div>}</div>
    <div className="drawer-section"><h3>Contract timeline</h3><div className="contract-timeline">{[
      ['Proposed', `${contract.proposer} created the action`, true],
      ['Reviewed', 'Policy and fairness checks completed', true],
      [contract.status === 'ESCALATED' ? 'Escalated' : contract.status === 'REJECTED' ? 'Rejected' : contract.status === 'COMMITTED' ? 'Committed' : 'Your decision', contract.status === 'AWAITING' ? 'Waiting for a named human' : contract.status === 'ESCALATED' ? 'Three rounds ended without consensus' : contract.status === 'REJECTED' ? 'The Auditor’s hard veto was upheld' : 'Votes sealed and action executed', contract.status !== 'AWAITING'],
    ].map(([title, detail, done], i) => <div className={done ? 'done' : 'current'} key={String(title)}><span>{done ? <Check size={12} /> : i + 1}</span><div><strong>{title}</strong><small>{detail}</small></div></div>)}</div></div>
    <div className="drawer-section"><div className="section-title-row"><h3>Agent votes</h3><span>{contract.votes.filter(v => v.vote === 'Approve').length} approve</span></div><div className="vote-list">{contract.votes.map(v => <div key={v.agent}><span className="agent-avatar"><Bot size={15} /></span><span><strong>{v.agent}</strong>{v.note && <small>{v.note}</small>}</span><em className={`vote vote-${v.vote.toLowerCase()}`}>{v.vote === 'Approve' ? <Check size={13} /> : v.vote === 'Object' ? <X size={13} /> : <Clock3 size={13} />}{v.vote}</em></div>)}</div></div>
    <div className="policy-citation"><FileCheck2 size={17} /><div><strong>Policy citation</strong><p>{contract.policy}</p></div></div>
    <div className="hash-block"><span>AUDIT HASH · SHA-256</span><code>{contract.hash.slice(0, 20)}…{contract.hash.slice(-12)}</code><button aria-label="Copy audit hash" onClick={copyHash}><Copy size={14} /></button></div>
    {contract.status === 'AWAITING' && role !== 'Student' ? <div className="drawer-actions triple"><button className="button button-primary" onClick={() => onDecision(contract.id, 'COMMITTED')}><Check size={15} /> Approve</button><button className="button button-secondary" onClick={() => onDecision(contract.id, 'ESCALATED')}>Escalate</button><button className="button button-danger" onClick={() => onDecision(contract.id, 'REJECTED')}><X size={15} /> Reject</button></div> : contract.status === 'AWAITING' && role === 'Student' ? <div className="drawer-actions"><button className="button button-primary" onClick={() => { onToast('Appeal draft started', `${contract.id} is ready for your written appeal. No decision has been changed.`); onClose() }}><MessageSquareText size={15} /> Start an appeal</button><button className="button button-secondary" onClick={onClose}>Close</button></div> : <div className="drawer-actions"><button className="button button-primary" onClick={downloadReceipt}><Download size={15} /> Download receipt</button><button className="button button-secondary" onClick={onClose}>Close</button></div>}
  </aside></div>
}

function AskZeroTape({ onClose }: { onClose: () => void }) {
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [loading, setLoading] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => { inputRef.current?.focus() }, [])
  const ask = (q: string) => {
    if (!q.trim()) return
    setQuestion(q); setLoading(true); setAnswer('')
    window.setTimeout(() => {
      const lower = q.toLowerCase()
      setAnswer(lower.includes('veto') || lower.includes('reject') ? 'One contract was rejected in this synthetic session: ZT-2035. The Auditor issued a hard veto because similarity signals cannot become an automatic misconduct verdict.' : lower.includes('risk') || lower.includes('student') ? 'Five students currently have an elevated load signal. Aisha Khan and Rohan Mehta are highest priority; both already have a reviewable support action.' : lower.includes('audit') || lower.includes('verify') ? 'The synthetic audit chain is intact: 1,284 records verified, zero broken links. The latest receipt is ZT-2041.' : lower.includes('cost') || lower.includes('spend') ? 'Advisory AI spend is $4.82 against a $25 daily cap. All core negotiation outcomes remain deterministic.' : 'There are two contracts awaiting a human decision. ZT-2048 requests a TA for CS201; ZT-2047 proposes a four-day extension for Aisha Khan.')
      setLoading(false)
    }, 650)
  }
  return <div className="ask-layer" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}><section className="ask-dialog" role="dialog" aria-modal="true" aria-label="Ask ZeroTape">
    <div className="ask-head"><span><Sparkles size={17} /> Ask ZeroTape</span><span className="keyboard-hint">ESC <button onClick={onClose} aria-label="Close Ask ZeroTape"><X size={15} /></button></span></div>
    <form className="ask-form" onSubmit={(e: FormEvent) => { e.preventDefault(); ask(question) }}><Search size={20} /><input ref={inputRef} value={question} onChange={e => setQuestion(e.target.value)} placeholder="Ask about contracts, students, cost, or audit…" aria-label="Question" /><button type="submit" aria-label="Submit question" disabled={!question.trim() || loading}><ArrowRight size={18} /></button></form>
    {!answer && !loading && <div className="ask-suggestions"><span>TRY A SYNTHETIC QUERY</span>{['Which students need support?', 'Why was a contract vetoed?', 'Is the audit chain valid?', 'How much have we spent?'].map(q => <button key={q} onClick={() => ask(q)}><MessageSquareText size={15} />{q}<ArrowUpRight size={14} /></button>)}</div>}
    {loading && <div className="answer-loading"><span className="spinner" />Reading synthetic contract records…</div>}
    {answer && <div className="ask-answer"><span className="section-kicker">DETERMINISTIC ANSWER · SYNTHETIC DATA</span><p>{answer}</p><button className="text-button" onClick={() => { setAnswer(''); setQuestion(''); inputRef.current?.focus() }}>Ask another question <ArrowRight size={14} /></button></div>}
    <div className="ask-foot"><ShieldCheck size={13} /> Answers are generated only from the visible sandbox records.</div>
  </section></div>
}

export default function App() {
  const [role, setRole] = useState<Role>('Dean')
  const [page, setPage] = useState<PageId>('command')
  const [contracts, setContracts] = useState<Contract[]>(contractsSeed)
  const [selected, setSelected] = useState<Contract | null>(null)
  const [mobileNav, setMobileNav] = useState(false)
  const [roleMenu, setRoleMenu] = useState(false)
  const [notifications, setNotifications] = useState(false)
  const [askOpen, setAskOpen] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const toastId = useRef(0)

  const onToast = (title: string, detail?: string) => {
    const id = ++toastId.current
    setToasts(t => [...t, { id, title, detail }])
    window.setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 4200)
  }
  const navigate = (p: PageId) => { setPage(p); setMobileNav(false); setNotifications(false); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const switchRole = (r: Role) => {
    setRole(r); setRoleMenu(false); setSelected(null)
    const next = r === 'Developer' ? 'system' : 'command'
    setPage(next); onToast(`Switched to ${r} view`, roleCopy[r].label)
  }
  const decide = (id: string, status: ContractStatus) => {
    const updated = contracts.map(c => c.id === id ? { ...c, status, updated: 'Just now' } : c)
    setContracts(updated); const current = updated.find(c => c.id === id)!
    setSelected(current)
    onToast(`${id} ${status.toLowerCase()}`, status === 'COMMITTED' ? 'The action was sealed into the audit chain.' : status === 'REJECTED' ? 'The decision and reason were recorded.' : 'A named human owner is now required.')
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setAskOpen(true) }
      if (e.key === 'Escape') { setAskOpen(false); setSelected(null); setMobileNav(false); setRoleMenu(false); setNotifications(false) }
    }
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key)
  }, [])

  const currentNav = useMemo(() => pageAccess[role], [role])
  const visibleContracts = useMemo(() => role === 'Student' ? contracts.filter(c => c.student?.startsWith('Aisha') || c.id === 'ZT-2041') : contracts, [role, contracts])
  return (
    <div className="app-shell">
      {mobileNav && <button className="nav-backdrop" aria-label="Close navigation" onClick={() => setMobileNav(false)} />}
      <aside className={`sidebar ${mobileNav ? 'mobile-open' : ''}`}>
        <div className="sidebar-brand"><ZeroTapeMark /><IconButton label="Close navigation" onClick={() => setMobileNav(false)}><X size={18} /></IconButton></div>
        <div className="workspace-label"><span>WORKSPACE</span><strong>Northbridge University</strong><small>Synthetic campus · 2026</small></div>
        <nav className="main-nav" aria-label="Main navigation">
          <span className="nav-section-label">OPERATIONS</span>
          {currentNav.map(p => { const meta = pageMeta[p]; const Icon = meta.icon; return <button key={p} className={page === p ? 'active' : ''} onClick={() => navigate(p)}><Icon size={17} /><span>{role === 'Student' && p === 'command' ? 'My ZeroTape' : role === 'Student' && p === 'decisions' ? 'My receipts' : meta.label}</span>{p === 'decisions' && <em>{visibleContracts.filter(c => c.status === 'AWAITING').length}</em>}</button> })}
        </nav>
        <div className="sidebar-bottom">
          <button className="ask-side-button" onClick={() => setAskOpen(true)}><Sparkles size={17} /><span>Ask ZeroTape<small>Natural-language queries</small></span><Command size={14} /></button>
          <div className="role-switcher">
            <button className="role-button" onClick={() => setRoleMenu(!roleMenu)} aria-expanded={roleMenu}><span className="avatar">{roleCopy[role].name.split(' ').map(n => n[0]).slice(-2).join('')}</span><span><strong>{roleCopy[role].name}</strong><small>{role} access</small></span><ChevronDown size={15} /></button>
            {roleMenu && <div className="role-menu"><span>SWITCH ROLE VIEW</span>{roles.map(r => <button key={r} className={r === role ? 'active' : ''} onClick={() => switchRole(r)}><span>{r}</span>{r === role && <Check size={14} />}</button>)}</div>}
          </div>
        </div>
      </aside>
      <div className="main-column">
        <header className="topbar">
          <div className="topbar-left"><IconButton label="Open navigation" onClick={() => setMobileNav(true)}><Menu size={20} /></IconButton><div className="mobile-brand"><ZeroTapeMark compact /></div><span className="breadcrumb"><strong>{pageMeta[page].label}</strong><ChevronRight size={13} /><span>{role}</span></span></div>
          <div className="topbar-right">
            <button className="search-trigger" onClick={() => setAskOpen(true)}><Search size={15} /><span>Ask or search…</span><kbd>⌘ K</kbd></button>
            <span className="sandbox-badge"><i />SYNTHETIC SANDBOX</span>
            <div className="notification-wrap"><IconButton label="Notifications" active={notifications} onClick={() => setNotifications(!notifications)}><Bell size={18} /><i className="notification-dot" /></IconButton>{notifications && <div className="notifications-panel"><div><strong>Notifications</strong><span>3 new</span></div>{visibleContracts.slice(0, 3).map(c => <button key={c.id} onClick={() => { setSelected(c); setNotifications(false) }}><span className={`telemetry-dot dot-${c.priority === 'High' ? 'yellow' : 'teal'}`} /><span><strong>{c.title}</strong><small>{c.id} · {c.updated}</small></span><ChevronRight size={14} /></button>)}</div>}</div>
          </div>
        </header>
        <main className="main-content" key={`${role}-${page}`}>
          {page === 'command' && <CommandDashboard role={role} contracts={visibleContracts} onSelect={setSelected} onNavigate={navigate} onToast={onToast} />}
          {page === 'decisions' && <DecisionsPage role={role} contracts={visibleContracts} setContracts={setContracts} onSelect={setSelected} onToast={onToast} />}
          {page === 'students' && <StudentsPage onToast={onToast} />}
          {page === 'audit' && <AuditPage contracts={contracts} onSelect={setSelected} onToast={onToast} />}
          {page === 'system' && <SystemPage onToast={onToast} />}
        </main>
        <footer className="app-footer"><span><ZeroTapeMark compact /> Autonomous University OS</span><span>Synthetic data only · No student calls, SMS, or WhatsApp</span><span>v2.0 frontend preview</span></footer>
      </div>
      {selected && <ContractDrawer contract={selected} role={role} onClose={() => setSelected(null)} onDecision={decide} onToast={onToast} />}
      {askOpen && <AskZeroTape onClose={() => setAskOpen(false)} />}
      <div className="toast-stack" aria-live="polite">{toasts.map(t => <div className="toast" key={t.id}><span><CheckCircle2 size={18} /></span><div><strong>{t.title}</strong>{t.detail && <p>{t.detail}</p>}</div><button aria-label="Dismiss notification" onClick={() => setToasts(all => all.filter(x => x.id !== t.id))}><X size={14} /></button></div>)}</div>
    </div>
  )
}
