"""The D2L (Brightspace) connection — the Valence client, the
per-person sign-in, and the token store (2026-11-27, read-first).

ZeroTape's side of the university's own learning system. The shape
follows the sign-in build (services/auth.py): standard library
HTTP only, configuration from the environment only, and everything
inert until it is configured — until the institution's D2L host
and the OAuth app keys are in the environment, every surface
answers the same honest sentence: D2L is not connected yet.

Each person connects their OWN D2L account. The token ZeroTape
holds is that person's own key to D2L, so D2L's own permissions
bound everything a sync can see: a student's token physically
cannot read another student's marks, because D2L itself refuses.
Tokens live in one table (d2l_tokens), keyed by the person's
ZeroTape person key; they are never logged and never sent anywhere
but D2L.

READ-FIRST, BY DESIGN (the Master Spec boundary): this client has
no write actions at all. Nothing here can post a grade, feedback,
or anything else back to D2L.

Verified against D2L's own Developer Platform documentation and
its Authentication Scopes Table on 2026-11-27 (see docs/D2L.md
for the route/scope table and sources). One correction to common
assumption, verified there: the OAuth endpoints are NOT on the
institution's host — they are D2L's central auth service
(auth.brightspace.com); the institution host serves the API
routes. The auth host is overridable (ZT_D2L_AUTH_BASE) because
the routes are configuration, not faith.
"""
from __future__ import annotations
import json, os, time, urllib.error, urllib.parse, urllib.request, uuid
from .. import db

DEFAULT_AUTH_BASE = "https://auth.brightspace.com"
DEFAULT_LP_VERSION = "1.47"
DEFAULT_LE_VERSION = "1.82"

# The read scopes ZeroTape asks the institution to register —
# the exact list an admin needs is in docs/D2L.md. core:*:* is
# D2L's documented fallback for actions that carry no specific
# scope yet (the whoami route is one, on some hosts); every route
# ZeroTape actually uses also names its own scope beside it.
SCOPES = ("core:*:* users:profile:read "
          "enrollment:own_enrollment:read enrollment:orgunit:read "
          "orgunits:course:read dropbox:folders:read "
          "grades:gradeobjects:read grades:gradevalues:read "
          "grades:own_grades:read calendar:events:read content:toc:read")

_STATE_TTL = 600
_states: dict[str, dict] = {}


class D2LError(Exception):
    """A D2L failure, already translated into plain words. The
    raw provider answer is never carried into a user-facing
    string (the accountability law). `kind` is for the code:
    "unauthorized" (D2L said no — sign in again), "unavailable"
    (D2L could not be reached), "refused" (D2L answered but not
    with what was asked)."""

    def __init__(self, kind: str, plain: str):
        super().__init__(plain)
        self.kind = kind
        self.plain = plain


# ---------------------------------------------------------------- config

def base_url() -> str:
    return os.environ.get("ZT_D2L_BASE_URL", "").strip().rstrip("/")


def auth_base() -> str:
    return os.environ.get("ZT_D2L_AUTH_BASE", "").strip().rstrip("/") \
        or DEFAULT_AUTH_BASE


def client_id() -> str:
    return os.environ.get("ZT_D2L_CLIENT_ID", "").strip()


def client_secret() -> str:
    return os.environ.get("ZT_D2L_CLIENT_SECRET", "").strip()


def redirect_uri() -> str:
    return os.environ.get("ZT_D2L_REDIRECT_URI", "").strip()


def lp_version() -> str:
    return os.environ.get("ZT_D2L_LP_VERSION", "").strip() or DEFAULT_LP_VERSION


def le_version() -> str:
    return os.environ.get("ZT_D2L_LE_VERSION", "").strip() or DEFAULT_LE_VERSION


def configured() -> bool:
    """The integration is on only when the institution's host and
    the app's client id are both in the environment."""
    return bool(base_url() and client_id())


def not_connected_message() -> str:
    return ("D2L is not connected yet. The university's D2L "
            "administrator first registers ZeroTape as an app on "
            "D2L, and the connection values go into this copy's "
            "settings. Until then, nothing can come across.")


# ---------------------------------------------------------------- the wire

