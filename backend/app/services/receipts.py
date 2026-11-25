"""Verifiable receipts (Tier A #3) + multilingual receipt text (Tier B #14).

A receipt answers, in plain language: WHAT was decided, WHY, WHO voted,
and HOW to verify it against the hash-chained audit log (a record hash +
a verify URL that a phone QR scan can open). Receipt text is TEMPLATED —
fixed phrases are translated via a small EN/HI dictionary and the facts
(dates, votes, hashes) are interpolated. No external translation service,
no free-form generation: a receipt can never invent facts.
"""
from __future__ import annotations
import io
from .. import db
from ..core.plain import (STATUS_TITLES, VOTE_SHORT, VOTE_SHORT_HI,
                          action_words, action_words_hi, date_words,
                          terms_words)

SUPPORTED_LANGS = ("en", "hi")

_T = {
    "en": {
        "title": "ZeroTape Decision Receipt",
        "contract": "Contract",
        "decided": "Decided",
        "status": "Status",
        "proposed_by": "Proposed by",
        "action": "Action",
        "why": "Why",
        "votes": "Votes",
        "no_votes": "No vote was held (see why).",
        "audit_hash": "Check code",
        "verify": "Check this receipt",
        "chain_ok": "Record chain checked: intact — nothing has been changed.",
        "chain_bad": "Record chain checked: BROKEN — do not trust this receipt.",
        "footer": "Students are contacted by email and text message. This receipt was made on this computer from the record log, which cannot be quietly changed.",
    },
    "hi": {
        "title": "ZeroTape निर्णय रसीद",
        "contract": "अनुबंध",
        "decided": "निर्णय तिथि",
        "status": "स्थिति",
        "proposed_by": "प्रस्तावक",
        "action": "कार्रवाई",
        "why": "कारण",
        "votes": "मत",
        "no_votes": "कोई मतदान नहीं हुआ (कारण देखें)।",
        "audit_hash": "जाँच कोड",
        "verify": "इस रसीद की पुष्टि करें",
        "chain_ok": "ऑडिट शृंखला सत्यापित: अक्षुण्ण है।",
        "chain_bad": "ऑडिट शृंखला सत्यापित: टूटी हुई है — इस रसीद पर भरोसा न करें।",
        "footer": "छात्रों से ईमेल और टेक्स्ट संदेश द्वारा संपर्क किया जाता है। यह रसीद छेड़छाड़-रोधी ऑडिट लॉग से स्थानीय रूप से बनाई गई है।",
    },
}

# Human-readable status words per language (facts, not phrases — kept tiny).
_STATUS = {
    "en": STATUS_TITLES,
    "hi": {"COMMITTED": "स्वीकृत", "REJECTED": "अस्वीकृत", "ESCALATED": "मानव निर्णय हेतु भेजा गया",
           "SHADOW": "केवल परीक्षण (दर्ज किया गया, लागू नहीं)", "PROPOSED": "प्रस्तावित", "VOTING": "मतदान जारी",
           "OBJECTED": "चर्चा जारी", "COUNTERED": "चर्चा जारी"},
}

