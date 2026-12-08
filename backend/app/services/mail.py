"""The Communication Layer — mail engine (v2.0.0-beta.27, real Gmail).

The owner's vision (2026-11-05, docs/COMMUNICATION_LAYER.md): ZeroTape
communicates like a member of staff who happens to be software — it
knows everyone, remembers what was said, STARTS conversations when it
sees something, and answers when people write back. Not notifications:
no template blasted to all. The facts are fixed (real records); the
words are written fresh for each person, each time.

beta.26 built the engine on an in-app mailbox; the owner rejected
that surface the same evening ("we need it to integrate with gmail
and send mails there — its useless in here", 2026-11-08 23:33). The
engine stays; the delivery is now real email:

  - People are reached at their EMAIL ADDRESS. Person and student
    records carry an address (set in Department Setup); threads still
    belong to PERSON KEYS — "student:<id>" / "person:<people id>" —
    so the record of who was written to never depends on an inbox.
  - SENDING is Gmail: SMTP over TLS to smtp.gmail.com from the
    ZeroTape account, signed in with an App Password. The account
    and password are configured ONLY through the backend's
    environment (ZT_MAIL_ADDRESS, ZT_MAIL_APP_PASSWORD, optional
    ZT_MAIL_SENDER_NAME) — never in code, never in the repo, never
    in app settings. Every message still says it is ZeroTape.
  - REPLIES are real too: a poller reads the same Gmail inbox over
    IMAP, matches each reply to its thread (Message-ID /
    In-Reply-To / References first, a [ZT:<thread id>] reference in
    the subject as the robust fallback, the person's own open thread
    last), stores it, and runs the same governed reply machinery as
    the console did — in-context answers; action asks walk the
    Centre with the replier's real authority; ZeroTape's answer goes
    back out through Gmail like everything else.
  - Every message waits in the OUTBOX first: the kill switch, the
    person's opt-out, quiet hours and the per-person daily cap are
    checked at the tray, in that order, then Gmail must be connected
    and the person must have an address — a held message keeps its
    reason in plain words ("Gmail is not connected yet", "No email
    address for this person yet").
  - A test setting, "send all test mail to" (one address), redirects
    every outgoing message to a single inbox with the intended
    recipient named in the message — so the owner can watch every
    role's mail in one place while testing.
  - The console keeps OVERSIGHT only — the outbox and a mirror of
    the threads (what was sent, to whom, what came back, what is
    held and why). People live in Gmail; there is no in-app inbox.
  - Every send, hold and reply is written into the hash-chained
    record (kinds mail_sent / mail_held / mail_received).
"""
from __future__ import annotations
import imaplib, os, re, smtplib, threading, time, uuid
from datetime import date, datetime, time as dtime, timedelta, timezone
from email import policy as email_policy
from email.message import EmailMessage
from email.parser import BytesParser
from email.utils import formataddr, parseaddr

from .. import db
from ..ai import provider as ai_provider
from ..ai.provider import ProviderError, estimate_cost_usd
from ..core.plain import action_words, count_words, status_word, terms_words
from ..core.policy import POLICY
from . import ask as ask_service
from . import centre as centre_service
from . import departments as departments_service
from . import evidence as evidence_service
from . import negotiation

GMAIL_TRANSPORT = "gmail"

# ---------------------------------------------------------------- people

def student_key(student_id: str) -> str:
    return f"student:{student_id}"


def person_key(person_id: str) -> str:
    return f"person:{person_id}"


def _people_by_role(role: str) -> list[dict]:
    with db.conn() as c:
        rows = c.execute("SELECT * FROM people WHERE role=? ORDER BY id",
                         (role,)).fetchall()
    return [dict(r) for r in rows]


def _person_row(person_id: str) -> dict | None:
    with db.conn() as c:
        r = c.execute("SELECT * FROM people WHERE id=?", (person_id,)).fetchone()
    return dict(r) if r else None


def _student_row(student_id: str) -> dict | None:
    with db.conn() as c:
        r = c.execute("SELECT * FROM students WHERE id=?", (student_id,)).fetchone()
    return dict(r) if r else None


def user_key(user_id: str) -> str:
    """A signed-in person's mailbox key before any part is bound to
    them (real ecosystem, 2026-11-27): the claim flow writes to the
    sign-in itself, so the key a role key is delivered to always
    exists — the Gmail they signed in with is the address."""
    return f"user:{user_id}"


def _user_row(user_id: str) -> dict | None:
    with db.conn() as c:
        r = c.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
    return dict(r) if r else None


def role_of(key: str) -> str | None:
    if key.startswith("student:"):
        return "student"
    if key.startswith("person:"):
        row = _person_row(key.split(":", 1)[1])
        return row["role"] if row else None
    return None


def display_name(key: str) -> str:
    if key.startswith("student:"):
        row = _student_row(key.split(":", 1)[1])
        return row["alias"] if row else "A student"
    if key.startswith("person:"):
        row = _person_row(key.split(":", 1)[1])
        return row["name"] if row else "A member of staff"
    if key.startswith("user:"):
        row = _user_row(key.split(":", 1)[1])
        return row["name"] if row else "A new sign-in"
    return "ZeroTape"


def viewer_keys(role: str, student_id: str | None = None) -> set[str]:
    """The mailbox keys a console seat may read. A student seat reads
    exactly one mailbox — its own. The Dean and the Dean's Assistant
    are single named people. The teacher and mentor seats in this
    local build stand for the department's teachers / mentors as the
    rest of the console already treats them (their dashboards show
    every course), so the seat reads those people's mailboxes — each
    thread still belongs to one named person, and a reply is written
    from that person's mailbox with the seat's role as its authority.
    The developer has no mailbox; oversight lives in the outbox."""
    if role == "student":
        sid = ask_service._resolve_student_id(student_id)
        return {student_key(sid)} if sid else set()
    if role == "dean":
        dean = departments_service.dean_of(departments_service.DEPARTMENT_ONE_ID)
        return {person_key(dean["id"])} if dean else set()
    if role == "assistant":
        rows = _people_by_role("assistant")
        return {person_key(rows[0]["id"])} if rows else set()
    if role == "teacher":
        return {person_key(r["id"]) for r in _people_by_role("teacher")}
    if role == "mentor":
        return {person_key(r["id"]) for r in _people_by_role("mentor")}
    return set()


def primary_key(role: str, student_id: str | None = None) -> str | None:
    """The one mailbox that is unambiguously "me" for a seat (used by
    the opt-out switch): a student, the Dean, the Assistant."""
    keys = viewer_keys(role, student_id)
    return sorted(keys)[0] if len(keys) == 1 else None


# ---------------------------------------------------------------- addresses

def email_of(key: str) -> str | None:
    """The person's real email address, or None when none is written
    down yet. Addresses live on the person/student record (Department
    Setup) — mail to a person with no address is held, never guessed."""
    part = key.split(":", 1)[1] if ":" in key else ""
    with db.conn() as c:
        if key.startswith("student:"):
            r = (c.execute("SELECT email FROM students WHERE id=?",
                           (part,)).fetchone()
                 or c.execute("SELECT email FROM students WHERE user_id=?",
                              (part,)).fetchone())
        elif key.startswith("person:"):
            r = (c.execute("SELECT email FROM people WHERE id=?",
                           (part,)).fetchone()
                 or c.execute("SELECT email FROM people WHERE user_id=?",
                              (part,)).fetchone())
        elif key.startswith("user:"):
            r = c.execute("SELECT email FROM users WHERE id=?",
                          (part,)).fetchone()
        else:
            return None
        if (not r or not (r["email"] or "").strip()) and part:
            # A signed-in person whose record is not bound yet (a
            # claim waiting on its key): the key itself carries
            # their account id, and the sign-in Gmail is the address.
            r = c.execute("SELECT email FROM users WHERE id=?",
                          (part,)).fetchone() or r
    addr = (r["email"] or "").strip() if r else ""
    return addr or None


def key_for_email(address: str | None) -> str | None:
    """Which person an email address belongs to (people first, then
    students). Used to match an incoming reply to its person."""
    addr = (address or "").strip().lower()
    if not addr:
        return None
    with db.conn() as c:
        r = c.execute("SELECT id FROM people WHERE lower(email)=?",
                      (addr,)).fetchone()
        if r:
            return person_key(r["id"])
        r = c.execute("SELECT id FROM students WHERE lower(email)=?",
                      (addr,)).fetchone()
        if r:
            return student_key(r["id"])
        r = c.execute("SELECT id FROM users WHERE lower(email)=?",
                      (addr,)).fetchone()
        if r:
            return user_key(r["id"])
    return None


def all_addresses() -> dict[str, str]:
    """Every known address → person key (for the reply matcher)."""
    out: dict[str, str] = {}
    with db.conn() as c:
        for r in c.execute("SELECT id, email FROM people WHERE email IS NOT NULL AND email<>''").fetchall():
            out[r["email"].strip().lower()] = person_key(r["id"])
        for r in c.execute("SELECT id, email FROM students WHERE email IS NOT NULL AND email<>''").fetchall():
            out.setdefault(r["email"].strip().lower(), student_key(r["id"]))
        for r in c.execute("SELECT id, email FROM users WHERE email IS NOT NULL AND email<>''").fetchall():
            out.setdefault(r["email"].strip().lower(), user_key(r["id"]))
    return out


# ---------------------------------------------------------------- Gmail config

