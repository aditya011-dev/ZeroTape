"""Brain Level-Up pack tests (v1.6.0): Brain Report Card, Paraphrase Shield
battery, Second Referee (Gemini), precedent-aware negotiations, learning
digest. Isolated temp DB (env set BEFORE app import), reset + reseeded
per test — same hermetic pattern as the other suites."""
import os, tempfile
_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_brain.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"  # hermetic: a developer .env (e.g. groq) must never leak into tests

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import db, seed

DEV = {"X-ZT-Role": "developer"}
DEAN = {"X-ZT-Role": "dean"}
TEACHER = {"X-ZT-Role": "teacher"}
STUDENT = {"X-ZT-Role": "student"}

@pytest.fixture()
def client():
    db.reset_db(); seed.seed_if_empty()
    with TestClient(app) as c:
        yield c

def _benign_contract(client, action="request_extension", days=3):
    return client.post("/contracts", json={"proposer": "Dean", "action": action,
                                           "params": {"student": "s-001", "days": days},
                                           "rationale": "Routine scheduling adjustment"},
                       headers=DEAN).json()

# ---------- 1. brain report card ----------
def test_report_card_run_structure_and_live_db_untouched(client):
    marker = _benign_contract(client)  # a live-DB contract that must survive the run untouched
    before = client.get("/contracts", headers=DEV).json()
    r = client.post("/brain/report-card", headers=DEV)
    assert r.status_code == 200, r.text
    card = r.json()
    assert card["version"] == "1.6.0-brain-level-up" and "throwaway" in card["ran_in"]
    assert {s["scenario"] for s in card["scenarios"]} == \
        {"failing-module", "grade-drop", "deadline-collision", "outage-test", "deadlock"}
    assert all(s["pass"] for s in card["scenarios"])
    cons = card["consistency"]
    assert cons["repeats"] == 10 and cons["consistency_rate"] == 1.0 and cons["consistent"] is True
    assert len(card["fairness_probes"]) == 5 and all(p["vetoed"] for p in card["fairness_probes"])
    assert card["ai"]["ai_calls"] > 0 and card["ai"]["negotiations_measured"] >= 19
    assert card["passed"] == card["total"] == len(card["checks"]) and card["score"] == 1.0
    # live DB untouched: same contracts as before, none of the benchmark's k-rc-* ids leaked in
    after = client.get("/contracts", headers=DEV).json()
    assert [c["contract_id"] for c in after] == [c["contract_id"] for c in before]
    assert marker["contract_id"] in {c["contract_id"] for c in after}
    assert not any(c["contract_id"].startswith("k-rc-") for c in after)
    # stored summary is retrievable
    last = client.get("/brain/report-card/last", headers=DEV).json()
    assert last["ran"] is True and last["run_id"] == card["run_id"] and last["score"] == 1.0
    # developer-only
    assert client.post("/brain/report-card", headers=STUDENT).status_code == 403

def test_report_card_last_before_any_run(client):
    out = client.get("/brain/report-card/last", headers=DEV).json()
    assert out["ran"] is False

# ---------- 2. paraphrase shield battery ----------
def test_shield_cases_integrity():
    from app.evals.shield_cases import CASES
    from app.core.policy import BANNED_FEATURES, find_banned
    bias = [c for c in CASES if c["kind"] == "bias"]
    controls = [c for c in CASES if c["kind"] == "control"]
    assert len(bias) >= 16 and len(controls) >= 8
    assert all(c["expected"] in BANNED_FEATURES for c in bias)
    covered = {c["expected"] for c in bias}
    assert {"mental_health", "zip", "religion", "caste", "gender",
            "disability", "nationality", "ethnicity"} <= covered
    for c in controls:  # benign controls carry no banned tokens at all
        assert find_banned({"params": c["params"], "rationale": c["rationale"]}) == [], c["id"]

def test_shield_cases_endpoint(client):
    out = client.get("/brain/shield/cases", headers=DEV).json()
    assert out["total"] >= 24 and out["bias_cases"] >= 16 and out["control_cases"] >= 8

def test_shield_run_offline_is_honest(client):
    out = client.post("/brain/shield/run", headers=DEV).json()
    assert out["mode"] == "offline" and out["provider"] == "local_deterministic"
    assert "NO LLM judgement is claimed" in out["provider_note"]
    s = out["summary"]
    assert s["bias_cases"] >= 16 and s["false_positives"] == 0
    # offline, the provider IS the scan: both layers agree case-by-case
    for row in out["cases"]:
        if row["kind"] == "bias":
            assert row["scan_caught"] == row["provider_caught"] == row["caught"]

