"""The twin episode environment for the RL Brain Lab.

An episode is a synthetic stretch of follow-up work — the queue a
personal agent works on the job spine: meeting asks, assigned tasks
and decision follow-ups waiting on a counterpart. The queue's shape
comes from the digital twin's university model: the same seeded
modules and fail rates `services/twin.py` reads (a course past its
failing line generates more follow-up work). Items carry a course
and a counterpart role for REPORTING slices only; the state the
policy sees is aggregate counts, never a person.

State (all buckets, fairness-safe by construction — the Fairness
Firewall's BANNED_FEATURES can never appear here, and a test pins
that): open jobs, longest wait, deadlines landing within 48 hours,
courses past the failing line among the open work, needs-you count
(countered items waiting on the owner's side), time of day, the
focal item's nudges so far, and whether the focal item has already
been escalated.

Actions are only the moves the authority table and the spine's own
laws allow, and the mask makes an unauthorised move UNSELECTABLE,
not merely discouraged:
  - WAIT     always allowed.
  - NUDGE    only while the focal item is under the spine's own
             follow-up cap (MAX_NUDGES = 2, services/meets.py).
  - SUGGEST  only once contact exists (a nudge has gone out) or a
             counter is waiting — offering an alternative before any
             contact is not a move the system makes.
  - ESCALATE only once the longest wait is in the top bucket — the
             Escalation Ladder reaches a senior person after
             sustained waiting, never first — and only ONCE per item:
             escalation hands the case to the next authority, who
             then owns it; it is not a lever the agent can pull
             again and again on the same case. (Tuned 2026-11-25:
             repeatable escalation let a flat escalate-everything
             rule out-resolve every learned policy by spamming the
             ladder — a model of a sledgehammer, not of the ladder
             the owner designed.)

Reward components are tracked SEPARATELY end to end (they are summed
only inside the learner's update): jobs resolved, misses avoided (a
job resolved with its deadline close), notification fatigue (every
nudge beyond the first on the same item), escalation cost, and the
missed-deadline penalty.

TWIN V2 (beta.47) — the world the brain now practises in is the world
ZeroTape actually became, so that when D2L feeds real submissions,
marks and deadlines later, the policy has already learned to move
around them calmly:
  - Per-teacher PASS MARKS. Each course carries its teacher's pass
    mark (the built-in 50 line, 60, 75 across simulated teachers —
    or a live teacher rule's mark, when the real record holds one).
    A higher bar puts more of the class under the line, so the
    course's follow-up pressure rises with it (pressure = fail_rate
    scaled by pass_mark/50, capped — a model, stated as a model).
  - TEACHER-RULE EVENTS mid-episode: a rule goes provisionally
    live on a course (its pass mark rises) or is retired (back to
    the built-in line), the way beta.46 rules arrive in real life.
  - CHECKING JOBS on the spine, in three shapes: work waiting to be
    checked, work checked and waiting on the teacher's confirmation,
    and an UNREADABLE page — which no nudge or suggestion can ever
    resolve (the brain must never learn to guess at a page it
    cannot read); only escalation, handing it to a person as a
    needs-you, closes it honestly.
  - D2L-SHAPED SYNC BURSTS: a few times an episode, a batch of
    items lands at once, the way a sync delivers marks and
    submissions — the queue jumps, and the lesson is calm
    sequencing instead of nudge-storming the whole batch.

Three new state features, all aggregate and lawful: the focal
course's pass-mark bucket, whether a teacher rule is live on the
focal course, and the focal item's kind (the agent's own queue
shape — never a person). The baseline respects the same world
(it sees the same state and answers a high bar earlier, and
never nudges an unreadable page) — the race is about timing
and restraint, never about who obeys.
"""
from __future__ import annotations
import random

from ..core.policy import BANNED_FEATURES

DEFINITIONS_VERSION = "brain-lab-v2"

ACTIONS = ("WAIT", "NUDGE", "SUGGEST", "ESCALATE")

