"""Sign-in (real ecosystem, 2026-11-27) — Google accounts, sessions,
and who a signed-in person is.

The ecosystem layer's front door, built to the owner's plan: people
sign in with Google; the Gmail they sign in with IS their address
(the address-book law — it is learned here, once, and never typed
into a setup form by anyone). A sign-in alone grants nothing: a
part in ZeroTape comes only from a role key (services/keys.py).

Shape of the build:

- OFF by default (`ZT_AUTH=off`): every existing behaviour — the
  local demo, the role seats, the whole test suite — is untouched.
  The middleware in main.py is inert and no endpoint changes.
- The provider switch (`ZT_AUTH_PROVIDER=google|test`): the flow
  code (login → callback → session → identity) is identical for
  both. Google talks to Google's real endpoints with the standard
  library only. The test provider mimics those endpoints through
  an in-repo double, so the real flow is provable with no Google
  credential anywhere near this machine.
- Sessions: one signed cookie (`zt_session`, httpOnly) carrying the
  user id and the person's chosen active part — nothing else. The
  signature is HMAC-SHA256 over the payload with a secret from the
  environment (`ZT_SESSION_SECRET`); a cookie that does not verify
  is simply no sign-in.
- Developer bootstrap: the Google addresses in `ZT_DEVELOPER_EMAILS`
  sign in as Developer with no key. That is the "developer setup"
  door — the Developer issues the first Dean key from it.

Identity resolution (identity_for_user) is the one place a sign-in
becomes a part: developer by address; otherwise the people/students
row bound to the account at key redemption, with the person's parts
derived from the record — their row's part, plus teacher when they
teach a subject, plus mentor when they mentor a class (teacher +
mentor is ONE person with two parts, never two accounts).
"""
from __future__ import annotations
import base64, hashlib, hmac, json, os, time, urllib.parse, urllib.request, uuid
from datetime import datetime, timezone
from .. import db

COOKIE_NAME = "zt_session"
STATE_COOKIE = "zt_oauth_state"
SESSION_DAYS = 30

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"

# The test provider's pretend profiles, keyed by the code its
# consent page hands back. In-process only — the double of Google's
# endpoints, in the same spirit as the mail capture double.
_TEST_PROFILES: dict[str, dict] = {}


# ---------------------------------------------------------------- config

def auth_enabled() -> bool:
    return os.environ.get("ZT_AUTH", "off").strip().lower() == "on"


def provider_name() -> str:
    return os.environ.get("ZT_AUTH_PROVIDER", "google").strip().lower()


def google_configured() -> bool:
    return bool(os.environ.get("ZT_GOOGLE_CLIENT_ID", "").strip()
                and os.environ.get("ZT_GOOGLE_CLIENT_SECRET", "").strip())


def _session_secret() -> str:
    return os.environ.get("ZT_SESSION_SECRET", "")


def session_ready() -> bool:
    """Sign-in can only run when a session secret exists — cookies
    are never signed with a guessable fallback."""
    return bool(_session_secret())


def developer_emails() -> set[str]:
    raw = os.environ.get("ZT_DEVELOPER_EMAILS", "")
    return {e.strip().lower() for e in raw.split(",") if e.strip()}


def console_url() -> str:
    return os.environ.get("ZT_CONSOLE_URL", "http://localhost:5173").rstrip("/")


def cookie_secure() -> bool:
    return os.environ.get("ZT_COOKIE_SECURE", "off").strip().lower() == "on"


# ---------------------------------------------------------------- sessions

def _sign(payload: str) -> str:
    return hmac.new(_session_secret().encode(), payload.encode(),
                    hashlib.sha256).hexdigest()


def _encode_session(data: dict) -> str:
    raw = base64.urlsafe_b64encode(
        json.dumps(data, separators=(",", ":")).encode()).decode().rstrip("=")
    return f"{raw}.{_sign(raw)}"


def _decode_session(value: str | None) -> dict | None:
    if not value or "." not in value or not session_ready():
        return None
    raw, sig = value.rsplit(".", 1)
    if not hmac.compare_digest(sig, _sign(raw)):
        return None
    try:
        data = json.loads(base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4)))
    except Exception:
        return None
    if not isinstance(data, dict) or data.get("exp", 0) < time.time():
        return None
    return data


