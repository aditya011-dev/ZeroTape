# API Contract — FROZEN on Day 1, change only by PR + both teammates

Auth (capstone): header `X-ZT-Role: student|teacher|assistant|dean|developer`
Prod (Part 3): replace with Cognito/JWT role claim. Frontend is NEVER the auth source of truth.

## Endpoints (merged from Doc 1 §10 + Doc 2 §7)
| Method & path | Purpose | Roles |
|---|---|---|
| GET /system/health | Service + controls status | developer |
| GET /agents/{role}/state | Dashboard state + open items | all (own scope) |
| GET /contracts?status= | List contracts | dean, assistant, teacher |
| POST /contracts/{id}/decision | approve \| reject \| escalate | assistant, dean, teacher(own) |
| POST /cohorts/{id}/launch | Create cohort channel + micro-syllabus | teacher |
| GET /students/at-risk | At-risk list + explainable load scores | teacher, mentor(assigned only) |
| POST /system/pause, /system/safe-mode | Pause swarm / cached-only mode | developer |
| POST /agents/{name}/toggle | One agent on/off | developer |
| POST /demo/trigger/{scenario} | failing-module \| grade-drop \| outage-test \| deadlock | developer, demo |
| GET /incidents, POST /incidents/{id}/resolve | Incident lifecycle | developer |
| GET /audit/verify | Recompute hash chain, report first broken seq | dean, developer |
| POST /evidence/jobs, GET /evidence/jobs/{id}/report | Integrity evidence (Part 1F slice) — teacher only, human disposition required | teacher |
| POST /feedback, POST /feedback/{id}/review | Reviewed feedback only — no auto-retraining | teacher, dean |
| WS /ws/telemetry | thought, proposal, objection, vote, commit, fallback, error | developer, dean |

## Backend-completion pack (v1.5.0-backend-complete, 2026-10-27)
| Method & path | Purpose | Roles |
|---|---|---|
| GET /contracts/{id}/receipt?lang=en\|hi | Verifiable receipt: what/why/votes/audit hash/verify URL + templated receipt text (EN/HI) | all |
| GET /contracts/{id}/receipt/qr | SVG QR encoding the receipt verify URL (COMMITTED contracts only, else 409) | all |
| GET /audit/verify/{record_hash} | Verify ONE audit record against the chain (scanned-receipt flow) | staff |
| GET /agents/trust | Full trust calibration per agent, computed from contracts/audit/traces (+ cost caps, learning notes) | staff |
| POST /agents/{name}/shadow {on} | Toggle Shadow Mode for one agent (env ZT_SHADOW_AGENTS sets the default) | developer |
| GET /shadow/report | Shadow (would-have-done) contracts vs comparable live outcomes | staff |
| POST /policy/compile {text, compiled_by} | Handbook text → JSON rules + contradiction report; becomes the active cited policy version | dean, developer |
| GET /policy/versions | Compiled policy versions (active marked) | all |
| POST /chaos/run · GET /chaos/last | Resilience checklist in a THROWAWAY DB (negotiation, outage, provider fallback, tamper, pause) + score; last run summary | developer · staff |
| POST /ask {question} | Ask ZeroTape — deterministic intent parsing over real contracts/audit/trust/deadline data; templated summaries only | all |
| POST /brain/report-card · GET /brain/report-card/last | Brain Report Card: fixed benchmark pack (5 demo scenarios, 10× consistency repeat, 5 fairness probes, AI-trace stats) run in a THROWAWAY DB; only the summary is stored · last stored run | developer · staff |
| GET /brain/shield/cases · POST /brain/shield/run | Paraphrase Shield battery: 19 disguised-bias cases + 9 benign controls scored through the deterministic scan AND the configured provider's review(); mode reported honestly ("live"/"offline") | staff · developer |
| GET /learning/digest | Learning-loop digest: appeals totals/overturn rate, learning notes by agent, feedback-gate counts by status, misconception lessons pending vs approved (real stored data only) | dean, assistant, developer, teacher |
| POST /evidence/jobs/zip {zip_base64, created_by} | Safe ZIP intake (traversal/bomb rejected, code never executed) → evidence job | teacher |
| GET /misconceptions | Misconception clusters by exact failed question/topic, ranked | staff |
| POST /misconceptions/{cluster_id}/micro-lesson | Auto-draft 5-min micro-lesson (DRAFT) from the question bank | teacher, mentor, dean |
| GET /misconceptions/lessons · PATCH /misconceptions/lessons/{id} | List drafts · teacher approve/edit/reject (feedback-review pattern) | staff · teacher |
| POST /digital-twin/simulate (+ disparity_threshold) | Now includes fairness_slice: per-cohort negative-impact rates + disparity flag; cohorts only, never protected attributes | dean, assistant, teacher, developer |
| GET /students/{sid}/transparency | What data is held/used, actions + receipts affecting the student, appeals, opt-out state | all (student = own record only) |
| POST /students/{sid}/opt-out {on} | Toggle non-essential analytics opt-out; respected by /students/at-risk and transparency | all (student = own record only) |
| GET /appeals | All Courtroom appeals with outcome + learning note (informational only) | staff |

Contract objects now also carry `policy_citations` (matched rule key/value/source from the
active compiled policy, falling back to built-in policy v1) and, for shadow proposers,
`status: "SHADOW"` with `would_status` + `executed: false`.

## Contract object
```json
{"contract_id":"k-1042","proposer":"Dean","action":"request_tas",
 "params":{"module":"CS201","tas":1,"weeks":6},"rationale":"Fail rate above policy limit",
 "affected_agents":["Assistant","Mentor","Auditor"],"status":"COMMITTED","round":2,
 "objections":[{"by":"Auditor","reason":"Budget cap","severity":"medium"}],
 "votes":{"Assistant":"approve","Mentor":"approve","Auditor":"abstain"},
 "prev_hash":"9f2c...","hash":"a41b...","receipt":"plain-language why"}
```
States: PROPOSED → OBJECTED → COUNTERED → VOTING → COMMITTED / REJECTED / ESCALATED. Max 3 rounds, then ESCALATED to a named human.

## Task object (Master Spec workflow, for non-contract work)
New → Triaged → Planned → Awaiting approval → In progress → Blocked / Escalated → Resolved pending verification → Resolved / Cancelled.
Never label drafted as sent, or resolved-pending as verified.
