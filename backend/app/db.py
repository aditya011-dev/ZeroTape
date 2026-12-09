"""SQLite persistence (stdlib sqlite3 only). DB path from ZT_DB_PATH env,
default backend/zerotape.db. Every connection reads the env dynamically so
tests can point at a temp DB without reloading modules.
Audit records are stored as a hash chain reusing app.core.audit._hash."""
from __future__ import annotations
import os, json, sqlite3, hashlib, time
from pathlib import Path
from datetime import datetime, timezone
from .core.audit import _hash, GENESIS

def db_path() -> str:
    p = os.environ.get("ZT_DB_PATH")
    if p:
        return p
    return str(Path(__file__).resolve().parent.parent / "zerotape.db")

def conn() -> sqlite3.Connection:
    path = db_path()
    if path != ":memory:":
        Path(path).parent.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(path)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA busy_timeout=5000")
    c.execute("PRAGMA journal_mode=WAL")
    c.execute("PRAGMA foreign_keys=ON")
    return c

def now() -> str:
    return datetime.now(timezone.utc).isoformat()

SCHEMA = """
CREATE TABLE IF NOT EXISTS controls(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS agents(name TEXT PRIMARY KEY, on_off INTEGER NOT NULL DEFAULT 1,
  proposals INTEGER NOT NULL DEFAULT 0, commits INTEGER NOT NULL DEFAULT 0,
  vetoes INTEGER NOT NULL DEFAULT 0, overturns INTEGER NOT NULL DEFAULT 0, fallbacks INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS modules(id TEXT PRIMARY KEY, name TEXT, fail_rate REAL, threshold REAL, students INTEGER, cohort TEXT,
  credits REAL, semester TEXT, teacher TEXT, mentor TEXT, description TEXT);
CREATE TABLE IF NOT EXISTS students(id TEXT PRIMARY KEY, alias TEXT, cohort TEXT, grade_drop_pct REAL, modules TEXT);
CREATE TABLE IF NOT EXISTS deadlines(id TEXT PRIMARY KEY, student_id TEXT, cohort TEXT, module TEXT, title TEXT, due_date TEXT, weight_pct REAL);
CREATE TABLE IF NOT EXISTS contracts(contract_id TEXT PRIMARY KEY, proposer TEXT, action TEXT, params TEXT,
  rationale TEXT, affected TEXT, status TEXT, round INTEGER, objections TEXT, votes TEXT,
  receipt TEXT, timeline TEXT, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS audit(seq INTEGER PRIMARY KEY, prev_hash TEXT, hash TEXT, payload TEXT, ts TEXT);
CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, title TEXT, type TEXT, owner_role TEXT, status TEXT,
  priority TEXT, deadline TEXT, idempotency_key TEXT UNIQUE, data TEXT, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS cohorts(id TEXT PRIMARY KEY, module TEXT, question TEXT, misconception TEXT,
  students TEXT, status TEXT, channel TEXT, syllabus TEXT);
CREATE TABLE IF NOT EXISTS evidence_jobs(id TEXT PRIMARY KEY, created_by TEXT, submissions TEXT, pairs TEXT,
  status TEXT, disposition TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS feedback(id TEXT PRIMARY KEY, contract_id TEXT, submitter TEXT, role TEXT, text TEXT,
  category TEXT, status TEXT, review TEXT, affects_agents INTEGER NOT NULL DEFAULT 0, created_at TEXT);
CREATE TABLE IF NOT EXISTS incidents(id TEXT PRIMARY KEY, kind TEXT, message TEXT, status TEXT, created_at TEXT, resolved_at TEXT);
CREATE TABLE IF NOT EXISTS telemetry(id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT, agent TEXT, kind TEXT, contract_id TEXT, text TEXT, data TEXT);
-- Backend-completion pack (v1.5.0) tables — all additive, CREATE IF NOT EXISTS.
CREATE TABLE IF NOT EXISTS policy_versions(version TEXT PRIMARY KEY, rules TEXT, raw_text TEXT,
  contradictions TEXT, created_at TEXT, active INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS shadow_contracts(id TEXT PRIMARY KEY, contract_id TEXT, proposer TEXT,
  action TEXT, would_status TEXT, votes TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS chaos_runs(id TEXT PRIMARY KEY, ts TEXT, score REAL, passed INTEGER,
  total INTEGER, checks TEXT);
CREATE TABLE IF NOT EXISTS appeals(id TEXT PRIMARY KEY, contract_id TEXT, by TEXT, reason TEXT,
  outcome TEXT, new_status TEXT, reasoning TEXT, learning_note TEXT, attached_to TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS question_results(id TEXT PRIMARY KEY, student_id TEXT, module TEXT,
  question TEXT, topic TEXT, correct INTEGER, created_at TEXT);
CREATE TABLE IF NOT EXISTS micro_lessons(id TEXT PRIMARY KEY, cluster_id TEXT, module TEXT, question TEXT,
  title TEXT, key_points TEXT, worked_example TEXT, check_questions TEXT, status TEXT,
  created_by TEXT, review TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS student_prefs(student_id TEXT PRIMARY KEY,
  analytics_opt_out INTEGER NOT NULL DEFAULT 0, updated_at TEXT);
-- Brain level-up pack (v1.6.0) — summaries of measurement-harness runs
-- (report card / shield). The runs themselves execute on throwaway DBs;
-- only the summary lands here, same pattern as chaos_runs.
CREATE TABLE IF NOT EXISTS brain_runs(id TEXT PRIMARY KEY, kind TEXT, ts TEXT, summary TEXT);
-- Rules system pack (v2.0.0-beta.19) — rule proposals: a teacher/mentor
-- suggests a rule in plain words, the Dean approves or says no, the Dean's
-- own rules go live at once. mapped_rule is the JSON {key: value} the
-- compiler understood, or NULL when the text is a guidance note instead.
CREATE TABLE IF NOT EXISTS rule_proposals(id TEXT PRIMARY KEY, text TEXT, proposer TEXT,
  proposer_role TEXT, kind TEXT, mapped_rule TEXT, status TEXT, decider TEXT,
  decision_reason TEXT, policy_version TEXT, created_at TEXT, decided_at TEXT);
-- Dean's Directives pack (v2.0.0-beta.20) — the Dean stops ONE decision
-- and directs THAT case (kind='direct'); later cases with the same action
-- are paused the same way through a linked instance (kind='precedent',
-- precedent_id -> the original directive). previous_status is the decided
-- status the contract returns to when the named approver says yes.
-- retired=1 on an original stops all future precedent following.
CREATE TABLE IF NOT EXISTS directives(id TEXT PRIMARY KEY, contract_id TEXT, action TEXT,
  direction TEXT, needs_approval_from TEXT, issued_by TEXT, kind TEXT,
  precedent_id TEXT, previous_status TEXT, status TEXT, answer TEXT, answered_by TEXT,
  retired INTEGER NOT NULL DEFAULT 0, created_at TEXT, answered_at TEXT);
-- Truth-fix pack (v2.0.0-beta.22) — Department Setup (Part C, first
-- version) + student notes (Part E). All additive. The existing `cohorts`
-- table keeps its real job (misconception clusters) and is NOT reused:
-- a class/cohort of students lives in `classes`.
CREATE TABLE IF NOT EXISTS departments(id TEXT PRIMARY KEY, name TEXT, created_by TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS classes(id TEXT PRIMARY KEY, department_id TEXT, name TEXT, pathway TEXT, mentor_id TEXT);
CREATE TABLE IF NOT EXISTS people(id TEXT PRIMARY KEY, name TEXT, role TEXT, department_id TEXT);
CREATE TABLE IF NOT EXISTS subject_teachers(module_id TEXT, person_id TEXT, PRIMARY KEY(module_id, person_id));
CREATE TABLE IF NOT EXISTS department_policy(department_id TEXT, key TEXT, value TEXT, PRIMARY KEY(department_id, key));
-- A teacher-issued note / warning / final warning on a student's record
-- (Part E): a person's recorded words, audit-chained, visible to the
-- student. It never feeds a score, a decision, or any punishment.
CREATE TABLE IF NOT EXISTS student_notes(id TEXT PRIMARY KEY, student_id TEXT, module TEXT,
  kind TEXT, text TEXT, by_name TEXT, by_role TEXT, created_at TEXT);
-- Communication Layer pack (v2.0.0-beta.26) — the mail engine, local
-- first. A mailbox belongs to a PERSON KEY, never to a role seat:
-- "student:<student id>" for a student, "person:<people id>" for a
-- named member of staff (the Dean, the Dean's Assistant, the teacher
-- of a subject, a class mentor). The key is deliberately the system's
-- own person id, so when real accounts arrive (the ecosystem layer)
-- a login binds to the same key and the mailbox does not move.
-- Every message ZeroTape sends waits in the outbox first: caps, quiet
-- hours, opt-out and the kill switch are checked at the tray, and a
-- held message keeps its reason. Transports: "local" delivers into
-- the in-app mailbox; "gmail" is a seam that stays off in this build.
CREATE TABLE IF NOT EXISTS mail_threads(id TEXT PRIMARY KEY, person_key TEXT NOT NULL,
  subject TEXT, purpose TEXT, about TEXT, status TEXT, pending TEXT,
  created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS mail_messages(id TEXT PRIMARY KEY, thread_id TEXT, direction TEXT,
  author TEXT, subject TEXT, body TEXT, facts TEXT, writer TEXT, transport TEXT,
  is_read INTEGER NOT NULL DEFAULT 0, created_at TEXT);
CREATE TABLE IF NOT EXISTS mail_outbox(id TEXT PRIMARY KEY, thread_id TEXT, message_id TEXT,
  person_key TEXT, purpose TEXT, status TEXT, reason TEXT, transport TEXT,
  created_at TEXT, decided_at TEXT);
CREATE TABLE IF NOT EXISTS mail_optouts(person_key TEXT PRIMARY KEY, created_at TEXT);
CREATE TABLE IF NOT EXISTS mail_settings(key TEXT PRIMARY KEY, value TEXT);
-- Meets pack (v2.0.0-beta.30) — personal-agent meeting booking. A meet
-- is a real object with two sides: the person who asked and the person
-- asked, each with their own ZeroTape. The flow is a small state
-- machine (WAITING -> COUNTERED -> BOOKED / DECLINED / CLOSED), every
-- move written to the proof chain. Identity keys are "role:<role>" for
-- staff seats (the demo's homes are role seats, like its task lists)
-- and "student:<student id>" for students, so a pair's meets are only
-- ever visible to that pair. Buckets are a day offset from today plus
-- a part of the day — the owner's own words are kept beside them.
CREATE TABLE IF NOT EXISTS meet_requests(id TEXT PRIMARY KEY,
  requester_key TEXT, requester_role TEXT, requester_id TEXT, requester_name TEXT,
  target_key TEXT, target_role TEXT, target_id TEXT, target_name TEXT,
  module TEXT, topic TEXT, when_words TEXT,
  day_offset INTEGER, daypart TEXT, virtual INTEGER NOT NULL DEFAULT 0,
  status TEXT, counters_used INTEGER NOT NULL DEFAULT 0,
  nudges_used INTEGER NOT NULL DEFAULT 0,
  counter_words TEXT, counter_day_offset INTEGER, counter_daypart TEXT,
  last_counter_by TEXT, answer_words TEXT,
  final_day_offset INTEGER, final_daypart TEXT,
  receipt_id TEXT, history TEXT,
  created_at TEXT, updated_at TEXT, answered_at TEXT);
-- The job spine (docs/JOB_SPINE.md): the generic envelope every
-- personal-agent job travels in — given once, owned by one person's
-- agent, worked against a counterpart, followed up, and called back
-- with proof. A meet is job-type #1: each meet_requests row is
-- mirrored here on creation and on every state change (kind
-- "meet", link_id = the meet's id), status and history in step.
-- The next kinds (mail by name, staff calls, reply-chasing,
-- decision-chasing) write the same envelope with their own states.
CREATE TABLE IF NOT EXISTS agent_jobs(id TEXT PRIMARY KEY, kind TEXT,
  title TEXT, owner_key TEXT, owner_role TEXT, owner_id TEXT, owner_name TEXT,
  counterpart_key TEXT, counterpart_role TEXT, counterpart_id TEXT,
  counterpart_name TEXT, status TEXT, link_id TEXT, history TEXT,
  created_at TEXT, updated_at TEXT);
-- RL Brain Lab (2026-11-25) — the shadow observer's own store: one
-- row per observed live situation, the rules baseline's action and
-- the learned policy's would-be action beside it. Shadow writes
-- ONLY here; it never moves a job, meet, task or contract.
CREATE TABLE IF NOT EXISTS brain_shadow(id TEXT PRIMARY KEY, ts TEXT,
  situation TEXT, features TEXT, baseline_action TEXT,
  policy_action TEXT, agree INTEGER, policy_version TEXT);
-- Always-on engine pack (2026-11-27) — the watchers' own store.
-- watcher_settings holds the numbers the watchers fire on (the
-- Dean can change them; seeded by the service on first use).
-- watcher_log is the dedupe ledger: one row per gap a sweep has
-- fired on, dedupe_key UNIQUE, so a sweep never fires twice for
-- the same gap. detail is plain words — the Dean reads this log.
CREATE TABLE IF NOT EXISTS watcher_settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS watcher_log(id TEXT PRIMARY KEY,
  dedupe_key TEXT UNIQUE, kind TEXT, detail TEXT, created_at TEXT);
-- Real ecosystem pack (2026-11-27) — sign-in, role keys, claims,
-- consent. A `users` row is one Google sign-in (the Gmail IS the
-- person's address — the address-book law). A person gains a part
-- only through a role key: single-use, hashed at rest, born tied to
-- a role and a department, dead on first use. The main door is a
-- CLAIM (the owner's amendment, 2026-11-27): the person names their
-- part, ZeroTape checks the record, and anything it cannot confirm
-- becomes an approval job for a person who can — nothing is ever
-- granted silently. Consent is captured once, at first sign-in.
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE,
  name TEXT, picture TEXT, created_at TEXT, last_seen_at TEXT);
CREATE TABLE IF NOT EXISTS role_keys(id TEXT PRIMARY KEY, key_hash TEXT,
  roles TEXT, department_id TEXT, class_id TEXT, scope TEXT,
  issued_by TEXT, issued_by_user_id TEXT, claimant_user_id TEXT,
  person_id TEXT, student_id TEXT, status TEXT, created_at TEXT,
  expires_at TEXT, used_at TEXT, used_by_user_id TEXT);
CREATE TABLE IF NOT EXISTS role_claims(id TEXT PRIMARY KEY, user_id TEXT,
  email TEXT, name TEXT, claimed_role TEXT, department_id TEXT,
  class_id TEXT, status TEXT, matched_kind TEXT, matched_id TEXT,
  approver_role TEXT, approver_id TEXT, job_id TEXT, key_id TEXT,
  note TEXT, created_at TEXT, decided_at TEXT);
CREATE TABLE IF NOT EXISTS contact_prefs(user_id TEXT PRIMARY KEY,
  person_key TEXT, channels TEXT, note TEXT, created_at TEXT);
-- D2L (Brightspace) connection pack (2026-11-27) — read-first sync.
-- d2l_tokens: one row per connected person (person_key is the same
-- key the mail layer uses: "person:<id>", "student:<id>", or a demo
-- seat's "role:<role>"). Tokens live only here — never logged, never
-- sent anywhere but D2L itself. d2l_links maps a D2L course (org
-- unit) to a ZeroTape course (module); module_id is NULL when the
-- D2L course code could not become a ZeroTape course code — the
-- course is then listed honestly in sync reports, never dropped.
-- d2l_deadline_links marks which deadline rows came from D2L (the
-- row id itself also carries the "d2l-" prefix); re-sync touches
-- only those rows. d2l_submissions is one downloaded file's record,
-- with the evidence engine's report attached where the file was
-- readable. d2l_marks is the marks record for D2L grade values —
-- kept apart from question_results on purpose: a D2L grade is one
-- score on one grade item, not per-question answers, and the two
-- must never be blended into each other.
CREATE TABLE IF NOT EXISTS d2l_tokens(person_key TEXT PRIMARY KEY,
  d2l_user_id TEXT, d2l_name TEXT, access_token TEXT, refresh_token TEXT,
  expires_at REAL, scope TEXT, connected_at TEXT, updated_at TEXT,
  last_sync_at TEXT, last_sync TEXT);
CREATE TABLE IF NOT EXISTS d2l_links(org_unit_id TEXT PRIMARY KEY,
  org_unit_code TEXT, org_unit_name TEXT, module_id TEXT,
  created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS d2l_deadline_links(deadline_id TEXT PRIMARY KEY,
  org_unit_id TEXT, folder_id TEXT, module_id TEXT);
CREATE TABLE IF NOT EXISTS d2l_submissions(id TEXT PRIMARY KEY,
  org_unit_id TEXT, folder_id TEXT, module_id TEXT,
  d2l_submission_id TEXT, d2l_user_id TEXT, student_id TEXT,
  submitter_name TEXT, file_name TEXT, file_path TEXT,
  received_at TEXT, readable INTEGER NOT NULL DEFAULT 0,
  kind TEXT, evidence TEXT, synced_by TEXT, created_at TEXT,
  UNIQUE(org_unit_id, folder_id, d2l_submission_id, file_name));
CREATE TABLE IF NOT EXISTS d2l_marks(id TEXT PRIMARY KEY,
  org_unit_id TEXT, module_id TEXT, grade_object_id TEXT,
  grade_object_name TEXT, d2l_user_id TEXT, student_id TEXT,
  points REAL, max_points REAL, pct REAL,
  is_final INTEGER NOT NULL DEFAULT 0, updated_at TEXT,
  UNIQUE(org_unit_id, grade_object_id, d2l_user_id));
CREATE TABLE IF NOT EXISTS checking_jobs(id TEXT PRIMARY KEY, created_by TEXT,
  title TEXT, module TEXT, answer_key TEXT, criteria TEXT,
  status TEXT, created_at TEXT, summary TEXT, questions TEXT);
-- Correction memory (beta.48): a lesson a teacher taught ZeroTape
-- while confirming a mark — her words, or the record of a mark she
-- changed or a finding she marked wrong. Lessons belong to one
-- teacher and one course, ride into that teacher's later checking
-- for that course, and stop the moment she retires them.
CREATE TABLE IF NOT EXISTS checking_lessons(id TEXT PRIMARY KEY, teacher TEXT,
  module TEXT, text TEXT, kind TEXT, attaches_to TEXT,
  job_id TEXT, report_id TEXT, status TEXT, created_at TEXT, retired_at TEXT);
CREATE TABLE IF NOT EXISTS teacher_rules(id TEXT PRIMARY KEY, teacher_id TEXT,
  teacher_name TEXT, text TEXT, modules TEXT, mapped TEXT, status TEXT,
  check_note TEXT, created_at TEXT, decided_at TEXT);
CREATE TABLE IF NOT EXISTS checking_reports(id TEXT PRIMARY KEY, job_id TEXT,
  student_alias TEXT, student_id TEXT, kind TEXT, filename TEXT,
  read_status TEXT, read_note TEXT, extracted_text TEXT, report TEXT,
  suggested_mark REAL, final_mark REAL, confirmed_by TEXT, confirmed_at TEXT);
"""