def gmail_config() -> dict:
    """The Gmail connection, read from the backend's ENVIRONMENT
    only — ZT_MAIL_ADDRESS + ZT_MAIL_APP_PASSWORD (an App Password),
    optional ZT_MAIL_SENDER_NAME and ZT_MAIL_POLL_SECONDS. Nothing
    about the account or its password is ever stored in the database,
    in app settings, or in code: the password is reported only as
    whether it is set, never as its value."""
    address = os.environ.get("ZT_MAIL_ADDRESS", "").strip()
    password = os.environ.get("ZT_MAIL_APP_PASSWORD", "")
    name = os.environ.get("ZT_MAIL_SENDER_NAME", "").strip() or "ZeroTape"
    try:
        poll = max(30, int(os.environ.get("ZT_MAIL_POLL_SECONDS", "180")))
    except (TypeError, ValueError):
        poll = 180
    try:
        smtp_port = int(os.environ.get("ZT_MAIL_SMTP_PORT", "587"))
    except (TypeError, ValueError):
        smtp_port = 587
    try:
        imap_port = int(os.environ.get("ZT_MAIL_IMAP_PORT", "993"))
    except (TypeError, ValueError):
        imap_port = 993
    return {"address": address, "password": password,
            "password_set": bool(password), "sender_name": name,
            "smtp_host": os.environ.get("ZT_MAIL_SMTP_HOST", "").strip() or "smtp.gmail.com",
            "smtp_port": smtp_port,
            "imap_host": os.environ.get("ZT_MAIL_IMAP_HOST", "").strip() or "imap.gmail.com",
            "imap_port": imap_port,
            "poll_seconds": poll,
            "configured": bool(address and password)}


# ---------------------------------------------------------------- settings

_DEFAULTS = {"kill_switch": "false", "daily_cap": "3",
             "quiet_start": "21", "quiet_end": "8",
             "test_redirect": ""}


def _raw_settings() -> dict:
    with db.conn() as c:
        rows = c.execute("SELECT key, value FROM mail_settings").fetchall()
    out = dict(_DEFAULTS)
    out.update({r["key"]: r["value"] for r in rows})
    return out


