# ZeroTape — Autonomous University OS

Multi-agent swarm that removes university red tape: agents detect problems early,
negotiate through a formal **contract protocol**, execute only on consensus,
and write every step to a **tamper-evident hash-chained audit log**.
Humans decide contested / high-impact cases.

## The two source docs — and how we reconciled them

| Doc | Says | Decision for build |
|---|---|---|
| Complete Report (Doc 1) | DynamoDB + Bedrock from day 1, 4-week plan, 6 dashboards | Keep as the *vision + demo story* |
| Master Spec (Doc 2) | Local-first: SQLite → Postgres, deterministic local AI provider by default, frontend AFTER API stabilises, calling is Part 4, students email-only | Keep as the *engineering order* |

**Reconciled rule (do not break this):**
Build Part 1 local core first with SQLite + a mock/deterministic AI provider,
behind clean interfaces (`AIProvider`, `Store`). Swap in Bedrock + DynamoDB/Postgres
later without rewriting agents. This lets you start TODAY with zero AWS cost,
zero blocked accounts, and a demo that works offline — which Doc 1 itself lists
as a top risk (Bedrock latency/throttling in the demo).

## Stack
- Backend: Python 3.11+, FastAPI, Pydantic v2, SQLite (local) → PostgreSQL (prod) / DynamoDB adapter (optional)
- AI: Provider interface — `LocalDeterministicProvider` (default) → Amazon Bedrock Converse (Claude) when enabled
- Frontend (Part 2): React + Vite + TailwindCSS, WebSocket telemetry
- Tests: pytest, Playwright (Part 2)

## Repo layout
```
zerotape/
  backend/app/
    core/      # contract state machine, audit chain, policy, load score
    agents/    # BaseAgent + Dean, Student, Mentor, Assistant, Auditor, Developer
    api/       # FastAPI routes
  backend/tests/
  frontend/    # Part 2 — do not start until API contract is frozen (docs/api-contract.md)
  docs/        # api-contract.md, events.md, decisions.md, ROADMAP.md
  data/seed/   # synthetic data only — never real student data for the capstone demo
```

## Quickstart (local, Day 1)
```bash
cd backend
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp ../.env.example .env
uvicorn app.main:app --reload --port 8000
# open http://localhost:8000/docs
pytest -q
```

## Non-negotiables (from Master Spec)
1. No automatic final grades, misconduct verdicts, or discipline — human only.
2. Similarity ≠ plagiarism. Never collapse evidence into one % score.
3. Students: email only. No calls / SMS / WhatsApp to students, ever in this build.
4. Staff calling is Part 4 only, gated by consent + verified numbers + kill switch.
5. Every committed action has: a contract, votes, a plain-language receipt, and an audit hash.
6. Synthetic data only for demo until university data approval exists.
