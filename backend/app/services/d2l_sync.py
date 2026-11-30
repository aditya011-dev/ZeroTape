"""D2L sync — what one person's connection brings across
(2026-11-27, read-first).

A sync is always ONE person's: it runs on their own D2L token, so
it can only ever see what D2L already lets that person see. What
comes across, per course the person is enrolled in:

- the course itself, linked to a ZeroTape course (created through
  the same rules as the course catalogue when the D2L course code
  can be the ZeroTape course code; otherwise listed honestly in
  the report as not linked, never silently dropped);
- assignment (dropbox) folders' due dates, as deadlines — written
  only into rows the sync itself owns (their ids carry the link),
  so re-syncing updates D2L's rows and never touches a deadline a
  person or the seed set by hand. Idempotent: the same sync twice
  changes nothing the second time;
- submissions, downloaded to this copy's own file area, one
  record per file; the readable kinds (.py/.txt/.md/.ipynb) are
  compared by the existing evidence engine, per folder, and its
  report is attached to the folder's records — evidence for a
  human, never a verdict, and nothing is ever sent back to D2L;
- grade values, into the D2L marks record (d2l_marks) — kept apart
  from the per-question record, because a grade on a grade item is
  not per-question answers. The watchers' failing count reads this
  record for students who have no per-question record.

Every sync writes one proof-chain entry (kind "d2l_sync") with its
counts, and returns a report in plain words: what arrived, and
what was skipped and why.
"""
from __future__ import annotations
import csv, io, os, re
from datetime import date
from pathlib import Path
from fastapi import HTTPException
from .. import db
from . import auth as auth_service
from . import d2l as d2l_service
from . import departments as departments_service
from . import evidence as ev_service

_READABLE_KIND = {".py": "code", ".txt": "text", ".md": "text",
                  ".ipynb": "notebook"}
_CODE_OK = re.compile(r"^[A-Z0-9][A-Z0-9\-]{1,19}$")


# ------------------------------------------------------------- who is asking

def current_person(request, role_header: str | None,
                   student_header: str | None) -> dict:
    """Who a /d2l request speaks for. With sign-in on, the session
    decides (the middleware has already kept everyone else out, and
    /d2l is exempt from the part gate so a person can connect D2L
    before anything else — the identity still comes from the
    session, never from a header). With sign-in off (the local
    demo), the current seat decides, in the same keys the mail
    layer uses."""
    if auth_service.auth_enabled():
        user = auth_service.user_from_request(request)
        if not user:
            raise HTTPException(401, "Please sign in first.")
        identity = auth_service.identity_for_user(user)
        key = auth_service.person_key_for(identity)
        if key:
            kind = "student" if identity["kind"] == "student" else "staff"
            return {"person_key": key, "kind": kind,
                    "student_id": (identity["student"]["id"]
                                   if kind == "student" else None),
                    "role": identity["roles"][0] if identity["roles"] else None,
                    "name": user["name"]}
        return {"person_key": f"user:{user['id']}", "kind": "staff",
                "student_id": None,
                "role": identity["roles"][0] if identity["roles"] else None,
                "name": user["name"]}
    role = (role_header or "developer").strip().lower()
    if role == "student" and student_header:
        return {"person_key": f"student:{student_header}", "kind": "student",
                "student_id": student_header, "role": role, "name": None}
    return {"person_key": f"role:{role}",
            "kind": "developer" if role == "developer" else "staff",
            "student_id": None, "role": role, "name": None}


# ------------------------------------------------------------- small helpers

def files_dir() -> Path:
    env = os.environ.get("ZT_D2L_FILES_DIR", "").strip()
    if env:
        return Path(env)
    dbp = db.db_path()
    base = Path(dbp).parent if dbp != ":memory:" else \
        Path(__file__).resolve().parent.parent.parent
    return base / "d2l_files"