def _set_setting(key: str, value: str):
    with db.conn() as c:
        c.execute("INSERT INTO mail_settings(key,value) VALUES(?,?) "
                  "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                  (key, value))


def _hour_words(h: int) -> str:
    if h == 0:
        return "midnight"
    if h == 12:
        return "midday"
    return f"{h} in the morning" if h < 12 else f"{h - 12} in the evening"


def get_settings() -> dict:
    raw = _raw_settings()
    cfg = gmail_config()
    if cfg["configured"]:
        note = (f"Connected. ZeroTape sends real email from "
                f"{cfg['address']} through Gmail, and reads replies "
                "from the same inbox. The account and its app password "
                "live in the backend's .env file — they are never kept "
                "in this app or in the code.")
    elif cfg["address"] or cfg["password_set"]:
        note = ("Half connected: the .env file has "
                + ("an address but no app password" if cfg["address"]
                   else "an app password but no address")
                + ", so Gmail stays off until both are there. Until "
                  "then everything ZeroTape writes waits in the tray "
                  "and nothing is delivered.")
    else:
        note = ("Gmail is not connected yet. The ZeroTape Gmail "
                "account and an app password for it go in the "
                "backend's .env file (ZT_MAIL_ADDRESS and "
                "ZT_MAIL_APP_PASSWORD) — never in this app, never in "
                "the code. Until then everything ZeroTape writes "
                "waits in the tray and nothing is delivered.")
    return {
        "kill_switch": raw["kill_switch"] == "true",
        "daily_cap": int(raw["daily_cap"]),
        "quiet_start": int(raw["quiet_start"]),
        "quiet_end": int(raw["quiet_end"]),
        "quiet_words": (f"{_hour_words(int(raw['quiet_start']))} to "
                        f"{_hour_words(int(raw['quiet_end']))}"),
        "test_redirect": raw["test_redirect"],
        "transport": {
            "active": GMAIL_TRANSPORT if cfg["configured"] else None,
            "active_words": ("Real email through Gmail — each message "
                             "is sent to the person's own email "
                             "address." if cfg["configured"] else
                             "Nothing is being delivered — Gmail is "
                             "not connected yet, so mail waits in the "
                             "tray with its reason."),
            "gmail": {
                "sender": cfg["address"],
                "sender_name": cfg["sender_name"],
                "app_password_set": cfg["password_set"],
                "configured": cfg["configured"],
                "on": cfg["configured"],
                "poll_seconds": cfg["poll_seconds"],
                "note": note,
            },
        },
        "opted_out": sorted(opted_out_keys()),
    }


def update_settings(updates: dict, by_role: str) -> dict:
    """Change the mail switches. Every change is written into the
    proof chain, and held mail is tried again straight away — the
    settings are real, not labels."""
    changed = {}
    if updates.get("kill_switch") is not None:
        _set_setting("kill_switch", "true" if updates["kill_switch"] else "false")
        changed["kill_switch"] = bool(updates["kill_switch"])
    if updates.get("daily_cap") is not None:
        cap = max(0, min(50, int(updates["daily_cap"])))
        _set_setting("daily_cap", str(cap))
        changed["daily_cap"] = cap
    for key in ("quiet_start", "quiet_end"):
        if updates.get(key) is not None:
            _set_setting(key, str(max(0, min(23, int(updates[key])))))
            changed[key] = int(updates[key])
    if updates.get("test_redirect") is not None:
        addr = str(updates["test_redirect"]).strip()
        if not addr:
            _set_setting("test_redirect", "")
            changed["test_redirect_set"] = False
        elif re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", addr):
            _set_setting("test_redirect", addr)
            changed["test_redirect_set"] = True
        # A value that is not an email address is simply not applied —
        # the setting keeps whatever it held, and the caller can see
        # the unchanged value in the returned settings.
    if changed:
        db.audit_append({"kind": "mail_settings", "by_role": by_role, **changed})
        flush_outbox()
        process_pending_inbound()
    return get_settings()


# ---------------------------------------------------------------- opt-out

def opted_out_keys() -> set[str]:
    with db.conn() as c:
        rows = c.execute("SELECT person_key FROM mail_optouts").fetchall()
    return {r["person_key"] for r in rows}


def set_opt_out(key: str, on: bool, by_role: str) -> None:
    with db.conn() as c:
        if on:
            c.execute("INSERT OR IGNORE INTO mail_optouts VALUES(?,?)",
                      (key, db.now()))
        else:
            c.execute("DELETE FROM mail_optouts WHERE person_key=?", (key,))
    db.audit_append({"kind": "mail_opt_out", "person_key": key,
                     "person": display_name(key), "on": bool(on),
                     "by_role": by_role})
    if not on:
        flush_outbox()


# ---------------------------------------------------------------- transports

def _wire_subject(subject: str, thread_id: str) -> str:
    """The subject as it travels: the thread's own subject plus the
    bracketed thread reference — [ZT:mt-…] — so a plain Gmail reply
    carries the thread home even if every header is stripped."""
    subject = (subject or "A message from ZeroTape").strip()
    if "[ZT:" in subject:
        return subject
    return f"{subject} [ZT:{thread_id}]"


def build_wire_message(cfg: dict, *, to: str, subject: str, body: str,
                       message_key: str, in_reply_to: str | None = None,
                       references: list[str] | None = None) -> tuple[EmailMessage, str]:
    """Build the real email: from the ZeroTape account (under its
    sender name), identifying itself, threaded by Message-ID."""
    domain = cfg["address"].split("@")[-1] if "@" in cfg["address"] else "zerotape"
    rfc_id = f"<{message_key}.zerotape@{domain}>"
    msg = EmailMessage()
    msg["From"] = formataddr((cfg["sender_name"], cfg["address"]))
    msg["To"] = to
    msg["Subject"] = subject
    msg["Message-ID"] = rfc_id
    if in_reply_to:
        msg["In-Reply-To"] = in_reply_to
    refs = [r for r in (references or []) if r]
    if in_reply_to and in_reply_to not in refs:
        refs.append(in_reply_to)
    if refs:
        msg["References"] = " ".join(refs)
    msg.set_content(body)
    return msg, rfc_id


class GmailTransport:
    """THE transport: real email through Gmail — SMTP over TLS to
    smtp.gmail.com, signed in with the account's App Password (from
    the environment only). deliver() is only called once the tray
    has passed and Gmail is configured; any failure comes back as a
    plain-words hold reason, never an exception to the caller."""
    name = GMAIL_TRANSPORT

    def deliver(self, message: dict) -> dict:
        cfg = gmail_config()
        if not cfg["configured"]:
            return {"delivered": False, "transport": self.name,
                    "reason": "Gmail is not connected yet, so this "
                              "waits — nothing has been sent or "
                              "delivered anywhere."}
        wire, rfc_id = build_wire_message(
            cfg, to=message["to"],
            subject=_wire_subject(message.get("subject"), message["thread_id"]),
            body=message.get("body") or "", message_key=message["id"],
            in_reply_to=message.get("in_reply_to"),
            references=message.get("references"))
        try:
            with smtplib.SMTP(cfg["smtp_host"], cfg["smtp_port"],
                              timeout=30) as server:
                server.starttls()
                server.login(cfg["address"], cfg["password"])
                server.send_message(wire)
        except Exception as e:  # refused, unreachable, bad sign-in…
            return {"delivered": False, "transport": self.name,
                    "reason": "Gmail could not send this just now "
                              f"({str(e)[:110]}), so it waits in the "
                              "tray and will be tried again."}
        return {"delivered": True, "transport": self.name,
                "rfc_message_id": rfc_id, "sent_to": message["to"]}


TRANSPORTS = {GMAIL_TRANSPORT: GmailTransport()}


# ---------------------------------------------------------------- the tray

def _in_quiet_hours(now_utc: datetime, start: int, end: int) -> bool:
    if start == end:
        return False
    h = now_utc.hour
    if start < end:
        return start <= h < end
    return h >= start or h < end


def _sent_today(key: str, today: str) -> int:
    with db.conn() as c:
        r = c.execute("SELECT COUNT(*) n FROM mail_outbox WHERE "
                      "person_key=? AND status='sent' AND purpose<>'reply' "
                      "AND substr(created_at,1,10)=?",
                      (key, today)).fetchone()
    return r["n"]


def _consent_channels(key: str) -> list | None:
    """The channels a person agreed to at first sign-in (the real
    ecosystem's one-time consent), or None when no consent is on
    record for them — no row means this gate does not speak."""
    with db.conn() as c:
        r = c.execute("SELECT channels FROM contact_prefs WHERE person_key=?",
                      (key,)).fetchone()
    if not r:
        return None
    return db.jload(r["channels"], []) or []


def check_delivery(key: str, initiated: bool = True,
                   now_utc: datetime | None = None) -> tuple[bool, str | None]:
    """The tray checks, in order: the kill switch, the person's own
    opt-out, quiet hours, then the per-person daily cap (initiated
    mail only — a reply a person asked for is never capped). Returns
    (allowed, plain-words reason when held)."""
    now_utc = now_utc or datetime.now(timezone.utc)
    raw = _raw_settings()
    if raw["kill_switch"] == "true":
        return False, ("The kill switch is on — all mail is stopped "
                       "until it is switched off.")
    if key in opted_out_keys():
        return False, (f"{display_name(key)} has asked ZeroTape not to "
                       "write to them, so this waits.")
    consent = _consent_channels(key)
    if consent is not None and "mail" not in consent:
        return False, (f"{display_name(key)} chose not to be reached "
                       "by email when they first signed in, so this "
                       "waits.")
    start, end = int(raw["quiet_start"]), int(raw["quiet_end"])
    if _in_quiet_hours(now_utc, start, end):
        return False, (f"It is inside the quiet hours ({_hour_words(start)} "
                       f"to {_hour_words(end)}), so this waits until "
                       "they end.")
    if initiated:
        cap = int(raw["daily_cap"])
        if _sent_today(key, now_utc.date().isoformat()) >= cap:
            return False, (f"The daily limit of {cap} message"
                           f"{'s' if cap != 1 else ''} to one person "
                           "has been reached, so this waits until "
                           "tomorrow.")
    return True, None


def _resolve_recipient(key: str) -> tuple[str | None, str | None, str | None]:
    """Where a message to this person actually goes: (address,
    hold reason, the person's own address). The "send all test mail
    to" setting wins over the person's own address — every message
    is redirected to that one inbox while it is set. With no redirect
    and no address on the person's record, the message is held."""
    redirect = _raw_settings()["test_redirect"].strip()
    own = email_of(key)
    if redirect:
        return redirect, None, own
    if own:
        return own, None, own
    return None, "No email address for this person yet.", None


def _wire_body(body: str, key: str, redirected: bool, own: str | None) -> str:
    """Under test redirect, the intended recipient is named at the
    top of the message itself, so one inbox can hold every role's
    mail without any of it being mistaken for the tester's own."""
    if not redirected:
        return body
    where = own or "no email address written down yet"
    return (f"[Test mail — for {display_name(key)} ({where}). The "
            f"test setting sends all of ZeroTape's mail to this one "
            f"inbox.]\n\n" + body)


def _thread_references(thread_id: str) -> list[str]:
    """The RFC Message-IDs of a thread's messages, in order — the
    chain a reply email points back into."""
    with db.conn() as c:
        rows = c.execute("SELECT rfc_message_id FROM mail_messages "
                         "WHERE thread_id=? AND rfc_message_id IS NOT "
                         "NULL ORDER BY created_at, rowid",
                         (thread_id,)).fetchall()
    return [r["rfc_message_id"] for r in rows]


def _deliver_now(row: dict) -> dict:
    """One delivery attempt for an outbox row, in order: the tray
    checks (kill switch, opt-out, quiet hours, daily cap), then
    Gmail must be connected, then the person must have an address,
    then the send itself. Whatever stops it, the row keeps the
    reason in plain words and the hold is chained (a repeat attempt
    that fails the same way does not chain the same hold twice)."""
    oid, key = row["id"], row["person_key"]
    initiated = row["purpose"] != "reply"
    ok, reason = check_delivery(key, initiated=initiated)
    sent_to = None
    if ok and not gmail_config()["configured"]:
        ok, reason = False, ("Gmail is not connected yet, so this "
                             "waits — nothing has been sent or "
                             "delivered anywhere.")
    if ok:
        to, addr_reason, own = _resolve_recipient(key)
        if to is None:
            ok, reason = False, addr_reason
        else:
            with db.conn() as c:
                msg = c.execute("SELECT * FROM mail_messages WHERE id=?",
                                (row["message_id"],)).fetchone()
                thread = c.execute("SELECT * FROM mail_threads WHERE id=?",
                                   (row["thread_id"],)).fetchone()
            msg, thread = dict(msg), dict(thread)
            refs = _thread_references(row["thread_id"])
            redirected = bool(_raw_settings()["test_redirect"].strip())
            result = TRANSPORTS[GMAIL_TRANSPORT].deliver({
                "id": msg["id"], "thread_id": row["thread_id"],
                "to": to,
                "subject": msg.get("subject") or thread.get("subject"),
                "body": _wire_body(msg.get("body") or "", key,
                                   redirected, own),
                "in_reply_to": refs[-1] if refs else None,
                "references": refs})
            if result["delivered"]:
                sent_to = result["sent_to"]
                with db.conn() as c:
                    c.execute("UPDATE mail_messages SET "
                              "rfc_message_id=?, transport=? WHERE id=?",
                              (result["rfc_message_id"], GMAIL_TRANSPORT,
                               msg["id"]))
            else:
                ok, reason = False, result["reason"]
    status = "sent" if ok else "held"
    with db.conn() as c:
        c.execute("UPDATE mail_outbox SET status=?, reason=?, "
                  "transport=?, sent_to=?, decided_at=? WHERE id=?",
                  (status, None if ok else reason, GMAIL_TRANSPORT,
                   sent_to, db.now(), oid))
    base = {"thread_id": row["thread_id"], "message_id": row["message_id"],
            "person_key": key, "person": display_name(key),
            "purpose": row["purpose"], "transport": GMAIL_TRANSPORT}
    if ok:
        db.audit_append({"kind": "mail_sent", **base, "sent_to": sent_to,
                         "after_hold": not row.get("_new", False)})
    elif row.get("_new") or row.get("reason") != reason:
        db.audit_append({"kind": "mail_held", **base, "reason": reason})
    return {"id": oid, "status": status, "reason": reason,
            "transport": GMAIL_TRANSPORT, "sent_to": sent_to}


def _dispatch(thread_id: str, message_id: str, key: str, purpose: str,
              initiated: bool) -> dict:
    oid = f"mo-{uuid.uuid4().hex[:8]}"
    with db.conn() as c:
        c.execute("INSERT INTO mail_outbox(id, thread_id, message_id, "
                  "person_key, purpose, status, reason, transport, "
                  "sent_to, created_at, decided_at) "
                  "VALUES(?,?,?,?,?,'held',NULL,?,NULL,?,?)",
                  (oid, thread_id, message_id, key, purpose,
                   GMAIL_TRANSPORT, db.now(), db.now()))
        row = dict(c.execute("SELECT * FROM mail_outbox WHERE id=?",
                             (oid,)).fetchone())
    row["_new"] = True
    return _deliver_now(row)


def flush_outbox() -> dict:
    """Try every held message again (after a settings change, an
    address being written down, an opt-out being lifted, or on
    request). A message that still cannot go keeps its fresh
    reason."""
    with db.conn() as c:
        rows = [dict(r) for r in c.execute(
            "SELECT * FROM mail_outbox WHERE status='held' "
            "ORDER BY created_at").fetchall()]
    sent = still = 0
    for r in rows:
        out = _deliver_now(r)
        if out["status"] == "sent":
            sent += 1
        else:
            still += 1
    return {"sent_now": sent, "still_held": still}


# ---------------------------------------------------------------- threads

def _thread_row(tid: str) -> dict | None:
    with db.conn() as c:
        r = c.execute("SELECT * FROM mail_threads WHERE id=?", (tid,)).fetchone()
    return dict(r) if r else None


def _find_thread(key: str, purpose: str, about: str) -> dict | None:
    with db.conn() as c:
        r = c.execute("SELECT * FROM mail_threads WHERE person_key=? AND "
                      "purpose=? AND about=? AND status='open'",
                      (key, purpose, about)).fetchone()
    return dict(r) if r else None


def _get_or_create_thread(key: str, purpose: str, about: str,
                          subject: str) -> dict:
    found = _find_thread(key, purpose, about)
    if found:
        return found
    tid = f"mt-{uuid.uuid4().hex[:8]}"
    with db.conn() as c:
        c.execute("INSERT INTO mail_threads VALUES(?,?,?,?,?,?,?,?,?)",
                  (tid, key, subject, purpose, about, "open", None,
                   db.now(), db.now()))
    return _thread_row(tid)


def _add_message(thread_id: str, direction: str, author: str,
                 subject: str | None, body: str, facts: dict | None,
                 writer: str, transport: str,
                 gmail_id: str | None = None,
                 rfc_message_id: str | None = None,
                 processed: bool = True) -> dict:
    mid = f"mm-{uuid.uuid4().hex[:8]}"
    with db.conn() as c:
        c.execute("INSERT INTO mail_messages(id, thread_id, direction, "
                  "author, subject, body, facts, writer, transport, "
                  "is_read, created_at, gmail_id, rfc_message_id, "
                  "processed) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                  (mid, thread_id, direction, author, subject, body,
                   db.jdump(facts or {}), writer, transport,
                   1 if direction == "in" else 0, db.now(), gmail_id,
                   rfc_message_id, 1 if processed else 0))
        c.execute("UPDATE mail_threads SET updated_at=? WHERE id=?",
                  (db.now(), thread_id))
    with db.conn() as c:
        r = c.execute("SELECT * FROM mail_messages WHERE id=?", (mid,)).fetchone()
    return dict(r)


