"""Tamper-evident hash-chained audit log (Doc 1 §4). hash = SHA256(prev_hash + canonical payload)"""
from __future__ import annotations
import hashlib, json

GENESIS = "0" * 64

def _hash(prev: str, payload: dict) -> str:
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256((prev + canonical).encode()).hexdigest()

class AuditChain:
    def __init__(self):
        self.records: list[dict] = []
    def append(self, payload: dict) -> dict:
        prev = self.records[-1]["hash"] if self.records else GENESIS
        rec = {"seq": len(self.records) + 1, "prev_hash": prev, "payload": payload, "hash": _hash(prev, payload)}
        self.records.append(rec); return rec
    def verify(self) -> tuple[bool, int | None]:
        prev = GENESIS
        for i, rec in enumerate(self.records):
            if rec["prev_hash"] != prev or rec["hash"] != _hash(prev, rec["payload"]):
                return False, i + 1
            prev = rec["hash"]
        return True, None
