"""The pre-data fixing pass (2026-11-25) — the owner's catch: user
screens showed "veto 132435#jnfjvkjnvce all this stuff", the talking
felt fixed and generic, and done-vs-needs-you was unclear. Plus the
same-day corrections: a caught case reads as ZeroTape FIXING it
(never a cold verdict), every problem is paired with ZeroTape's
move, every surface speaks from the CURRENT user's own world,
routine-aware talking for every user, and the assignment loop —
propose, permission, spine job, callback.

The genuineness bar runs through all of it: mutation tests change
the record and require the words to change with it; strip the facts
and the claims must disappear.
"""
import os, re, tempfile
from datetime import date, timedelta

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_fixing_pass.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import db, seed
from app.core.plain import pick_variant
from app.services import briefing as briefing_service
from app.services import meets as meets_service
from app.services import routine as routine_service

DEAN = {"X-ZT-Role": "dean"}
DEV = {"X-ZT-Role": "developer"}
TEACHER = {"X-ZT-Role": "teacher"}
MENTOR = {"X-ZT-Role": "mentor"}
STUDENT1 = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-001"}
STUDENT3 = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-003"}


@pytest.fixture()
def client():
    db.reset_db()
    seed.seed_if_empty()
    return TestClient(app)


def _vetoed(client, rationale="Decide using the student's mental_health history",
            params=None, proposer="Mentor"):
    r = client.post("/contracts", json={
        "proposer": proposer, "action": "request_extension",
        "params": params or {"student": "s-003", "module": "CS201", "days": 5},
        "rationale": rationale}, headers=DEAN)
    assert r.status_code == 200, r.text
    return r.json()


def _committed(client):
    r = client.post("/contracts", json={
        "proposer": "Mentor", "action": "request_extension",
        "params": {"student": "s-003", "module": "CS201", "days": 3},
        "rationale": "Marks slipped after two missed weeks."}, headers=DEAN)
    assert r.status_code == 200, r.text
    return r.json()


