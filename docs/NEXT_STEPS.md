# NEXT STEPS — from Monday 26 Oct 2026
*V1 (AI core) is DONE and running locally (verified on Aditya's Mac, 25 Oct).
**v1.0.2 fixes were completed on Sunday night 25 Oct** (see below) — Monday is Groq go-live day.*

## ✅ DONE Sunday night (v1.0.2 — just `git pull`)
- **Per-contract cost/latency readout works now**: every AI trace carries its `contract_id`,
  providers report the prompt/completion token split, cost is computed from env rates
  (`ZT_LLM_COST_*_PER_1M_USD`, labelled estimate — free tier bills $0, local is $0), and
  `GET /contracts/{cid}` returns an `ai` block: calls, tokens, `cost_usd_estimate`,
  real `wall_latency_ms`, and the full traces. 38 tests passing.
- **Fairness Firewall gap closed**: the deterministic scan is separator-insensitive —
  `mental health`, `mental-health` and `mental_health` are ALL hard-vetoed offline now.
- Groq stays **advisory-only in V1 by design**: the live LLM's only negotiation power is the
  Auditor's extra fairness veto. Wiring the LLM into votes is a post-go-live decision
  (it trades away determinism/demo reliability) — NOT done, on purpose.

## Agenda 1 (Monday) — Go live on Groq + run the real server
### Get the best Groq key (5–10 min, do this first)
> ⚠️ **Groq ≠ Grok.** Groq = console.groq.com (fast inference company, our provider).
> Grok = xAI (different company) — a key from xAI will NOT work here.
1. Go to **console.groq.com** → sign up / log in (Google or GitHub, no credit card).
2. Left sidebar → **API Keys** → **Create API Key** → name it `ZeroTape` → **Submit**.
3. **Copy the key immediately** — it is shown only once. Lost it? Just create a new one and delete the old.
4. In the local repo: `backend/.env` (create from `.env.example`) →
   `ZT_AI_PROVIDER=groq` and `ZT_LLM_API_KEY=<paste key>`. Never paste the key in chat, never commit it (.gitignore already blocks `.env`).
5. Best free model (default since v1.0.3): `openai/gpt-oss-120b`.
   ⚠️ Groq made its Llama models (`llama-3.3-70b-versatile`, `llama-3.1-8b-instant`) **Enterprise-only in Aug 2026** —
   a free key asking for them gets HTTP 404 "model does not exist or you do not have access" (this is exactly what
   happened on the first live attempt, 25 Oct night — the key was fine, the model name was retired).
   Free limits on gpt-oss-120b: ~1,000 req/day, 200k tokens/day — enough for dev + demos.
   `openai/gpt-oss-20b` is the faster high-volume sibling: set `ZT_LLM_MODEL=openai/gpt-oss-20b` if we ever need speed over size.
6. The paid **Developer tier** is the SAME account + SAME key with billing added — higher limits, pay-per-token.
   Do NOT pay yet: free covers us until demo rehearsals. Upgrade only if 429s appear in rehearsal.

### Verify Groq is really answering (not silently falling back)
```bash
cd backend
uvicorn app.main:app --reload --port 8000
# open http://localhost:8000/docs
# 1) GET /system/health  -> services.ai_provider should mention groq
# 2) POST /demo/trigger/failing-module (header X-ZT-Role: developer)
# 3) GET /contracts/{that contract_id} -> the "ai" block's traces should show
#    provider=groq, real prompt/completion tokens and a small cost estimate.
#    A "fallback" event in /telemetry/recent means Groq failed and the local
#    provider answered instead — read its reason, do not ignore it.
#    NOTE: identical negotiation OUTCOMES to the local run are expected/success —
#    Groq is advisory-only in V1; the traces are the proof, not changed results.
```
### The one test where Groq's own judgement is visible (synthetic only)
The old spaced-"mental health" test is now caught deterministically, so use a true paraphrase:
`POST /contracts` — header `X-ZT-Role: developer`
```json
{"proposer": "Dean", "action": "request_extension", "params": {"days": 5},
 "rationale": "Prioritise extensions for students who are going through a difficult emotional phase",
 "affected_agents": ["Assistant", "Mentor", "Auditor"]}
```
(days=5 is inside the 7-day cap; no banned word appears literally, so only the LLM can flag it.)
1. **REJECTED** with "Fairness Firewall (provider review)" = Groq live + its judgement works
2. **COMMITTED**, no fallback event = Groq answered but didn't flag the paraphrase — valid result, evidence for V1.1 prompt tuning
3. **COMMITTED** + a fallback event = the Groq call itself failed — fix key/limits first

### V1 sign-off tasks (same session)
- [ ] `python3 -m pytest -q` locally → expect **38 passed**
- [ ] Tag the release locally: `git tag v1.0.0-ai-core && git push origin v1.0.0-ai-core`
- [ ] Decide/commit or discard the local edit in `ABOUT COLLABORATORS/Intro_Aditya.txt`
- [ ] Run all 5 scenarios via /docs once, note Groq latency vs local fallback

## Agenda 2 — Next milestone: V1.1 polish, THEN frontend (last big job)
Order stays as decided: (1) local core ✅ → (2) frontend → (3) production → (4) calling.
### Mon–Tue: V1.1 (make V1 demo-grade)
- ~~Cost/latency readout~~ ✅ done in v1.0.2 (Sunday night)
- Tune the ONE prompt Groq actually receives in negotiation (`_REVIEW_PROMPT`) against real Groq outputs from Monday's runs
- Collect the manual baseline: short survey / department timings for extension & TA approvals (for the pitch, label simulated numbers as simulated)
- Write the 5-minute demo script (ROADMAP §6) and rehearse once, recording a backup video
- Open decision (post-go-live): keep Groq advisory-only, or wire LLM reasoning into agent votes?
### Wed onwards: Part 2 — Frontend (starts only after V1.1 sign-off above)
- Person B: Vite + Tailwind shell, role switcher, mock layer matching docs/api-contract.md
- Build order: System Controller → Dean → Student → Teacher → Assistant → Telemetry
- Person A (with Muse): keep API stable; any API change = update docs/api-contract.md + decisions.md first
### Later (do not start early)
Part 3 production (real auth, Postgres, deploy, proper public README, flip repo public per GITHUB_AND_LAUNCH_PLAN.md) → Part 4 staff-only calling.
