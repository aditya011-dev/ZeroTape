# DAY 1 — Do this locally TODAY (about 2.5–3 hours)

Don't build dashboards today. Don't sign up for AWS today. Today is the spine.

## Hour 0:00–0:30 — Environment (both teammates, on your own laptops)
- [ ] Install: Python 3.11+, Node 20 LTS, Git, VS Code
- [ ] VS Code extensions: Python, Pylance, ES7+ React snippets, Tailwind CSS IntelliSense, Prettier
- [ ] Check in terminal: `python --version`, `node --version`, `git --version`
- [ ] Create GitHub repo `zerotape` (private), add teammate, protect `main` (no direct pushes)
- [ ] Clone it. Create branches: `a/contract-engine` and `b/frontend-shell` (Person A = swarm/backend, Person B = experience/frontend, per Doc 1 §8)

## Hour 0:30–1:00 — Freeze the contract TOGETHER (most important 30 min)
- [ ] Open `docs/api-contract.md` and `docs/events.md` from this pack — read them out loud together
- [ ] Agree / edit: contract states, API endpoints, telemetry event shape, role header `X-ZT-Role`
- [ ] Write your first entry in `docs/decisions.md`: date, decision, who agreed, why
- [ ] Rule: after today, API changes only by PR + both approvals

## Hour 1:00–2:00 — Person A (backend spine)
- [ ] `cd backend && python -m venv .venv && pip install -r requirements.txt`
- [ ] Run: `uvicorn app.main:app --reload` → open http://localhost:8000/docs
- [ ] Run: `pytest -q` → contract state machine + audit chain tests must pass
- [ ] Hit: `POST /demo/trigger/failing-module` and watch a contract go PROPOSED → VOTING → COMMITTED
- [ ] Hit: `GET /audit/verify` → chain should verify

## Hour 1:00–2:00 — Person B (frontend shell, mock only)
- [ ] `npm create vite@latest frontend -- --template react-ts` then add Tailwind
- [ ] Set design tokens: Yellow / Cyan / Teal brand from Doc 1, dark console theme
- [ ] Build ONLY: app shell, routing for 6 dashboards, role switcher, mock data layer matching `docs/api-contract.md`
- [ ] Do NOT wire real APIs yet — Part 2 starts when Part 1 API is stable

## Hour 2:00–2:30 — Joint integration + demo seed
- [ ] Person B's mock shapes vs Person A's real `/docs` (OpenAPI) — fix any mismatch in the contract doc, not in code comments
- [ ] Agree seed scenario: CS201 fail-rate spike (Doc 1 demo, 0:00–5:00 script)
- [ ] Daily sync ritual set: 15 min/day, 2 integration days/week
- [ ] Push, PR, cross-review, merge to `main` — `main` must run at end of Day 1

## NOT today
- ❌ AWS account / Bedrock billing / DynamoDB setup (Week 2+, adapter is ready)
- ❌ Real student data, D2L exports, telephony, WhatsApp
- ❌ All 6 dashboards, digital twin, voice — see ROADMAP cut order

## End-of-Day-1 success = 
✅ Repo runs on both laptops  ✅ Tests pass  ✅ One contract commits end-to-end locally
✅ Audit chain verifies (+ tamper test breaks it)  ✅ API contract signed off by both