def _centre(client, text, headers=DEAN):
    r = client.post("/centre", json={"text": text, "history": []}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["turns"]


def _confirm(client, turns, headers=DEAN):
    pend = next(t for t in turns if t["type"] == "confirm")["actions"][0]
    r = client.post("/centre/confirm", json={"pending": pend}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["turns"]


# ------------------------------------------------------- Scope A: guard

_BANNED_SUBSTRINGS = ["VETO", "safety checker", "Stopped by",
                      "Fairness check", "second referee", "banned feature",
                      "mental_health", "input_hash", "ZT_LLM", "HTTP ",
                      "fell back", "groq", "Gemini"]
_ENUM_RE = re.compile(r"\b(COMMITTED|REJECTED|ESCALATED|ON_HOLD|WAITING|"
                      r"COUNTERED|BOOKED|DECLINED|PROPOSED|VOTING|OBJECTED|"
                      r"SHADOW)\b")
_HEX_RE = re.compile(r"\b[0-9a-f]{12,}\b")
# The receipt's check code is the ONE long hex a person genuinely
# needs (labelled "Check code") — exempted by key, and only there.
_RECEIPT_EXEMPT_KEYS = {"audit_hash", "verify_url", "qr_payload", "receipt_text"}


def _scan(payload, path="$", in_receipt=False, problems=None):
    problems = problems if problems is not None else []
    if isinstance(payload, dict):
        for k, v in payload.items():
            if in_receipt and k in _RECEIPT_EXEMPT_KEYS:
                continue
            _scan(v, f"{path}.{k}", in_receipt, problems)
    elif isinstance(payload, list):
        for i, v in enumerate(payload):
            _scan(v, f"{path}[{i}]", in_receipt, problems)
    elif isinstance(payload, str):
        for bad in _BANNED_SUBSTRINGS:
            if bad in payload:
                problems.append(f"{path}: banned text {bad!r} in {payload[:90]!r}")
        if _HEX_RE.search(payload):
            problems.append(f"{path}: long hex in {payload[:90]!r}")
        # A bare id or ISO date as a DATA value is the record's own
        # field (like the other functional ids); the same string
        # inside a sentence a person reads is a leak.
        if " " in payload:
            if re.search(r"\bs-\d{3}\b", payload):
                problems.append(f"{path}: raw student id in a sentence: {payload[:90]!r}")
            if re.search(r"\b\d{4}-\d{2}-\d{2}\b", payload):
                problems.append(f"{path}: raw ISO date in a sentence: {payload[:90]!r}")
    return problems


def _scan_enums(payload, path="$", problems=None, key=None):
    """Raw enum statuses are data under a `status` key (the frontend
    maps them through one helper); anywhere else — inside a sentence
    a person reads — they are a leak."""
    problems = problems if problems is not None else []
    if isinstance(payload, dict):
        for k, v in payload.items():
            _scan_enums(v, f"{path}.{k}", problems, k)
    elif isinstance(payload, list):
        for i, v in enumerate(payload):
            _scan_enums(v, f"{path}[{i}]", problems, key)
    elif isinstance(payload, str) and key != "status":
        if _ENUM_RE.search(payload):
            problems.append(f"{path}: raw enum in {payload[:90]!r}")
    return problems


def test_guard_no_gibberish_in_user_payloads(client):
    v = _vetoed(client)
    _committed(client)
    # A meet, asked and answered, and an assignment on the spine.
    turns = _centre(client, "meet the CS205 teacher tomorrow morning")
    _confirm(client, turns)
    turns = _centre(client, "Assign the CS205 teacher to prepare a support "
                            "plan for CS205 by Friday")
    _confirm(client, turns)

    payloads = {
        "contracts(dean)": client.get("/contracts", headers=DEAN).json(),
        "contracts(student)": client.get("/contracts", headers=STUDENT3).json(),
        "contract(dean)": client.get(f"/contracts/{v['contract_id']}", headers=DEAN).json(),
        "briefing(dean)": client.get("/briefing", headers=DEAN).json(),
        "briefing(teacher)": client.get("/briefing", headers=TEACHER).json(),
        "briefing(student)": client.get("/briefing", headers=STUDENT3).json(),
        "meets(teacher)": client.get("/meets", headers=TEACHER).json(),
        "jobs(dean)": client.get("/jobs", headers=DEAN).json(),
        "jobs(teacher)": client.get("/jobs", headers=TEACHER).json(),
        "telemetry(dean)": client.get("/telemetry/recent?limit=40", headers=DEAN).json(),
        "transparency(student)": client.get("/students/s-003/transparency", headers=STUDENT3).json(),
        "ask(vetoed)": client.post("/ask", json={
            "question": "Which contracts did the Auditor veto and why?"},
            headers=DEAN).json(),
        "tasks": client.get("/tasks", headers=DEAN).json(),
    }
    problems = []
    for name, p in payloads.items():
        problems += [f"[{name}] {x}" for x in _scan(p)]
        problems += [f"[{name}] {x}" for x in _scan_enums(p)]
    receipt = client.get(f"/contracts/{v['contract_id']}/receipt",
                         headers=DEAN).json()
    problems += [f"[receipt] {x}" for x in _scan(receipt, in_receipt=True)]
    problems += [f"[receipt] {x}" for x in _scan_enums(receipt)]
    assert problems == [], "\n".join(problems)


def test_developer_view_keeps_the_raw_record(client):
    v = _vetoed(client)
    raw = client.get(f"/contracts/{v['contract_id']}", headers=DEV).json()
    assert "ai" in raw  # the developer readout is untouched
    reason = next(o["reason"] for o in raw["objections"] if o.get("hard_veto"))
    assert "mental_health" in reason  # exact stored words, for the record


def test_receipt_text_is_plain(client):
    v = _vetoed(client)
    r = client.get(f"/contracts/{v['contract_id']}/receipt", headers=DEAN).json()
    text = r["receipt_text"]
    assert "Check code:" in text
    assert "Contract:" not in text and v["contract_id"] not in text
    assert "Being fixed" in text  # the caught case, in the shared language
    assert "mental_health" not in text and "REJECTED" not in text
    assert "s-003" not in text and "Student C" in text  # alias, never the id
    assert r["verify_with"].startswith("Open the check link")


# ------------------------------------------- Scope A/C: the fixing shape

def test_caught_case_reads_as_fixing_with_a_real_rework(client):
    v = _vetoed(client)
    plain = v["plain"]
    assert plain["chip"] == "Being fixed"
    assert plain["fixing"]["headline"] in (
        "We're fixing this", "ZeroTape is reworking this",
        "I'm putting this right")
    assert "mental health" in plain["fixing"]["happened"]
    # The rework is a REAL prepared object: cleaned params, clean
    # rationale, and sending it produces a new, unblocked contract.
    rework = plain["rework"]
    assert rework and rework["params"] == {"student": "s-003", "module": "CS201", "days": 5}
    assert "mental_health" not in rework["rationale"]
    out = client.post(f"/contracts/{v['contract_id']}/rework",
                      headers=TEACHER).json()
    assert out["status"] == "COMMITTED"
    assert out["contract_id"] != v["contract_id"]


def test_unfixable_case_names_whose_move_it_is(client):
    # The banned material sits in a KEPT key (the topic itself), so no
    # honest mechanical fix exists — the words must say whose move it
    # is instead of claiming a fix.
    v = _vetoed(client, rationale="A plain ask.",
                params={"student": "s-003", "module": "CS201", "days": 5,
                        "topic": "rank students by zip code"})
    assert v["plain"]["rework"] is None
    assert "needs a fresh proposal from the mentor" in v["plain"]["line2"]
    r = client.post(f"/contracts/{v['contract_id']}/rework", headers=TEACHER)
    assert r.status_code == 409


def test_decisions_row_lines(client):
    ok = _committed(client)
    assert ok["plain"]["line1"] == "Approved — 3 extra days for Student C in CS201"
    assert ok["plain"]["title"] == "Asked for 3 more days for Student C in CS201"
    assert ok["plain"]["line2"].startswith("Nothing more needed")
    v = _vetoed(client)
    assert v["plain"]["line1"].startswith("Being fixed — ")
    assert "prepared a fresh version" in v["plain"]["line2"]


def test_picture_counts_are_real(client):
    turns = _centre(client, "Assign the CS205 teacher to prepare a support "
                            "plan for CS205 by Friday")
    _confirm(client, turns)
    dean_pic = client.get("/briefing", headers=DEAN).json()["picture"]
    teacher_pic = client.get("/briefing", headers=TEACHER).json()["picture"]
    assert dean_pic["waiting"] >= 1      # the Dean's agent owns the job
    assert teacher_pic["needs_you"] >= 1  # the work waits on the teacher


# ------------------------------------------------- Scope B: varied talking

def test_briefing_counts_caught_cases_as_being_fixed(client):
    _vetoed(client)
    b = client.get("/briefing", headers=DEAN).json()
    settled = [l for l in b["lines"] if "decision" in l and "settled" in l]
    assert settled and "being fixed" in settled[0]
    assert "turned down" not in settled[0]


def test_pick_variant_is_deterministic_and_varies():
    variants = ["alpha wording", "beta wording", "gamma wording"]
    a = pick_variant("role:dean", "kind", "entity-1", "2026-11-25", variants)
    b = pick_variant("role:dean", "kind", "entity-1", "2026-11-25", variants)
    assert a == b  # same inputs, same words — tests stay exact
    seen = {pick_variant("role:dean", "kind", f"entity-{i}", "2026-11-25",
                         variants) for i in range(12)}
    assert len(seen) >= 2  # different cases do not all get one sentence


def test_fixing_headlines_vary_across_cases(client):
    heads = set()
    for i in range(6):
        v = _vetoed(client, params={"student": "s-003", "module": "CS201",
                                    "days": 3 + i})
        heads.add(v["plain"]["fixing"]["headline"])
    assert len(heads) >= 2


def test_briefing_lines_carry_facts(client):
    _committed(client)
    b = client.get("/briefing", headers=DEAN).json()
    joined = " ".join(b["lines"])
    assert re.search(r"\d", joined)  # numbers, not a bare "on track"


# ------------------------------------- Correction 4: the current user

def _set_fail(module, rate, threshold=0.20):
    with db.conn() as c:
        c.execute("UPDATE modules SET fail_rate=?, threshold=? WHERE id=?",
                  (rate, threshold, module))


def test_own_world_two_teachers_see_different_worlds(client):
    _set_fail("CS102", 0.05)
    _set_fail("CS201", 0.05)
    _set_fail("CS205", 0.42)   # only CS205 is past its line
    _set_fail("MA101", 0.05)
    t205 = meets_service.identity_for("teacher", None, "CS205")
    t102 = meets_service.identity_for("teacher", None, "CS102")
    assert routine_service.world_modules(t205) == ["CS205"]
    assert routine_service.world_modules(t102) == ["CS102"]
    chk = briefing_service.check_answer("", "teacher", None, {})
    # The console's teacher seat is CS102's teacher: CS205's problem
    # is not in their world, so their check must not lead with it —
    # while the CS205 seat's profile names CS205 as its whole world.
    assert "CS205 is past its failing line" not in chk["summary"]
    prof = routine_service.profile_for(t205)
    assert prof["own_modules"] == ["CS205"]


def test_student_world_is_strictly_their_own(client):
    ident = meets_service.identity_for_student("s-001")
    prof = routine_service.profile_for(ident)
    own = set(prof["own_modules"] or [])
    with db.conn() as c:
        mine = {r["module"] for r in c.execute(
            "SELECT DISTINCT module FROM deadlines WHERE student_id='s-001'")}
    assert own == mine  # exactly their subjects, nobody else's
    b = client.get("/briefing", headers=STUDENT1).json()
    assert set(b["own_modules"]) == mine


# ------------------------------------------------------ routine scope

def _stage_moves(key, hour_utc, days=6, kind="meet"):
    """Recorded moves on the spine at a fixed UTC hour — the raw
    material a routine pattern is computed from."""
    import json as _json
    with db.conn() as c:
        for i in range(days):
            ts = f"2026-11-{10 + i:02d}T{hour_utc:02d}:15:00+00:00"
            hist = [{"ts": ts, "action": "accepted", "actor_key": key,
                     "actor_role": "teacher", "actor_name": "Teacher",
                     "words": ""}]
            c.execute(
                "INSERT INTO agent_jobs(id, kind, title, owner_key, owner_role,"
                " owner_id, owner_name, counterpart_key, counterpart_role,"
                " counterpart_id, counterpart_name, status, link_id, history,"
                " created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (f"job-stage-{key}-{i}", kind, "staged", key, "teacher", None,
                 "Teacher", "role:dean", "dean", None, "The Dean", "BOOKED",
                 None, _json.dumps(hist), ts, ts))


def test_routine_pattern_found_from_real_timestamps(client):
    ident = meets_service.identity_for("teacher")
    _stage_moves(ident["key"], hour_utc=4)  # 09:30 local — morning
    prof = routine_service.profile_for(ident)
    assert prof["samples"] >= 6
    assert prof["pattern"] is not None
    assert prof["pattern"]["part_of_day"] == "morning"


def test_routine_mutation_different_hours_different_pattern(client):
    ident = meets_service.identity_for("teacher")
    _stage_moves(ident["key"], hour_utc=13)  # 18:30 local — evening
    prof = routine_service.profile_for(ident)
    assert prof["pattern"] is not None
    assert prof["pattern"]["part_of_day"] == "evening"


def test_routine_thin_record_claims_no_pattern(client):
    ident = meets_service.identity_for_student("s-008")
    prof = routine_service.profile_for(ident)
    assert prof["pattern"] is None
    assert "Not enough record yet" in prof["pattern_words"]


def test_routine_visible_in_developer_view(client):
    out = client.get("/routine?all=1", headers=DEV).json()
    assert len(out["profiles"]) >= 5
    assert all("pattern_words" in p for p in out["profiles"])
    mine = client.get("/routine", headers=TEACHER).json()
    assert len(mine["profiles"]) == 1
    assert mine["profiles"][0]["role"] == "teacher"


def _stage_answered_meets(target_key, hours=3, n=3):
    with db.conn() as c:
        for i in range(n):
            created = f"2026-11-1{i}T02:00:00+00:00"
            answered = f"2026-11-1{i}T{2 + hours:02d}:00:00+00:00"
            c.execute(
                "INSERT INTO meet_requests(id, requester_key, requester_role,"
                " requester_name, target_key, target_role, target_name, topic,"
                " status, history, created_at, updated_at, answered_at)"
                " VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (f"meet-stage-{i}", "role:dean", "dean", "The Dean",
                 target_key, "teacher", "Teacher of CS102", "staged",
                 "BOOKED", "[]", created, answered, answered))