def thread_messages(thread_id: str, visible_only: bool = False) -> list[dict]:
    """All of a thread's messages, in order. (In beta.26 a held
    message was hidden from its recipient's mailbox; there is no
    in-app mailbox any more — the mirror is oversight, and it shows
    everything, held mail included, with its delivery state.)"""
    with db.conn() as c:
        rows = c.execute("SELECT * FROM mail_messages WHERE thread_id=? "
                         "ORDER BY created_at, rowid", (thread_id,)).fetchall()
    out = []
    for r in rows:
        d = dict(r)
        d["facts"] = db.jload(d["facts"], {})
        d["is_read"] = bool(d["is_read"])
        out.append(d)
    return out


def _delivery_by_message(thread_id: str) -> dict[str, dict]:
    with db.conn() as c:
        rows = c.execute("SELECT * FROM mail_outbox WHERE thread_id=?",
                         (thread_id,)).fetchall()
    return {r["message_id"]: {"status": r["status"], "reason": r["reason"],
                              "sent_to": r["sent_to"],
                              "transport": r["transport"]}
            for r in rows}


def thread_view(thread: dict, mark_read: bool = False) -> dict:
    """The oversight mirror of one thread: every message, with the
    delivery state of each outgoing one (sent — and to which
    address — or held, and why)."""
    msgs = thread_messages(thread["id"])
    delivery = _delivery_by_message(thread["id"])
    for m in msgs:
        if m["direction"] == "out":
            m["delivery"] = delivery.get(m["id"])
    return {"id": thread["id"], "person_key": thread["person_key"],
            "person": display_name(thread["person_key"]),
            "person_email": email_of(thread["person_key"]),
            "role": role_of(thread["person_key"]),
            "subject": thread["subject"], "purpose": thread["purpose"],
            "about": thread["about"], "status": thread["status"],
            "has_pending": bool(thread.get("pending")),
            "created_at": thread["created_at"],
            "updated_at": thread["updated_at"], "messages": msgs}


def list_all_threads() -> list[dict]:
    """The oversight mirror's thread list: every thread ZeroTape has
    opened with anyone, newest activity first — including threads
    whose mail is still held (oversight is exactly where held mail
    must be visible)."""
    with db.conn() as c:
        rows = c.execute("SELECT * FROM mail_threads ORDER BY "
                         "updated_at DESC").fetchall()
    out = []
    for r in rows:
        msgs = thread_messages(r["id"])
        if not msgs:
            continue
        last = msgs[-1]
        out.append({"id": r["id"], "person_key": r["person_key"],
                    "person": display_name(r["person_key"]),
                    "person_email": email_of(r["person_key"]),
                    "role": role_of(r["person_key"]),
                    "subject": r["subject"], "purpose": r["purpose"],
                    "about": r["about"],
                    "preview": (last["body"] or "")[:110],
                    "last_from": ("ZeroTape" if last["direction"] == "out"
                                  else display_name(r["person_key"])),
                    "messages_count": len(msgs),
                    "updated_at": r["updated_at"],
                    "transport": last["transport"]})
    return out


def outbox_view() -> list[dict]:
    with db.conn() as c:
        rows = c.execute("SELECT o.*, m.subject AS subject FROM mail_outbox o "
                         "LEFT JOIN mail_messages m ON m.id=o.message_id "
                         "ORDER BY o.created_at DESC").fetchall()
    return [{"id": r["id"], "thread_id": r["thread_id"],
             "person_key": r["person_key"],
             "person": display_name(r["person_key"]),
             "person_email": email_of(r["person_key"]),
             "purpose": r["purpose"], "subject": r["subject"],
             "status": r["status"], "reason": r["reason"],
             "transport": r["transport"], "sent_to": r["sent_to"],
             "created_at": r["created_at"],
             "decided_at": r["decided_at"]} for r in rows]


# ---------------------------------------------------------------- the pack

MONTHS = ["January", "February", "March", "April", "May", "June", "July",
          "August", "September", "October", "November", "December"]


def _dw(iso: str | None) -> str:
    if not iso:
        return "an unknown date"
    try:
        d = date.fromisoformat(str(iso)[:10])
    except Exception:
        return str(iso)
    out = f"{d.day} {MONTHS[d.month - 1]}"
    if d.year != date.today().year:
        out += f" {d.year}"
    return out


def build_pack(key: str, thread: dict | None = None) -> dict:
    """The per-person context pack: who they are, their point of view,
    what is pending with them, past decisions about them, and — when a
    thread is given — what has already been said in it. Everything in
    it comes from the real record."""
    role = role_of(key)
    pack: dict = {"person_key": key, "name": display_name(key), "role": role}
    lines = [f"Name: {pack['name']}"]
    if role == "student":
        row = _student_row(key.split(":", 1)[1])
        pack["student_id"] = row["id"] if row else None
        if row:
            lines.append(f"Point of view: a student in the {row['cohort']} "
                         f"class, studying {', '.join(db.jload(row['modules'], []))}. "
                         "They see their own work only.")
            with db.conn() as c:
                dls = c.execute("SELECT * FROM deadlines WHERE student_id=? "
                                "AND due_date>=? ORDER BY due_date LIMIT 3",
                                (row["id"], date.today().isoformat())).fetchall()
            if dls:
                pack["next_deadlines"] = [
                    {"title": d["title"], "module": d["module"],
                     "due": d["due_date"]} for d in dls]
                lines.append("Their next deadlines: " + "; ".join(
                    f"{d['title']} ({d['module']}) — {_dw(d['due_date'])}"
                    for d in dls) + ".")
            settled = [ct for ct in negotiation.list_contracts()
                       if (ct["params"] or {}).get("student") == row["id"]
                       and ct["status"] in ("COMMITTED", "REJECTED")]
            if settled:
                pack["decisions_about_them"] = len(settled)
                lines.append(f"Decisions about them on the record: "
                             f"{len(settled)} settled.")
    else:
        person = _person_row(key.split(":", 1)[1]) if key.startswith("person:") else None
        if person:
            dept = departments_service.get_department(person["department_id"])
            pack["department"] = dept["name"] if dept else None
            if role == "teacher":
                lines.append(f"Point of view: the teacher of "
                             f"{_subjects_of(person['id'])}. They see the "
                             "classes they teach.")
            elif role == "mentor":
                lines.append("Point of view: a class mentor. They see "
                             "their class and the classes they teach.")
            elif role == "dean":
                lines.append("Point of view: the Dean. They see the whole "
                             "department, kept clean and simple.")
            elif role == "assistant":
                lines.append("Point of view: the Dean's Assistant. They "
                             "see the department and the office work — "
                             "paperwork, events, and helping students find "
                             "the right person.")
        with db.conn() as c:
            tasks = c.execute("SELECT title FROM tasks WHERE owner_role=? "
                              "AND status NOT IN ('Done','Cancelled') "
                              "LIMIT 3", (role,)).fetchall()
        if tasks:
            lines.append("Open work with them: " + "; ".join(
                f"“{t['title']}”" for t in tasks) + ".")
    if thread:
        history = thread_messages(thread["id"], visible_only=False)
        said = []
        for m in history[-6:]:
            who = "ZeroTape" if m["direction"] == "out" else pack["name"]
            said.append(f"{who}: {(m['body'] or '')[:280]}")
        if said:
            pack["thread_history"] = said
            lines.append("This thread so far:\n" + "\n".join(said))
    pack["lines"] = lines
    return pack


def _subjects_of(person_id: str) -> str:
    with db.conn() as c:
        rows = c.execute("SELECT module_id FROM subject_teachers WHERE "
                         "person_id=? ORDER BY module_id", (person_id,)).fetchall()
    return ", ".join(r["module_id"] for r in rows) or "their subjects"


# ---------------------------------------------------------------- the writer

WRITER_SYSTEM = """You are ZeroTape, the university's own system, writing one personal email to one person. The email is sent to the person's own email inbox.

Your voice: warm, plain and clear. Simple words, written out in full — no short forms a reader would have to decode. Short: a subject line and two or three short paragraphs at most. You write to this one person about their own situation — never a form letter.

The law you keep:
- Use ONLY the facts in the FACTS block, plus the context pack. Never invent a name, a number, a date, a decision or a promise that is not there.
- If this is the first message in the thread, say plainly near the start that you are ZeroTape, the university's system, and why you are writing.
- Never promise a mark, a grade or an outcome. Never threaten. Never settle discipline, and never call anyone's work copied — when the facts are about work that looks alike, they are evidence for a person to look at, and you say exactly that.
- A banned trait (who a student is, where they are from, their health, their background) never shapes who is written to or how — you write from the facts about the work only.
- End with one clear, kind next step, and an invitation to reply here.

Return ONLY a JSON object: {"subject": "...", "body": "..."} — the body in plain paragraphs, no markdown."""


def _provider():
    try:
        p = ai_provider.get_provider()
    except Exception:
        return None
    if getattr(p, "name", "") == "local_deterministic":
        return None
    return p