def _http(method: str, url: str, headers: dict | None = None,
          body: bytes | None = None) -> tuple[int, dict, bytes]:
    """The one doorway to D2L. With ZT_D2L_FAKE=on the in-repo
    double answers instead (tests only — the same pattern as the
    mail and sign-in doubles)."""
    headers = dict(headers or {})
    from . import d2l_fake
    if d2l_fake.fake_on():
        return d2l_fake.handle(method, url, headers, body)
    req = urllib.request.Request(url, data=body, method=method,
                                 headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.status, dict(resp.headers), resp.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers or {}), e.read() or b""
    except Exception:
        raise D2LError("unavailable",
                       "D2L could not be reached just now. "
                       "Nothing was changed — please try again in a little while.")


def _request_json(method: str, url: str, access_token: str,
                  form: dict | None = None):
    """One API call with bounded retries: a busy or briefly-down
    D2L (429 / 5xx) is retried a few times; a 401 is final and is
    reported as what it is."""
    headers = {"Authorization": f"Bearer {access_token}"}
    body = None
    if form is not None:
        body = urllib.parse.urlencode(form).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    last_status = None
    for attempt in range(3):
        status, _h, raw = _http(method, url, headers, body)
        last_status = status
        if status == 401:
            raise D2LError("unauthorized",
                           "D2L did not accept the sign-in. It may "
                           "have expired — please connect your D2L "
                           "account again.")
        if status == 403:
            raise D2LError("refused",
                           "D2L said this account is not allowed to "
                           "see that. Nothing was changed.")
        if status == 429 or status >= 500:
            if attempt < 2:
                time.sleep(0.5 * (attempt + 1))
                continue
            raise D2LError("unavailable",
                           "D2L is busy or briefly down. Nothing was "
                           "changed — please try again in a little while.")
        if status >= 400:
            raise D2LError("refused",
                           "D2L answered, but not with what was "
                           "asked for. Nothing was changed.")
        try:
            return json.loads(raw.decode() or "null")
        except Exception:
            raise D2LError("refused",
                           "D2L answered in a shape ZeroTape could "
                           "not read. Nothing was changed.")
    raise D2LError("unavailable",
                   "D2L could not be reached just now. Nothing was changed.")


# ---------------------------------------------------------------- OAuth

def make_state(person_key: str) -> str:
    token = uuid.uuid4().hex
    _states[token] = {"person_key": person_key,
                      "exp": time.time() + _STATE_TTL}
    return token


def pop_state(token: str | None) -> str | None:
    if not token:
        return None
    entry = _states.pop(token, None)
    if not entry or entry["exp"] < time.time():
        return None
    return entry["person_key"]


def authorize_url(state: str) -> str:
    q = urllib.parse.urlencode({
        "client_id": client_id(),
        "redirect_uri": redirect_uri(),
        "response_type": "code",
        "scope": SCOPES,
        "state": state})
    return f"{auth_base()}/oauth2/auth?{q}"


def _token_call(form: dict) -> dict:
    status, _h, raw = _http(
        "POST", f"{auth_base()}/core/connect/token",
        {"Content-Type": "application/x-www-form-urlencoded"},
        urllib.parse.urlencode(form).encode())
    if status == 401 or status == 400:
        raise D2LError("unauthorized",
                       "D2L did not accept the sign-in. It may have "
                       "expired — please connect your D2L account again.")
    if status >= 400:
        raise D2LError("unavailable",
                       "D2L could not be reached just now. Nothing "
                       "was changed — please try again in a little while.")
    try:
        out = json.loads(raw.decode())
    except Exception:
        raise D2LError("refused",
                       "D2L answered in a shape ZeroTape could not "
                       "read. Nothing was changed.")
    if not out.get("access_token"):
        raise D2LError("unauthorized",
                       "D2L did not complete the sign-in. Please "
                       "connect your D2L account again.")
    return out


def exchange_code(code: str) -> dict:
    return _token_call({
        "grant_type": "authorization_code", "code": code,
        "redirect_uri": redirect_uri(),
        "client_id": client_id(), "client_secret": client_secret()})


def refresh_tokens(refresh_token: str) -> dict:
    return _token_call({
        "grant_type": "refresh_token", "refresh_token": refresh_token,
        "client_id": client_id(), "client_secret": client_secret()})


# ---------------------------------------------------------------- token store