def _safe_name(name: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", (name or "file")).strip("._")
    return cleaned or "file"


def _ext(name: str) -> str:
    return "." + name.rsplit(".", 1)[-1].lower() if "." in (name or "") else ""


def _due_date(raw) -> str | None:
    """A D2L due date is a UTC date-time; ZeroTape deadlines are
    calendar dates. V1 reads the date as its UTC calendar date —
    stated plainly in docs/D2L.md."""
    if not raw:
        return None
    try:
        return date.fromisoformat(str(raw)[:10]).isoformat()
    except Exception:
        return None


def _student_map(org_unit_id: str, client) -> dict[str, str]:
    """D2L user id -> ZeroTape student id, for one course, matched
    by the class list: email address first (students carry their
    real address since the Gmail pack), then the exact name."""
    out: dict[str, str] = {}
    try:
        people = client.classlist(org_unit_id)
    except d2l_service.D2LError:
        return out
    with db.conn() as c:
        students = c.execute("SELECT id, alias, email FROM students").fetchall()
    by_email = {(s["email"] or "").strip().lower(): s["id"]
                for s in students if s["email"]}
    by_name = {(s["alias"] or "").strip().lower(): s["id"] for s in students}
    for p in people:
        uid = str(p.get("Identifier") or p.get("UserId") or "")
        if not uid:
            continue
        email = (p.get("Email") or p.get("ExternalEmail") or "").strip().lower()
        name = f"{p.get('FirstName') or ''} {p.get('LastName') or ''}".strip().lower()
        if email and email in by_email:
            out[uid] = by_email[email]
        elif name and name in by_name:
            out[uid] = by_name[name]
    return out


def _students_of_module(module_id: str) -> list[dict]:
    with db.conn() as c:
        rows = c.execute("SELECT * FROM students").fetchall()
    return [dict(r) for r in rows
            if module_id in (db.jload(r["modules"], []) or [])]


# ------------------------------------------------------------- courses

def _link_course(org_unit_id: str, code: str | None, name: str | None,
                 report: dict) -> str | None:
    """Link one D2L course to a ZeroTape course, creating the
    ZeroTape course through the catalogue's own rules when the
    D2L course code can serve as the course code (the code IS the
    id; codes are upper-case; a course that already exists is
    linked, never duplicated)."""
    org = str(org_unit_id)
    with db.conn() as c:
        link = c.execute("SELECT * FROM d2l_links WHERE org_unit_id=?",
                         (org,)).fetchone()
    if link and link["module_id"]:
        return link["module_id"]
    clean = (code or "").strip().upper()
    module_id = None
    created = False
    if clean and _CODE_OK.match(clean) and (name or "").strip():
        with db.conn() as c:
            if c.execute("SELECT id FROM modules WHERE id=?",
                         (clean,)).fetchone():
                module_id = clean
            else:
                c.execute(
                    "INSERT INTO modules(id,name,fail_rate,threshold,students,"
                    "cohort,credits,semester,teacher,mentor,description,"
                    "department_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                    (clean, name.strip(), 0.0, 0.20, 0, None, None, None,
                     None, None, "Brought across from D2L.",
                     departments_service.DEPARTMENT_ONE_ID))
                module_id = clean
                created = True
    if created:
        # Outside the connection above on purpose: the audit
        # writer opens its own connection, and SQLite would lock.
        report["courses_created"] += 1
        db.audit_append({"kind": "module_created", "module_id": clean,
                         "name": name.strip(), "by_role": "d2l"})
    now = db.now()
    with db.conn() as c:
        c.execute(
            "INSERT INTO d2l_links(org_unit_id, org_unit_code, org_unit_name, "
            "module_id, created_at, updated_at) VALUES(?,?,?,?,?,?) "
            "ON CONFLICT(org_unit_id) DO UPDATE SET org_unit_code=excluded.org_unit_code, "
            "org_unit_name=excluded.org_unit_name, module_id=excluded.module_id, "
            "updated_at=excluded.updated_at",
            (org, code, name, module_id,
             link["created_at"] if link else now, now))
    if module_id:
        report["courses_linked"] += 1
    else:
        report["skipped"].append(
            f"The D2L course '{name or org}' is not linked: its course "
            "code could not be used as a ZeroTape course code, so its "
            "deadlines, submissions and marks were not brought across.")
    return module_id


