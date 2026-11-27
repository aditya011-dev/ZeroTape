"""Role keys, claims and consent (real ecosystem, 2026-11-27).

A part in ZeroTape is granted by a KEY and by nothing else:

- A key is born tied to a part (one part, or teacher + mentor
  together) and a department; it is stored only as a hash; it dies
  on first use; an unused key expires after a window the Dean sets
  (seven days to start). The plain key is shown exactly once — to
  the Dean who issues it, or inside the letter that carries it to
  its person — and never again, because it is never kept.
- THE MAIN DOOR IS A CLAIM (the owner's amendment, 2026-11-27):
  after signing in, a person names their part — a student picks
  their class, a member of staff picks their department — and
  ZeroTape checks the record. An exact name match against an
  unclaimed name on that class's roster or the department's staff
  list verifies the claim on the spot. Anything else — no match, a
  near match, two people with one name — becomes an approval job
  on the spine for the person who can confirm it: the class mentor
  for a student, the Dean for staff, the Developer for a first
  Dean. Nothing is ever granted silently. On verification, either
  way, the key is generated and MAILED to the sign-in Gmail through
  the tray; the person pastes it, the part goes live, and consent
  is asked once.
- Dean-issued keys remain the alternate path (and the only path
  for a class invitation: a student key scoped to one class).
- Consent is captured once, right after the part goes live: which
  channels ZeroTape may use to reach the person. It is stored on
  their record and fed into the mail tray's gates; it is never
  asked twice. Students are never offered calls — the server
  refuses them, not just the screen.
"""
from __future__ import annotations
import hashlib, re, secrets, uuid
from datetime import datetime, timedelta, timezone
from .. import db
from . import auth as auth_service
from . import mail as mail_service

KEY_ROLES = {"student", "teacher", "mentor", "assistant", "dean"}
ROLE_WORDS = {"student": "a student", "teacher": "a teacher",
              "mentor": "a mentor", "assistant": "the Dean's Assistant",
              "dean": "the Dean"}
DEFAULT_EXPIRY_DAYS = 7
_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # no look-alike characters


class AccessError(Exception):
    """A refusal in plain words, safe to show the person."""


# ---------------------------------------------------------------- helpers

def _hash_key(key_text: str) -> str:
    return hashlib.sha256((key_text or "").strip().upper().encode()).hexdigest()


def _new_key_text() -> str:
    groups = ["".join(secrets.choice(_ALPHABET) for _ in range(4))
              for _ in range(3)]
    return "ZT-" + "-".join(groups)


def role_words(roles: list[str]) -> str:
    words = [ROLE_WORDS.get(r, r) for r in roles]
    if len(words) <= 1:
        return words[0] if words else "a member of the department"
    return ", ".join(words[:-1]) + " and " + words[-1]


def _date_words(iso: str | None) -> str:
    if not iso:
        return "soon"
    try:
        d = datetime.fromisoformat(iso.replace("Z", "+00:00"))
    except Exception:
        return "soon"
    return d.strftime("%d %B %Y")


def _first_name(name: str | None) -> str:
    parts = (name or "").split()
    return parts[0] if parts else ""


_HONORIFICS = {"dr", "mr", "mrs", "ms", "miss", "prof", "professor"}


def normalise_name(name: str | None) -> str:
    """Names are compared carefully: lower case, punctuation gone,
    honorifics (Dr, Mr, …) set aside, spaces folded. Anything short
    of an exact match on this form is NOT a match."""
    words = re.sub(r"[^a-z0-9 ]", " ", (name or "").lower()).split()
    return " ".join(w for w in words if w not in _HONORIFICS)


def _expire_passed() -> None:
    now = db.now()
    with db.conn() as c:
        c.execute("UPDATE role_keys SET status='expired' WHERE "
                  "status='live' AND expires_at IS NOT NULL AND "
                  "expires_at < ?", (now,))


# ---------------------------------------------------------------- keys