def save_tokens(person_key: str, tokens: dict,
                d2l_user_id: str | None = None,
                d2l_name: str | None = None) -> dict:
    expires = time.time() + float(tokens.get("expires_in") or 3600)
    now = db.now()
    with db.conn() as c:
        old = c.execute("SELECT * FROM d2l_tokens WHERE person_key=?",
                        (person_key,)).fetchone()
        refresh = tokens.get("refresh_token") or (old["refresh_token"] if old else None)
        c.execute(
            "INSERT INTO d2l_tokens(person_key, d2l_user_id, d2l_name, "
            "access_token, refresh_token, expires_at, scope, connected_at, "
            "updated_at) VALUES(?,?,?,?,?,?,?,?,?) "
            "ON CONFLICT(person_key) DO UPDATE SET d2l_user_id=excluded.d2l_user_id, "
            "d2l_name=excluded.d2l_name, access_token=excluded.access_token, "
            "refresh_token=excluded.refresh_token, expires_at=excluded.expires_at, "
            "scope=excluded.scope, updated_at=excluded.updated_at",
            (person_key, d2l_user_id or (old["d2l_user_id"] if old else None),
             d2l_name or (old["d2l_name"] if old else None),
             tokens["access_token"], refresh, expires,
             tokens.get("scope") or SCOPES,
             old["connected_at"] if old else now, now))
        r = c.execute("SELECT * FROM d2l_tokens WHERE person_key=?",
                      (person_key,)).fetchone()
    return dict(r)


def token_row(person_key: str) -> dict | None:
    with db.conn() as c:
        r = c.execute("SELECT * FROM d2l_tokens WHERE person_key=?",
                      (person_key,)).fetchone()
    return dict(r) if r else None


def drop_tokens(person_key: str) -> None:
    with db.conn() as c:
        c.execute("DELETE FROM d2l_tokens WHERE person_key=?", (person_key,))


def valid_access_token(person_key: str) -> str:
    """The person's working access token, refreshed on demand when
    the stored one has expired. Raises D2LError in plain words
    when the person is not connected or D2L refuses the refresh."""
    row = token_row(person_key)
    if not row:
        raise D2LError("unauthorized",
                       "Your D2L account is not connected yet. "
                       "Connect it first, then sync.")
    if row["expires_at"] and row["expires_at"] > time.time() + 30:
        return row["access_token"]
    if not row["refresh_token"]:
        raise D2LError("unauthorized",
                       "Your D2L sign-in has expired. Please connect "
                       "your D2L account again.")
    tokens = refresh_tokens(row["refresh_token"])
    save_tokens(person_key, tokens)
    return tokens["access_token"]


def record_sync(person_key: str, report: dict) -> None:
    with db.conn() as c:
        c.execute("UPDATE d2l_tokens SET last_sync_at=?, last_sync=? "
                  "WHERE person_key=?",
                  (db.now(), db.jdump(report), person_key))


# ---------------------------------------------------------------- the client

