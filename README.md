# ZeroTape.ai — V1 (AI Core, Local)

**V1 is built and verified.** This is the AI core only — no frontend (that's the last job, by design).
AI provider: **Groq** (free tier, Llama 3.3 70B) as the primary live provider, chosen 2026-10-25.
If Groq has no key / errors / times out, ZeroTape automatically falls back to the local
deterministic provider and logs it — a negotiation never crashes.

## Drop it into your local folder, then:
```bash
cd zerotape-ai-v1/backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp ../.env.example .env          # paste your free Groq key into ZT_LLM_API_KEY (console.groq.com)
python run_demo.py               # CLI demo: watch the agents negotiate, no server needed
uvicorn app.main:app --reload --port 8000   # API + interactive docs at http://localhost:8000/docs
python -m pytest -q              # 31 tests
```
No Groq key yet? It still runs 100% — provider shows as `groq+fallback(local_deterministic)`
and every live call falls back locally. Get the free key later and just restart.

## What's inside V1
- 6 agents: Dean, Student, Mentor, Assistant, Red-Team Auditor, Developer (prompt versions in code)
- Contract negotiation: propose → object → counter (max 3 rounds) → quorum vote → COMMITTED / REJECTED / ESCALATED to a human
- Hash-chained audit log (SHA-256) + verify + non-destructive tamper test
- Policy + Fairness Firewall (banned features hard-vetoed), explainable cognitive load score
- Task workflow, evidence engine slice (similarity = evidence for human review, never a verdict), feedback review gate
- Collision radar, digital-twin lite, incidents + safe mode, agent toggles + trust scores, WebSocket telemetry
- SQLite persistence — contracts and audit survive restarts
- Providers: Groq (primary) · local deterministic · Gemini · DeepSeek / OpenRouter / Ollama (same OpenAI-compatible client) · Bedrock = disabled stub (production story)
- 5 demo scenarios: failing-module, grade-drop, deadline-collision, outage-test, deadlock

## Verified (2026-10-25, by Muse after the build)
- pytest: **31 passed** (core + API + providers)
- run_demo.py: all 5 scenarios complete; audit verify ok (40 records); tamper detected, real chain intact
- Live API: health shows `groq+fallback(local_deterministic)` with no key; failing-module → COMMITTED round 2 (TA countered 2→1); audit verify ok; student trying to pause the swarm → **403**

## Not in V1 (by design)
Frontend UI (last job) · real Bedrock · production auth · staff calling (Part 4) ·
student calls/SMS/WhatsApp (prohibited) · real student data (synthetic only, always on free tiers)