AGENT_NAMES = ["Dean", "Student", "Mentor", "Assistant", "Auditor", "Developer"]

def init_db():
    with conn() as c:
        c.executescript(SCHEMA)
        for name in AGENT_NAMES:
            c.execute("INSERT OR IGNORE INTO agents(name) VALUES(?)", (name,))
        for k, v in {"paused": "false", "safe_mode": "false"}.items():
            c.execute("INSERT OR IGNORE INTO controls(key,value) VALUES(?,?)", (k, v))
        # Courses & Subjects pack (2026-11-04) — additive catalogue columns on
        # modules, same additive pattern as the v1.5.0/v1.6.0 packs: fresh DBs
        # get them from SCHEMA above; DBs created earlier gain them here and
        # their existing rows keep NULLs. Column names/decls are literals.
        module_cols = {r["name"] for r in c.execute("PRAGMA table_info(modules)")}
        for col, decl in {"credits": "REAL", "semester": "TEXT", "teacher": "TEXT",
                          "mentor": "TEXT", "description": "TEXT",
                          "department_id": "TEXT"}.items():
            if col not in module_cols:
                c.execute(f"ALTER TABLE modules ADD COLUMN {col} {decl}")
        # Truth-fix pack (v2.0.0-beta.22) — additive columns the same way:
        # students gain their class; rule proposals gain their scope (a
        # teacher's own-subject rule vs a department rule, R5) and subject.
        student_cols = {r["name"] for r in c.execute("PRAGMA table_info(students)")}
        if "class_id" not in student_cols:
            c.execute("ALTER TABLE students ADD COLUMN class_id TEXT")
        # Demo class pack (2026-11-25) — a student's university roll
        # number, shown on their own seat where a dataset carries it.
        if "roll_no" not in student_cols:
            c.execute("ALTER TABLE students ADD COLUMN roll_no TEXT")
        proposal_cols = {r["name"] for r in c.execute("PRAGMA table_info(rule_proposals)")}
        for col in ("scope", "module"):
            if col not in proposal_cols:
                c.execute(f"ALTER TABLE rule_proposals ADD COLUMN {col} TEXT")
        # Keyless checking pack (beta.48) — a checking job gains the
        # question paper's text (there is no answer key any more;
        # the old answer_key column stays for rows written before).
        job_cols = {r["name"] for r in c.execute("PRAGMA table_info(checking_jobs)")}
        if job_cols and "questions" not in job_cols:
            c.execute("ALTER TABLE checking_jobs ADD COLUMN questions TEXT")
        # Gmail pack (v2.0.0-beta.27) — additive columns the same way:
        # people and students gain their real email address (mail is
        # delivered through Gmail now, so an address is where a person
        # is reached); mail messages gain the wire identity of each
        # email (its Gmail id for de-duplication, its RFC Message-ID
        # for thread matching) and a processed mark for inbound mail;
        # the outbox gains the address a message was actually sent to
        # (which differs from the person when test mail is redirected).
        people_cols = {r["name"] for r in c.execute("PRAGMA table_info(people)")}
        if "email" not in people_cols:
            c.execute("ALTER TABLE people ADD COLUMN email TEXT")
        if "email" not in student_cols:
            c.execute("ALTER TABLE students ADD COLUMN email TEXT")
        msg_cols = {r["name"] for r in c.execute("PRAGMA table_info(mail_messages)")}
        for col, decl in {"gmail_id": "TEXT", "rfc_message_id": "TEXT",
                          "processed": "INTEGER NOT NULL DEFAULT 0"}.items():
            if col not in msg_cols:
                c.execute(f"ALTER TABLE mail_messages ADD COLUMN {col} {decl}")
        outbox_cols = {r["name"] for r in c.execute("PRAGMA table_info(mail_outbox)")}
        if "sent_to" not in outbox_cols:
            c.execute("ALTER TABLE mail_outbox ADD COLUMN sent_to TEXT")
        # Real ecosystem pack (2026-11-27) — additive columns the same
        # way: a person or student gains the Google account bound to
        # them at key redemption (user_id), and a person gains an
        # explicit parts list when the Dean grows their part (roles,
        # a JSON list — teacher + mentor on one person).
        if "user_id" not in people_cols:
            c.execute("ALTER TABLE people ADD COLUMN user_id TEXT")
        if "roles" not in people_cols:
            c.execute("ALTER TABLE people ADD COLUMN roles TEXT")
        if "user_id" not in student_cols:
            c.execute("ALTER TABLE students ADD COLUMN user_id TEXT")
        # Jobs mechanism pack (v2.0.0-beta.38) — a data rewrite, not a
        # column: the task workflow loses its checking states for good
        # (the Dean never checks work; nobody verifies another person's
        # task). Rows written by the old machine are rewritten honestly
        # the first time a database carrying them is opened:
        #   New / Triaged / Planned / AwaitingApproval -> Open
        #   ResolvedPendingVerification ("needs a check") -> Open,
        #     held by its owner again — the work was never the
        #     checker's to finish;
        #   Resolved ("done & checked") -> Done;
        #   Blocked / Escalated -> Open with the stuck flag set (that
        #     is what those states always meant: the holder cannot
        #     move until something changes).
        # The rewrite is counted and written into the proof chain
        # below, once, so the change of the record is itself recorded.
        migrated: dict[str, int] = {}
        rows = c.execute(
            "SELECT id, status, data FROM tasks WHERE status IN "
            "('New','Triaged','Planned','AwaitingApproval',"
            "'ResolvedPendingVerification','Resolved','Blocked',"
            "'Escalated')").fetchall()
        for r in rows:
            old = r["status"]
            if old in ("Blocked", "Escalated"):
                data = jload(r["data"], {}) or {}
                if not isinstance(data, dict):
                    data = {}
                data.setdefault("stuck", {
                    "reason": "", "by": None, "by_name": None,
                    "at": None, "from": old})
                c.execute("UPDATE tasks SET status='Open', data=? "
                          "WHERE id=?", (jdump(data), r["id"]))
            else:
                new = "Done" if old == "Resolved" else "Open"
                c.execute("UPDATE tasks SET status=? WHERE id=?",
                          (new, r["id"]))
            migrated[old] = migrated.get(old, 0) + 1
    if migrated:
        audit_append({"kind": "task_states_migrated",
                      "counts": migrated,
                      "text": "Task states rewritten to the jobs "
                              "mechanism (beta.38): no task waits for a "
                              "check any more."})