# ------------------------------------------------------------- deadlines

def _sync_deadlines(org: str, module_id: str, folders: list,
                    person: dict, report: dict) -> None:
    if person["kind"] == "student":
        with db.conn() as c:
            me = c.execute("SELECT * FROM students WHERE id=?",
                           (person["student_id"],)).fetchone()
        targets = [dict(me)] if me else []
    else:
        targets = _students_of_module(module_id)
    for folder in folders:
        due = _due_date(folder.get("DueDate"))
        if not due:
            continue
        title = (folder.get("Name") or "Assignment").strip()
        for s in targets:
            did = f"d2l-{org}-{folder.get('Id')}-{s['id']}"
            with db.conn() as c:
                row = c.execute("SELECT * FROM deadlines WHERE id=?",
                                (did,)).fetchone()
                if row:
                    if row["due_date"] != due or row["title"] != title:
                        c.execute("UPDATE deadlines SET due_date=?, title=? "
                                  "WHERE id=?", (due, title, did))
                        report["deadlines_updated"] += 1
                else:
                    c.execute("INSERT INTO deadlines VALUES(?,?,?,?,?,?,?)",
                              (did, s["id"], s["cohort"], module_id, title,
                               due, 0.0))
                    c.execute("INSERT OR IGNORE INTO d2l_deadline_links "
                              "VALUES(?,?,?,?)",
                              (did, org, str(folder.get("Id")), module_id))
                    report["deadlines_written"] += 1


# ------------------------------------------------------------- submissions

def _sync_submissions(org: str, module_id: str, folders: list,
                      client, person: dict, smap: dict,
                      report: dict) -> None:
    for folder in folders:
        fid = str(folder.get("Id"))
        if person["kind"] == "student":
            subs = client.my_submissions(org, folder.get("Id"))
        else:
            subs = client.submissions(org, folder.get("Id"))
        readable_subs: list[dict] = []
        readable_records: list[str] = []
        for sub in subs:
            sub_id = str(sub.get("Id"))
            d2l_user = str(sub.get("EntityId") or sub.get("UserId") or "")
            if person["kind"] == "student":
                student_id = person["student_id"]
                alias = None
                if student_id:
                    with db.conn() as c:
                        r = c.execute("SELECT alias FROM students WHERE id=?",
                                      (student_id,)).fetchone()
                    alias = r["alias"] if r else None
            else:
                student_id = smap.get(d2l_user)
                alias = None
                if student_id:
                    with db.conn() as c:
                        r = c.execute("SELECT alias FROM students WHERE id=?",
                                      (student_id,)).fetchone()
                    alias = r["alias"] if r else None
            submitter = alias or sub.get("SubmitterName") or d2l_user
            for f in sub.get("Files") or []:
                file_id = f.get("FileId") or f.get("Id")
                file_name = f.get("FileName") or f.get("Name") or "file"
                kind = _READABLE_KIND.get(_ext(file_name))
                rec_id = f"d2ls-{org}-{fid}-{sub_id}-{_safe_name(file_name)}"
                with db.conn() as c:
                    seen = c.execute(
                        "SELECT id FROM d2l_submissions WHERE id=?",
                        (rec_id,)).fetchone()
                if seen:
                    report["submissions_already"] += 1
                    if kind:
                        readable_records.append(rec_id)
                        path = files_dir() / org / fid / sub_id / \
                            _safe_name(file_name)
                        if path.is_file():
                            readable_subs.append({
                                "student_alias": submitter, "kind": kind,
                                "content": path.read_text(
                                    encoding="utf-8", errors="replace"),
                                "is_starter": False})
                    continue
                raw = client.download_submission_file(
                    org, folder.get("Id"), sub.get("Id"), file_id)
                dest = files_dir() / org / fid / sub_id / _safe_name(file_name)
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(raw)
                with db.conn() as c:
                    c.execute(
                        "INSERT OR IGNORE INTO d2l_submissions VALUES"
                        "(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                        (rec_id, org, fid, module_id, sub_id, d2l_user,
                         student_id, submitter, file_name, str(dest),
                         sub.get("SubmissionDate"), 1 if kind else 0, kind,
                         None, person["person_key"], db.now()))
                report["submissions_saved"] += 1
                if kind:
                    readable_records.append(rec_id)
                    readable_subs.append({
                        "student_alias": submitter, "kind": kind,
                        "content": raw.decode("utf-8", errors="replace"),
                        "is_starter": False})
                else:
                    report["files_unreadable"] += 1
        if len(readable_subs) >= 2:
            # The report attaches to the records that were actually
            # compared — never to a file that was not read.
            result = ev_service.compare(readable_subs)
            report["evidence_flagged_pairs"] += result["pairs_flagged"]
            with db.conn() as c:
                for rec_id in readable_records:
                    c.execute("UPDATE d2l_submissions SET evidence=? "
                              "WHERE id=?", (db.jdump(result), rec_id))


