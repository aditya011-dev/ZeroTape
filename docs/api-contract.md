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
