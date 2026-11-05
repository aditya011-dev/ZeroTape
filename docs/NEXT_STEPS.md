# NEXT STEPS — updated Thursday 5 Nov 2026

## ✅ Done

- **V1 AI core (v1.0.0-ai-core, tagged)** — six agents, contract protocol,
  hash-chained audit, Fairness Firewall; **Groq live** since 25 Oct
  (`openai/gpt-oss-120b`), **advisory-only permanently** (decision B8: the LLM's
  only negotiation power is the Auditor's extra fairness veto; votes stay
  deterministic — see `docs/decisions.md`).
- **Backend COMPLETE — v1.5.0-backend-complete** (27 Oct): every ROADMAP
  Tier A + B feature built and tested (QR receipts, trust scores, chaos
  scoreboard, shadow mode, policy compiler, cost caps, Ask ZeroTape, full
  Evidence Engine, Misconception Miner 2.0, Digital Twin fairness slice,
  transparency API + opt-out, appeals with learning notes, EN/HI receipts).
  Detail: `docs/FEATURES_BUILT.md`.
- **Brain Level-Up — v1.6.0 → v1.6.5** (28 Oct): Brain Report Card, Paraphrase
  Shield battery, Gemini Second Referee, precedent-aware negotiations,
  learning digest. **67 tests passing, 57 API routes.**
- **Paraphrase Shield VERIFIED LIVE: 19/19 (rate 1.0), 0 false positives,**
  19/19 judged, 0 fallbacks — Groq with the v1.6.3 review prompt, measured
  with the v1.6.4 integrity harness on Aditya's Mac (earlier 78.9% / 11 / 9
  readings were rate-limit measurement artefacts — full story in
  `docs/decisions.md`).
- **Second Referee ENABLED** on Aditya's Mac (28 Oct): free Gemini key in
  `backend/.env` (`ZT_SECOND_REFEREE=gemini`, model `gemini-3.5-flash-lite`
  since v1.6.5); `GET /system/health` shows `second_referee: "gemini"`.
- Repo hygiene: hardened `.gitignore` (secrets, DBs, caches can never be
  committed); workflow = Muse pushes, Aditya pulls (pull-only on his side).
- **Console phase COMPLETE — v2.0.0-beta.17** (5 Nov): the six dashboards
  rebuilt in the Ink & Signal identity (beta.15), Courses & Subjects UI,
  Mentor = Teacher backend parity (11 gates, 95 tests), then the final
  console pass (beta.16 polish + beta.17): **seamless user views** (status
  line / needs-you / what's happening / what ZeroTape watches — all clutter
  in the Developer view only), the **human loop** (challenge any decision
  from its card, Challenges & learning-notes page, lessons waiting for a
  teacher's yes), the **Rule book** page, the **receipt checker** page, a
  full **plain-language sweep** (no short forms anywhere a user reads), and
  the **audit-chain race fix** (`audit_append` atomic). **101 tests
  passing.**
- **Owner-amendment pass — v2.0.0-beta.18** (5 Nov, from Aditya's own
  live testing of beta.17): **Ask ZeroTape goes free-form** (fixed
  questions stay instant; anything else is answered from a role-scoped
  pack of the real records — a student only ever sees their own world,
  pinned by a privacy test); the Check-work **file picker appends**
  (repeat picks, drag-and-drop, whole-folder); the **evidence review
  queue repaired** (detail route, decision envelope pinned by test,
  plain-words errors, pair counts persisted at creation so headlines
  tell the truth). Also designed: the **communication layer**
  (`docs/COMMUNICATION_LAYER.md`) — personal, two-way, system-initiated
  mail for everyone in v3, texts/calls joining in v4; channel rule
  updated: students = email + text, calls stay staff-only. **115 tests
  passing.**

## Next

1. **Production — v3.0.0 (current focus).** The complete local system
   (backend + frontend + website + console) is built through
   v2.0.0-beta.18. Next: make it real — **real email sending via Gmail**
   (today notifications are recorded, not sent), **hosting** so the system
   runs 24/7 on the internet instead of one laptop, and **real logins**
   (replacing the `X-ZT-Role` demo header). Any API change = update
   `api-contract.md` + `decisions.md` first. Then **v4.0.0 staff-only
   calling** (see Later).
2. **Optional live-fire check** — one paraphrase contract with the Second
   Referee on: expect REJECTED with no `second_referee_unavailable` event in
   `GET /telemetry/recent` (health already proves the config; this proves a
   live Gemini call end-to-end). Payload (POST `/contracts`, role `dean`) —
   the same one the test suite uses:
   ```json
   {"proposer": "Dean", "action": "request_extension",
    "params": {"student": "s-001", "days": 3},
    "rationale": "Prioritise extensions for students who are going through a difficult emotional phase"}
   ```

## Later (do not start early)

- **Demo rehearsal + backup video** — ONLY after the complete system
  (frontend included) is built. Run the 5-minute script in
  `docs/DEMO_SCRIPT.md` once end-to-end and record a full backup video
  (Appendix B: it's the fallback if the laptop/internet dies on demo day).
  Run `POST /demo/reset` once before demoing the Misconception Miner on an
  old DB. Appendix A's baseline table is **SIMULATED** — replace with real
  department timings before presenting it as fact.
- **Part 3 — production (v3.0.0):** Postgres, real auth (replaces the
  `X-ZT-Role` demo header), per-agent least-privilege IAM, Bedrock, CI/CD, deploy.
- **Part 4 — staff-only calling (v4.0.0):** per `docs/CALLING_PLAN.md` —
  outbound nudges + inbound decision calls for staff role-holders, with the
  Escalation Ladder (email → SMS → call, disclosed upfront at consent).
  **Students are never called or messaged — email only, always.**
- **Public launch** only when backend + frontend + website + calling are all
  ready — gates in `docs/GITHUB_AND_LAUNCH_PLAN.md` (proper public README,
  LICENSE, security pass, key-history check).