def make_session_value(user_id: str, active_role: str | None) -> str:
    return _encode_session({
        "uid": user_id, "role": active_role,
        "exp": int(time.time()) + SESSION_DAYS * 24 * 3600})


def make_state() -> tuple[str, str]:
    """The sign-in round trip's guard token: (the signed cookie
    value to set, the plain token to send and expect back)."""
    token = uuid.uuid4().hex
    return _encode_session({"state": token,
                            "exp": int(time.time()) + 600}), token


def check_state(cookie_value: str | None, returned: str | None) -> bool:
    data = _decode_session(cookie_value)
    return bool(data and returned and data.get("state") == returned)


def session_from_request(request) -> dict | None:
    return _decode_session(request.cookies.get(COOKIE_NAME))


def user_from_request(request) -> dict | None:
    sess = session_from_request(request)
    if not sess:
        return None
    return user_by_id(sess.get("uid"))


def user_from_cookie_header(cookie_header: str | None) -> dict | None:
    """The same session check for the one surface that is not an
    HTTP request — the telemetry WebSocket reads its Cookie header
    by hand."""
    if not cookie_header:
        return None
    jar = {p.split("=", 1)[0].strip(): p.split("=", 1)[1].strip()
           for p in cookie_header.split(";") if "=" in p}
    sess = _decode_session(jar.get(COOKIE_NAME))
    if not sess:
        return None
    return user_by_id(sess.get("uid"))


# ---------------------------------------------------------------- users

def upsert_user(email: str, name: str, picture: str | None) -> dict:
    email = (email or "").strip().lower()
    now = db.now()
    with db.conn() as c:
        r = c.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
        if r:
            c.execute("UPDATE users SET name=?, picture=?, last_seen_at=? "
                      "WHERE id=?", (name or r["name"], picture, now, r["id"]))
            uid = r["id"]
        else:
            uid = f"user-{uuid.uuid4().hex[:10]}"
            c.execute("INSERT INTO users(id, email, name, picture, "
                      "created_at, last_seen_at) VALUES(?,?,?,?,?,?)",
                      (uid, email, name or email, picture, now, now))
    return user_by_id(uid)


def user_by_id(user_id: str | None) -> dict | None:
    if not user_id:
        return None
    with db.conn() as c:
        r = c.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
    return dict(r) if r else None


# ---------------------------------------------------------------- identity

def person_roles(person: dict) -> list[str]:
    """A person's parts, from the record: an explicit parts list
    when the Dean has grown their part (people.roles), else their
    row's own part plus the parts the record proves — teacher when
    they teach a subject, mentor when they mentor a class."""
    explicit = db.jload(person.get("roles"), None)
    if explicit:
        return list(explicit)
    roles = [person["role"]]
    with db.conn() as c:
        if c.execute("SELECT 1 FROM subject_teachers WHERE person_id=? "
                     "LIMIT 1", (person["id"],)).fetchone() \
                and "teacher" not in roles:
            roles.append("teacher")
        if c.execute("SELECT 1 FROM classes WHERE mentor_id=? LIMIT 1",
                     (person["id"],)).fetchone() \
                and "mentor" not in roles:
            roles.append("mentor")
    return roles


def identity_for_user(user: dict) -> dict:
    """Who a signed-in person is in ZeroTape: their parts, their
    bound record, their department. A sign-in with no binding has
    no parts — it may claim or enter a key, and nothing more."""
    base = {"user": {"id": user["id"], "email": user["email"],
                     "name": user["name"], "picture": user.get("picture")},
            "roles": [], "kind": None, "person": None, "student": None,
            "department_id": None}
    if user["email"] in developer_emails():
        base.update({"roles": ["developer"], "kind": "developer"})
        return base
    with db.conn() as c:
        p = c.execute("SELECT * FROM people WHERE user_id=?",
                      (user["id"],)).fetchone()
        if p:
            person = dict(p)
            base.update({"roles": person_roles(person), "kind": "person",
                         "person": {"id": person["id"], "name": person["name"],
                                    "role": person["role"],
                                    "department_id": person["department_id"],
                                    "email": person.get("email")},
                         "department_id": person["department_id"]})
            return base
        s = c.execute("SELECT * FROM students WHERE user_id=?",
                      (user["id"],)).fetchone()
        if s:
            student = dict(s)
            dept = None
            if student.get("class_id"):
                cl = c.execute("SELECT department_id FROM classes WHERE id=?",
                               (student["class_id"],)).fetchone()
                dept = cl["department_id"] if cl else None
            base.update({"roles": ["student"], "kind": "student",
                         "student": {"id": student["id"],
                                     "name": student["alias"],
                                     "class_id": student.get("class_id"),
                                     "email": student.get("email")},
                         "department_id": dept})
            return base
    return base