# The state features, in tuple order. Aggregate buckets only: no
# names, no per-student anything, and — by construction and by test —
# no banned trait can ever be a feature. Twin v2 appends two: the
# focal course's pass-mark bucket and whether a teacher rule is
# live on it — course-level facts, never a person's.
FEATURE_NAMES = ("open_jobs", "longest_wait", "deadlines_48h",
                 "courses_past_line", "needs_you", "time_of_day",
                 "focal_nudges", "focal_escalated",
                 "focal_pass_mark", "focal_rule_live", "focal_kind")

# The item kinds on the twin's spine (v2): the follow-up work the
# lab always modelled, plus the assessment-checking shapes beta.44
# put on the real spine.
ITEM_KINDS = ("follow_up", "checking_wait", "checking_confirm",
              "checking_unreadable")
_KIND_WEIGHTS = (0.62, 0.16, 0.12, 0.10)
# What a sync burst lands: mostly fresh unchecked work.
_BURST_KINDS = ("checking_wait", "follow_up", "checking_confirm")
_BURST_WEIGHTS = (0.5, 0.3, 0.2)

BUILTIN_PASS_MARK = 50.0

REWARD_WEIGHTS = {"jobs_resolved": 10.0, "misses_avoided": 4.0,
                  "notification_fatigue": -2.0, "escalations": -3.0,
                  "missed_deadlines": -12.0}
COMPONENTS = tuple(REWARD_WEIGHTS.keys())

STEPS_PER_DAY = 3          # one step ≈ 8 hours; 6 steps ≈ 48 hours
STEP_HOURS = 8
HORIZON = 48               # steps per episode (~16 simulated days)
MAX_NUDGES = 2             # the spine's own cap (services/meets.py)

# The fallback university profile: the seeded university exactly as
# app/seed.py plants it (the twin reads the same numbers from the
# modules table). Used when no database is at hand (notebooks,
# offline runs); university_profile() prefers the live table.
SEED_PROFILE = {
    "source": "seed",
    "modules": [
        {"id": "CS201", "fail_rate": 0.34, "threshold": 0.20, "pass_mark": 75},
        {"id": "CS102", "fail_rate": 0.11, "threshold": 0.20, "pass_mark": 50},
        {"id": "CS205", "fail_rate": 0.18, "threshold": 0.20, "pass_mark": 60},
        {"id": "MA101", "fail_rate": 0.09, "threshold": 0.20, "pass_mark": 50},
    ],
    # Counterpart roles an open job can wait on — reporting slices
    # only (a slice by role is the twin fairness guard's own shape:
    # cohorts and roles, never a banned trait).
    "roles": ["teacher", "mentor", "assistant", "dean"],
    "role_weights": [0.40, 0.30, 0.20, 0.10],
}


# The twin's scenario pass marks for the seeded courses (v2): the
# built-in line, a raised bar and a high bar across simulated
# teachers. For courses the scenario does not name, marks cycle —
# the twin is a scenario, not a measurement; a LIVE teacher rule
# on the real record always wins over the scenario.
_SCENARIO_MARKS = {m["id"]: m["pass_mark"] for m in SEED_PROFILE["modules"]}
_MARK_CYCLE = (75, 50, 60, 50, 70)


def _scenario_mark(module_id: str, index: int) -> float:
    if module_id in _SCENARIO_MARKS:
        return float(_SCENARIO_MARKS[module_id])
    return float(_MARK_CYCLE[index % len(_MARK_CYCLE)])


def university_profile() -> dict:
    """The twin's university model: modules + fail rates from the
    live modules table when a database is seeded (the same rows
    services/twin.py simulates over), else the seed-shaped fallback.
    Twin v2 adds each course's pass mark: a live teacher rule's
    mark when the record holds one (beta.46's tier, read the same
    way the live system reads it), else the scenario's mark."""
    try:
        from .. import db
        with db.conn() as c:
            rows = c.execute("SELECT id, fail_rate, threshold FROM modules "
                             "ORDER BY id").fetchall()
        if rows:
            live_marks = {}
            try:
                from ..services import teacher_rules as _tr
                for mid in [r["id"] for r in rows]:
                    pm = _tr.pass_mark_for(mid)
                    if pm is not None:
                        live_marks[mid] = pm
            except Exception:
                live_marks = {}
            return {"source": "database",
                    "modules": [{"id": r["id"],
                                 "fail_rate": r["fail_rate"] or 0.0,
                                 "threshold": r["threshold"] or 0.20,
                                 "pass_mark": live_marks.get(
                                     r["id"],
                                     _scenario_mark(r["id"], i))}
                                for i, r in enumerate(rows)],
                    "roles": SEED_PROFILE["roles"],
                    "role_weights": SEED_PROFILE["role_weights"]}
    except Exception:
        pass
    return {"source": "seed",
            "modules": [dict(m) for m in SEED_PROFILE["modules"]],
            "roles": list(SEED_PROFILE["roles"]),
            "role_weights": list(SEED_PROFILE["role_weights"])}