# ------------------------------------------------------------- marks

def _upsert_mark(org: str, module_id: str, goid: str, gname: str,
                 d2l_user: str, student_id: str | None, points,
                 max_points, report: dict) -> None:
    if points is None:
        return
    pct = (points / max_points) if max_points else None
    with db.conn() as c:
        c.execute(
            "INSERT INTO d2l_marks VALUES(?,?,?,?,?,?,?,?,?,?,?,?) "
            "ON CONFLICT(org_unit_id, grade_object_id, d2l_user_id) "
            "DO UPDATE SET points=excluded.points, max_points=excluded.max_points, "
            "pct=excluded.pct, student_id=excluded.student_id, "
            "grade_object_name=excluded.grade_object_name, updated_at=excluded.updated_at",
            (f"d2lm-{org}-{goid}-{d2l_user}", org, module_id, str(goid), gname,
             str(d2l_user), student_id, points, max_points, pct, 0, db.now()))
    report["marks_written"] += 1


def _points_of(value: dict):
    for key in ("PointsNumerator", "Value", "Points"):
        if value.get(key) is not None:
            try:
                return float(value[key])
            except Exception:
                return None
    return None


def _sync_marks(org: str, module_id: str, client, person: dict,
                smap: dict, report: dict) -> None:
    objects = client.grade_objects(org)
    by_id = {str(o.get("Id")): o for o in objects}
    if person["kind"] == "student":
        for value in client.my_grade_values(org):
            goid = str(value.get("GradeObjectId"))
            obj = by_id.get(goid, {})
            _upsert_mark(org, module_id, goid, obj.get("Name"),
                         str(value.get("UserId") or ""), person["student_id"],
                         _points_of(value), obj.get("MaxPoints"), report)
        return
    unmapped = 0
    for obj in objects:
        goid = str(obj.get("Id"))
        for value in client.grade_values(org, obj.get("Id")):
            d2l_user = str(value.get("UserId") or "")
            student_id = smap.get(d2l_user)
            if not student_id:
                unmapped += 1
                continue
            _upsert_mark(org, module_id, goid, obj.get("Name"), d2l_user,
                         student_id, _points_of(value),
                         obj.get("MaxPoints"), report)
    if unmapped:
        report["skipped"].append(
            f"{unmapped} mark(s) in {module_id} belong to people D2L "
            "lists who are not students in ZeroTape yet, so they were "
            "not brought across.")


# ------------------------------------------------------------- the sync itself

