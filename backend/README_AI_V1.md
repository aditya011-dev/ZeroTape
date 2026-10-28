# ZeroTape.ai V1 — AI Core / Backend (standalone)

**V1 is the AI core only.** It runs and demos entirely on its own: FastAPI docs at `/docs`, curl, the five demo scenarios, and a CLI demo (`run_demo.py`). There is **no frontend in V1** — the frontend is the last job, later, and will only consume this API.

**Backend completion pack — `1.5.0-backend-complete` (2026-10-27).** Every ROADMAP Tier A + Tier B backend feature is now built (per-feature detail: `../docs/FEATURES_BUILT.md`): verifiable QR receipts + verify-by-hash, full computed Trust Scores, Chaos Scoreboard, Shadow Mode, Policy Compiler with clause citations in contract responses, per-agent cost caps, Ask ZeroTape (NL queries over real data), the full Evidence Engine (text/code/AST/notebook metrics, starter exclusion, safe ZIP intake, viva suggestion), Misconception Miner 2.0 (clusters → micro-lesson drafts → teacher approval), Digital Twin 2.0 fairness slice, Student Transparency API + analytics opt-out, Courtroom appeals with learning notes, and multilingual (EN/HI) receipts.

**Brain Level-Up pack — `1.6.0-brain-level-up` (2026-10-28).** The brain gets measured and strengthened (detail: `../docs/FEATURES_BUILT.md` §14–18): a **Brain Report Card** benchmark pack (scenarios + 10× consistency + fairness probes + AI-trace stats, throwaway DB, `run_report_card.py`), a **Paraphrase Shield battery** (19 disguised-bias cases + 9 controls scored through the deterministic scan and the provider's review separately, honest offline/live modes, `run_shield.py`), an opt-in **Second Referee** (`ZT_SECOND_REFEREE=gemini` — an independent Gemini fairness review; either referee can trigger the Auditor veto, failures log `second_referee_unavailable` and never block), **precedent-aware negotiations** (responses cite up to 3 past decided same-action contracts — informational only, never steering outcomes), and a **learning digest** (`GET /learning/digest`). Groq remains advisory-only throughout.

## What V1 is
An Autonomous University OS core: six specialised agents (Dean, Student, Mentor, Assistant, Red-Team Auditor, Developer) that detect problems, **negotiate formal contracts** (propose → object → counter → vote → commit / reject / escalate, max 3 rounds), execute only on quorum, escalate deadlocks to a human, and write every step to a **hash-chained, tamper-evident audit log** with a plain-language receipt per contract.

## Architecture
```
backend/
  run_demo.py            CLI demo: all 5 scenarios, step by step, no server needed
  app/
    main.py              FastAPI entrypoint (uvicorn app.main:app) — all endpoints, RBAC, CORS
    db.py                SQLite persistence (stdlib sqlite3), persistent audit chain, controls, trust counters
    seed.py              Synthetic seed: 4 modules, 8 students (aliases), 21-day deadlines incl. collisions, cohorts, evidence job
    telemetry.py         Event bus: persisted events + WS /ws/telemetry + GET /telemetry/recent
    core/
      contracts.py       Contract state machine (unit-tested core, unchanged from Day-1 spine)
      audit.py           SHA-256 hash-chain primitives
      load_score.py      Explainable cognitive load score (formula is returned with every score)
      policy.py          Policy rules + Fairness Firewall (banned features)
    ai/provider.py       AIProvider interface · LocalDeterministicProvider · BedrockProvider (disabled stub)
    agents/
      base.py            BaseAgent (wakes_on, tools, prompt_version, model)
      agents.py          Dean, Student, Mentor, Assistant, Auditor, Developer classes
    services/
      negotiation.py     Negotiation engine: agents + state machine + persistence + telemetry + AI traces
      evidence.py        Evidence Engine full (text/code/AST/notebook metrics, starter exclusion, safe ZIP intake)
      twin.py            Digital Twin 2.0 (seeded Monte Carlo + fairness slice, labelled simplified simulation)
      receipts.py        Verifiable receipts (EN/HI templated text), QR SVG, verify-one-record
      trust.py           Full agent trust calibration computed from contracts/audit/traces
      caps.py            Per-agent daily cost caps (ZT_AGENT_CAP_<AGENT>_USD) + spend from AI traces
      shadow.py          Shadow Mode (env ZT_SHADOW_AGENTS + API toggle, would-have-done records)
      policy_compiler.py Handbook text -> JSON rules, contradiction detection, contract citations
      chaos.py           Chaos Scoreboard checks (run in a throwaway DB)
      ask.py             Ask ZeroTape: deterministic intents over real data, templated summaries
      misconceptions.py  Misconception Miner 2.0: clusters, question bank, micro-lesson drafts/review
      reportcard.py      Brain Report Card benchmark pack (throwaway DB, summary stored in brain_runs)
      shield.py          Paraphrase Shield battery runner (scan layer vs provider layer, honest modes)
      learning.py        Learning-loop digest (appeals / learning notes / feedback gate / lessons)
    evals/
      shield_cases.py    Paraphrase Shield case data (19 disguised-bias + 9 benign controls)
  tests/                 test_core.py + test_api.py + test_providers.py + test_envload.py + test_v11_fixes.py + test_backend_complete.py + test_brain_levelup.py
```

## Agents
| Agent | prompt_version | Wakes on | Job |
|---|---|---|---|
| Dean | dean-v3 | module fail-rate high, budget threshold | Drafts TA requests / budgets, proposes contracts, counters objections |
| Student | student-v2 | grade drop, deadline cluster | Extension + mentor-booking contracts, load scoring |
| Mentor | mentor-v2 | midterm results, grade drop | Clusters students by failed question, cohort channels, micro-syllabus |
| Assistant | assistant-v2 | new contract in queue | Policy check + summary for the Dean's decision queue |
| Auditor (red-team) | auditor-v3 | every proposed contract | **Hard veto** on Fairness Firewall breaches; objects on policy breaches; judge support in appeals |
| Developer | developer-v1 | errors, API timeout | Cache fallback in safe mode, incidents, telemetry |

Every AI interaction writes an **AI trace** into the audit log: `provider, model, prompt_version, policy_version, input_hash` (hash only — never raw sensitive prompts), `latency_ms, cost_usd` (0.0 locally), `parse_status`.

## Policy + Fairness Firewall
`GET /policy` returns: `max_extension_days=7, ta_budget_cap=1/term, ta_max_weeks=6, fail_threshold=0.20, max_rounds=3`.
Banned features — **race, ethnicity, religion, mental_health, zip, gender, disability, caste, nationality, sexual_orientation** — can never be used in reasoning: a contract or task referencing one is hard-vetoed / rejected. Load and at-risk scores use only deadlines, assessment weight and grade trend.

## Install / run / test
```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt

# 1) CLI demo (fastest way to SEE V1 — no server, throwaway DB)
python run_demo.py

# 2) API server
uvicorn app.main:app --port 8000
#    docs: http://localhost:8000/docs   ·   DB file: backend/zerotape.db (override with ZT_DB_PATH)

# 3) Tests (uses its own temp DB, never touches your dev DB)
python -m pytest -q        # 54 passed (38 V1 + 16 backend-completion pack, all HTTP mocked/local)
```
Auth locally: header `X-ZT-Role: student|teacher|mentor|assistant|dean|developer` (no header = developer, local demo convenience). RBAC violations return 403 and are written to the audit log as security events.

### Demo with curl
```bash
curl -X POST localhost:8000/demo/trigger/failing-module -H "X-ZT-Role: developer"
curl -X POST localhost:8000/demo/trigger/grade-drop        -H "X-ZT-Role: developer"
curl -X POST localhost:8000/demo/trigger/deadline-collision -H "X-ZT-Role: developer"
curl -X POST localhost:8000/demo/trigger/outage-test       -H "X-ZT-Role: developer"
curl -X POST localhost:8000/demo/trigger/deadlock          -H "X-ZT-Role: developer"
curl localhost:8000/audit/verify -H "X-ZT-Role: developer"
curl -X POST localhost:8000/demo/reset -H "X-ZT-Role: developer"
```

## API list (all working, none stubbed)
Health/controls: `GET /system/health` · `POST /system/pause` · `POST /system/safe-mode` · `POST /agents/{name}/toggle`
Agents/policy: `GET /agents` (incl. trust scores + prompt versions) · `GET /agents/{role}/state` · `GET /policy`
Contracts: `GET /contracts?status=` · `GET /contracts/{id}` · `POST /contracts` (runs live negotiation) · `POST /contracts/{id}/decision` · `POST /contracts/{id}/appeal` (Courtroom review) · `GET /contracts/{id}/receipt` (plain language + audit hash + QR payload)
Students/modules: `GET /students` · `GET /students/at-risk` · `GET /modules` · `GET /collision-radar`
Tasks: `GET/POST /tasks` (idempotency-key support) · `POST /tasks/{id}/transition` (validated Master-Spec state flow)
Cohorts: `GET /cohorts` · `POST /cohorts/{id}/launch` (teacher only; channel + micro-syllabus draft)
Evidence: `POST /evidence/jobs` · `GET /evidence/jobs` · `GET /evidence/jobs/{id}/report` · `POST /evidence/jobs/{id}/disposition`
Feedback: `POST /feedback` · `GET /feedback` · `POST /feedback/{id}/review` — unreviewed *and* reviewed feedback never changes agents automatically; it only becomes eligible input for a future versioned change
Incidents/audit: `GET /incidents` · `POST /incidents/{id}/resolve` · `GET /audit` · `GET /audit/verify` · `POST /audit/tamper-test` (developer only, tampers a copy, real chain untouched)
Demo/twin/telemetry: `POST /demo/reset` · `POST /demo/trigger/{scenario}` (5 scenarios) · `POST /digital-twin/simulate` (now with fairness slice + optional `disparity_threshold`) · `GET /telemetry/recent` · `WS /ws/telemetry`
Dashboards (data aggregates for the future frontend): `GET /dashboard/{dean|assistant|teacher|mentor|student|developer|controller}`

**Backend completion pack (v1.5.0):**
Receipts: `GET /contracts/{id}/receipt?lang=en|hi` (what/why/votes/hash/verify URL + templated text) · `GET /contracts/{id}/receipt/qr` (SVG QR, COMMITTED only) · `GET /audit/verify/{record_hash}` (verify one record)
Trust & chaos: `GET /agents/trust` (full computed calibration + cost caps + learning notes) · `POST /chaos/run` · `GET /chaos/last` (throwaway-DB resilience checklist)
Shadow & policy: `POST /agents/{name}/shadow` · `GET /shadow/report` · `POST /policy/compile` · `GET /policy/versions` — contracts carry `policy_citations`
Ask: `POST /ask` (vetoes, by-agent, counts, at-risk, collisions, trust ranking, cost, audit verify — unknown intents answered honestly)
Evidence full: `POST /evidence/jobs/zip` (safe intake) — reports add AST + notebook metrics, boilerplate-exclusion note, viva next-step
Misconceptions: `GET /misconceptions` · `POST /misconceptions/{cluster_id}/micro-lesson` · `GET /misconceptions/lessons` · `PATCH /misconceptions/lessons/{id}` (teacher approve/edit)
Students: `GET /students/{sid}/transparency` · `POST /students/{sid}/opt-out` · `GET /appeals` (Courtroom outcomes + learning notes)

**Brain Level-Up pack (v1.6.0):**
Brain measurement: `POST /brain/report-card` · `GET /brain/report-card/last` (benchmark pack on a throwaway DB) · `GET /brain/shield/cases` · `POST /brain/shield/run` (disguised-bias battery; CLIs: `run_report_card.py`, `run_shield.py`)
Second Referee: env `ZT_SECOND_REFEREE=gemini` enables an independent Gemini fairness review next to the primary provider review (either can trigger the Auditor veto; `GET /system/health` → `services.second_referee`)
Precedents: every negotiation response carries `precedents` (≤3 past decided same-action contracts) + `precedent_note` — informational only
Learning: `GET /learning/digest` (appeals/overturn rate, learning notes by agent, feedback-gate counts, lesson drafts vs approved)

## AI providers — the free cascade (V1)
Select with `ZT_AI_PROVIDER`. One generic OpenAI-compatible client covers Groq / DeepSeek / OpenRouter / Ollama; Gemini has its own REST provider; everything live is wrapped in a fallback chain to the local provider.

| Provider | `ZT_AI_PROVIDER` | Get a key | Cost | Default model |
|---|---|---|---|---|
| Local deterministic | `local` | — (no key, offline) | ₹0 always | rules-v1 |
| **Groq** (recommended live) | `groq` | console.groq.com — free, **no card** | Free tier | llama-3.3-70b-versatile (fast; llama-3.1-8b-instant for cheap checks) |
| Gemini (long docs / policy) | `gemini` | aistudio.google.com — free, **no card** | Free tier | gemini-2.0-flash-lite |
| Ollama (fully local LLM) | `ollama` | install from ollama.com, `ollama pull llama3.1:8b` | ₹0, your machine | llama3.1:8b |
| OpenRouter | `openrouter` | openrouter.ai — free-tier models | Free tier on `:free` models | meta-llama/llama-3.3-70b-instruct:free |
| DeepSeek (cheapest paid) | `deepseek` | platform.deepseek.com — paid top-up, **no free API tier** | Cheapest paid per token | deepseek-chat |
| Claude via Bedrock (production) | `bedrock` | AWS account (Part 3) — no free tier | Paid | disabled stub in V1 |

Env: `ZT_LLM_API_KEY` (+ optional `ZT_LLM_BASE_URL`, `ZT_LLM_MODEL`, `ZT_LLM_TIMEOUT=15`) for the OpenAI-compatible four; `ZT_GEMINI_API_KEY` / `ZT_GEMINI_MODEL` for Gemini. See `../.env.example`.

**Recommended cascade:** dev = `local` deterministic · live demo = **Groq primary** · long-document / policy-compiler work = **Gemini** · fallback = Ollama (offline) or OpenRouter (cloud) · cheapest paid upgrade = DeepSeek · production / final = Claude on Bedrock.

**Fallback guarantee:** no key, HTTP error, timeout, or unparseable output twice → the provider wrapper logs an AI trace + telemetry event (`kind=fallback`) and answers with the local deterministic provider. A negotiation never crashes because an LLM endpoint did.

> ⚠️ **Free tiers = synthetic data only.** Free-tier providers may use submitted data under their terms. Never send real student data to Groq/Gemini/OpenRouter free tiers. V1 ships synthetic data only, which is what the free cascade is for.

## Deterministic now vs Bedrock later
- **Now (deterministic):** all agent reasoning is rules in `agents.py` via `LocalDeterministicProvider` — reproducible, free, offline. Triggers, policy, quorum, audit and fallbacks are code, not model output.
- **Later (Part 3):** `BedrockProvider` in `app/ai/provider.py` implements the same `AIProvider` interface with Claude on Bedrock (Converse API, structured tool use, Pydantic-validated output, 1 retry → deterministic fallback). It is a **disabled stub** in V1: it refuses to construct without `ZT_BEDROCK_MODEL_ID`, and no endpoint can silently call the cloud. DynamoDB/Postgres likewise swap behind `db.py` later.

## Explicit non-goals for V1
- No frontend (deferred, last job). No calling / telephony (Part 4, staff-only, gated — not built). **Students are email-only: no calls, SMS or WhatsApp to students anywhere in this codebase, by design.**
- No real student/staff data — synthetic aliases only. No automatic final grades or misconduct determinations — the Evidence Engine reports *similarity as evidence for human review*, never a determination, and never as one blended percentage. No auto-retraining from feedback.