def issue_key(*, roles: list[str], department_id: str | None,
              class_id: str | None = None, scope: dict | None = None,
              issued_by: str, issued_by_user_id: str | None = None,
              claimant_user_id: str | None = None,
              person_id: str | None = None, student_id: str | None = None,
              expires_days: int = DEFAULT_EXPIRY_DAYS) -> tuple[dict, str]:
    """Mint a key. Returns (the stored row, the plain key) — the
    plain key exists only in this return value and wherever the
    caller deliberately carries it (the Dean's screen once, or the
    delivery letter). Only its hash is kept."""
    roles = [r for r in dict.fromkeys(roles) if r in KEY_ROLES]
    if not roles:
        raise AccessError("A key needs a part to give.")
    key_text = _new_key_text()
    kid = f"key-{uuid.uuid4().hex[:8]}"
    now = datetime.now(timezone.utc)
    expires = (now + timedelta(days=max(1, int(expires_days)))).isoformat()
    with db.conn() as c:
        c.execute(
            "INSERT INTO role_keys(id, key_hash, roles, department_id, "
            "class_id, scope, issued_by, issued_by_user_id, "
            "claimant_user_id, person_id, student_id, status, "
            "created_at, expires_at, used_at, used_by_user_id) "
            "VALUES(?,?,?,?,?,?,?,?,?,?,?,'live',?,?,NULL,NULL)",
            (kid, _hash_key(key_text), db.jdump(roles), department_id,
             class_id, db.jdump(scope or {}), issued_by, issued_by_user_id,
             claimant_user_id, person_id, student_id, now.isoformat(),
             expires))
    db.audit_append({"kind": "role_key_issued", "key_id": kid,
                     "roles": roles, "department_id": department_id,
                     "class_id": class_id, "issued_by": issued_by})
    return get_key(kid), key_text


def get_key(key_id: str) -> dict | None:
    with db.conn() as c:
        r = c.execute("SELECT * FROM role_keys WHERE id=?", (key_id,)).fetchone()
    if not r:
        return None
    d = dict(r)
    d["roles"] = db.jload(d["roles"], [])
    d["scope"] = db.jload(d["scope"], {})
    return d


def key_view(row: dict) -> dict:
    """What a key list may show: everything except the key itself
    and its hash — those are never served."""
    return {"id": row["id"], "roles": row["roles"],
            "role_words": role_words(row["roles"]),
            "department_id": row["department_id"],
            "class_id": row["class_id"], "status": row["status"],
            "issued_by": row["issued_by"],
            "created_at": row["created_at"],
            "expires_at": row["expires_at"], "used_at": row["used_at"],
            "bound_to_signin": bool(row["claimant_user_id"]),
            "for_person": bool(row["person_id"] or row["student_id"])}


def list_keys(department_id: str | None = None) -> list[dict]:
    _expire_passed()
    with db.conn() as c:
        if department_id:
            rows = c.execute("SELECT * FROM role_keys WHERE department_id=? "
                             "OR (department_id IS NULL AND roles LIKE '%dean%') "
                             "ORDER BY created_at DESC", (department_id,)).fetchall()
        else:
            rows = c.execute("SELECT * FROM role_keys ORDER BY created_at DESC").fetchall()
    return [key_view({**dict(r), "roles": db.jload(r["roles"], []),
                      "scope": db.jload(r["scope"], {})}) for r in rows]


def _set_key_status(key_id: str, status: str, by: str) -> dict:
    _expire_passed()
    row = get_key(key_id)
    if not row:
        raise AccessError("That key is not on the list.")
    cur = row["status"]
    if status == "paused":
        if cur not in ("live", "used"):
            raise AccessError("That key cannot be paused now.")
        new = "paused"
    elif status == "live":  # resume: back to the state it paused from
        if cur != "paused":
            raise AccessError("That key is not paused.")
        new = "used" if row["used_at"] else "live"
    elif status == "retired":
        if cur == "retired":
            raise AccessError("That key is already retired.")
        new = "retired"
    else:
        new = status
    with db.conn() as c:
        c.execute("UPDATE role_keys SET status=? WHERE id=?", (new, key_id))
    db.audit_append({"kind": f"role_key_{new}", "key_id": key_id, "by": by})
    return key_view(get_key(key_id))