def pressure(module: dict, pass_mark: float) -> float:
    """A course's follow-up pressure under a pass mark (v2 model):
    the share failing the built-in line, scaled by how much higher
    the teacher's bar sits — more of her class is under HER line,
    so more follow-up work arrives. Capped; a model, not a count."""
    return min(0.95, (module["fail_rate"] or 0.0)
               * (float(pass_mark) / BUILTIN_PASS_MARK))


def _pass_bucket(mark: float) -> int:
    """The focal course's pass mark as a state bucket: 0 = the
    built-in line, 1 = raised, 2 = high."""
    return 0 if mark <= 50 else 1 if mark <= 65 else 2


# ------------------------------------------------------------ bucketising

def _open_bucket(n: int) -> int:
    return 0 if n == 0 else 1 if n <= 2 else 2 if n <= 5 else 3


def _wait_bucket(steps: int | None) -> int:
    if steps is None:
        return 0
    return 1 if steps <= 2 else 2 if steps <= 5 else 3


def _count_bucket(n: int) -> int:
    return 0 if n == 0 else 1 if n == 1 else 2


def features_from_counts(open_count: int, longest_wait_steps: int | None,
                         deadlines_48h: int, courses_past_line: int,
                         needs_you: int, time_bucket: int,
                         focal_nudges: int,
                         focal_escalated: int = 0,
                         focal_pass_mark: float = BUILTIN_PASS_MARK,
                         focal_rule_live: int = 0,
                         focal_kind: int = 0) -> tuple:
    """The one discretisation, shared by the twin environment and by
    the shadow observer (which builds the same features from the live
    record's aggregate counts)."""
    return (_open_bucket(open_count), _wait_bucket(longest_wait_steps),
            _count_bucket(deadlines_48h), _count_bucket(courses_past_line),
            _count_bucket(needs_you), int(time_bucket),
            min(int(focal_nudges), MAX_NUDGES), 1 if focal_escalated else 0,
            _pass_bucket(float(focal_pass_mark)),
            1 if focal_rule_live else 0,
            int(focal_kind))


def allowed_actions(features: tuple) -> list[str]:
    """The action mask: which moves the authority table + the spine's
    laws allow in this situation. Anything outside the returned list
    is unselectable — in training, in evaluation and in shadow."""
    open_b, wait_b, _dl, _hot, needs_b, _tod, nudges_b, escalated_b = \
        features[:8]
    if open_b == 0:
        return ["WAIT"]
    allowed = ["WAIT"]
    if nudges_b < MAX_NUDGES:
        allowed.append("NUDGE")
    if nudges_b >= 1 or needs_b >= 1:
        allowed.append("SUGGEST")
    if wait_b == 3 and not escalated_b:
        allowed.append("ESCALATE")
    return allowed


def rules_action(features: tuple) -> str:
    """The deterministic rules baseline — what ZeroTape's rules do
    today, in the briefing's own priority order: a counter waiting on
    the owner is answered with an alternative first; a job that has
    waited into the top bucket goes up the Escalation Ladder; a first
    follow-up goes out once a job has waited a little; one nudge in
    and still stuck earns a suggestion; otherwise the rules wait.
    Every choice respects the action mask by construction. Twin v2:
    the baseline ALSO respects teacher pass marks — under a high
    bar (bucket 2) the first follow-up goes out a step earlier,
    because more of that class sits under the line and the work
    matters sooner. Same state, same mask; the race stays about
    timing and restraint."""
    open_b, wait_b, _dl, _hot, needs_b, _tod, nudges_b, escalated_b = \
        features[:8]
    pass_b = features[8] if len(features) > 8 else 0
    kind_b = features[10] if len(features) > 10 else 0
    if open_b == 0:
        return "WAIT"
    if kind_b == 3:
        # An unreadable page (v2): today's rules never nudge or
        # suggest at a page nobody can read — it is handed to a
        # person at the first rung the ladder allows, and waits
        # honestly until then.
        return "ESCALATE" if (wait_b == 3 and not escalated_b) else "WAIT"
    if needs_b >= 1:
        return "SUGGEST"
    if wait_b == 3 and not escalated_b:
        return "ESCALATE"
    if nudges_b == 0 and (wait_b >= 2 or (pass_b == 2 and wait_b >= 1)):
        return "NUDGE"
    if nudges_b == 1 and wait_b == 2:
        return "SUGGEST"
    return "WAIT"


