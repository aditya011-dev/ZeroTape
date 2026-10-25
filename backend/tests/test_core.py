from app.core.contracts import Contract, State
from app.core.audit import AuditChain
from app.core.load_score import cognitive_load

def test_quorum_commits():
    c = Contract("k1", "Dean", "request_tas", {}, "r", ["Assistant", "Mentor", "Auditor"])
    c.transition(State.VOTING); c.votes = {"Assistant": "approve", "Mentor": "approve", "Auditor": "abstain"}
    assert c.decide_by_quorum() == State.COMMITTED

def test_illegal_transition_blocked():
    c = Contract("k2", "Dean", "x", {}, "r", ["Mentor"])
    try:
        c.transition(State.COMMITTED); assert False
    except ValueError: pass

def test_max_rounds_escalates_on_counter():
    c = Contract("k3", "Dean", "x", {}, "r", ["Mentor"]); c.round = 3
    c.object("Mentor", "no"); c.counter({}); assert c.status == State.ESCALATED

def test_audit_chain_and_tamper():
    a = AuditChain(); a.append({"x": 1}); a.append({"x": 2})
    assert a.verify() == (True, None)
    a.records[0]["payload"] = {"x": 999}
    ok, broken = a.verify(); assert not ok and broken == 1

def test_load_score_explainable():
    r = cognitive_load(5, 60, 12); assert 0 <= r["score"] <= 100 and "formula" in r