def pause_key(key_id: str, by: str) -> dict:
    """Pause a key (the ideas bank's pause, 2026-11-16): an unused
    key cannot be entered while paused; a used key's person is
    held at the door while paused — for a person away for a while,
    and the same key wakes on resume. No fresh invitation needed."""
    return _set_key_status(key_id, "paused", by)


def resume_key(key_id: str, by: str) -> dict:
    return _set_key_status(key_id, "live", by)


def retire_key(key_id: str, by: str) -> dict:
    return _set_key_status(key_id, "retired", by)


def access_hold(user_id: str) -> str | None:
    """The plain-words hold on a sign-in whose entered key has since
    been paused or retired — or None when the door is open."""
    with db.conn() as c:
        r = c.execute("SELECT status FROM role_keys WHERE "
                      "used_by_user_id=? ORDER BY used_at DESC LIMIT 1",
                      (user_id,)).fetchone()
    if not r:
        return None
    if r["status"] == "paused":
        return ("Your part is paused just now. It will open again "
                "when it is woken up — if you need it sooner, speak "
                "to your Dean.")
    if r["status"] == "retired":
        return ("Your key has been retired, so this sign-in no "
                "longer opens your part. Ask your Dean for a fresh "
                "key.")
    return None


def upgrade_person_parts(person_id: str, add_role: str, by: str) -> dict:
    """Grow a person's part (mentor → teacher + mentor): the same
    person, the same sign-in — the part grows, it never splits."""
    if add_role not in KEY_ROLES or add_role == "student":
        raise AccessError("That part cannot be added this way.")
    with db.conn() as c:
        p = c.execute("SELECT * FROM people WHERE id=?", (person_id,)).fetchone()
        if not p:
            raise AccessError("That person is not in the department.")
        person = dict(p)
        roles = auth_service.person_roles(person)
        if add_role not in roles:
            roles.append(add_role)
        c.execute("UPDATE people SET roles=? WHERE id=?",
                  (db.jdump(roles), person_id))
    db.audit_append({"kind": "person_parts_upgraded", "person_id": person_id,
                     "roles": roles, "by": by})
    return {"person_id": person_id, "roles": roles}


# ---------------------------------------------------------------- redemption

def _bind_student(c, key: dict, user: dict) -> str:
    if key["student_id"]:
        sid = key["student_id"]
        c.execute("UPDATE students SET user_id=?, email=? WHERE id=?",
                  (user["id"], user["email"], sid))
        return sid
    sid = f"stu-{uuid.uuid4().hex[:6]}"
    cohort = None
    if key["class_id"]:
        cl = c.execute("SELECT name FROM classes WHERE id=?",
                       (key["class_id"],)).fetchone()
        cohort = cl["name"] if cl else None
    c.execute("INSERT INTO students(id, alias, cohort, grade_drop_pct, "
              "modules, class_id, email, user_id) VALUES(?,?,?,?,?,?,?,?)",
              (sid, user["name"], cohort, 0, "[]", key["class_id"],
               user["email"], user["id"]))
    return sid


def _bind_person(c, key: dict, user: dict) -> str:
    if key["person_id"]:
        pid = key["person_id"]
        c.execute("UPDATE people SET user_id=?, email=? WHERE id=?",
                  (user["id"], user["email"], pid))
        return pid
    pid = f"person-{uuid.uuid4().hex[:6]}"
    roles = key["roles"]
    c.execute("INSERT INTO people(id, name, role, department_id, email, "
              "user_id, roles) VALUES(?,?,?,?,?,?,?)",
              (pid, user["name"], roles[0], key["department_id"],
               user["email"], user["id"], db.jdump(roles)))
    for module_id in (key["scope"].get("modules") or []):
        if "teacher" in roles:
            c.execute("INSERT OR IGNORE INTO subject_teachers VALUES(?,?)",
                      (module_id, pid))
    return pid


