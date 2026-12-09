"""The RL Brain Lab (2026-11-25) — the owner's approved design,
pinned: a small learned policy beside the deterministic core,
trained only in the twin on synthetic episodes, proposing in shadow
and never acting.

What these tests hold:
  - the state is aggregate and fairness-safe: no banned trait, no
    per-student identifier can be a feature, in the definitions, in
    the shipped artifact, or in a shadow situation;
  - the action mask makes an unauthorised move UNSELECTABLE (over
    the cap, too early, already escalated, nothing open);
  - training is deterministic per seed;
  - the shipped policy's Report Card, recomputed here on held-out
    twin episodes, resolves at least as many jobs as the rules
    baseline (the tuning story is in docs/BRAIN_LAB.md — arrival
    pressure, escalation strength, escalate-once — never the test);
  - a shadow run writes its record and changes NOTHING else: no job,
    meet, task or contract moves, and the policy artifact is
    byte-identical afterwards (shadow never trains);
  - the Brain Lab surfaces are Developer-only — no user role can
    read the report card or the shadow record.
"""
import hashlib, itertools, json, os, tempfile

_TMP = os.path.join(tempfile.gettempdir(), "zerotape_test_brain_lab.db")
for suffix in ("", "-wal", "-shm"):
    try: os.remove(_TMP + suffix)
    except FileNotFoundError: pass
os.environ["ZT_DB_PATH"] = _TMP
os.environ["ZT_AI_PROVIDER"] = "local"

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import db, seed
from app.core.policy import BANNED_FEATURES
from app.brain import env as brain_env
from app.brain import train as brain_train
from app.brain import evaluate as brain_evaluate
from app.brain.policy import TabularPolicy

DEV = {"X-ZT-Role": "developer"}
DEAN = {"X-ZT-Role": "dean"}
TEACHER = {"X-ZT-Role": "teacher"}
STUDENT = {"X-ZT-Role": "student", "X-ZT-Student-Id": "s-001"}


@pytest.fixture()
def client():
    db.reset_db()
    seed.seed_if_empty()
    return TestClient(app)


# ------------------------------------------------------- fairness safety

def test_state_features_carry_no_banned_trait():
    for name in brain_env.FEATURE_NAMES:
        for banned in BANNED_FEATURES:
            assert banned not in name, f"feature {name} names {banned}"
    # The shipped artifact's state keys are bucket numbers only —
    # there is nowhere in it a name, an id or a trait could hide.
    artifact = json.loads(brain_train.POLICY_PATH.read_text())
    for key in artifact["q"]:
        assert all(part.lstrip("-").isdigit()
                   for part in key.split(",")), key
    manifest = json.loads(brain_train.MANIFEST_PATH.read_text())
    assert manifest["state_features"] == list(brain_env.FEATURE_NAMES)
    assert "synthetic" in manifest["provenance"]


def test_episode_states_are_aggregate_ints():
    import random
    ep = brain_env.Episode(random.Random(3), brain_env.SEED_PROFILE)
    for _ in range(20):
        state = ep.features()
        assert len(state) == len(brain_env.FEATURE_NAMES)
        assert all(isinstance(x, int) for x in state)
        ep.step("WAIT")


# ------------------------------------------------------------ action mask

def _features(open_b=1, wait_b=0, dl=0, hot=0, needs=0, tod=0,
              nudges=0, escalated=0, pass_b=0, rule_live=0, kind=0):
    # Twin v2 (beta.47): three features appended — the focal
    # course's pass-mark bucket, whether a teacher rule is live on
    # it, and the focal item's kind. The mask laws below are the
    # same laws, read over the longer state.
    return (open_b, wait_b, dl, hot, needs, tod, nudges, escalated,
            pass_b, rule_live, kind)


def test_mask_blocks_unauthorised_moves():
    # Over the spine's nudge cap: no third nudge exists.
    assert "NUDGE" not in brain_env.allowed_actions(_features(nudges=2))
    # Too early on the ladder: no escalation before a long wait.
    assert "ESCALATE" not in brain_env.allowed_actions(_features(wait_b=2))
    # Already escalated: the ladder has been climbed for this case.
    assert "ESCALATE" not in brain_env.allowed_actions(
        _features(wait_b=3, escalated=1))
    # Nothing open: waiting is the only move there is.
    assert brain_env.allowed_actions(_features(open_b=0)) == ["WAIT"]
    # No contact yet and no counter waiting: no suggestion out of
    # thin air.
    assert "SUGGEST" not in brain_env.allowed_actions(_features(nudges=0))
    # The authorised shapes are all reachable.
    assert "ESCALATE" in brain_env.allowed_actions(_features(wait_b=3))
    assert "SUGGEST" in brain_env.allowed_actions(_features(needs=1))