def run_sync(person: dict) -> dict:
    """Sync one person's D2L world into ZeroTape. Raises
    d2l.D2LError (plain words) when D2L cannot be used."""
    client = d2l_service.client_for(person["person_key"])
    me = client.whoami()
    d2l_user_id = str(me.get("UserId") or "")
    d2l_name = " ".join(x for x in [me.get("FirstName"),
                                    me.get("LastName")] if x).strip() \
        or me.get("UniqueName")
    row = d2l_service.token_row(person["person_key"])
    if row and (row["d2l_user_id"] != d2l_user_id or row["d2l_name"] != d2l_name):
        with db.conn() as c:
            c.execute("UPDATE d2l_tokens SET d2l_user_id=?, d2l_name=? "
                      "WHERE person_key=?",
                      (d2l_user_id, d2l_name, person["person_key"]))
    report = {"courses_linked": 0, "courses_created": 0,
              "deadlines_written": 0, "deadlines_updated": 0,
              "submissions_saved": 0, "submissions_already": 0,
              "files_unreadable": 0, "marks_written": 0,
              "evidence_flagged_pairs": 0, "skipped": [], "lines": []}
    enrollments = client.my_enrollments()
    for enr in enrollments:
        ou = enr.get("OrgUnit") or {}
        org = str(ou.get("Id") or "")
        if not org:
            continue
        type_id = (ou.get("Type") or {}).get("Id")
        if type_id is not None and type_id != 3:
            continue  # not a course offering — departments and groups are not courses
        code, name = ou.get("Code"), ou.get("Name")
        if not code or not name:
            try:
                offering = client.course(org)
                code = code or offering.get("Code")
                name = name or offering.get("Name")
            except d2l_service.D2LError:
                pass
        module_id = _link_course(org, code, name, report)
        if not module_id:
            continue
        smap = _student_map(org, client) if person["kind"] != "student" else {}
        folders = client.dropbox_folders(org)
        _sync_deadlines(org, module_id, folders, person, report)
        _sync_submissions(org, module_id, folders, client, person, smap, report)
        _sync_marks(org, module_id, client, person, smap, report)
    lines = []
    if report["courses_linked"]:
        lines.append(f"{report['courses_linked']} course(s) from D2L are "
                     "now linked to ZeroTape.")
    if report["courses_created"]:
        lines.append(f"{report['courses_created']} of them were new here "
                     "and were added to the course list.")
    if report["deadlines_written"] or report["deadlines_updated"]:
        lines.append(f"Deadlines: {report['deadlines_written']} new, "
                     f"{report['deadlines_updated']} updated.")
    if report["submissions_saved"] or report["submissions_already"]:
        lines.append(f"Submissions: {report['submissions_saved']} file(s) "
                     f"brought across, {report['submissions_already']} "
                     "already here.")
    if report["files_unreadable"]:
        lines.append(f"{report['files_unreadable']} file(s) were saved but "
                     "are a kind ZeroTape cannot read yet, so no check "
                     "was run on them.")
    if report["marks_written"]:
        lines.append(f"{report['marks_written']} mark(s) were brought across.")
    if report["evidence_flagged_pairs"]:
        lines.append(f"The similarity check found "
                     f"{report['evidence_flagged_pairs']} pair(s) worth a "
                     "human look — the reports sit on those submissions. "
                     "They are evidence only, never a verdict.")
    if not lines:
        lines.append("Nothing new came across this time.")
    report["lines"] = lines
    report["connected_as"] = d2l_name
    d2l_service.record_sync(person["person_key"], report)
    db.audit_append({"kind": "d2l_sync", "person_key": person["person_key"],
                     "courses_linked": report["courses_linked"],
                     "courses_created": report["courses_created"],
                     "deadlines_written": report["deadlines_written"],
                     "deadlines_updated": report["deadlines_updated"],
                     "submissions_saved": report["submissions_saved"],
                     "marks_written": report["marks_written"],
                     "evidence_flagged_pairs":
                         report["evidence_flagged_pairs"]})
    return report