def _bind_dean(c, key: dict, user: dict) -> str:
    dept_id = key["department_id"]
    if not dept_id:
        dept_id = f"dept-{uuid.uuid4().hex[:6]}"
        name = (key["scope"].get("department_name") or "").strip() \
            or "New department"
        c.execute("INSERT INTO departments VALUES(?,?,?,?)",
                  (dept_id, name, "dean", db.now()))
        for k, v in (("max_extension_days", 7), ("ta_budget_cap", 1),
                     ("ta_max_weeks", 6)):
            c.execute("INSERT OR REPLACE INTO department_policy "
                      "VALUES(?,?,?)", (dept_id, k, db.jdump(v)))
    row = c.execute("SELECT * FROM people WHERE role='dean' AND "
                    "department_id=? ORDER BY id LIMIT 1",
                    (dept_id,)).fetchone()
    if row:
        pid = row["id"]
        c.execute("UPDATE people SET user_id=?, email=?, name=? WHERE id=?",
                  (user["id"], user["email"], user["name"], pid))
    else:
        pid = f"person-{uuid.uuid4().hex[:6]}"
        c.execute("INSERT INTO people(id, name, role, department_id, "
                  "email, user_id) VALUES(?,?,?,?,?,?)",
                  (pid, user["name"], "dean", dept_id, user["email"],
                   user["id"]))
    return pid


def redeem_key(user: dict, key_text: str) -> dict:
    """Enter a key: it dies, and the part goes live on this sign-in.
    Every refusal is plain words the person can act on."""
    _expire_passed()
    if auth_service.identity_for_user(user)["roles"]:
        raise AccessError("You already have a part in ZeroTape — a "
                          "second key is not the way to change it. "
                          "Your Dean grows your part.")
    with db.conn() as c:
        r = c.execute("SELECT * FROM role_keys WHERE key_hash=?",
                      (_hash_key(key_text),)).fetchone()
        if not r:
            raise AccessError("That key does not match any key we have "
                              "given out. Check it letter by letter "
                              "and try again.")
        key = {**dict(r), "roles": db.jload(r["roles"], []),
               "scope": db.jload(r["scope"], {})}
        if key["status"] == "used":
            raise AccessError("That key has already been used. A key "
                              "works once — ask for a fresh one.")
        if key["status"] == "paused":
            raise AccessError("That key is paused just now. It will "
                              "work again when it is woken up.")
        if key["status"] == "retired":
            raise AccessError("That key has been retired. Ask for a "
                              "fresh one.")
        if key["status"] == "expired":
            raise AccessError("That key has run out of time. Ask for "
                              "a fresh one.")
        if key["claimant_user_id"] and key["claimant_user_id"] != user["id"]:
            raise AccessError("That key was sent to a different "
                              "sign-in. Sign in with the account it "
                              "was sent to.")
        roles = key["roles"]
        if "dean" in roles:
            _bind_dean(c, key, user)
        elif "student" in roles:
            _bind_student(c, key, user)
        else:
            _bind_person(c, key, user)
        c.execute("UPDATE role_keys SET status='used', used_at=?, "
                  "used_by_user_id=? WHERE id=?",
                  (db.now(), user["id"], key["id"]))
    db.audit_append({"kind": "role_key_redeemed", "key_id": key["id"],
                     "roles": roles, "user_id": user["id"]})
    return auth_service.identity_for_user(user)


# ---------------------------------------------------------------- claims

def _scope_words(department_id: str | None, class_id: str | None) -> str:
    with db.conn() as c:
        if class_id:
            cl = c.execute("SELECT name FROM classes WHERE id=?",
                           (class_id,)).fetchone()
            if cl:
                return cl["name"]
        if department_id:
            d = c.execute("SELECT name FROM departments WHERE id=?",
                          (department_id,)).fetchone()
            if d:
                return d["name"]
    return "a new department"