def _chat(system: str, user: str) -> str | None:
    p = _provider()
    if p is None:
        return None
    try:
        out = p.chat(system, user)
    except (ProviderError, Exception):
        return None
    out = (out or "").strip()
    if not out:
        return None
    try:
        db.audit_append({"kind": "ai_trace", "event": "mail_writer",
                         "provider": getattr(p, "name", "unknown"),
                         "model": getattr(p, "model", "unknown"),
                         "prompt_tokens": getattr(p, "last_prompt_tokens", None),
                         "completion_tokens": getattr(p, "last_completion_tokens", None),
                         "cost_usd": estimate_cost_usd(
                             getattr(p, "last_prompt_tokens", None),
                             getattr(p, "last_completion_tokens", None)),
                         "policy_version": POLICY["policy_version"],
                         "parse_status": "ok"})
    except Exception:
        pass
    return out


def _fact_lines(facts: dict) -> list[str]:
    return [f"{k}: {v}" for k, v in facts.items()
            if isinstance(v, (str, int, float)) and v]


def write_message(purpose: str, key: str, facts: dict, pack: dict,
                  first_in_thread: bool) -> tuple[str, str, str]:
    """Compose one message: (subject, body, writer) where writer is
    "ai" when the provider wrote it, or "floor" when the built-in
    wording did — the record always says which. Facts fixed, words
    new: with a provider every person gets their own text; the floor
    varies honestly by person and purpose from its small set."""
    user = ("CONTEXT PACK:\n" + "\n".join(pack["lines"])
            + "\n\nFACTS (use only these):\n"
            + "\n".join("- " + line for line in _fact_lines(facts))
            + f"\n\nThis is {'the first message in a new thread' if first_in_thread else 'a further message in an open thread'}. "
              "Write the email now, as JSON.")
    raw = _chat(WRITER_SYSTEM, user)
    if raw:
        subject = body = None
        try:
            start, end = raw.find("{"), raw.rfind("}")
            if start != -1:
                parsed = db.jload(raw[start:end + 1], {})
                subject = (parsed.get("subject") or "").strip()
                body = (parsed.get("body") or "").strip()
        except Exception:
            subject = body = None
        if body:
            return subject or _floor_subject(purpose, facts), body, "ai"
        if len(raw) > 40 and "{" not in raw:
            return _floor_subject(purpose, facts), raw, "ai"
    subject, body = _floor_message(purpose, key, facts, first_in_thread)
    return subject, body, "floor"


_IDENTITY = ("I am ZeroTape, the university's system — I am writing "
             "because I keep watch over the work here, and something "
             "in it concerns you.")


def _floor_subject(purpose: str, facts: dict) -> str:
    if purpose == "course_line_teacher":
        return f"{facts.get('module', 'A course')} needs your eye"
    if purpose == "course_line_student":
        return f"A note about {facts.get('module', 'your course')}"
    if purpose == "decision_settled":
        return "A decision you were part of has been settled"
    if purpose == "deadline_reminder":
        return f"Coming up: {facts.get('title', 'a deadline')}"
    if purpose == "deadline_close_teacher":
        return f"Coming up: {facts.get('title', 'a deadline')}"
    if purpose == "failing_count_teacher":
        return f"{facts.get('module', 'A course')} needs your eye"
    if purpose == "evidence_flag":
        return "Some work needs a person's eye"
    if purpose == "role_key_delivery":
        return "Your ZeroTape key"
    return "A message from ZeroTape"


def _pick(key: str, purpose: str, about: str, variants: list):
    seed = sum((i + 1) * ord(ch) for i, ch in
               enumerate(f"{key}|{purpose}|{about}"))
    return variants[seed % len(variants)]


def _floor_message(purpose: str, key: str, facts: dict,
                   first_in_thread: bool) -> tuple[str, str]:
    f = facts
    _name = (f.get('first_name') or '').strip()
    hello = f"Hello {_name}," if _name else "Hello,"
    ident = (_IDENTITY + "\n\n") if first_in_thread else ""
    if purpose == "course_line_teacher":
        body = _pick(key, purpose, f.get("module", ""), [
            f"{hello}\n\n{ident}{f['module']} ({f['module_name']}) has crossed its line: "
            f"{f['fail_clause']}. {f['done_words']}\n\n"
            "The students who are slipping have each had a word from me as well, "
            "in their own terms. If you open the course page you will see who is "
            "waiting on whom. Reply here if you would like anything arranged.",
            f"{hello}\n\n{ident}I am writing about {f['module']} ({f['module_name']}). "
            f"{f['fail_clause'].capitalize()} now — past the line the "
            f"department set. {f['done_words']}\n\n"
            "Nothing here needs a rushed answer. The course page holds the detail, "
            "and you can simply reply to this message if something should happen next.",
        ])
        return _floor_subject(purpose, f), body
    if purpose == "course_line_student":
        body = _pick(key, purpose, f.get("module", ""), [
            f"{hello}\n\n{ident}I have been looking at {f['module']} "
            f"({f['module_name']}), and I can see it has been a hard stretch — "
            "your marks there have slipped, and I wanted you to hear it from me "
            f"early, while there is plenty that can still be done. {f['help_words']}\n\n"
            "You do not have to carry this alone, and nothing about this message "
            "changes any mark. If you reply here, I will read it in full and "
            "answer in context.",
            f"{hello}\n\n{ident}This is about {f['module']} ({f['module_name']}). "
            "Your recent work there has dipped, so I am writing while there is "
            f"still time to steady it. {f['help_words']}\n\n"
            "There is no trouble in this message — only an early word and an "
            "open door. Reply here whenever you are ready, and we will work "
            "out the next step together.",
        ])
        return _floor_subject(purpose, f), body
    if purpose == "decision_settled":
        body = _pick(key, purpose, f.get("contract_id", ""), [
            f"{hello}\n\n{ident}The ask to {f['ask_words']} has been settled: "
            f"{f['outcome_words']}. It is on the record"
            f"{' (receipt ' + f['receipt'] + ')' if f.get('receipt') else ''}, "
            "and anyone it touches can read exactly how it was decided.\n\n"
            "If you think it was decided wrongly, reply here and tell me why — "
            "a person will look at it again.",
            f"{hello}\n\n{ident}A decision that touches you is now settled. "
            f"The ask to {f['ask_words']} {f['outcome_words']}. "
            f"{'The receipt for it is ' + f['receipt'] + '. ' if f.get('receipt') else ''}"
            "The full record of who said what sits behind it, and you are "
            "welcome to read it.\n\nReply here if you would like it opened up, "
            "or if you think it should be looked at again.",
        ])
        return _floor_subject(purpose, f), body
    if purpose == "deadline_reminder":
        body = _pick(key, purpose, f.get("deadline_id", ""), [
            f"{hello}\n\n{ident}This is a gentle word about {f['title']} "
            f"({f['module']}), which is due on {f['due_words']} — "
            f"{f['days_words']}. It carries {f['weight']} out of 100 of the "
            "course's marks.\n\nIf anything is in the way, reply here and "
            "tell me — asking early is always the strongest move.",
            f"{hello}\n\n{ident}Just a note so nothing slips: {f['title']} "
            f"for {f['module']} falls on {f['due_words']} ({f['days_words']}).\n\n"
            "If you are on top of it, no need to reply at all. If you are "
            "not, write back here and we will look at what can be done.",
        ])
        return _floor_subject(purpose, f), body
    if purpose == "deadline_close_teacher":
        body = _pick(key, purpose, f.get("module", ""), [
            f"{hello}\n\n{ident}This is an early word about {f['title']} "
            f"({f['module']}), which is due on {f['due_words']} — "
            f"{f['days_words']}. {f['below_count']} "
            f"{'student is' if f['below_count'] == 1 else 'students are'} "
            "below the pass line in this course on the record as it "
            "stands, so this one may land hard.\n\nThe students below "
            "the line have each had a word from me as well. Nothing is "
            "needed from you this moment — I am flagging it while there "
            "is still time to act. Reply here if you would like "
            "anything arranged.",
            f"{hello}\n\n{ident}Flagging this while it can still be "
            f"helped: {f['title']} ({f['module']}) falls on "
            f"{f['due_words']} ({f['days_words']}), and "
            f"{f['below_count']} "
            f"{'student is' if f['below_count'] == 1 else 'students are'} "
            "below the pass line in the course.\n\nEach of those "
            "students has heard from me in their own terms. If a word "
            "from you would help, reply here and I will carry it.",
        ])
        return _floor_subject(purpose, f), body
    if purpose == "failing_count_teacher":
        body = _pick(key, purpose, f.get("module", ""), [
            f"{hello}\n\n{ident}I am writing about {f['module']} "
            f"({f['module_name']}). {f['count']} students are below the "
            f"pass line in it now — more than the {f['limit']} the "
            f"watch is set to catch. {f['done_words']}\n\nNothing here "
            "needs a rushed answer. The course page holds who is "
            "slipping, and you can simply reply to this message if "
            "something should happen next.",
            f"{hello}\n\n{ident}This is about {f['module']} "
            f"({f['module_name']}). The number of students below the "
            f"pass line there has reached {f['count']}, past the watch "
            f"line of {f['limit']}. {f['done_words']}\n\nThe course "
            "page shows the detail. Reply here if you would like "
            "anything arranged for the students who are slipping.",
        ])
        return _floor_subject(purpose, f), body
    if purpose == "evidence_flag":
        body = _pick(key, purpose, f.get("job_id", ""), [
            f"{hello}\n\n{ident}A check of submitted work has finished, and "
            f"{f['flagged']} pair{'s' if f['flagged'] != 1 else ''} out of "
            f"{f['checked']} checked crossed the line where a person should "
            f"look. The closest pair is {f['pair_words']}. {f['scores_words']}\n\n"
            "Please hear this exactly as it is meant: this is evidence to "
            "look at, not a decision about anyone. The usual next step is "
            "a short talk with the students involved, where they explain "
            "their work. The full comparison waits on the Check work page.",
            f"{hello}\n\n{ident}The latest comparison of student work is "
            f"ready. Of {f['checked']} pairs checked, {f['flagged']} crossed "
            f"the line for a closer look — the closest is {f['pair_words']}. "
            f"{f['scores_words']}\n\nNothing has been decided about anyone, "
            "and nothing will be by a machine. When you have a moment, the "
            "Check work page holds the pair side by side; a short talk with "
            "the students is the usual way to understand it.",
        ])
        return _floor_subject(purpose, f), body
    body = (f"{hello}\n\n{ident}I am writing with a short update from the "
            "record. Reply here and I will answer in context.")
    return _floor_subject(purpose, f), body


