# NEXT STEPS — updated Wednesday 28 Oct 2026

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

## Next

1. **Complete the full, product-ready system (current focus)** — the goal
   is a complete working ZeroTape.ai, not demo polish (Aditya, 28 Oct 2026:
   demo work is parked until the whole system, frontend included, is built).
   Frontend v2 is now the **in-repo beta track: v2.0.0-beta.11** — the
   app lives in `frontend/`: the Phase B front door (a
   notyourcollege.com-grade landing in the locked Ink & Signal identity —
   living ring mark with an orbiting lime triangle, cursor-reactive
   particle swarm, five-scene scroll story, live brain data with an
   honest offline state) in front of the six dashboards wired to the real
   backend against the frozen contract in `docs/api-contract.md`. The
   backend also carries Courses & Subjects management (POST/PATCH
   /modules for staff roles). Next = **rebuild the six dashboards in the
   new identity, including the Courses screens for Assistant / Teacher /
   Mentor**. Any API change = update `api-contract.md` + `decisions.md`
   first. Production hardening follows as v3.0.0 (see Later).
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