def _write_signin_email(claim: dict, user: dict) -> None:
    """The address-book law at claim time: the Gmail a person
    signed in with IS their address, so it is written onto the
    record the claim matched — the key letter then has somewhere
    true to go. (The account binding itself still waits for the
    key to be entered.)"""
    with db.conn() as c:
        if claim["matched_kind"] == "student":
            c.execute("UPDATE students SET email=? WHERE id=?",
                      (user["email"], claim["matched_id"]))
        elif claim["matched_kind"] == "person":
            c.execute("UPDATE people SET email=? WHERE id=?",
                      (user["email"], claim["matched_id"]))


def _deliver_key(user: dict, key_row: dict, key_text: str,
                 mail_key: str) -> dict:
    scope = _scope_words(key_row["department_id"], key_row["class_id"])
    return mail_service.deliver_role_key(
        mail_key, key_id=key_row["id"], key_text=key_text,
        first_name=_first_name(user["name"]),
        role_words=role_words(key_row["roles"]), scope_words=scope,
        expires_words=f"at the end of {_date_words(key_row['expires_at'])}")


def _match_student(user: dict, class_id: str) -> tuple[str, list[str]]:
    target = normalise_name(user["name"])
    with db.conn() as c:
        rows = c.execute("SELECT * FROM students WHERE class_id=? AND "
                         "user_id IS NULL", (class_id,)).fetchall()
    hits = [r["id"] for r in rows if normalise_name(r["alias"]) == target]
    if len(hits) == 1:
        return "matched", hits
    return ("collision" if len(hits) > 1 else "none"), hits


def _match_staff(user: dict, department_id: str, claimed: str) -> tuple[str, list[str]]:
    target = normalise_name(user["name"])
    with db.conn() as c:
        rows = c.execute("SELECT * FROM people WHERE department_id=? AND "
                         "user_id IS NULL", (department_id,)).fetchall()
        teaches = {r["person_id"] for r in
                   c.execute("SELECT person_id FROM subject_teachers").fetchall()}
        mentors = {r["mentor_id"] for r in
                   c.execute("SELECT mentor_id FROM classes WHERE "
                             "department_id=?", (department_id,)).fetchall()}
    hits = []
    for r in rows:
        if normalise_name(r["name"]) != target:
            continue
        compatible = (r["role"] == claimed
                      or (claimed == "teacher" and r["id"] in teaches)
                      or (claimed == "mentor" and r["id"] in mentors))
        if compatible:
            hits.append(r["id"])
    if len(hits) == 1:
        return "matched", hits
    return ("collision" if len(hits) > 1 else "none"), hits


def _approver_for(claim_role: str, department_id: str | None,
                  class_id: str | None) -> tuple[str, str | None, str]:
    """Who can confirm this claim: (their part, their person id or
    None, their display name)."""
    with db.conn() as c:
        if claim_role == "student" and class_id:
            cl = c.execute("SELECT * FROM classes WHERE id=?",
                           (class_id,)).fetchone()
            if cl and cl["mentor_id"]:
                m = c.execute("SELECT * FROM people WHERE id=?",
                              (cl["mentor_id"],)).fetchone()
                if m:
                    return "mentor", m["id"], m["name"]
        if claim_role != "dean" and department_id:
            d = c.execute("SELECT * FROM people WHERE role='dean' AND "
                          "department_id=? AND user_id IS NOT NULL "
                          "ORDER BY id LIMIT 1", (department_id,)).fetchone()
            if d:
                return "dean", d["id"], d["name"]
            # The department's Dean has not arrived yet: a staff
            # claim there still goes to the Dean's chair — held for
            # the Dean by role, confirmed once she is in.
            d2 = c.execute("SELECT * FROM people WHERE role='dean' AND "
                           "department_id=? ORDER BY id LIMIT 1",
                           (department_id,)).fetchone()
            if d2:
                return "dean", d2["id"], d2["name"]
    return "developer", None, "The Developer"