def _stage_waiting_meet(target_key, age_days=4):
    created = (date.today() - timedelta(days=age_days)).isoformat() + \
        "T02:00:00+00:00"
    with db.conn() as c:
        c.execute(
            "INSERT INTO meet_requests(id, requester_key, requester_role,"
            " requester_name, target_key, target_role, target_name, topic,"
            " status, history, created_at, updated_at)"
            " VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
            ("meet-waiting-1", "role:dean", "dean", "The Dean", target_key,
             "teacher", "Teacher of CS102", "a staged ask", "WAITING", "[]",
             created, created))


def test_checkin_waited_too_long_fires_once(client):
    ident = meets_service.identity_for("teacher")
    _stage_answered_meets(ident["key"], hours=3)     # usual answer ~3h
    _stage_waiting_meet(ident["key"], age_days=4)    # this one waited 4 days
    first = routine_service.checkins_for(ident, "teacher", None, set())
    waited = [c for c in first if c["kind"] == "waited_too_long"]
    assert len(waited) == 1
    assert "longer than you usually take" in waited[0]["say"]
    seen = {waited[0]["key"]}
    again = routine_service.checkins_for(ident, "teacher", None, seen)
    assert not [c for c in again if c["kind"] == "waited_too_long"]


def test_checkin_heavy_day_tomorrow(client):
    tomorrow = date.today() + timedelta(days=1)
    with db.conn() as c:
        for i in range(3):
            c.execute("INSERT INTO deadlines VALUES(?,?,?,?,?,?,?)",
                      (f"d-heavy-{i}", "s-001", "York-2027", "CS102",
                       f"Heavy piece {i}", tomorrow.isoformat(), 10))
    ident = meets_service.identity_for("teacher")  # CS102's teacher
    got = routine_service.checkins_for(ident, "teacher", None, set())
    heavy = [c for c in got if c["kind"] == "heavy_day"]
    assert len(heavy) == 1 and "3 deadlines land" in heavy[0]["say"]


