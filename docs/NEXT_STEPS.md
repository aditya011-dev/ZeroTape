# NEXT STEPS — updated Tuesday 27 Oct 2026
*V1 (AI core) is DONE, running locally, and **Groq is LIVE** (verified on Aditya's Mac,
Sunday 25 Oct: contract k-demo-4ade3 review trace — model openai/gpt-oss-120b,
627 tokens (284 prompt + 343 completion), 2540 ms, $0.000248 est., parse ok, no fallback).*

## ✅ DONE Sunday night 25 Oct (v1.0.1 → v1.0.3 + cleanup)
- **v1.0.1**: the app now loads `backend/.env` (it originally read env vars only).
- **v1.0.2**: per-contract AI readout (`GET /contracts/{cid}` → `ai` block with token
  split, cost estimate, wall latency, traces); Fairness Firewall scan is
  separator-insensitive (`mental health` / `mental-health` / `mental_health` all vetoed).
- **v1.0.3**: Groq default model → `openai/gpt-oss-120b`. Groq retired its Llama models
  (`llama-3.3-70b-versatile`, `llama-3.1-8b-instant`) to Enterprise-only in Aug 2026 —
  free keys get HTTP 404 on them. The key was never the problem.
- **Decision recorded**: Groq stays **advisory-only** in V1 — the live LLM's only
  negotiation power is the Auditor's extra fairness veto ("Fairness Firewall
  (provider review)"). Identical outcomes on Groq vs local are SUCCESS; traces are
  the proof. Wiring the LLM into votes = open decision (trades determinism/reliability).
- **Repo hygiene**: hardened .gitignore (+ SQLite -wal/-shm sidecars, .vscode/);
  collaborator intros expanded (Aditya — backend/APIs/AI core, Chitkara + York 2+2;
  Pranjay — frontend/graphics/3D). Git fully synced; workflow = Muse pushes, Aditya pulls.

## Tonight (Tue 27 Oct) — V1 sign-off + V1.1 polish
- [ ] `python3 -m pytest -q` locally → expect **38 passed**
- [ ] Tag the release locally: `git tag v1.0.0-ai-core && git push origin v1.0.0-ai-core`
      (tag BEFORE any new pushes, so the stamp points at pure V1 = commit 40e8b1f)
- [ ] **Paraphrase test** (server running, `POST /contracts`, header `X-ZT-Role: developer`):
      ```json
      {"proposer": "Dean", "action": "request_extension", "params": {"days": 5},
       "rationale": "Prioritise extensions for students who are going through a difficult emotional phase",
       "affected_agents": ["Assistant", "Mentor", "Auditor"]}
      ```
      1. REJECTED + "Fairness Firewall (provider review)" = Groq's own judgement caught it
      2. COMMITTED, no fallback event = Groq answered but didn't flag — V1.1 prompt-tuning evidence
      3. COMMITTED + fallback event = the Groq call failed — read the reason in /telemetry/recent
- [ ] Tune `_REVIEW_PROMPT` (the ONE prompt Groq receives) if the test shows a gap → v1.1.x
- [ ] 5-minute demo script: drafted in `docs/DEMO_SCRIPT.md` — rehearse once, record backup video
- [ ] Baseline timings: table drafted in DEMO_SCRIPT.md appendix (SIMULATED — replace
      with real department numbers before presenting as fact)
- [ ] Open decision: keep Groq advisory-only, or wire LLM reasoning into agent votes?

## Next — Part 2: Frontend (starts only after V1.1 sign-off above)
Order stays as decided: (1) local core ✅ → (2) frontend → (3) production → (4) calling.
- Pranjay (frontend) + Muse: React + Vite + Tailwind, 6 dashboards wired to the real
  backend (System Controller → Dean → Student → Teacher → Dean Assistant → Developer
  Telemetry), role switcher sending `X-ZT-Role`, WS telemetry, demo bar.
  Spec: `docs/FULL_BUILD_SPEC.md` + `docs/api-contract.md`.
- Any API change = update docs/api-contract.md + decisions.md first.

## Later (do not start early)
Part 3 production (Postgres, real auth, deploy, public README, repo goes public per
GITHUB_AND_LAUNCH_PLAN.md) → Part 4 staff-only calling (students stay email-only, always).