def status_for(person: dict) -> dict:
    if not d2l_service.configured():
        return {"configured": False, "connected": False,
                "message": d2l_service.not_connected_message()}
    row = d2l_service.token_row(person["person_key"])
    if not row:
        return {"configured": True, "connected": False,
                "message": "Your D2L account is not connected yet. "
                           "Connect it, then sync — you will sign in on "
                           "D2L's own page, and ZeroTape never sees your "
                           "D2L password."}
    last = db.jload(row["last_sync"], {}) or {}
    counts = {k: last.get(k) for k in
              ("courses_linked", "deadlines_written", "submissions_saved",
               "marks_written") if last.get(k) is not None}
    return {"configured": True, "connected": True,
            "connected_as": row["d2l_name"],
            "last_sync_at": row["last_sync_at"], "last_counts": counts}


# ------------------------------------------------- the file-import bridge

_GRADE_COL = re.compile(r"^(.+?)\s+Points Grade\s*<MaxPoints:\s*([\d.]+)>$")


def import_marks_csv(person: dict, data: bytes) -> dict:
    """The interim bridge: a gradebook CSV exported from D2L by
    hand, read into the same D2L marks record a sync fills. The
    header shape is D2L's own export shape — one column per grade
    item, named '<Item> Points Grade <MaxPoints: N>'. Students are
    matched by email address, then by name, then by roll number.
    Nothing is written back to D2L — there is nothing to write
    with; this only reads a file a person hands over."""
    try:
        text = data.decode("utf-8-sig")
    except Exception:
        raise HTTPException(422, "That file could not be read as text. "
                                 "Please use the CSV file D2L exports.")
    rows = list(csv.reader(io.StringIO(text)))
    if not rows:
        raise HTTPException(422, "That file is empty.")
    header = [h.strip() for h in rows[0]]
    grade_cols = []
    for i, h in enumerate(header):
        m = _GRADE_COL.match(h)
        if m:
            grade_cols.append((i, m.group(1).strip(), float(m.group(2))))
    if not grade_cols:
        raise HTTPException(
            422, "No grade columns were found. The file needs to be the "
                 "gradebook CSV that D2L itself exports.")
    def col(name):
        return header.index(name) if name in header else None
    email_i, user_i = col("Email"), col("Username")
    first_i, last_i = col("First Name"), col("Last Name")
    orgdef_i = col("OrgDefinedId")
    with db.conn() as c:
        students = c.execute("SELECT * FROM students").fetchall()
    by_email = {(s["email"] or "").strip().lower(): s["id"]
                for s in students if s["email"]}
    by_name = {(s["alias"] or "").strip().lower(): s["id"] for s in students}
    by_roll = {(s["roll_no"] or "").strip(): s["id"]
               for s in students if s["roll_no"]}
    report = {"marks_written": 0, "skipped": []}
    unmatched = 0
    for row in rows[1:]:
        if not row or all(not cell.strip() for cell in row):
            continue
        def cell(i):
            return row[i].strip() if i is not None and i < len(row) else ""
        sid = None
        if email_i is not None and cell(email_i).lower() in by_email:
            sid = by_email[cell(email_i).lower()]
        if not sid and first_i is not None:
            nm = f"{cell(first_i)} {cell(last_i)}".strip().lower()
            sid = by_name.get(nm)
        if not sid and orgdef_i is not None:
            sid = by_roll.get(cell(orgdef_i)) or \
                (cell(orgdef_i) if cell(orgdef_i) in
                 {s["id"] for s in students} else None)
        if not sid:
            unmatched += 1
            continue
        for i, item, max_points in grade_cols:
            raw = cell(i)
            if not raw:
                continue
            try:
                points = float(raw)
            except Exception:
                continue
            goid = "csv-" + re.sub(r"[^a-z0-9]+", "-",
                                   item.lower()).strip("-")
            _upsert_mark("csv", None, goid, item, f"csv:{sid}", sid,
                         points, max_points, report)
    if unmatched:
        report["skipped"].append(
            f"{unmatched} row(s) named people who are not students in "
            "ZeroTape yet, so their marks were not brought across.")
    report["lines"] = [
        f"{report['marks_written']} mark(s) were read from the file."]
    db.audit_append({"kind": "d2l_csv_import",
                     "person_key": person["person_key"],
                     "marks_written": report["marks_written"]})
    return report