def build_receipt(contract: dict, lang: str = "en") -> dict:
    """Full receipt for a contract dict (from negotiation.get/list)."""
    if lang not in SUPPORTED_LANGS:
        lang = "en"
    cid = contract["contract_id"]
    records = [r for r in db.audit_list() if r["payload"].get("contract_id") == cid]
    last = records[-1] if records else None
    ok, broken = db.audit_verify()
    verify_url = f"http://localhost:8000/audit/verify/{last['hash']}" if last else "http://localhost:8000/audit/verify"
    votes = contract.get("votes") or {}
    _terms = terms_words(contract["action"], contract.get("params"))
    if lang == "hi":
        what = f"{contract['proposer']} ने प्रस्ताव रखा: {action_words_hi(contract['action'])}" + (f" — {_terms}" if _terms else "")
        action_line = action_words_hi(contract["action"])
    else:
        _ask = action_words(contract["action"])
        what = f"{contract['proposer']} proposed {_ask if _ask.startswith('a ') else 'to ' + _ask}" + (f": {_terms}" if _terms else "")
        action_line = _ask
    _hard = any(o.get("hard_veto") for o in contract.get("objections") or [])
    _status_word = _STATUS[lang].get(contract['status'], contract['status'])
    if _hard and contract['status'] == "REJECTED":
        _status_word = "Being fixed" if lang == "en" else "ठीक किया जा रहा है"
    why = contract.get("receipt") or contract.get("rationale") or ""
    if why.startswith("Why: "):
        why = why[len("Why: "):]  # the document line below adds its own "Why:" label
    t = _T[lang]
    _vote_map = VOTE_SHORT_HI if lang == "hi" else VOTE_SHORT
    votes_txt = ", ".join(f"{k}: {_vote_map.get(v, v)}" for k, v in votes.items()) if votes else t["no_votes"]
    _decided_raw = contract.get('updated_at') or contract.get('created_at') or ''
    _decided = date_words(_decided_raw)
    if len(str(_decided_raw)) >= 16 and _decided != str(_decided_raw):
        _decided += f", {str(_decided_raw)[11:16]}"
    lines = [
        f"{t['title']}",
        f"{'Decision' if lang == 'en' else t['contract']}: {what}",
        f"{t['decided']}: {_decided}",
        f"{t['status']}: {_status_word}",
        f"{t['proposed_by']}: {contract['proposer']}",
        f"{t['action']}: {action_line}",
        f"{t['why']}: {why}",
        f"{t['votes']}: {votes_txt}",
        f"{t['audit_hash']}: {last['hash'] if last else 'none'}",
        f"{t['verify']}: {verify_url}",
        t["chain_ok"] if ok else t["chain_bad"],
        t["footer"],
    ]
    return {"contract_id": cid, "status": contract["status"], "lang": lang,
            "plain_status": _status_word,
            "what": what, "why": why, "votes": votes,
            "plain_language_receipt": contract.get("receipt") or "",
            "receipt_text": "\n".join(lines),
            "audit_hash": last["hash"] if last else None,
            "audit_seq": last["seq"] if last else None,
            "audit_records": len(records), "chain_ok": ok, "chain_first_broken_seq": broken,
            "verify_url": verify_url, "verify_with": "Open the check link on this receipt, or type the check code into the receipt checker.",
            "qr_payload": f"zerotape://verify/{cid}/{(last['hash'][:12] if last else 'none')}"}

def qr_svg(contract: dict) -> str:
    """SVG QR encoding the receipt's verify URL (pure-python qrcode, SVG factory — no Pillow)."""
    import qrcode, qrcode.image.svg
    receipt = build_receipt(contract)
    img = qrcode.make(receipt["verify_url"], image_factory=qrcode.image.svg.SvgPathImage, box_size=8, border=2)
    buf = io.BytesIO()
    img.save(buf)
    return buf.getvalue().decode("utf-8")

def verify_record(record_hash: str) -> dict | None:
    """Verify ONE audit record (e.g. from a scanned receipt) against the chain:
    recompute the chain from genesis up to and including that record.
    Returns None if the hash is unknown."""
    from ..core.audit import _hash, GENESIS
    records = db.audit_list()
    prev = GENESIS
    for rec in records:
        expected = _hash(prev, rec["payload"])
        if rec["prev_hash"] != prev or rec["hash"] != expected:
            if rec["hash"] == record_hash:
                return {"valid": False, "seq": rec["seq"], "hash": rec["hash"],
                        "reason": "This record's check number does not match its contents — the record was changed.",
                        "record": {"seq": rec["seq"], "ts": rec["ts"], "kind": rec["payload"].get("kind"),
                                   "contract_id": rec["payload"].get("contract_id")}}
            return {"valid": False, "seq": rec["seq"], "hash": record_hash,
                    "reason": f"The record chain is broken at record {rec['seq']}, before this one — it cannot be trusted.",
                    "record": None}
        if rec["hash"] == record_hash:
            payload = rec["payload"]
            return {"valid": True, "seq": rec["seq"], "hash": rec["hash"],
                    "reason": "The chain was re-checked from the very first record up to this one: everything matches.",
                    "record": {"seq": rec["seq"], "ts": rec["ts"], "kind": payload.get("kind"),
                               "contract_id": payload.get("contract_id"),
                               "agent": payload.get("agent"), "text": payload.get("text") or payload.get("step")}}
        prev = rec["hash"]
    return None