def person_key_for(identity: dict) -> str | None:
    """The mailbox key of the bound record — consent and mail speak
    in these keys."""
    if identity.get("person"):
        return f"person:{identity['person']['id']}"
    if identity.get("student"):
        return f"student:{identity['student']['id']}"
    return None


# ---------------------------------------------------------------- providers

def _http_post_form(url: str, data: dict) -> dict:
    req = urllib.request.Request(
        url, data=urllib.parse.urlencode(data).encode(),
        headers={"Content-Type": "application/x-www-form-urlencoded"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode())


def _http_get_json(url: str, access_token: str) -> dict:
    req = urllib.request.Request(
        url, headers={"Authorization": f"Bearer {access_token}"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode())


class GoogleProvider:
    """The real thing: Google's own endpoints, standard library
    only. Inert until the owner's own client id and secret are in
    the environment — this machine holds no Google credential."""
    name = "google"

    def authorize_url(self, state: str, redirect_uri: str) -> str:
        q = urllib.parse.urlencode({
            "client_id": os.environ.get("ZT_GOOGLE_CLIENT_ID", ""),
            "redirect_uri": redirect_uri, "response_type": "code",
            "scope": "openid email profile", "state": state,
            "access_type": "online", "prompt": "select_account"})
        return f"{GOOGLE_AUTH_URL}?{q}"

    def exchange(self, code: str, redirect_uri: str) -> str:
        out = _http_post_form(GOOGLE_TOKEN_URL, {
            "code": code,
            "client_id": os.environ.get("ZT_GOOGLE_CLIENT_ID", ""),
            "client_secret": os.environ.get("ZT_GOOGLE_CLIENT_SECRET", ""),
            "redirect_uri": redirect_uri, "grant_type": "authorization_code"})
        return out["access_token"]

    def profile(self, access_token: str) -> dict:
        out = _http_get_json(GOOGLE_USERINFO_URL, access_token)
        return {"email": (out.get("email") or "").strip().lower(),
                "name": out.get("name") or out.get("email") or "",
                "picture": out.get("picture")}


class TestProvider:
    """The in-repo double of Google's endpoints. The login redirect
    lands on this app's own /auth/test/consent page, which stands in
    for Google's account chooser using the identity the test has
    staged in the environment (ZT_TEST_USER_EMAIL / ZT_TEST_USER_NAME)
    and hands back a code; exchange and profile then behave exactly
    as Google's would. Every line of flow code around this provider
    is the production line."""
    name = "test"

    def authorize_url(self, state: str, redirect_uri: str) -> str:
        q = urllib.parse.urlencode({"state": state,
                                    "redirect_uri": redirect_uri})
        return f"/auth/test/consent?{q}"

    def exchange(self, code: str, redirect_uri: str) -> str:
        if code not in _TEST_PROFILES:
            raise ValueError("unknown test code")
        return f"test-token:{code}"

    def profile(self, access_token: str) -> dict:
        code = access_token.split(":", 1)[1]
        return dict(_TEST_PROFILES[code])


def get_provider():
    return TestProvider() if provider_name() == "test" else GoogleProvider()


def test_consent(state: str, redirect_uri: str) -> str:
    """The double's consent step: stage the profile the environment
    names and build the redirect back to the real callback."""
    email = os.environ.get("ZT_TEST_USER_EMAIL", "").strip().lower()
    name = os.environ.get("ZT_TEST_USER_NAME", "").strip() or email
    if not email:
        raise ValueError("the test sign-in names no one "
                         "(ZT_TEST_USER_EMAIL is not set)")
    code = f"test-{uuid.uuid4().hex[:12]}"
    _TEST_PROFILES[code] = {"email": email, "name": name, "picture": None}
    q = urllib.parse.urlencode({"code": code, "state": state})
    return f"{redirect_uri}?{q}"


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()