def reset_db():
    with conn() as c:
        for t in ["controls","agents","modules","students","deadlines","contracts","audit","tasks","cohorts","evidence_jobs","feedback","incidents","telemetry",
                  "policy_versions","shadow_contracts","chaos_runs","appeals","question_results","micro_lessons","student_prefs","brain_runs","rule_proposals","directives",
                  "departments","classes","people","subject_teachers","department_policy","student_notes",
                  "mail_threads","mail_messages","mail_outbox","mail_optouts","mail_settings","meet_requests","agent_jobs","brain_shadow",
                  "watcher_settings","watcher_log","users","role_keys","role_claims","contact_prefs",
                  "d2l_tokens","d2l_links","d2l_deadline_links","d2l_submissions","d2l_marks",
                  "checking_jobs","checking_reports","teacher_rules","checking_lessons"]:
            c.execute(f"DROP TABLE IF EXISTS {t}")
    init_db()
    # The live policy dict is process-global: a rule approved against a
    # previous incarnation of the database must not survive a reset.
    from .core.policy import restore_builtin_policy
    restore_builtin_policy()

# ---------- generic helpers ----------
def jdump(x): return json.dumps(x, default=str)
def jload(x, default=None):
    if x is None: return default
    try: return json.loads(x)
    except Exception: return default