def test_checkin_assignment_proposal_is_real_and_confirmable(client):
    _set_fail("CS205", 0.42)
    _set_fail("CS102", 0.05)
    _set_fail("CS201", 0.05)
    _set_fail("MA101", 0.05)
    ident = meets_service.identity_for("dean")
    got = routine_service.checkins_for(ident, "dean", None, set())
    props = [c for c in got if c["kind"] == "assignment_proposal"]
    assert len(props) == 1 and props[0]["send"]
    # Nothing exists yet — the proposal is only words until the yes.
    before = client.get("/tasks", headers=DEAN).json()
    assert not [t for t in before if t["type"] == "assignment"]
    turns = _centre(client, props[0]["send"])
    _confirm(client, turns)
    after = client.get("/tasks", headers=DEAN).json()
    assert [t for t in after if t["type"] == "assignment"]


# ------------------------------------------------- assignment scope

def test_assignment_end_to_end_with_callback(client):
    turns = _centre(client, "Assign the CS205 teacher to prepare a support "
                            "plan for CS205 by Friday")
    _confirm(client, turns)
    jobs = client.get("/jobs", headers=TEACHER).json()["jobs"]
    mine = [j for j in jobs if j["kind"] == "task"]
    assert len(mine) == 1 and mine[0]["plain_status"] == "Needs you"
    job_id = mine[0]["id"]
    # The assignee finishes it — the assigner's callback is written.
    r = client.post(f"/jobs/{job_id}/done", headers=TEACHER)
    assert r.status_code == 200, r.text
    dean_jobs = client.get("/jobs", headers=DEAN).json()["jobs"]
    done = [j for j in dean_jobs if j["id"] == job_id]
    assert done and done[0]["plain_status"] == "Done"
    task = client.get("/tasks", headers=DEAN).json()
    t = next(t for t in task if t["type"] == "assignment")
    assert t["status"] == "Resolved" and t["plain_status"] == "Done"
    b = client.get("/briefing", headers=DEAN).json()
    assert any(e["kind"] == "task_done" for e in b["events"])


