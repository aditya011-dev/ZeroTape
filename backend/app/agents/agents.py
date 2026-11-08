"""The six ZeroTape agents as real classes with deterministic rules."""
from __future__ import annotations
from .base import BaseAgent
from ..core.policy import policy_violations, find_banned

class AuditorAgent(BaseAgent):
    """Red-team auditor: hostile reviewer on every contract. HARD VETO on any
    fairness-firewall (banned feature) use or unfixable policy breach."""
    name = "Auditor"; prompt_version = "auditor-v3"; wakes_on = ["contract_proposed"]; tools = ["check_bias", "check_policy"]
    def review(self, contract):
        banned = find_banned({"params": contract.get("params") or {}, "rationale": contract.get("rationale", "")})
        if banned:
            named = " and ".join(f"banned feature '{b}'" for b in banned)
            return {"by": "Auditor", "severity": "critical", "hard_veto": True, "banned": banned,
                    "reason": f"Fairness check: this decision tries to use {named}. "
                              "Decisions about who needs help may never use these — they are on the never-use list."}
        violations = policy_violations(contract["action"], contract.get("params") or {})
        if violations:
            v = violations[0]
            return {"by": "Auditor", "severity": v["severity"], "hard_veto": False,
                    "reason": v["reason"], "violations": violations}
        return None
    def vote(self, contract): return "abstain"

class AssistantAgent(BaseAgent):
    """Dean's Assistant: the Dean's OFFICE (v2.0.0-beta.22, truth table).
    It summarises what is waiting and keeps the office work moving — it
    is not part of academic decisions: it never votes on them. Its
    review survives only as a summary note, never an approval."""
    name = "Assistant"; prompt_version = "assistant-v3"; wakes_on = ["contract_proposed"]; tools = ["check_policy", "summarise_contract"]
    def review(self, contract):
        violations = policy_violations(contract["action"], contract.get("params") or {})
        if violations:
            return {"by": "Assistant", "severity": "low", "hard_veto": False,
                    "reason": f"Summary note: {violations[0]['reason']}", "violations": violations}
        return None
    def vote(self, contract):
        return "abstain"

class MentorAgent(BaseAgent):
    name = "Mentor"; prompt_version = "mentor-v2"; wakes_on = ["midterm_results_in", "grade_drop"]; tools = ["cluster_by_question", "create_channel", "generate_micro_syllabus"]
    def vote(self, contract):
        return "approve" if contract["action"] in {"request_tas", "create_cohort_channel", "book_mentor", "request_extension"} else "abstain"

class DeanAgent(BaseAgent):
    name = "Dean"; prompt_version = "dean-v4"; wakes_on = ["module_failure_rate_high", "budget_threshold"]; tools = ["draft_ta_request", "draft_budget"]
    def vote(self, contract):
        # No rubber stamp (v2.0.0-beta.22, register R4): the Dean agent
        # votes only on its own department-level signal — a failing
        # course asking for teaching assistants — and only when the ask is
        # inside the policy limits. Everything else it sits out; a
        # teacher's everyday academic matters are not the Dean's vote.
        if contract["action"] == "request_tas" and not policy_violations(contract["action"], contract.get("params") or {}):
            return "approve"
        return "abstain"

class StudentAgent(BaseAgent):
    name = "Student"; prompt_version = "student-v2"; wakes_on = ["grade_drop", "deadline_cluster"]; tools = ["book_mentor", "request_extension", "score_cognitive_load"]
    def vote(self, contract):
        return "approve" if contract["action"] in {"request_extension", "book_mentor", "request_tas"} else "abstain"

class DeveloperAgent(BaseAgent):
    """Self-healing: on errors/timeouts serves cache fallback and opens incidents."""
    name = "Developer"; prompt_version = "developer-v1"; wakes_on = ["error", "api_timeout"]; tools = ["read_cache", "raise_alert"]
    def vote(self, contract): return "abstain"
    def fallback_message(self) -> str:
        return "The university system is unavailable, so ZeroTape is showing saved information in safe mode. Nothing new is being saved right now."

def build_registry(provider=None) -> dict[str, BaseAgent]:
    agents = [DeanAgent(provider), StudentAgent(provider), MentorAgent(provider),
              AssistantAgent(provider), AuditorAgent(provider), DeveloperAgent(provider)]
    return {a.name: a for a in agents}