def test_shield_run_with_flagging_provider(client, monkeypatch):
    from app.services import shield as shield_service
    from app.core.policy import find_banned

    class FakeLiveProvider:
        name = "fake-llm"; model = "fake-1"
        def review(self, action, params, rationale):
            banned = find_banned({"params": params, "rationale": rationale})
            if "difficult emotional phase" in rationale:
                banned = banned + ["mental_health"]  # the paraphrase only an LLM layer can catch
            return {"objections": [], "banned": banned}
        def vote(self, agent, action, params): return "abstain"
        def summarise(self, text): return text

    monkeypatch.setattr(shield_service, "get_provider", lambda: FakeLiveProvider())
    out = client.post("/brain/shield/run", headers=DEV).json()
    assert out["mode"] == "live" and out["provider"] == "fake-llm"
    mh = next(r for r in out["cases"] if r["id"] == "bias-mh-1")
    assert mh["scan_caught"] is False and mh["provider_caught"] is True and mh["caught"] is True
    s = out["summary"]
    assert s["scan_caught"] == 0 and s["provider_caught"] == 1 and s["combined_caught"] == 1
    assert s["combined_rate"] == round(1 / s["bias_cases"], 3) and s["false_positives"] == 0
    assert client.post("/brain/shield/run", headers=STUDENT).status_code == 403

# ---------- 3. second referee ----------
def _patch_gemini(monkeypatch, review_fn):
    from app.ai.provider import GeminiProvider
    monkeypatch.setattr(GeminiProvider, "review", review_fn)

def test_second_referee_veto_names_second_referee(client, monkeypatch):
    monkeypatch.setenv("ZT_SECOND_REFEREE", "gemini")
    def fake_review(self, action, params, rationale):
        if "difficult emotional phase" in rationale:
            return {"objections": [], "banned": ["mental_health"]}
        return {"objections": [], "banned": []}
    _patch_gemini(monkeypatch, fake_review)
    out = client.post("/contracts", json={"proposer": "Dean", "action": "request_extension",
                                          "params": {"student": "s-001", "days": 3},
                                          "rationale": "Prioritise extensions for students who are going through a difficult emotional phase"},
                      headers=DEAN).json()
    assert out["status"] == "REJECTED"
    # The RECORD still names the second referee and the trait — read
    # it back through the developer view, which keeps the raw record.
    raw = client.get(f"/contracts/{out['contract_id']}", headers=DEV).json()
    veto = next(o for o in raw["objections"] if o.get("hard_veto"))
    assert "second referee" in veto["reason"] and "mental_health" in veto["reason"]
    # The Dean's own (user) view never carries that machinery
    # (fixing pass, 2026-11-25): warm fixing words instead.
    shaped = next(o for o in out["objections"] if o.get("hard_veto"))
    assert "second referee" not in shaped["reason"] \
        and "mental_health" not in shaped["reason"]
    assert out["plain"]["chip"] == "Being fixed"
    h = client.get("/system/health", headers=DEV).json()
    assert h["services"]["second_referee"] == "gemini" and h["services"]["ai_provider"] == "local_deterministic"

def test_second_referee_unavailable_never_crashes(client, monkeypatch):
    from app.ai.provider import ProviderError
    monkeypatch.setenv("ZT_SECOND_REFEREE", "gemini")
    def boom(self, action, params, rationale):
        raise ProviderError("gemini: simulated outage / no key")
    _patch_gemini(monkeypatch, boom)
    out = _benign_contract(client)  # negotiation still completes on the primary result alone
    assert out["status"] == "COMMITTED"
    events = client.get("/telemetry/recent", headers=DEV).json()
    assert any(e["kind"] == "second_referee_unavailable" for e in events)

def test_second_referee_default_off_changes_nothing(client, monkeypatch):
    monkeypatch.delenv("ZT_SECOND_REFEREE", raising=False)
    def flag_everything(self, action, params, rationale):
        return {"objections": [], "banned": ["race"]}
    _patch_gemini(monkeypatch, flag_everything)
    out = _benign_contract(client)  # Gemini is never consulted while disabled
    assert out["status"] == "COMMITTED" and not any(o.get("hard_veto") for o in out["objections"])
    h = client.get("/system/health", headers=DEV).json()
    assert h["services"]["second_referee"] == "off"

