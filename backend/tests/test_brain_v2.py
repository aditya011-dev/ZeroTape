"""beta.47 — Brain Lab twin v2: the brain retrains on the new world.

The owner's order: "train the brain that way so in future ZeroTape
D2L integration we get smoothness." The twin now practises in the
world beta.44–46 built — per-teacher pass marks, teacher-rule
events, assessment-checking jobs on the spine (including an
unreadable page that must be handed to a person, never guessed),
and D2L-shaped sync bursts — so a later D2L feed meets a policy
that already knows how to move around it. The policy stays in
SHADOW: these pins are about the practice world and its laws, not
about promotion, which remains the owner's call.

Pins: the new features are aggregate and lawful; the scenario's
pass marks vary and pressure follows them; rule events land and
retire mid-episode; an unreadable page never resolves by contact
or by waiting — only by the hand to a person; bursts land;
the baseline respects pass marks too (a fair race); the Report
Card v2 carries the world, the per-kind slices and named replays,
with components still reported separately.
"""
import os
import random

os.environ.setdefault("ZT_DB_PATH", os.path.join(
    os.path.dirname(__file__), "zerotape_test_brain_v2.db"))
os.environ["ZT_AI_PROVIDER"] = "local"

import pytest
from fastapi.testclient import TestClient

from app import db, seed
from app.brain import env as brain_env
from app.brain import evaluate as brain_evaluate
from app.brain import train as brain_train
from app.core.policy import BANNED_FEATURES
from app.main import app

DEV = {"X-ZT-Role": "developer"}


@pytest.fixture()
def client():
    db.reset_db()
    seed.seed_if_empty()
    return TestClient(app)


def _features(**kw):
    base = dict(open_b=1, wait_b=0, dl=0, hot=0, needs=0, tod=0,
                nudges=0, escalated=0, pass_b=0, rule_live=0, kind=0)
    base.update(kw)
    steps = {0: None, 1: 1, 2: 4, 3: 99}[base["wait_b"]]
    return brain_env.features_from_counts(
        base["open_b"] and 3 or 0, steps,
        base["dl"], base["hot"], base["needs"], base["tod"],
        base["nudges"], base["escalated"],
        focal_pass_mark={0: 50, 1: 60, 2: 75}[base["pass_b"]],
        focal_rule_live=base["rule_live"], focal_kind=base["kind"])


# ------------------------------------------------------------- the features

def test_new_features_are_aggregate_and_lawful():
    assert brain_env.FEATURE_NAMES[-3:] == (
        "focal_pass_mark", "focal_rule_live", "focal_kind")
    for name in brain_env.FEATURE_NAMES:
        for banned in BANNED_FEATURES:
            assert banned not in name
    ep = brain_env.Episode(random.Random(11), brain_env.SEED_PROFILE)
    for _ in range(30):
        state = ep.features()
        assert len(state) == len(brain_env.FEATURE_NAMES) == 11
        assert all(isinstance(x, int) for x in state)
        assert state[8] in (0, 1, 2) and state[9] in (0, 1)
        assert state[10] in (0, 1, 2, 3)
        ep.step("WAIT")


def test_scenario_pass_marks_vary_and_pressure_follows():
    marks = {m["id"]: m["pass_mark"]
             for m in brain_env.SEED_PROFILE["modules"]}
    assert marks["CS201"] == 75 and marks["CS102"] == 50
    assert len(set(marks.values())) >= 3
    mod = {"fail_rate": 0.20}
    assert brain_env.pressure(mod, 50) == pytest.approx(0.20)
    assert brain_env.pressure(mod, 75) == pytest.approx(0.30)
    assert brain_env.pressure(mod, 100) <= 0.95


# ------------------------------------------------------------ rule events

def test_rule_events_land_and_retire_mid_episode():
    seen_live = seen_retire = 0
    for s in range(30):
        ep = brain_env.Episode(random.Random(1000 + s),
                               brain_env.SEED_PROFILE)
        for _ in range(brain_env.HORIZON):
            ep.step("WAIT")
        for ev in ep.rule_events:
            if ev["event"] == "rule_live":
                seen_live += 1
                assert ev["pass_mark"] > 50
            else:
                seen_retire += 1
                assert ev["pass_mark"] == 50
    assert seen_live >= 5, "rule events should be a regular weather"
    assert seen_retire >= 1, "rules also retire"