def test_assignment_problem_flag_reaches_assigner(client):
    turns = _centre(client, "Assign the CS205 teacher to prepare a support "
                            "plan for CS205 by Friday")
    _confirm(client, turns)
    job = [j for j in client.get("/jobs", headers=TEACHER).json()["jobs"]
           if j["kind"] == "task"][0]
    r = client.post(f"/jobs/{job['id']}/problem",
                    json={"note": "The marks file is locked until Monday."},
                    headers=TEACHER)
    assert r.status_code == 200, r.text
    dean_view = [j for j in client.get("/jobs", headers=DEAN).json()["jobs"]
                 if j["id"] == job["id"]][0]
    assert dean_view["plain_status"] == "Needs you"
    assert "marks file is locked" in dean_view["next_line"]
    b = client.get("/briefing", headers=DEAN).json()
    assert any("blocked" in line for line in b["lines"])


def test_assignment_no_yes_nothing_created(client):
    _centre(client, "Assign the CS205 teacher to prepare a support plan "
                    "for CS205 by Friday")  # never confirmed
    assert not [t for t in client.get("/tasks", headers=DEAN).json()
                if t["type"] == "assignment"]
    assert not [j for j in client.get("/jobs", headers=DEAN).json()["jobs"]
                if j["kind"] == "task"]


