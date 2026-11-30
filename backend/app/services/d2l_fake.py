"""The in-repo double of D2L Brightspace (the Valence API), for
tests — the same pattern as the mail capture double and the test
sign-in provider: the REAL client and sync code runs end to end,
only the wire is pretend.

Switched on with ZT_D2L_FAKE=on. The client's one HTTP doorway
(services/d2l.py `_http`) hands every request to `handle` here
instead of the network. The dataset is a small, mutable world:

- two people: a teacher (code "fake-teacher" at the sign-in step)
  and a student (code "fake-student"), told apart by their tokens;
- two courses: 6601, whose code CS201 already exists in ZeroTape,
  and 6602, whose code D2L101 does not — so a sync must link one
  and create the other;
- dropbox folders with due dates, submissions (two identical code
  files, so the evidence engine has something real to find, and
  one PDF it cannot read), grade objects and grade values;
- a class list whose names and addresses match the seeded
  students, so D2L people can be matched to ZeroTape students.

A token can be revoked (dataset["revoked"]) to prove the plain
words a person sees when D2L says no. Nothing here is reachable
in a real deployment: the fake answers only while the env switch
is on, and tests set it per test.
"""
from __future__ import annotations
import copy, json, urllib.parse

CODE_A = ("def solve(nums, target):\n    seen = {}\n    for i, x in enumerate(nums):\n"
          "        need = target - x\n        if need in seen:\n"
          "            return [seen[need], i]\n        seen[x] = i\n    return []\n")

TEACHER = {"UserId": 900, "FirstName": "Teacher", "LastName": "One",
           "UniqueName": "teacher.one", "ProfileIdentifier": "fake-teacher"}
STUDENT = {"UserId": 101, "FirstName": "Student", "LastName": "A",
           "UniqueName": "student.a", "ProfileIdentifier": "fake-student-a"}

CLASSLIST = [
    {"Identifier": "101", "FirstName": "Student", "LastName": "A",
     "UserName": "student.a", "Email": "student.a@example.edu"},
    {"Identifier": "102", "FirstName": "Student", "LastName": "B",
     "UserName": "student.b", "Email": "student.b@example.edu"},
    {"Identifier": "103", "FirstName": "Student", "LastName": "C",
     "UserName": "student.c", "Email": "student.c@example.edu"},
]


def _fresh_dataset() -> dict:
    return {
        "revoked": set(),
        "courses": {
            "6601": {"Id": 6601, "Name": "Data Structures", "Code": "CS201",
                     "IsActive": True},
            "6602": {"Id": 6602, "Name": "D2L Test Course", "Code": "D2L101",
                     "IsActive": True},
        },
        "enrollments": {
            "teacher": ["6601", "6602"],
            "student": ["6601"],
        },
        "folders": {
            "6601": [
                {"Id": 501, "Name": "Assignment 3",
                 "DueDate": "2026-12-05T23:59:00.000Z",
                 "Assessment": {"ScoreDenominator": 10}},
                {"Id": 502, "Name": "Lab Test", "DueDate": None,
                 "Assessment": None},
            ],
            "6602": [
                {"Id": 601, "Name": "First Steps",
                 "DueDate": "2026-12-09T23:59:00.000Z",
                 "Assessment": {"ScoreDenominator": 10}},
            ],
        },
        # (org, folder) -> list of submissions; a submission's files
        # carry their bytes inline under "Bytes" (the double's own
        # shortcut — the real API serves them from the file route).
        "submissions": {
            ("6601", "501"): [
                {"Id": 9001, "EntityId": 101, "EntityType": "User",
                 "SubmissionDate": "2026-11-26T10:15:00.000Z",
                 "Files": [{"FileId": 1, "FileName": "solve.py",
                            "FileSize": len(CODE_A), "Bytes": CODE_A}]},
                {"Id": 9002, "EntityId": 102, "EntityType": "User",
                 "SubmissionDate": "2026-11-26T11:02:00.000Z",
                 "Files": [{"FileId": 1, "FileName": "solve.py",
                            "FileSize": len(CODE_A), "Bytes": CODE_A}]},
                {"Id": 9003, "EntityId": 101, "EntityType": "User",
                 "SubmissionDate": "2026-11-26T12:40:00.000Z",
                 "Files": [{"FileId": 2, "FileName": "notes.pdf",
                            "FileSize": 4, "Bytes": "%PDF"}]},
            ],
            ("6602", "601"): [],
        },
        "grade_objects": {
            "6601": [
                {"Id": 71, "Name": "Assignment 1", "GradeType": "Numeric",
                 "MaxPoints": 10},
                {"Id": 72, "Name": "Quiz 1", "GradeType": "Numeric",
                 "MaxPoints": 20},
            ],
            "6602": [
                {"Id": 81, "Name": "First Steps", "GradeType": "Numeric",
                 "MaxPoints": 10},
            ],
        },
        # (org, grade object) -> {d2l user id: points earned}
        "grade_values": {
            ("6601", "71"): {"101": 4.0, "102": 9.0, "103": 3.0},
            ("6601", "72"): {"101": 18.0, "102": 8.0, "103": 6.0},
            ("6602", "81"): {"101": 8.0, "102": 9.0, "103": 2.0},
        },
        "classlist": {"6601": CLASSLIST, "6602": CLASSLIST},
    }


