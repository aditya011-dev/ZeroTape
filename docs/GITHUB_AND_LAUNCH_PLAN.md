# GitHub & Public Launch Plan — ZeroTape

## Now (private phase)
- Repo: user's existing **private** GitHub repo `ZeroTape`.
- Muse pushes via the connected GitHub account after the user authorises + selects this repo.
- What gets pushed: the clean V1 snapshot (backend/, docs/, data/, README, .env.example, .gitignore).
  Never pushed: .venv, node_modules, *.db, .env / real keys, __pycache__ (all in .gitignore).
- Versioning: every milestone = a commit + tag on the private repo.
  - `v1.0.0-ai-core` — ZeroTape.ai V1, AI core/backend, Groq provider (shipped, tagged)
  - `v1.1.x` — V1 fixes from local testing
  - `v1.5.0-backend-complete` — all ROADMAP Tier A + B backend features (shipped 2026-10-27)
  - `v1.6.x-brain-level-up` — Brain Report Card, Paraphrase Shield, Gemini Second Referee, precedents, learning digest (shipped 2026-10-28; latest patch v1.6.5)
  - `v2.0.0-frontend` — complete frontend UI wired to the backend
  - `v3.0.0-deploy-ready` — production hardening (auth, Postgres, CI/CD, runbook)
  - `v4.0.0-calling` — staff-only real-time calling, all safeguards passed
- Rule: `main` must always run. Features on short branches, merged after tests pass.

## Public launch day (only when ALL of these are true)
1. Backend + frontend + website complete and tested end-to-end.
2. Calling (Part 4) ready with consent, verified numbers, quiet hours, cost caps, opt-out, kill switch — or calling explicitly shipped disabled.
3. Production auth (not the X-ZT-Role demo header), secrets in a manager, no keys in history — if any key ever leaked into a commit, rotate it and scrub before going public.
4. Proper public README (see below), LICENSE chosen, demo video/backup, screenshots.
5. Security pass: RBAC negative tests, audit verify, dependency scan.
Then: flip repo private → public (or publish a fresh public repo with a clean history — decide on launch day), create a GitHub Release from the launch tag, deploy.

## Proper public README — outline (write on launch day, not now)
Title + one-line pitch · demo GIF/video · the problem (latency story) · how it works (swarm → contract negotiation → quorum → audit chain diagram) · features by part · architecture diagram · tech stack · quickstart (local) · API docs link · agent table · policy/fairness & safety section · roadmap · team · license.
README.md was rewritten as the project front door on 2026-10-28 (developer detail lives in docs/FEATURES_BUILT.md + docs/api-contract.md); on launch day it is expanded into the full public README outlined above.