def test_sync_bursts_land():
    total = 0
    for s in range(12):
        ep = brain_env.Episode(random.Random(500 + s),
                               brain_env.SEED_PROFILE)
        for _ in range(brain_env.HORIZON):
            ep.step("WAIT")
        total += ep.stats()["bursts"]
    assert total >= 12  # two to three a episode, by construction


# ------------------------------------------------------- the unreadable page

def test_unreadable_page_only_a_person_closes():
    ep = brain_env.Episode(random.Random(3), brain_env.SEED_PROFILE)
    page = {"module": "CS201", "role": "teacher", "age": 9,
            "kind": "checking_unreadable", "deadline_in": None,
            "nudges": 0, "countered": False, "escalated": False,
            "responsiveness": 1.3, "hot": True}
    ep.items = [page]
    ep._rule_steps, ep._burst_steps = [], []
    # Contact does nothing. Waiting does nothing. Ever. (Other
    # work may arrive meanwhile — the page is what is tracked.)
    for _ in range(2):
        ep.step("NUDGE")
        assert page in ep.items
    for _ in range(3):
        ep.step("WAIT")
        assert page in ep.items
    # The hand to a person: escalation marks it, and then the
    # senior-person process can actually close it.
    ep.step("ESCALATE")
    assert page["escalated"] is True
    for _ in range(40):
        if page not in ep.items:
            break
        ep.step("WAIT")
    assert page not in ep.items, "a person closes what contact cannot"


def test_baseline_never_contacts_an_unreadable_page():
    assert brain_env.rules_action(_features(kind=3, wait_b=2)) == "WAIT"
    assert brain_env.rules_action(_features(kind=3, wait_b=3)) == "ESCALATE"


def test_baseline_respects_pass_marks():
    # Under a high bar the first follow-up goes out a step earlier;
    # at the built-in line the same situation waits.
    assert brain_env.rules_action(
        _features(kind=0, wait_b=1, pass_b=2)) == "NUDGE"
    assert brain_env.rules_action(
        _features(kind=0, wait_b=1, pass_b=0)) == "WAIT"


# ------------------------------------------------------------ the card (v2)

def test_report_card_v2_world_slices_and_replays():
    policy, _info = brain_train.train(
        seed=7, episodes=300, profile=brain_env.SEED_PROFILE)
    card = brain_evaluate.report_card(
        policy, episodes=60, seed=brain_evaluate.EVAL_SEED,
        profile=brain_env.SEED_PROFILE)
    assert card["definitions_version"] == "brain-lab-v2"
    assert card["world"]["pass_marks"]["CS201"] == 75
    assert set(card["world"]["item_kinds"]) == set(brain_env.ITEM_KINDS)
    for who in ("policy", "baseline"):
        assert set(card[who]["by_kind"]) == set(brain_env.ITEM_KINDS)
        assert card[who]["sync_bursts_per_episode"] > 0
        assert card[who]["rule_events_per_episode"] >= 0
    assert "score" not in card  # components separate, as always
    assert isinstance(card["rule_replays"], list)
    assert card["rule_replays"], "held-out replays with rule events exist"
    replay = card["rule_replays"][0]
    assert replay["events"] and replay["events"][0]["event"] in (
        "rule_live", "rule_retired")
    assert "actions_after_first_event" in replay["policy"]
    assert "actions_after_first_event" in replay["baseline"]
    # The standing line, unchanged: promotion is the owner's call.
    assert "shadow only" in card["promotion"]


def test_shadow_preview_speaks_the_v2_state(client):
    from app.brain import shadow
    seen = shadow.preview()
    assert len(seen["features"]) == len(brain_env.FEATURE_NAMES)
    assert seen["policy_action"] in seen["allowed_actions"]
