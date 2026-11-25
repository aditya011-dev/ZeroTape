"""The RL Brain Lab (owner-approved design, 2026-11-14; built
2026-11-25). ZeroTape's own small learned policy, beside the
deterministic core — never inside it.

  - env.py      the twin episode environment: synthetic stretches of
                university follow-up work, shaped by the seeded
                university (the same modules and fail rates the
                digital twin reads). The policy learns CHOICES here:
                when to nudge, wait, suggest or escalate on open work.
  - policy.py   the learner: tabular Q-learning over a discretised,
                aggregate, fairness-safe state. Standard library only.
  - train.py    deliberate training runs — fixed seeds, reproducible,
                writing a versioned policy artifact + a provenance
                manifest. Training happens ONLY here, ONLY on twin
                episodes. Nothing trains live, ever.
  - evaluate.py the Report Card: the policy against the deterministic
                rules baseline on held-out twin episodes, reward
                components reported SEPARATELY (house style: never one
                blended verdict), fairness slices by course and by
                role — never by a banned trait.
  - shadow.py   shadow mode: the policy observes REAL current
                situations (aggregate counts from the live record),
                records the action it WOULD take next to the rules
                baseline's action, and never acts, never executes,
                never trains on what it sees.

The policy proposes; the deterministic rules / authority / fairness
layer disposes. In this build the policy has NO path to a live
decision at all. Promotion is never automatic: the owner reviews the
Report Card and decides. See docs/BRAIN_LAB.md.
"""