def get_control(key: str) -> bool:
    with conn() as c:
        r = c.execute("SELECT value FROM controls WHERE key=?", (key,)).fetchone()
    return bool(r and r["value"] == "true")

def set_control(key: str, on: bool):
    with conn() as c:
        c.execute("INSERT INTO controls(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                  (key, "true" if on else "false"))

def controls_dict() -> dict:
    with conn() as c:
        agents = {r["name"]: bool(r["on_off"]) for r in c.execute("SELECT name,on_off FROM agents")}
    return {"paused": get_control("paused"), "safe_mode": get_control("safe_mode"), "agents": agents}

def agent_rows() -> list[dict]:
    with conn() as c:
        rows = c.execute("SELECT * FROM agents ORDER BY name").fetchall()
    out = []
    for r in rows:
        d = dict(r); d["on"] = bool(d.pop("on_off"))
        decided = d["commits"] + d["vetoes"] + d["overturns"]
        d["trust_score"] = round(d["commits"] / decided, 2) if decided else None
        d["trust_note"] = "commits / (commits+vetoes+overturns); null until the agent has decided outcomes"
        out.append(d)
    return out

def bump_agent(name: str, field: str, n: int = 1):
    if field not in {"proposals","commits","vetoes","overturns","fallbacks"}: return
    with conn() as c:
        c.execute(f"UPDATE agents SET {field}={field}+? WHERE name=?", (n, name))

def set_agent_on(name: str, on: bool):
    with conn() as c:
        c.execute("UPDATE agents SET on_off=? WHERE name=?", (1 if on else 0, name))

def agent_on(name: str) -> bool:
    with conn() as c:
        r = c.execute("SELECT on_off FROM agents WHERE name=?", (name,)).fetchone()
    return bool(r and r["on_off"])

# ---------- persistent audit chain ----------
def audit_append(payload: dict) -> dict:
    # Atomic seq/hash assignment: BEGIN IMMEDIATE takes the database write
    # lock BEFORE the tail is read, so the read + insert run as one locked
    # transaction and concurrent appends serialise instead of reading the
    # same last seq and colliding on audit.seq's uniqueness. busy_timeout
    # (see conn()) plus this bounded retry make parallel callers queue
    # rather than fail with "database is locked".
    for attempt in range(25):
        c = conn()
        try:
            c.isolation_level = None  # manual transaction control (BEGIN IMMEDIATE below)
            c.execute("BEGIN IMMEDIATE")
            last = c.execute("SELECT seq,hash FROM audit ORDER BY seq DESC LIMIT 1").fetchone()
            prev = last["hash"] if last else GENESIS
            seq = (last["seq"] + 1) if last else 1
            h = _hash(prev, payload)
            c.execute("INSERT INTO audit(seq,prev_hash,hash,payload,ts) VALUES(?,?,?,?,?)",
                      (seq, prev, h, jdump(payload), now()))
            c.execute("COMMIT")
            return {"seq": seq, "prev_hash": prev, "hash": h, "payload": payload}
        except sqlite3.OperationalError as e:
            try: c.execute("ROLLBACK")
            except Exception: pass
            if "locked" not in str(e).lower() or attempt == 24:
                raise
            time.sleep(0.02)
        finally:
            c.close()
    raise RuntimeError("audit_append: retry loop exited without a result")  # unreachable

def audit_list() -> list[dict]:
    with conn() as c:
        rows = c.execute("SELECT * FROM audit ORDER BY seq").fetchall()
    return [{"seq": r["seq"], "prev_hash": r["prev_hash"], "hash": r["hash"],
             "payload": jload(r["payload"], {}), "ts": r["ts"]} for r in rows]

def audit_verify(records: list[dict] | None = None) -> tuple[bool, int | None]:
    records = audit_list() if records is None else records
    prev = GENESIS
    for rec in records:
        if rec["prev_hash"] != prev or rec["hash"] != _hash(prev, rec["payload"]):
            return False, rec["seq"]
        prev = rec["hash"]
    return True, None

def input_hash(obj) -> str:
    return hashlib.sha256(json.dumps(obj, sort_keys=True, default=str).encode()).hexdigest()[:16]