class D2LClient:
    """The Valence routes ZeroTape reads — and only reads.
    Route shapes verified against D2L's Authentication Scopes
    Table and resource docs, 2026-11-27 (docs/D2L.md)."""

    def __init__(self, access_token: str):
        self._token = access_token

    def _get(self, path: str):
        return _request_json("GET", f"{base_url()}{path}", self._token)

    def _paged_items(self, path: str) -> list:
        """A Valence paged list (Items + PagingInfo.Bookmark),
        followed to the end with a hard page cap."""
        items, bookmark = [], None
        for _ in range(50):
            url = path + (f"?bookmark={urllib.parse.quote(bookmark)}"
                          if bookmark else "")
            out = self._get(url)
            if isinstance(out, list):
                return out
            items.extend(out.get("Items") or [])
            paging = out.get("PagingInfo") or {}
            bookmark = paging.get("Bookmark")
            if not paging.get("HasMoreItems") or not bookmark:
                return items
        return items

    # -- who the token belongs to (LP) --
    def whoami(self) -> dict:
        return self._get(f"/d2l/api/lp/{lp_version()}/users/whoami")

    # -- the person's own enrolments (LP) --
    def my_enrollments(self) -> list:
        return self._paged_items(
            f"/d2l/api/lp/{lp_version()}/enrollments/myenrollments/")

    # -- one course offering: its code and name (LP) --
    def course(self, org_unit_id) -> dict:
        return self._get(f"/d2l/api/lp/{lp_version()}/courses/{org_unit_id}")

    # -- the people enrolled in a course (LE class list) --
    def classlist(self, org_unit_id) -> list:
        out = self._get(f"/d2l/api/le/{le_version()}/{org_unit_id}/classlist/")
        return out if isinstance(out, list) else (out or {}).get("Items", [])

    # -- assignment (dropbox) folders, with their due dates (LE) --
    def dropbox_folders(self, org_unit_id) -> list:
        out = self._get(
            f"/d2l/api/le/{le_version()}/{org_unit_id}/dropbox/folders/")
        return out if isinstance(out, list) else (out or {}).get("Items", [])

    # -- every submission to a folder (the assessor's view) (LE) --
    def submissions(self, org_unit_id, folder_id) -> list:
        return self._paged_items(
            f"/d2l/api/le/{le_version()}/{org_unit_id}/dropbox/folders/"
            f"{folder_id}/submissions/")

    # -- the signed-in person's own submissions to a folder (LE) --
    def my_submissions(self, org_unit_id, folder_id) -> list:
        out = self._get(
            f"/d2l/api/le/{le_version()}/{org_unit_id}/dropbox/folders/"
            f"{folder_id}/submissions/mysubmissions/")
        return out if isinstance(out, list) else (out or {}).get("Items", [])

    # -- one submitted file's bytes (LE) --
    def download_submission_file(self, org_unit_id, folder_id,
                                 submission_id, file_id) -> bytes:
        url = (f"{base_url()}/d2l/api/le/{le_version()}/{org_unit_id}"
               f"/dropbox/folders/{folder_id}/submissions/{submission_id}"
               f"/files/{file_id}")
        for attempt in range(3):
            status, _h, raw = _http(
                "GET", url, {"Authorization": f"Bearer {self._token}"})
            if status == 401:
                raise D2LError("unauthorized",
                               "D2L did not accept the sign-in. It may "
                               "have expired — please connect your D2L "
                               "account again.")
            if status == 429 or status >= 500:
                if attempt < 2:
                    time.sleep(0.5 * (attempt + 1))
                    continue
                raise D2LError("unavailable",
                               "D2L is busy or briefly down. Nothing was "
                               "changed — please try again in a little while.")
            if status >= 400:
                raise D2LError("refused",
                               "D2L would not hand over that file. "
                               "Nothing was changed.")
            return raw
        raise D2LError("unavailable",
                       "D2L could not be reached just now. Nothing was changed.")

    # -- a course's grade items (LE) --
    def grade_objects(self, org_unit_id) -> list:
        out = self._get(f"/d2l/api/le/{le_version()}/{org_unit_id}/grades/")
        return out if isinstance(out, list) else (out or {}).get("Items", [])

    # -- everyone's values on one grade item (assessor's view) (LE) --
    def grade_values(self, org_unit_id, grade_object_id) -> list:
        return self._paged_items(
            f"/d2l/api/le/{le_version()}/{org_unit_id}/grades/"
            f"{grade_object_id}/values/")

    # -- one person's values across a course (LE) --
    def grade_values_for_user(self, org_unit_id, user_id) -> list:
        out = self._get(
            f"/d2l/api/le/{le_version()}/{org_unit_id}/grades/values/{user_id}/")
        return out if isinstance(out, list) else (out or {}).get("Items", [])

    # -- the signed-in person's own values in a course (LE) --
    def my_grade_values(self, org_unit_id) -> list:
        out = self._get(
            f"/d2l/api/le/{le_version()}/{org_unit_id}/grades/values/myGradeValues/")
        return out if isinstance(out, list) else (out or {}).get("Items", [])

    # -- a course's calendar events (LE) — verified route; v1
    # deadlines come from the dropbox folders' own due dates, so
    # this is here for the next step, not yet used by sync. --
    def calendar_events(self, org_unit_id) -> list:
        out = self._get(
            f"/d2l/api/le/{le_version()}/{org_unit_id}/calendar/events/")
        return out if isinstance(out, list) else (out or {}).get("Items", [])


def client_for(person_key: str) -> D2LClient:
    return D2LClient(valid_access_token(person_key))