def submit_claim(user: dict, claimed_role: str,
                 department_id: str | None, class_id: str | None) -> dict:
    if claimed_role not in KEY_ROLES:
        raise AccessError("That is not a part a person can claim.")
    if auth_service.identity_for_user(user)["roles"]:
        raise AccessError("You already have a part in ZeroTape. One "
                          "person holds one part here — your Dean "
                          "grows it when it changes.")
    with db.conn() as c:
        pending = c.execute("SELECT id FROM role_claims WHERE user_id=? "
                            "AND status='waiting'", (user["id"],)).fetchone()
    if pending:
        raise AccessError("You already have a claim waiting. It is "
                          "with the person who can confirm it — you "
                          "will hear here when they answer.")
    if claimed_role == "student" and not class_id:
        raise AccessError("A student claim needs your class — pick "
                          "the class you belong to.")
    if claimed_role != "student" and claimed_role != "dean" \
            and not department_id:
        raise AccessError("A staff claim needs your department — "
                          "pick the department you work in.")

    claim_id = f"claim-{uuid.uuid4().hex[:8]}"
    matched_kind = matched_id = None
    state = "none"
    if claimed_role == "student":
        state, hits = _match_student(user, class_id)
        if state == "matched":
            matched_kind, matched_id = "student", hits[0]
    elif claimed_role != "dean":
        state, hits = _match_staff(user, department_id, claimed_role)
        if state == "matched":
            matched_kind, matched_id = "person", hits[0]

    claim = {"id": claim_id, "user_id": user["id"], "email": user["email"],
             "name": user["name"], "claimed_role": claimed_role,
             "department_id": department_id, "class_id": class_id,
             "status": "waiting", "matched_kind": matched_kind,
             "matched_id": matched_id, "approver_role": None,
             "approver_id": None, "job_id": None, "key_id": None,
             "note": None, "created_at": db.now(), "decided_at": None}

    if state == "matched":
        key_row, key_text = issue_key(
            roles=[claimed_role], department_id=department_id,
            class_id=class_id, scope={"claim_id": claim_id},
            issued_by="claim", claimant_user_id=user["id"],
            person_id=matched_id if matched_kind == "person" else None,
            student_id=matched_id if matched_kind == "student" else None)
        mail_key = (mail_service.student_key(matched_id)
                    if matched_kind == "student"
                    else mail_service.person_key(matched_id))
        claim["status"] = "verified"
        claim["key_id"] = key_row["id"]
        claim["decided_at"] = db.now()
        _save_claim(claim)
        _write_signin_email(claim, user)
        delivery = _deliver_key(user, key_row, key_text, mail_key)
        db.audit_append({"kind": "role_claim_verified", "claim_id": claim_id,
                         "matched": matched_kind, "key_id": key_row["id"]})
        return {**claim_view(claim), "delivery": delivery}

    approver_role, approver_id, approver_name = _approver_for(
        claimed_role, department_id, class_id)
    claim["approver_role"] = approver_role
    claim["approver_id"] = approver_id
    job_id = f"job-{claim_id}"
    claim["job_id"] = job_id
    title = (f"{user['name']} asks to be confirmed as "
             f"{ROLE_WORDS[claimed_role]} — "
             f"{_scope_words(department_id, class_id)}")
    history = [{"event": "created", "by": user["name"],
                "words": "Claimed a part; the record could not "
                         "confirm it on its own, so it waits for a "
                         "person who can."}]
    with db.conn() as c:
        # The claimant owns the job (it is their ask, given once);
        # the person who can confirm it is the counterpart — the
        # spine's shape then shows it to them as "Needs you", like
        # every other ask that waits on a person's answer.
        c.execute(
            "INSERT INTO agent_jobs(id, kind, title, owner_key, "
            "owner_role, owner_id, owner_name, counterpart_key, "
            "counterpart_role, counterpart_id, counterpart_name, "
            "status, link_id, history, created_at, updated_at) "
            "VALUES(?,?,?,?,?,?,?,?,?,?,?,'WAITING',?,?,?,?)",
            (job_id, "role_claim", title,
             mail_service.user_key(user["id"]), claimed_role,
             user["id"], user["name"], f"role:{approver_role}",
             approver_role, approver_id, approver_name, claim_id,
             db.jdump(history), claim["created_at"], claim["created_at"]))
    _save_claim(claim)
    db.audit_append({"kind": "role_claim_waiting", "claim_id": claim_id,
                     "approver_role": approver_role, "job_id": job_id})
    return claim_view(claim)