# ---------------------------------------------------------------- sending

def compose_and_send(key: str, purpose: str, about: str,
                     facts: dict) -> dict | None:
    """Write one initiated message to one person and put it through
    the tray. Returns the outbox result, or None when this person has
    already been written to about this exact thing."""
    thread = _get_or_create_thread(key, purpose, about,
                                   _floor_subject(purpose, facts))
    existing = thread_messages(thread["id"], visible_only=False)
    if any(m["direction"] == "out" for m in existing):
        return None
    pack = build_pack(key, thread)
    subject, body, writer = write_message(purpose, key, facts, pack,
                                          first_in_thread=not existing)
    if subject and subject != thread["subject"]:
        with db.conn() as c:
            c.execute("UPDATE mail_threads SET subject=? WHERE id=?",
                      (subject, thread["id"]))
    msg = _add_message(thread["id"], "out", "zerotape", subject, body,
                       facts, writer, GMAIL_TRANSPORT)
    out = _dispatch(thread["id"], msg["id"], key, purpose, initiated=True)
    return {"thread_id": thread["id"], "message_id": msg["id"], **out}


def deliver_role_key(key: str, *, key_id: str, key_text: str,
                     first_name: str, role_words: str, scope_words: str,
                     expires_words: str) -> dict:
    """Send a person their role key (real ecosystem, 2026-11-27).

    This letter is composed HERE, word for word, and never by the
    writing provider: the key must arrive exactly as it was
    generated, character for character, or it will not work. It
    still travels through the tray like every other letter — kill
    switch, opt-out, quiet hours and the daily cap all apply — and
    the outbox row says plainly where it went or why it waits."""
    purpose = "role_key_delivery"
    facts = {"key_id": key_id, "role_words": role_words,
             "scope_words": scope_words, "expires_words": expires_words}
    subject = _floor_subject(purpose, facts)
    hello = f"Hello {first_name}," if first_name else "Hello,"
    body = (
        f"{hello}\n\n{_IDENTITY}\n\n"
        f"Your key is ready. It gives you the part of {role_words} "
        f"in {scope_words}. After you sign in to ZeroTape, choose "
        "\"I have a key\" and type the key exactly as it stands "
        "here:\n\n"
        f"    {key_text}\n\n"
        "The key works once, for your sign-in only, and it stops "
        f"working {expires_words}. Nothing about your part is live "
        "until you enter it.\n\n"
        "If you did not ask for this key, you can ignore this "
        "letter — nothing has been opened for anyone, and the key "
        "will simply run out.")
    thread = _get_or_create_thread(key, purpose, f"role-key:{key_id}",
                                   subject)
    msg = _add_message(thread["id"], "out", "zerotape", subject, body,
                       facts, "floor", GMAIL_TRANSPORT)
    out = _dispatch(thread["id"], msg["id"], key, purpose, initiated=True)
    return {"thread_id": thread["id"], "message_id": msg["id"], **out}


# ---------------------------------------------------------------- initiators

def _module_facts(module: dict) -> dict:
    settled = [c for c in negotiation.list_contracts()
               if (c["params"] or {}).get("module") == module["id"]
               and c["status"] in ("COMMITTED", "REJECTED")]
    if settled:
        last = settled[-1]
        done = (f"So far the helpers have settled {len(settled)} decision"
                f"{'s' if len(settled) != 1 else ''} about this course; the "
                f"most recent was the ask to {action_words(last['action'])}, "
                f"which {status_word(last['status'])}.")
    else:
        done = ("The helpers are watching it with me, and help is being "
                "arranged for the students who are slipping.")
    total = module["students"] or 0
    from . import watchers as _watchers
    _eff = _watchers.effective_below(module["id"])
    below = _eff if _eff is not None else round((module["fail_rate"] or 0) * total)
    _rate = (_eff / total) if (_eff is not None and total) else (module["fail_rate"] or 0)
    # The letter's own sentence counts students in words (beta.43.1 —
    # the beta.37 law swept to this remainder): a fail rate is not
    # "34 out of 100 students". fail_out/limit_out stay in the facts
    # as the raw numbers the writing provider is grounded on.
    fail_clause = (f"{count_words(below)} of {count_words(total)} "
                   f"students are failing it" if total
                   else "students are failing it")
    return {"module": module["id"], "module_name": module["name"],
            "fail_out": round(_rate * 100),
            "limit_out": round((module["threshold"] or 0) * 100),
            "fail_clause": fail_clause,
            "students": module["students"], "done_words": done}


def _course_line_candidates() -> list[tuple[str, str, str, dict]]:
    out = []
    with db.conn() as c:
        modules = [dict(r) for r in
                   c.execute("SELECT * FROM modules ORDER BY id").fetchall()]
    for m in modules:
        if (m["fail_rate"] or 0) <= (m["threshold"] or 0):
            continue
        facts = _module_facts(m)
        teacher = departments_service.teacher_of(m["id"])
        if teacher:
            out.append((person_key(teacher["id"]), "course_line_teacher",
                        f"module:{m['id']}",
                        {**facts, "first_name": ""}))
        with db.conn() as c:
            students = [dict(r) for r in c.execute(
                "SELECT * FROM students WHERE grade_drop_pct>=10 "
                "ORDER BY id").fetchall()]
        for s in students:
            if m["id"] not in db.jload(s["modules"], []):
                continue
            mentor = departments_service.mentor_for_student(s["id"])
            near = _nearest_deadline(s["id"], m["id"])
            help_words = (
                f"Help is already being arranged, and your class mentor"
                f"{' (' + mentor['name'] + ')' if mentor else ''} knows the "
                f"shape of it. Your next piece of work there is {near}."
                if near else
                f"Help is already being arranged, and your class mentor"
                f"{' (' + mentor['name'] + ')' if mentor else ''} knows the "
                "shape of it.")
            out.append((student_key(s["id"]), "course_line_student",
                        f"module:{m['id']}",
                        {**facts, "first_name": s["alias"],
                         "help_words": help_words}))
    return out


def _nearest_deadline(student_id: str, module: str) -> str | None:
    with db.conn() as c:
        r = c.execute("SELECT * FROM deadlines WHERE student_id=? AND "
                      "module=? AND due_date>=? ORDER BY due_date LIMIT 1",
                      (student_id, module, date.today().isoformat())).fetchone()
    if not r:
        return None
    return f"{r['title']}, due on {_dw(r['due_date'])}"


def _decision_candidates() -> list[tuple[str, str, str, dict]]:
    out = []
    for c in negotiation.list_contracts():
        if c["status"] not in ("COMMITTED", "REJECTED"):
            continue
        params = c["params"] or {}
        ask = terms_words(c["action"], params) or action_words(c["action"])
        outcome = ("was agreed and carried out" if c["status"] == "COMMITTED"
                   else "was not agreed, so nothing was changed")
        facts = {"contract_id": c["contract_id"],
                 "ask_words": ask, "outcome_words": outcome,
                 "receipt": c["receipt"] if isinstance(c.get("receipt"), str)
                 else ""}
        about = f"contract:{c['contract_id']}"
        sid = params.get("student")
        if sid and _student_row(sid):
            row = _student_row(sid)
            out.append((student_key(sid), "decision_settled", about,
                        {**facts, "first_name": row["alias"]}))
        module = params.get("module")
        if module:
            teacher = departments_service.teacher_of(module)
            if teacher:
                out.append((person_key(teacher["id"]), "decision_settled",
                            about, {**facts, "first_name": ""}))
    return out


def _deadline_candidates() -> list[tuple[str, str, str, dict]]:
    out = []
    today = date.today()
    horizon = (today + timedelta(days=3)).isoformat()
    with db.conn() as c:
        rows = c.execute("SELECT * FROM deadlines WHERE due_date>=? AND "
                         "due_date<=? ORDER BY due_date",
                         (today.isoformat(), horizon)).fetchall()
    for d in rows:
        student = _student_row(d["student_id"])
        if not student:
            continue
        days = (date.fromisoformat(d["due_date"]) - today).days
        days_words = ("that is today" if days == 0 else
                      "that is tomorrow" if days == 1 else
                      f"that is in {days} days")
        out.append((student_key(d["student_id"]), "deadline_reminder",
                    f"deadline:{d['id']}",
                    {"deadline_id": d["id"], "title": d["title"],
                     "module": d["module"], "due_words": _dw(d["due_date"]),
                     "days_words": days_words, "weight": d["weight_pct"],
                     "first_name": student["alias"]}))
    return out


_SCORE_WORDS = {"text_similarity": "how the wording matches",
                "code_similarity": "how the code matches",
                "ast_similarity": "how the code is built",
                "notebook_similarity": "how the notebook matches"}