DATASET = _fresh_dataset()


def reset_dataset():
    global DATASET
    DATASET = _fresh_dataset()


def fake_on() -> bool:
    import os
    return os.environ.get("ZT_D2L_FAKE", "").strip().lower() == "on"


def _who(token: str | None) -> str | None:
    if not token:
        return None
    if token.startswith("fake-access-teacher"):
        return "teacher"
    if token.startswith("fake-access-student"):
        return "student"
    return None


def _json(status: int, obj) -> tuple[int, dict, bytes]:
    return status, {"Content-Type": "application/json"}, \
        json.dumps(obj).encode()


def _token_endpoint(body: bytes) -> tuple[int, dict, bytes]:
    form = urllib.parse.parse_qs(body.decode())
    grant = (form.get("grant_type") or [""])[0]
    if grant == "authorization_code":
        code = (form.get("code") or [""])[0]
        who = {"fake-teacher": "teacher", "fake-student": "student"}.get(code)
        if not who:
            return _json(400, {"error": "invalid_grant"})
        return _json(200, {"access_token": f"fake-access-{who}",
                           "refresh_token": f"fake-refresh-{who}",
                           "expires_in": 3600, "token_type": "Bearer"})
    if grant == "refresh_token":
        refresh = (form.get("refresh_token") or [""])[0]
        if refresh in DATASET["revoked"] or \
                not refresh.startswith("fake-refresh-"):
            return _json(400, {"error": "invalid_grant"})
        who = refresh.rsplit("-", 1)[-1]
        return _json(200, {"access_token": f"fake-access-{who}-fresh",
                           "refresh_token": refresh,
                           "expires_in": 3600, "token_type": "Bearer"})
    return _json(400, {"error": "unsupported_grant_type"})