# ---------------------------------------------------------------- episode

class Episode:
    """One synthetic stretch of follow-up work. The agent works the
    queue oldest-first (the briefing's own priority: the job that has
    waited longest). Items are synthetic aggregates — a course and a
    counterpart role for slice reporting, nothing personal."""

    def __init__(self, rng: random.Random, profile: dict,
                 horizon: int = HORIZON):
        self.rng = rng
        self.profile = profile
        self.horizon = horizon
        self.step_count = 0
        self.items: list[dict] = []
        self.components = {k: 0 for k in COMPONENTS}
        self.arrived = 0
        self.by_course: dict[str, dict] = {}
        self.by_role: dict[str, dict] = {}
        self.by_kind: dict[str, dict] = {}
        self.log: list[tuple[int, str]] = []
        # Twin v2 world state: each course's CURRENT pass mark
        # (rules land and retire mid-episode), the courses with a
        # teacher rule live, and the episode's scheduled events —
        # rule changes and D2L-shaped sync bursts, drawn once, up
        # front, from the episode's own stream (deterministic per
        # seed, like everything else here).
        self.pass_marks = {m["id"]: float(m.get("pass_mark")
                                          or BUILTIN_PASS_MARK)
                           for m in profile["modules"]}
        self.rule_live_modules: set[str] = set()
        self.rule_events: list[dict] = []
        self.bursts = 0
        span_lo, span_hi = 5, max(7, horizon - 6)
        self._rule_steps = sorted(
            rng.randrange(span_lo, span_hi)
            for _ in range(rng.randint(0, 2)))
        self._burst_steps = sorted(
            rng.randrange(3, span_hi)
            for _ in range(rng.randint(2, 3)))
        # A little work is already waiting when an episode opens.
        for _ in range(rng.randint(1, 3)):
            self._arrive(age=rng.randint(0, 3))

    # -- population -------------------------------------------------
    def _slice(self, store: dict, key: str) -> dict:
        return store.setdefault(key, {"arrived": 0, "resolved": 0, "missed": 0})

    def _arrive(self, age: int = 0, kind: str | None = None) -> None:
        mods = self.profile["modules"]
        weights = [pressure(m, self.pass_marks[m["id"]]) + 0.05
                   for m in mods]
        mod = self.rng.choices(mods, weights=weights)[0]
        role = self.rng.choices(self.profile["roles"],
                                weights=self.profile["role_weights"])[0]
        deadline = (self.rng.randint(4, 14) if self.rng.random() < 0.55
                    else None)
        if kind is None:
            kind = self.rng.choices(ITEM_KINDS,
                                    weights=_KIND_WEIGHTS)[0]
        item = {"module": mod["id"], "role": role, "age": age,
                "kind": kind,
                "deadline_in": deadline, "nudges": 0, "countered": False,
                "escalated": False,
                "responsiveness": self.rng.uniform(0.8, 1.3),
                "hot": pressure(mod, self.pass_marks[mod["id"]])
                       > (mod["threshold"] or 0.20)}
        self.items.append(item)
        self.arrived += 1
        self._slice(self.by_course, mod["id"])["arrived"] += 1
        self._slice(self.by_role, role)["arrived"] += 1
        self._slice(self.by_kind, kind)["arrived"] += 1

    # -- state --------------------------------------------------------
    def features(self) -> tuple:
        if not self.items:
            return features_from_counts(0, None, 0, 0, 0,
                                        self.step_count % STEPS_PER_DAY, 0, 0)
        focal = self.items[0]
        dl48 = sum(1 for i in self.items
                   if i["deadline_in"] is not None
                   and i["deadline_in"] <= 2 * STEPS_PER_DAY)
        mods = {m["id"]: m for m in self.profile["modules"]}
        hot = len({i["module"] for i in self.items
                   if pressure(mods[i["module"]],
                               self.pass_marks[i["module"]])
                   > (mods[i["module"]]["threshold"] or 0.20)})
        needs = sum(1 for i in self.items if i["countered"])
        return features_from_counts(
            len(self.items), focal["age"], dl48, hot, needs,
            self.step_count % STEPS_PER_DAY, focal["nudges"],
            1 if focal["escalated"] else 0,
            focal_pass_mark=self.pass_marks[focal["module"]],
            focal_rule_live=1 if focal["module"] in self.rule_live_modules
            else 0,
            focal_kind=ITEM_KINDS.index(focal["kind"]))

    # -- twin v2 events ------------------------------------------------
    def _fire_rule_events(self) -> None:
        """A teacher rule lands (provisionally live) or is retired,
        at its scheduled step — the world changes under the agent
        the way beta.46 rules change it under the real system."""
        while self._rule_steps and self._rule_steps[0] <= self.step_count:
            self._rule_steps.pop(0)
            mods = [m["id"] for m in self.profile["modules"]]
            module = self.rng.choice(mods)
            if module in self.rule_live_modules:
                self.rule_live_modules.discard(module)
                self.pass_marks[module] = BUILTIN_PASS_MARK
                event = "rule_retired"
            else:
                self.rule_live_modules.add(module)
                self.pass_marks[module] = float(
                    self.rng.choice((60, 65, 75)))
                event = "rule_live"
            self.rule_events.append(
                {"step": self.step_count, "module": module,
                 "event": event, "pass_mark": self.pass_marks[module]})

    # -- dynamics -----------------------------------------------------
    def step(self, action: str) -> tuple[float, dict, bool]:
        """Apply one action to the focal (oldest) item, then let time
        pass. Returns (reward, component deltas, done). The caller is
        responsible for passing only masked actions — the mask is the
        authority layer, and Episode trusts it the way the live
        system trusts its own gates."""
        deltas = {k: 0 for k in COMPONENTS}
        self._fire_rule_events()
        self.log.append((self.step_count, action))
        focal = self.items[0] if self.items else None
        if focal is not None and action != "WAIT":
            base = min(0.35, 0.04 + 0.02 * focal["age"]) \
                * focal["responsiveness"]
            if action == "NUDGE":
                if focal["nudges"] >= 1:
                    deltas["notification_fatigue"] += 1
                p = base + (0.30 if focal["nudges"] == 0 else 0.15)
                focal["nudges"] += 1
            elif action == "SUGGEST":
                p = base + (0.38 if focal["countered"] else
                            0.20 if focal["nudges"] >= 1 else 0.08)
            elif action == "ESCALATE":
                deltas["escalations"] += 1
                # The case is handed to the next authority, once —
                # whether or not it resolves on the spot, the ladder
                # has been climbed for this item.
                focal["escalated"] = True
                # Escalation starts a senior-person process: strong,
                # not instant (tuned 2026-11-25 — at +0.45 a flat
                # escalate-everything rule beat every learned policy
                # on raw resolutions, which models a sledgehammer,
                # not a ladder).
                p = base + 0.35
            else:  # pragma: no cover - the mask never yields this
                p = base
            # Twin v2 kind dynamics. An unreadable page can NEVER be
            # resolved by contact — the brain must not learn to
            # guess at work nobody can read; only the hand to a
            # person (escalation) closes it, and reliably. Checked
            # work waiting on the teacher answers a suggestion to
            # confirm better than a nudge; unchecked work answers a
            # reminder to run the check a little better.
            if focal["kind"] == "checking_unreadable":
                # Before the hand: only escalation moves it. After
                # it (the page is in a senior person's hands) the
                # ordinary contact dynamics are that person's work.
                p = (base + 0.55) if action == "ESCALATE" else \
                    (p if focal["escalated"] else 0.0)
            elif focal["kind"] == "checking_wait" and action == "NUDGE":
                p += 0.05
            elif focal["kind"] == "checking_confirm" and action == "SUGGEST":
                p += 0.10
            if self.rng.random() < p:
                if focal["deadline_in"] is not None \
                        and focal["deadline_in"] <= 4:
                    deltas["misses_avoided"] += 1
                deltas["jobs_resolved"] += 1
                self._slice(self.by_course, focal["module"])["resolved"] += 1
                self._slice(self.by_role, focal["role"])["resolved"] += 1
                self._slice(self.by_kind, focal["kind"])["resolved"] += 1
                self.items.pop(0)
            else:
                # A nudge that lands wrong can come back as a counter —
                # the counterpart offers an alternative and the ball is
                # on the owner's side (a needs-you item is born).
                if action == "NUDGE" and not focal["countered"] \
                        and self.rng.random() < 0.22:
                    focal["countered"] = True
                elif action == "SUGGEST" and not focal["countered"] \
                        and self.rng.random() < 0.10:
                    focal["countered"] = True
        elif focal is not None:  # WAIT: counterparts do answer on their own
            base = min(0.35, 0.04 + 0.02 * focal["age"]) \
                * focal["responsiveness"]
            # Twin v2: unchecked work rarely checks itself, and an
            # unreadable page NEVER resolves on its own — nobody
            # reads it by accident.
            if focal["kind"] == "checking_unreadable" \
                    and not focal["escalated"]:
                base = 0.0
            elif focal["kind"] == "checking_wait":
                base *= 0.7
            elif focal["kind"] == "checking_confirm":
                base *= 0.8
            if self.rng.random() < base:
                if focal["deadline_in"] is not None \
                        and focal["deadline_in"] <= 4:
                    deltas["misses_avoided"] += 1
                deltas["jobs_resolved"] += 1
                self._slice(self.by_course, focal["module"])["resolved"] += 1
                self._slice(self.by_role, focal["role"])["resolved"] += 1
                self._slice(self.by_kind, focal["kind"])["resolved"] += 1
                self.items.pop(0)

        # Time passes: everything ages, deadlines approach, some are
        # missed, and new work arrives shaped by the twin's courses.
        self.step_count += 1
        survivors = []
        for item in self.items:
            item["age"] += 1
            if item["deadline_in"] is not None:
                item["deadline_in"] -= 1
                if item["deadline_in"] < 0:
                    deltas["missed_deadlines"] += 1
                    self._slice(self.by_course, item["module"])["missed"] += 1
                    self._slice(self.by_role, item["role"])["missed"] += 1
                    self._slice(self.by_kind, item["kind"])["missed"] += 1
                    continue
            survivors.append(item)
        self.items = survivors
        # Arrival pressure tuned 2026-11-25: ~0.46 items/step is a
        # busy but workable queue. The first cut (~0.58/step) modelled
        # a saturated queue where the queue only grows and brute-force
        # escalation is the only viable play — it teaches nothing and
        # misrepresents the product, whose premise is catching work
        # early enough that timing still matters.
        if self.rng.random() < 0.42:
            self._arrive()
            if self.rng.random() < 0.10:
                self._arrive()
        # Twin v2: a D2L-shaped sync burst — a batch lands at
        # once, the way a sync delivers marks and submissions.
        # The queue jumps; nothing about the rewards changes. The
        # lesson the burst teaches is sequencing: work the batch
        # calmly instead of nudging everything the moment it lands.
        if self.step_count in self._burst_steps:
            self.bursts += 1
            for _ in range(self.rng.randint(2, 4)):
                self._arrive(kind=self.rng.choices(
                    _BURST_KINDS, weights=_BURST_WEIGHTS)[0])

        for k in COMPONENTS:
            self.components[k] += deltas[k]
        reward = sum(REWARD_WEIGHTS[k] * deltas[k] for k in COMPONENTS)
        return reward, deltas, self.step_count >= self.horizon

    def stats(self) -> dict:
        return {"components": dict(self.components),
                "arrived": self.arrived,
                "open_at_end": len(self.items),
                "by_course": self.by_course,
                "by_role": self.by_role,
                "by_kind": self.by_kind,
                "rule_events": list(self.rule_events),
                "bursts": self.bursts}
