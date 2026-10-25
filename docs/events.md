# Telemetry Event Schema — WS /ws/telemetry
```json
{"ts":"2026-10-25T10:15:02Z","agent":"Dean","kind":"proposal","contract_id":"k-1042",
 "text":"Requesting 2 TAs for CS201, 8 weeks","data":{"round":1},
 "correlation_id":"evt-...","policy_version":"v1","prompt_version":"dean-v3"}
```
kind ∈ thought | proposal | objection | counter | vote | commit | reject | escalate | fallback | error | incident
Rules: every event has ts, agent, kind, correlation_id. Contract events also have contract_id.
AI traces (Doc 2 §6): log provider/model, prompt+policy version, input hash, latency, cost, parse status — NOT raw sensitive prompts by default.