def test_policy_never_selects_a_masked_action():
    policy = brain_evaluate.load_policy()
    ranges = [(0, 1, 2, 3), (0, 1, 2, 3), (0, 1, 2), (0, 1, 2),
              (0, 1, 2), (0, 1, 2), (0, 1, 2), (0, 1),
              (0, 1, 2), (0, 1), (0, 1, 2, 3)]
    for state in itertools.product(*ranges):
        allowed = brain_env.allowed_actions(state)
        assert policy.greedy(state, allowed) in allowed, state
        assert brain_env.rules_action(state) in allowed, state


# -------------------------------------------------------------- training

def test_training_is_deterministic_per_seed():
    p1, i1 = brain_train.train(seed=7, episodes=200)
    p2, i2 = brain_train.train(seed=7, episodes=200)
    a1, a2 = p1.to_artifact(i1["manifest"]), p2.to_artifact(i2["manifest"])
    a1["manifest"].pop("trained_at")
    a2["manifest"].pop("trained_at")
    assert a1 == a2


def test_report_card_policy_at_least_baseline_on_resolved(client):
    # The card's world profile is read from the live record
    # (university_profile), so this test must pin its own world
    # through the fixture — beta.49's demo-class tests showed it
    # silently inherited whatever database the previous test file
    # left behind, and the shipped policy is trained for the
    # seeded university, not the demo class.
    policy = brain_evaluate.load_policy()
    card = brain_evaluate.report_card(policy, episodes=150,
                                      seed=brain_evaluate.EVAL_SEED)
    pol = card["policy"]["per_episode"]["jobs_resolved"]
    base = card["baseline"]["per_episode"]["jobs_resolved"]
    assert pol >= base, f"policy resolves {pol} vs baseline {base}"
    # Components are reported separately — never one blended score.
    assert set(card["components"]) == set(brain_env.COMPONENTS)
    assert "score" not in card
    # Fairness slices exist by course and by role, and no slice key
    # is a banned trait.
    for grouping in ("by_course", "by_role"):
        slices = card["policy"][grouping]
        assert slices, grouping
        for key in slices:
            assert key not in BANNED_FEATURES


# ---------------------------------------------------------------- shadow

def _counts():
    with db.conn() as c:
        return {t: c.execute(f"SELECT COUNT(*) n FROM {t}").fetchone()["n"]
                for t in ("agent_jobs", "meet_requests", "tasks",
                          "contracts", "deadlines", "modules",
                          "brain_shadow")}


def test_shadow_run_records_and_changes_nothing(client):
    before = _counts()
    artifact_before = hashlib.sha256(
        brain_train.POLICY_PATH.read_bytes()).hexdigest()
    r = client.post("/brain-lab/shadow/run", headers=DEV)
    assert r.status_code == 200, r.text
    rec = r.json()
    assert rec["baseline_action"] in brain_env.ACTIONS
    assert rec["policy_action"] in brain_env.ACTIONS
    after = _counts()
    for table in before:
        expected = before[table] + (1 if table == "brain_shadow" else 0)
        assert after[table] == expected, f"{table} moved during shadow"
    # Shadow never trains: the artifact is byte-identical.
    assert hashlib.sha256(
        brain_train.POLICY_PATH.read_bytes()).hexdigest() == artifact_before
    # And the record is readable back in the shadow view.
    view = client.get("/brain-lab/shadow", headers=DEV).json()
    assert any(x["id"] == rec["id"] for x in view["records"])
    assert view["current"]["situation"]["words"]


def test_brain_lab_surfaces_are_developer_only(client):
    for headers in (DEAN, TEACHER, STUDENT):
        assert client.get("/brain-lab/report-card",
                          headers=headers).status_code == 403
        assert client.get("/brain-lab/shadow",
                          headers=headers).status_code == 403
        assert client.post("/brain-lab/shadow/run",
                           headers=headers).status_code == 403
    card = client.get("/brain-lab/report-card", headers=DEV)
    assert card.status_code == 200
    body = card.json()
    assert body["ran"] is True
    assert body["policy"]["per_episode"]["jobs_resolved"] >= \
        body["baseline"]["per_episode"]["jobs_resolved"]
    assert "not promoted" in body["promotion"].lower()
