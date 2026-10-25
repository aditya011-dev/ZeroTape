# NEXT STEPS — from Monday 26 Oct 2026
*V1 (AI core) is DONE and running locally (verified on Aditya's Mac, 25 Oct). Both agendas below run together.*

## Agenda 1 — Go live on Groq + run the real server
### Get the best Groq key (5–10 min, do this first)
> ⚠️ **Groq ≠ Grok.** Groq = console.groq.com (fast inference company, our provider).
> Grok = xAI (different company) — a key from xAI will NOT work here.
1. Go to **console.groq.com** → sign up / log in (Google or GitHub, no credit card).
2. Left sidebar → **API Keys** → **Create API Key** → name it `ZeroTape` → **Submit**.
3. **Copy the key immediately** — it is shown only once. Lost it? Just create a new one and delete the old.
4. In the local repo: `backend/.env` (create from `.env.example`) →
   `ZT_AI_PROVIDER=groq` and `ZT_LLM_API_KEY=<paste key>`. Never paste the key in chat, never commit it (.gitignore already blocks `.env`).
5. Best free model (already the default): `llama-3.3-70b-versatile`.
   Free limits: ~1,000 req/day, 100k tokens/day on the 70B — enough for dev + demos.
   `llama-3.1-8b-instant` (14,400 req/day) is the high-volume option: set `ZT_LLM_MODEL=llama-3.1-8b-instant` if we ever hit caps.
6. The paid **Developer tier** is the SAME account + SAME key with billing added — higher limits, pay-per-token.
   Do NOT pay yet: free covers us until demo rehearsals. Upgrade only if 429s appear in rehearsal.

### Verify Groq is really answering (not silently falling back)
```bash
cd backend
uvicorn app.main:app --reload --port 8000
# open http://localhost:8000/docs
# 1) GET /system/health  -> services.ai_provider should mention groq
# 2) POST /demo/trigger/failing-module (header X-ZT-Role: developer)
# 3) GET /telemetry/recent and GET /audit -> AI traces should show provider=groq,
#    model=llama-3.3-70b-versatile. A "fallback" event means Groq failed and the
#    local provider answered instead — read its reason, do not ignore it.
```
### V1 sign-off tasks (same session)
- [ ] `python3 -m pytest -q` locally → expect **33 passed**
- [ ] Tag the release locally: `git tag v1.0.0-ai-core && git push origin v1.0.0-ai-core`
- [ ] Decide/commit or discard the local edit in `ABOUT COLLABORATORS/Intro_Aditya.txt`
- [ ] Run all 5 scenarios via /docs once, note Groq latency vs local fallback

## Agenda 2 — Next milestone: V1.1 polish, THEN frontend (last big job)
Order stays as decided: (1) local core ✅ → (2) frontend → (3) production → (4) calling.
### Mon–Tue: V1.1 (make V1 demo-grade)
- Tune agent prompts against REAL Groq outputs (record good/bad traces, fix bad JSON cases)
- Cost/latency readout per contract (tokens + time event→commit) — proves "days → minutes"
- Collect the manual baseline: short survey / department timings for extension & TA approvals (for the pitch, label simulated numbers as simulated)
- Write the 5-minute demo script (ROADMAP §6) and rehearse once, recording a backup video
### Wed onwards: Part 2 — Frontend (starts only after V1.1 sign-off above)
- Person B: Vite + Tailwind shell, role switcher, mock layer matching docs/api-contract.md
- Build order: System Controller → Dean → Student → Teacher → Assistant → Telemetry
- Person A (with Muse): keep API stable; any API change = update docs/api-contract.md + decisions.md first
### Later (do not start early)
Part 3 production (real auth, Postgres, deploy, proper public README, flip repo public per GITHUB_AND_LAUNCH_PLAN.md) → Part 4 staff-only calling.