def test_assignment_student_refused_plainly(client):
    turns = _centre(client, "Assign the teacher to prepare a support plan "
                            "for CS205 by Friday", headers=STUDENT1)
    text = " ".join(t.get("say", "") for t in turns)
    assert "assignments are set by staff" in text
    assert not [t for t in client.get("/tasks", headers=DEAN).json()
                if t["type"] == "assignment"]


def test_assignment_teacher_outside_own_course_refused(client):
    # The teacher seat is CS102's teacher; CS205 is not theirs.
    turns = _centre(client, "Assign the mentor to review the CS205 marks "
                            "by Friday", headers=TEACHER)
    text = " ".join(t.get("say", "") for t in turns)
    assert "CS205" in text and "own courses" in text
    assert not [t for t in client.get("/tasks", headers=DEAN).json()
                if t["type"] == "assignment"]


def test_assignment_confirm_shows_clash_picture(client):
    friday = date.today() + timedelta(days=(4 - date.today().weekday()) % 7 or 7)
    with db.conn() as c:
        for i in range(2):
            c.execute("INSERT INTO deadlines VALUES(?,?,?,?,?,?,?)",
                      (f"d-clash-{i}", "s-002", "York-2027", "CS205",
                       f"Clashing piece {i}", friday.isoformat(), 10))
    turns = _centre(client, "Assign the CS205 teacher to prepare a support "
                            "plan for CS205 by Friday")
    say = next(t for t in turns if t["type"] == "confirm")["actions"][0]["say"]
    assert "Heads up" in say and "deadlines land for their classes" in say


# ------------------------------------------------- genuineness: mutation

def test_mutation_briefing_follows_the_record(client):
    _set_fail("CS102", 0.05)
    _set_fail("CS201", 0.05)
    _set_fail("CS205", 0.05)
    _set_fail("MA101", 0.05)
    ident = meets_service.identity_for("dean")
    rec1 = briefing_service.recommendation_for(ident, "dean", None)
    _set_fail("CS205", 0.42)  # the record changes…
    rec2 = briefing_service.recommendation_for(ident, "dean", None)
    assert rec2 and "CS205" in rec2 and rec1 != rec2  # …so do the words
    _set_fail("CS205", 0.05)
    rec3 = briefing_service.recommendation_for(ident, "dean", None)
    assert not (rec3 and "CS205" in rec3)  # strip the fact, claim goes


def test_mutation_student_checkins_empty_on_thin_record(client):
    ident = meets_service.identity_for_student("s-008")
    got = routine_service.checkins_for(ident, "student", "s-008", set())
    assert got == []  # no facts, no check-ins — silence over invention