def handle(method: str, url: str, headers: dict,
           body: bytes | None) -> tuple[int, dict, bytes]:
    """Answer one pretend Valence request. Returns (status,
    headers, body bytes) — the same shape the real doorway returns."""
    parsed = urllib.parse.urlparse(url)
    path = parsed.path
    if path.endswith("/core/connect/token"):
        return _token_endpoint(body or b"")
    token = (headers.get("Authorization") or "").removeprefix("Bearer ")
    if token in DATASET["revoked"]:
        return _json(401, {"Error": "revoked"})
    who = _who(token)
    if who is None:
        return _json(401, {"Error": "unknown token"})
    me = TEACHER if who == "teacher" else STUDENT

    if path.endswith("/users/whoami"):
        return _json(200, me)

    if "/enrollments/myenrollments" in path:
        items = []
        for org in DATASET["enrollments"][who]:
            c = DATASET["courses"][org]
            items.append({"OrgUnit": {"Id": int(org),
                                      "Type": {"Id": 3, "Identifier": "Course Offering",
                                               "Name": "Course Offering"},
                                      "Name": c["Name"], "Code": c["Code"]},
                          "Access": {"IsActive": True,
                                     "ClasslistRoleName":
                                         "Instructor" if who == "teacher" else "Student"}})
        return _json(200, {"Items": items,
                           "PagingInfo": {"Bookmark": None, "HasMoreItems": False}})

    parts = [p for p in path.split("/") if p]
    # /d2l/api/lp/<v>/courses/<org>
    if "courses" in parts and parts[-2] == "courses":
        course = DATASET["courses"].get(parts[-1])
        return _json(200, course) if course else _json(404, {"Error": "no course"})

    # Everything below is /d2l/api/le/<v>/<org>/...
    try:
        le_at = parts.index("le")
        org = parts[le_at + 2]
        rest = parts[le_at + 3:]
    except (ValueError, IndexError):
        return _json(404, {"Error": "no such route in the double"})

    if rest == ["classlist"]:
        return _json(200, DATASET["classlist"].get(org, []))

    if rest[:2] == ["dropbox", "folders"] and len(rest) == 2:
        return _json(200, copy.deepcopy(DATASET["folders"].get(org, [])))

    if rest[:2] == ["dropbox", "folders"] and len(rest) >= 4 \
            and rest[3] == "submissions":
        folder = rest[2]
        subs = DATASET["submissions"].get((org, folder), [])
        if len(rest) == 4:  # the assessor's list of all submissions
            if who != "teacher":
                return _json(403, {"Error": "learners cannot list all submissions"})
            out = [{k: v for k, v in s.items()
                    if k != "Files"} |
                   {"Files": [{kk: vv for kk, vv in f.items() if kk != "Bytes"}
                              for f in s["Files"]]} for s in subs]
            return _json(200, out)
        if len(rest) == 5 and rest[4] == "mysubmissions":
            mine = [s for s in subs
                    if s["EntityId"] == me["UserId"]]
            out = [{k: v for k, v in s.items() if k != "Files"} |
                   {"Files": [{kk: vv for kk, vv in f.items() if kk != "Bytes"}
                              for f in s["Files"]]} for s in mine]
            return _json(200, out)
        if len(rest) == 7 and rest[5] == "files":
            sub_id, file_id = int(rest[4]), int(rest[6])
            for s in subs:
                if s["Id"] == sub_id:
                    for f in s["Files"]:
                        if f["FileId"] == file_id:
                            data = f["Bytes"]
                            raw = data.encode() if isinstance(data, str) else data
                            return 200, {"Content-Type": "application/octet-stream"}, raw
            return _json(404, {"Error": "no such file"})

    if rest == ["grades"]:
        return _json(200, DATASET["grade_objects"].get(org, []))

    if rest[:1] == ["grades"] and len(rest) == 3 and rest[1] == "values" \
            and rest[2] == "myGradeValues":
        out = []
        for obj in DATASET["grade_objects"].get(org, []):
            vals = DATASET["grade_values"].get((org, str(obj["Id"])), {})
            if str(me["UserId"]) in vals:
                out.append({"GradeObjectId": obj["Id"],
                            "UserId": me["UserId"],
                            "PointsNumerator": vals[str(me["UserId"])]})
        return _json(200, out)

    if rest[:1] == ["grades"] and len(rest) == 3 and rest[1] == "values":
        # one person's values across the course: grades/values/<userId>
        out = []
        for obj in DATASET["grade_objects"].get(org, []):
            vals = DATASET["grade_values"].get((org, str(obj["Id"])), {})
            if rest[2] in vals:
                out.append({"GradeObjectId": obj["Id"],
                            "UserId": int(rest[2]),
                            "PointsNumerator": vals[rest[2]]})
        return _json(200, out)

    if rest[:1] == ["grades"] and len(rest) == 3 and rest[2] == "values":
        if who != "teacher":
            return _json(403, {"Error": "learners cannot read everyone's grades"})
        vals = DATASET["grade_values"].get((org, rest[1]), {})
        return _json(200, [{"GradeObjectId": int(rest[1]),
                            "UserId": int(uid), "PointsNumerator": pts}
                           for uid, pts in vals.items()])

    return _json(404, {"Error": "no such route in the double"})