def _save_claim(claim: dict) -> None:
    with db.conn() as c:
        c.execute(
            "INSERT OR REPLACE INTO role_claims(id, user_id, email, "
            "name, claimed_role, department_id, class_id, status, "
            "matched_kind, matched_id, approver_role, approver_id, "
            "job_id, key_id, note, created_at, decided_at) "
            "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (claim["id"], claim["user_id"], claim["email"], claim["name"],
             claim["claimed_role"], claim["department_id"],
             claim["class_id"], claim["status"], claim["matched_kind"],
             claim["matched_id"], claim["approver_role"],
             claim["approver_id"], claim["job_id"], claim["key_id"],
             claim["note"], claim["created_at"], claim["decided_at"]))


def get_claim(claim_id: str) -> dict | None:
    with db.conn() as c:
        r = c.execute("SELECT * FROM role_claims WHERE id=?",
                      (claim_id,)).fetchone()
    return dict(r) if r else None


def claim_view(claim: dict) -> dict:
    words = {"waiting": "Waiting — with the person who can confirm it.",
             "verified": "Confirmed from the record. Your key is on "
                         "its way to your email.",
             "approved": "Confirmed. Your key is on its way to your "
                         "email.",
             "declined": "Not confirmed this time."}
    return {"id": claim["id"], "claimed_role": claim["claimed_role"],
            "role_words": ROLE_WORDS[claim["claimed_role"]],
            "status": claim["status"],
            "status_words": words.get(claim["status"], claim["status"]),
            "note": claim["note"], "created_at": claim["created_at"],
            "scope_words": _scope_words(claim["department_id"],
                                         claim["class_id"])}


def claims_mine(user: dict) -> list[dict]:
    with db.conn() as c:
        rows = c.execute("SELECT * FROM role_claims WHERE user_id=? "
                         "ORDER BY created_at DESC", (user["id"],)).fetchall()
    return [claim_view(dict(r)) for r in rows]


def _can_confirm(identity: dict, claim: dict) -> bool:
    role = claim["approver_role"]
    if role == "developer":
        return identity["kind"] == "developer"
    if role == "dean":
        return (identity.get("person")
                and identity["person"]["role"] == "dean"
                and identity["person"]["department_id"] == claim["department_id"])
    if role == "mentor":
        return (identity.get("person")
                and identity["person"]["id"] == claim["approver_id"])
    return False


def waiting_claims_for(identity: dict) -> list[dict]:
    with db.conn() as c:
        rows = c.execute("SELECT * FROM role_claims WHERE status='waiting' "
                         "ORDER BY created_at").fetchall()
    return [claim_view(dict(r)) for r in rows
            if _can_confirm(identity, dict(r))]


def _finish_job(claim: dict, status: str, words: str) -> None:
    if not claim["job_id"]:
        return
    with db.conn() as c:
        r = c.execute("SELECT history FROM agent_jobs WHERE id=?",
                      (claim["job_id"],)).fetchone()
        history = db.jload(r["history"], []) if r else []
        history.append({"event": status.lower(), "words": words})
        c.execute("UPDATE agent_jobs SET status=?, history=?, "
                  "updated_at=? WHERE id=?",
                  (status, db.jdump(history), db.now(), claim["job_id"]))