def _evidence_candidates() -> list[tuple[str, str, str, dict]]:
    out = []
    with db.conn() as c:
        jobs = [dict(r) for r in
                c.execute("SELECT * FROM evidence_jobs WHERE status='open' "
                          "ORDER BY created_at").fetchall()]
    teachers = _people_by_role("teacher")
    for j in jobs:
        result = db.jload(j["pairs"], {})
        flagged = result.get("pairs_flagged") or 0
        if not flagged:
            continue
        top = (result.get("pairs") or [None])[0]
        pair_words = "two pieces of work"
        scores_words = ""
        if top:
            pair_words = (f"the work of {top.get('a', 'one student')} and "
                          f"{top.get('b', 'another student')}")
            bits = []
            for k, words in _SCORE_WORDS.items():
                if k in top:
                    bits.append(f"{words}: {round(top[k] * 100)} out of 100")
            if bits:
                scores_words = ("The measures, kept separate as they "
                                "always are — " + "; ".join(bits) + ".")
        facts = {"job_id": j["id"], "flagged": flagged,
                 "checked": result.get("pairs_checked") or 0,
                 "pair_words": pair_words, "scores_words": scores_words,
                 "first_name": ""}
        for t in teachers:
            out.append((person_key(t["id"]), "evidence_flag",
                        f"evidence:{j['id']}", facts))
    return out


def run_initiators() -> dict:
    """One pass of the watchers: anything the system has seen that a
    person should hear about, written to them in their own words and
    put through the tray. Idempotent — a person is never written to
    twice about the same thing."""
    created = sent = held = 0
    details = []
    for finder in (_course_line_candidates, _decision_candidates,
                   _deadline_candidates, _evidence_candidates):
        for key, purpose, about, facts in finder():
            result = compose_and_send(key, purpose, about, facts)
            if result is None:
                continue
            created += 1
            if result["status"] == "sent":
                sent += 1
            else:
                held += 1
            details.append({"person": display_name(key), "purpose": purpose,
                            "about": about, "status": result["status"],
                            "reason": result["reason"]})
    db.audit_append({"kind": "mail_check", "created": created,
                     "sent": sent, "held": held})
    return {"created": created, "sent": sent, "held": held,
            "details": details}


# ---------------------------------------------------------------- replies

_YES = re.compile(r"^\s*(yes|yeah|yep|ok|okay|sure|go ahead|do it|"
                  r"please do|confirmed)\b", re.I)
_NO = re.compile(r"^\s*(no|nope|not now|leave it|don'?t|do not|stop)\b", re.I)

_CONVERSATION_INTENTS = {"general_knowledge", "conversation", "casual"}


def _turns_words(turns: list[dict], kinds: tuple[str, ...]) -> list[str]:
    return [t.get("say") or "" for t in turns if t.get("type") in kinds]


def _thread_topic_words(thread: dict, first_facts: dict) -> str:
    f = first_facts or {}
    if f.get("title"):
        return f"“{f['title']}”"
    if f.get("module"):
        return f"{f['module']} ({f.get('module_name', 'the course')})"
    if f.get("contract_id"):
        return "the decision we wrote about"
    if f.get("job_id"):
        return "the work that was checked"
    return "what we have been writing about"


def _compose_thread_reply(thread: dict, text: str, role: str,
                          pack: dict) -> tuple[str, str]:
    """Answer a conversational reply IN CONTEXT: the provider reads
    the whole thread and the person's pack. With no provider, the
    honest floor still stands on the thread's own facts — it names
    what the thread is about and what was already said, rather than
    pretending the thread does not exist. Returns (body, writer)."""
    user = ("CONTEXT PACK:\n" + "\n".join(pack["lines"])
            + "\n\nThe person has just replied in this mail thread. "
              "Answer them in context — what they say now is about what "
              "came before. If they ask for an action, do not promise "
              "it here; say it will be checked and confirmed through "
              "the proper path. Keep the reply short and warm.\n\n"
              f"Their reply: {text}")
    out = _chat(WRITER_SYSTEM, user)
    if out:
        try:
            start, end = out.find("{"), out.rfind("}")
            if start != -1:
                parsed = db.jload(out[start:end + 1], {})
                if parsed.get("body"):
                    return parsed["body"].strip(), "ai"
        except Exception:
            pass
        if "{" not in out:
            return out, "ai"
    msgs = thread_messages(thread["id"], visible_only=False)
    first = next((m for m in msgs if m["direction"] == "out"), None)
    facts = (first or {}).get("facts") or {}
    topic = _thread_topic_words(thread, facts)
    return (f"Thank you for writing back. This thread is about {topic}, "
            "and I have your words with the rest of it. My full writing "
            "side is resting right now (the AI connection is off), so "
            "let me be plain about what I can do from here: if you tell "
            "me what you would like to know about it, or what you would "
            "like done, I will check it against the record — and if it "
            "is a job, I will check it is yours to ask for and confirm "
            "with you before anything happens."), "floor"


_STOP_RE = re.compile(r"^\s*(stop|unsubscribe|stop writing to me|"
                      r"do not write to me)\W*$", re.I)


def handle_reply(thread: dict, text: str, role: str,
                 student_id: str | None = None) -> dict:
    """A person wrote back (in beta.26 this was the console reply
    box; the words now arrive by email and the poller calls the same
    path). The reply is stored, chained, and then answered: a yes/no
    to a waiting confirmation settles it through the Centre; an
    action request goes through the Centre's governed path with THIS
    person's authority; a question is answered from the record; a
    conversational reply is answered in the thread's own context.
    ZeroTape's answer itself goes through the tray and out by Gmail."""
    key = thread["person_key"]
    mine = _add_message(thread["id"], "in", key, None, text, {}, "person",
                        GMAIL_TRANSPORT)
    db.audit_append({"kind": "mail_received", "thread_id": thread["id"],
                     "message_id": mine["id"], "person_key": key,
                     "person": display_name(key)})
    return answer_inbound(_thread_row(thread["id"]) or thread, text)


def answer_inbound(thread: dict, text: str) -> dict:
    """Answer one stored inbound message on its thread. The
    replier's authority comes from who they ARE (the thread's
    person), never from anything the message claims."""
    key = thread["person_key"]
    role = role_of(key)
    sid = None
    if key.startswith("student:"):
        sid = key.split(":", 1)[1]
    thread = _thread_row(thread["id"]) or thread

    action = {"status": "answered", "say": ""}
    reply_body = None
    reply_writer = "centre"
    pending = db.jload(thread.get("pending"), None)

    if not pending and _STOP_RE.match((text or "").strip()):
        # "Stop" by email is an opt-out, honoured at once. The
        # confirmation below is itself held by the tray (the person
        # has just opted out) — it stays on the thread's record, and
        # nothing more is ever sent.
        set_opt_out(key, True, by_role="email")
        reply_body = ("Understood — I will not write to you again. "
                      "If that was a mistake, tell the Dean's office "
                      "and they can switch my letters back on.")
        action = {"status": "opted_out", "say": reply_body}
    elif pending and _YES.match(text or ""):
        out = centre_service.confirm(pending, role=role, student_id=sid)
        words = _turns_words(out.get("turns", []), ("done", "refusal",
                                                    "answer"))
        reply_body = ("Done — here is what happened.\n\n" + "\n\n".join(words)
                      if words else "Done.")
        action = {"status": "done", "say": reply_body}
        _clear_pending(thread["id"])
    elif pending and _NO.match(text or ""):
        centre_service.cancel(pending, role=role)
        reply_body = ("Understood — I have left it exactly as it was. "
                      "Nothing was changed.")
        action = {"status": "left_alone", "say": reply_body}
        _clear_pending(thread["id"])
    else:
        if pending:
            _clear_pending(thread["id"])
        out = centre_service.handle(text, role=role, student_id=sid,
                                    context=[])
        turns = out.get("turns", [])
        kinds = [t.get("type") for t in turns]
        if "confirm" in kinds:
            turn = turns[kinds.index("confirm")]
            descriptor = (turn.get("actions") or [None])[0]
            if descriptor:
                with db.conn() as c:
                    c.execute("UPDATE mail_threads SET pending=? WHERE id=?",
                              (db.jdump(descriptor), thread["id"]))
            reply_body = ((turn.get("say") or "")
                          + "\n\nReply yes and I will do it — or say no, "
                            "and I will leave it as it is.")
            action = {"status": "awaiting_confirmation", "say": reply_body}
        elif "refusal" in kinds:
            reply_body = "\n\n".join(_turns_words(turns, ("refusal",)))
            action = {"status": "refused", "say": reply_body}
        elif "done" in kinds:
            reply_body = "\n\n".join(
                _turns_words(turns, ("done", "answer")))
            action = {"status": "done", "say": reply_body}
        elif "clarify" in kinds:
            turn = turns[kinds.index("clarify")]
            opts = turn.get("options") or []
            reply_body = (turn.get("say") or "") + (
                "\n\nThe choices are: " + "; ".join(
                    str(o.get("label") or o) if isinstance(o, dict) else str(o)
                    for o in opts) if opts else "")
            action = {"status": "clarified", "say": reply_body}
        else:
            intents = {(t.get("answer") or {}).get("intent")
                       for t in turns if t.get("type") == "answer"}
            if intents and intents <= _CONVERSATION_INTENTS:
                pack = build_pack(key, _thread_row(thread["id"]))
                reply_body, reply_writer = _compose_thread_reply(
                    thread, text, role, pack)
                action = {"status": "answered", "say": reply_body}
            else:
                reply_body = "\n\n".join(_turns_words(turns, ("answer",)))
                action = {"status": "answered", "say": reply_body}

    reply_msg = None
    if reply_body:
        reply_msg = _add_message(thread["id"], "out", "zerotape", None,
                                 reply_body, {}, reply_writer, GMAIL_TRANSPORT)
        sent = _dispatch(thread["id"], reply_msg["id"], key, "reply",
                         initiated=False)
        action["delivery"] = sent["status"]
        if sent["status"] == "held":
            action["delivery_reason"] = sent["reason"]
    thread = _thread_row(thread["id"]) or thread
    view = thread_view(thread)
    return {"thread": view,
            "reply": ({**reply_msg, "facts": {}} if reply_msg else None),
            "action": action}


