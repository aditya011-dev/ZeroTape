"""Contract negotiation state machine — ZeroTape core (Doc 1 §4, Doc 2 §3).
States: PROPOSED -> OBJECTED -> COUNTERED -> VOTING -> COMMITTED / REJECTED / ESCALATED
Max 3 rounds. Simple-majority quorum. Hard veto by Red-Team Auditor.
"""
from __future__ import annotations
import enum
from dataclasses import dataclass, field

class State(str, enum.Enum):
    PROPOSED="PROPOSED"; OBJECTED="OBJECTED"; COUNTERED="COUNTERED"
    VOTING="VOTING"; COMMITTED="COMMITTED"; REJECTED="REJECTED"; ESCALATED="ESCALATED"

ALLOWED = {
    State.PROPOSED: {State.OBJECTED, State.VOTING},
    State.OBJECTED: {State.COUNTERED, State.REJECTED, State.ESCALATED},
    State.COUNTERED: {State.OBJECTED, State.VOTING, State.ESCALATED},
    State.VOTING: {State.COMMITTED, State.REJECTED, State.ESCALATED},
    State.ESCALATED: {State.COMMITTED, State.REJECTED},
    State.COMMITTED: set(), State.REJECTED: set(),
}
MAX_ROUNDS = 3

@dataclass
class Contract:
    contract_id: str
    proposer: str
    action: str
    params: dict
    rationale: str
    affected_agents: list[str]
    status: State = State.PROPOSED
    round: int = 1
    objections: list[dict] = field(default_factory=list)
    votes: dict[str, str] = field(default_factory=dict)

    def transition(self, new: State):
        if new not in ALLOWED[self.status]:
            raise ValueError(f"Illegal transition {self.status} -> {new}")
        self.status = new

    def object(self, by: str, reason: str, severity: str = "medium", hard_veto: bool = False):
        self.transition(State.OBJECTED)
        self.objections.append({"by": by, "reason": reason, "severity": severity, "hard_veto": hard_veto})
        if hard_veto:
            self.transition(State.REJECTED)

    def counter(self, new_params: dict):
        if self.round >= MAX_ROUNDS:
            self.transition(State.ESCALATED); return
        self.transition(State.COUNTERED); self.params = new_params; self.round += 1

    def decide_by_quorum(self) -> State:
        """Call while in VOTING. Majority approve -> COMMITTED."""
        approvals = sum(1 for v in self.votes.values() if v == "approve")
        rejects = sum(1 for v in self.votes.values() if v == "reject")
        if any(o.get("hard_veto") for o in self.objections):
            self.transition(State.REJECTED)
        elif approvals > rejects and approvals >= (len(self.affected_agents)//2 + 1):
            self.transition(State.COMMITTED)
        elif self.round >= MAX_ROUNDS:
            self.transition(State.ESCALATED)
        else:
            self.transition(State.REJECTED)
        return self.status