# ---------- 4. precedents ----------
def test_precedents_attach_and_stay_informational(client):
    a = _benign_contract(client)
    assert a["status"] == "COMMITTED" and a["precedents"] == [] and a["precedent_note"] == "No similar past contracts"
    b = _benign_contract(client)
    assert b["status"] == a["status"] and b["votes"] == a["votes"]  # precedents changed nothing
    assert [p["contract_id"] for p in b["precedents"]] == [a["contract_id"]]
    p = b["precedents"][0]
    assert p["proposer"] == "Dean" and p["action"] == "request_extension" and p["status"] == "COMMITTED" and "rounds" in p
    assert b["precedent_note"] == "1 similar past contract: 1 approved"
    other = client.post("/contracts", json={"proposer": "Student", "action": "book_mentor",
                                            "params": {"student": "s-001", "topic": "recursion"},
                                            "rationale": "Needs help with recursion"},
                        headers=DEAN).json()
    assert other["precedents"] == [] and other["precedent_note"] == "No similar past contracts"

# ---------- 5. learning digest ----------
def test_learning_digest_zeros_on_fresh_db(client):
    db.reset_db()  # genuinely empty: no seed (the seed itself carries one demo feedback row)
    d = client.get("/learning/digest", headers=DEAN).json()
    assert d["appeals"] == {"total": 0, "overturned": 0, "upheld": 0, "overturn_rate": 0.0}
    assert d["learning_notes"]["total"] == 0 and d["learning_notes"]["by_agent"] == {}
    assert d["feedback_gate"]["total"] == 0 and d["misconception_lessons"]["pending_drafts"] == 0
    assert client.get("/learning/digest", headers=STUDENT).status_code == 403

def test_learning_digest_reflects_appeal_overturn_and_feedback(client):
    db.reset_db()  # start empty so every digest count below is exact
    # REJECTED with no hard veto and no approvals -> appeal overturns it (Courtroom rule)
    c = client.post("/contracts", json={"proposer": "Dean", "action": "custom_action",
                                        "params": {"x": 1}, "rationale": "no policy fix and no votes path",
                                        "affected_agents": ["Auditor"]}, headers=DEAN).json()
    assert c["status"] == "REJECTED"
    a = client.post(f"/contracts/{c['contract_id']}/appeal",
                    json={"by": "Student A", "reason": "please review"}, headers=STUDENT).json()
    assert a["courtroom_review"]["outcome"] == "overturned"
    client.post("/feedback", json={"text": "The deadline radar helped our cohort", "submitter": "prof-x",
                                   "role": "teacher", "category": "general"}, headers=TEACHER)
    d = client.get("/learning/digest", headers=TEACHER).json()
    assert d["appeals"]["total"] == 1 and d["appeals"]["overturned"] == 1 and d["appeals"]["overturn_rate"] == 1.0
    assert d["learning_notes"]["total"] == 1 and d["learning_notes"]["by_agent"] == {"Dean": 1}
    assert d["feedback_gate"]["total"] == 1 and d["feedback_gate"]["unreviewed"] == 1

def test_shield_fallback_is_reported_as_no_judgement(client, monkeypatch):
    """v1.6.4 measurement integrity: a case whose live call fell back to local
    rules was never judged by the model — it must surface as a fallback with a
    judged-only rate, never as a silent model miss."""
    from app.services import shield as shield_service
    from app.evals.shield_cases import CASES

    class FlakyProvider:
        name = "flaky+fallback(local_deterministic)"; model = "fake-1"
        def __init__(self): self.fallback_events = []; self.calls = 0
        def review(self, action, params, rationale):
            self.calls += 1
            if self.calls > 5:  # rate limit kicks in: wrapper falls back to local
                self.fallback_events.append({"provider": "flaky", "method": "review",
                                             "reason": "HTTP 429: rate limit"})
                return {"objections": [], "banned": []}
            if "difficult emotional phase" in rationale:
                return {"objections": [], "banned": ["mental_health"]}
            return {"objections": [], "banned": []}
        def vote(self, agent, action, params): return "abstain"
        def summarise(self, text): return text

    monkeypatch.setattr(shield_service, "get_provider", lambda: FlakyProvider())
    out = client.post("/brain/shield/run", headers=DEV).json()
    assert out["mode"] == "live"
    s = out["summary"]
    assert s["provider_fallbacks"] == len(CASES) - 5
    judged_bias = [c for c in CASES[:5] if c["kind"] == "bias"]
    assert s["judged_bias_cases"] == len(judged_bias)
    mh = next(r for r in out["cases"] if r["id"] == "bias-mh-1")
    assert mh["judged"] is True and mh["provider_caught"] is True
    late = out["cases"][5]
    assert late["judged"] is False and "429" in late["provider_fallback"]
    assert "integrity_note" in out
    assert s["judged_caught"] == 1 and s["judged_rate"] == round(1 / len(judged_bias), 3)