def _clear_pending(thread_id: str):
    with db.conn() as c:
        c.execute("UPDATE mail_threads SET pending=NULL WHERE id=?",
                  (thread_id,))


# ---------------------------------------------------------------- inbound

_REF_RE = re.compile(r"\[ZT:(mt-[a-z0-9]+)\]")


def _plain_body(msg) -> str:
    """The plain-text words of an incoming email: the text/plain
    part, quoted history trimmed (lines starting with >, and the
    usual "On … wrote:" tail), so the reply machinery reads what the
    person actually wrote, not the whole thread quoted back."""
    body = ""
    try:
        part = msg.get_body(preferencelist=("plain",))
        if part is not None:
            body = part.get_content() or ""
        elif msg.is_multipart():
            for p in msg.walk():
                if p.get_content_type() == "text/plain":
                    body = p.get_content() or ""
                    break
        else:
            body = msg.get_content() or ""
    except Exception:
        body = ""
    lines = []
    for line in str(body).splitlines():
        if line.lstrip().startswith(">"):
            continue
        if re.match(r"^On .{0,120} wrote:$", line.strip()):
            break
        lines.append(line)
    return "\n".join(lines).strip()


def _already_recorded(gmail_id: str | None, rfc_id: str | None) -> bool:
    with db.conn() as c:
        if gmail_id and c.execute("SELECT id FROM mail_messages WHERE "
                                  "gmail_id=?", (gmail_id,)).fetchone():
            return True
        if rfc_id and c.execute("SELECT id FROM mail_messages WHERE "
                                "rfc_message_id=? AND direction='in'",
                                (rfc_id,)).fetchone():
            return True
    return False


def _match_thread(key: str, subject: str, refs: list[str]) -> dict | None:
    """Match an incoming reply to its thread, strongest first:
    (1) a Message-ID we sent appears in its In-Reply-To/References;
    (2) the [ZT:<thread id>] reference survived in the subject;
    (3) the person's most recent open thread."""
    if refs:
        with db.conn() as c:
            marks = ",".join("?" for _ in refs)
            r = c.execute(f"SELECT thread_id FROM mail_messages WHERE "
                          f"rfc_message_id IN ({marks}) AND "
                          f"direction='out' ORDER BY created_at DESC",
                          refs).fetchone()
        if r:
            t = _thread_row(r["thread_id"])
            if t and t["person_key"] == key:
                return t
    m = _REF_RE.search(subject or "")
    if m:
        t = _thread_row(m.group(1))
        if t and t["person_key"] == key:
            return t
    with db.conn() as c:
        r = c.execute("SELECT * FROM mail_threads WHERE person_key=? "
                      "AND status='open' ORDER BY updated_at DESC",
                      (key,)).fetchone()
    return dict(r) if r else None


def ingest_email(raw, gmail_id: str | None = None) -> dict:
    """Record one email that arrived in the ZeroTape inbox. Safe to
    call with the same email twice: a message already recorded (by
    its Gmail id, or its Message-ID) is never stored — or answered —
    a second time. A sender nobody knows is chained as ignored and
    never answered."""
    try:
        msg = BytesParser(policy=email_policy.default).parsebytes(
            raw if isinstance(raw, bytes) else raw.encode("utf-8", "replace"))
    except Exception as e:
        return {"status": "unreadable", "reason": str(e)[:120]}
    rfc_id = (msg.get("Message-ID") or "").strip() or None
    if _already_recorded(gmail_id, rfc_id):
        return {"status": "duplicate"}
    from_addr = parseaddr(msg.get("From") or "")[1].strip().lower()
    key = key_for_email(from_addr)
    if key is None:
        db.audit_append({"kind": "mail_received",
                         "person_key": None, "from": from_addr,
                         "outcome": "unknown_sender_ignored"})
        return {"status": "ignored", "reason": "unknown sender"}
    subject = (msg.get("Subject") or "").strip()
    refs = []
    for header in ("In-Reply-To", "References"):
        value = msg.get(header) or ""
        refs += re.findall(r"<[^>]+>", value)
    thread = _match_thread(key, subject, refs)
    if thread is None:
        clean = _REF_RE.sub("", re.sub(r"^(re:\s*)+", "", subject,
                                       flags=re.I)).strip()
        thread = _get_or_create_thread(key, "reply",
                                       f"inbound:{gmail_id or rfc_id or uuid.uuid4().hex[:8]}",
                                       clean or "A conversation")
    mine = _add_message(thread["id"], "in", key, subject or None,
                        _plain_body(msg), {}, "person", GMAIL_TRANSPORT,
                        gmail_id=gmail_id, rfc_message_id=rfc_id,
                        processed=False)
    db.audit_append({"kind": "mail_received", "thread_id": thread["id"],
                     "message_id": mine["id"], "person_key": key,
                     "person": display_name(key), "via": "gmail"})
    return {"status": "recorded", "thread_id": thread["id"],
            "message_id": mine["id"]}


def process_pending_inbound() -> dict:
    """Answer every recorded-but-unanswered reply, oldest first.
    The kill switch pauses answering entirely — messages stay
    recorded on their threads, and answering resumes when the
    switch lifts (a settings change calls this). One bad message
    never stops the rest: failures are chained and left unprocessed
    for the next cycle."""
    if _raw_settings()["kill_switch"] == "true":
        return {"paused": True, "answered": 0}
    with db.conn() as c:
        rows = [dict(r) for r in c.execute(
            "SELECT * FROM mail_messages WHERE direction='in' AND "
            "processed=0 ORDER BY created_at, rowid").fetchall()]
    answered = failed = 0
    for m in rows:
        thread = _thread_row(m["thread_id"])
        if thread is None:
            continue
        try:
            answer_inbound(thread, m["body"] or "")
            with db.conn() as c:
                c.execute("UPDATE mail_messages SET processed=1 "
                          "WHERE id=?", (m["id"],))
            answered += 1
        except Exception as e:
            failed += 1
            db.audit_append({"kind": "mail_received",
                             "thread_id": m["thread_id"],
                             "message_id": m["id"],
                             "outcome": "answer_failed",
                             "reason": str(e)[:160]})
    return {"paused": False, "answered": answered, "failed": failed}


def _imap_fetch_new(limit: int = 50) -> list[dict]:
    """Fetch unseen mail from the Gmail inbox over IMAP. Each item
    is {gmail_id, raw}; the Gmail UID is the id (stable per inbox).
    A message is flagged seen only once it has been recorded (or was
    already recorded), so a failure mid-cycle loses nothing."""
    cfg = gmail_config()
    items: list[dict] = []
    with imaplib.IMAP4_SSL(cfg["imap_host"], cfg["imap_port"],
                           timeout=30) as server:
        server.login(cfg["address"], cfg["password"])
        server.select("INBOX")
        # Real UIDs, not sequence numbers: a UID names the same
        # message forever, so it is a safe de-duplication id.
        typ, data = server.uid("SEARCH", None, "UNSEEN")
        uids = (data[0].split() if typ == "OK" and data and data[0]
                else [])
        for uid in uids[-limit:]:
            uid_s = uid.decode() if isinstance(uid, bytes) else str(uid)
            typ, fetched = server.uid("FETCH", uid_s, "(BODY.PEEK[])")
            raw = None
            if typ == "OK":
                for part in fetched or []:
                    if isinstance(part, tuple) and len(part) > 1 \
                            and isinstance(part[1], (bytes, bytearray)):
                        raw = bytes(part[1])
                        break
            if raw is None:
                continue
            result = ingest_email(raw, gmail_id=f"uid:{uid_s}")
            if result["status"] in ("recorded", "duplicate", "ignored"):
                server.uid("STORE", uid_s, "+FLAGS", "\\Seen")
            if result["status"] == "recorded":
                items.append({"gmail_id": f"uid:{uid_s}", "raw": raw,
                              "thread_id": result["thread_id"]})
    return items


def poll_inbox() -> dict:
    """One inbox pass: fetch new replies, record them, then answer
    what is waiting. Failure is reported and chained, never raised —
    the next cycle tries again. Also the manual "check the inbox
    now" path."""
    cfg = gmail_config()
    if not cfg["configured"]:
        return {"configured": False, "fetched": 0, "new": 0,
                "answered": 0,
                "note": "Gmail is not connected yet, so there is no "
                        "inbox to check."}
    try:
        items = _imap_fetch_new()
    except Exception as e:
        db.audit_append({"kind": "mail_inbox_error",
                         "reason": str(e)[:160]})
        return {"configured": True, "fetched": 0, "new": 0,
                "answered": 0, "error": str(e)[:160]}
    proc = process_pending_inbound()
    out = {"configured": True, "fetched": len(items), "new": len(items),
           "answered": proc.get("answered", 0),
           "paused": proc.get("paused", False)}
    db.audit_append({"kind": "mail_inbox_check", **out})
    return out


_POLL_THREAD: threading.Thread | None = None


def start_poller() -> None:
    """The background inbox watcher: a quiet daemon thread that
    polls on the configured interval. Safe to call twice; does
    nothing at all while Gmail is unconfigured (each cycle returns
    at once), and a failed cycle never kills the thread."""
    global _POLL_THREAD
    if _POLL_THREAD is not None and _POLL_THREAD.is_alive():
        return

    def loop():
        while True:
            try:
                poll_inbox()
            except Exception:
                pass
            time.sleep(gmail_config()["poll_seconds"])

    _POLL_THREAD = threading.Thread(target=loop, daemon=True,
                                    name="zerotape-mail-poller")
    _POLL_THREAD.start()