def approve_claim(claim_id: str, identity: dict) -> dict:
    claim = get_claim(claim_id)
    if not claim or claim["status"] != "waiting":
        raise AccessError("That claim is not waiting any more.")
    if not _can_confirm(identity, claim):
        raise AccessError("This claim is not yours to confirm.")
    user = auth_service.user_by_id(claim["user_id"])
    key_row, key_text = issue_key(
        roles=[claim["claimed_role"]],
        department_id=claim["department_id"], class_id=claim["class_id"],
        scope={"claim_id": claim_id}, issued_by="claim approval",
        claimant_user_id=user["id"],
        person_id=claim["matched_id"] if claim["matched_kind"] == "person" else None,
        student_id=claim["matched_id"] if claim["matched_kind"] == "student" else None)
    if claim["matched_kind"] == "student":
        mail_key = mail_service.student_key(claim["matched_id"])
    elif claim["matched_kind"] == "person":
        mail_key = mail_service.person_key(claim["matched_id"])
    else:
        mail_key = mail_service.user_key(user["id"])
    claim["status"] = "approved"
    claim["key_id"] = key_row["id"]
    claim["decided_at"] = db.now()
    _save_claim(claim)
    _write_signin_email(claim, user)
    _finish_job(claim, "DONE", "Confirmed — the key has been sent.")
    delivery = _deliver_key(user, key_row, key_text, mail_key)
    db.audit_append({"kind": "role_claim_approved", "claim_id": claim_id,
                     "key_id": key_row["id"],
                     "by": identity["user"]["email"]})
    return {**claim_view(claim), "delivery": delivery}


def decline_claim(claim_id: str, identity: dict, note: str = "") -> dict:
    claim = get_claim(claim_id)
    if not claim or claim["status"] != "waiting":
        raise AccessError("That claim is not waiting any more.")
    if not _can_confirm(identity, claim):
        raise AccessError("This claim is not yours to decline.")
    claim["status"] = "declined"
    claim["note"] = (note or "").strip() or (
        "The person who looked at this could not confirm it. If you "
        "believe it is right, speak to them in person and claim again.")
    claim["decided_at"] = db.now()
    _save_claim(claim)
    _finish_job(claim, "CLOSED", "Not confirmed — the claim has ended.")
    db.audit_append({"kind": "role_claim_declined", "claim_id": claim_id,
                     "by": identity["user"]["email"]})
    return claim_view(claim)


# ---------------------------------------------------------------- consent

ALL_CHANNELS = ("mail", "text", "call")


def get_consent(user_id: str) -> dict | None:
    with db.conn() as c:
        r = c.execute("SELECT * FROM contact_prefs WHERE user_id=?",
                      (user_id,)).fetchone()
    if not r:
        return None
    d = dict(r)
    return {"channels": db.jload(d["channels"], []),
            "created_at": d["created_at"]}


def save_consent(user: dict, identity: dict, channels: list[str]) -> dict:
    """Consent is asked once. A second answer never overwrites the
    first — the stored answer is returned as it stands."""
    existing = get_consent(user["id"])
    if existing:
        return {**existing, "already_saved": True}
    picked = [ch for ch in dict.fromkeys(channels) if ch in ALL_CHANNELS]
    if identity["kind"] == "student" and "call" in picked:
        raise AccessError("Students are never called — calls are for "
                          "members of staff only. Take calls off the "
                          "list and save again.")
    person_key = auth_service.person_key_for(identity)
    with db.conn() as c:
        c.execute("INSERT INTO contact_prefs(user_id, person_key, "
                  "channels, note, created_at) VALUES(?,?,?,?,?)",
                  (user["id"], person_key, db.jdump(picked), None,
                   db.now()))
    db.audit_append({"kind": "consent_saved", "user_id": user["id"],
                     "channels": picked})
    return {"channels": picked, "already_saved": False}
