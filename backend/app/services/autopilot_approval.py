"""Canonical content reviewed by the approver."""

import hashlib
import json

from app.models.entities import AutopilotStep


def canonical_plan_hash(steps: list[AutopilotStep]) -> str:
    payload = [
        {"action_key": step.action_key, "arguments": step.arguments_json or {}}
        for step in sorted(steps, key=lambda item: item.step_order)
    ]
    if steps and steps[0].plan.assumptions is not None:
        plan = steps[0].plan
        payload = {
            "schema_version": 1,
            "workspace": str(plan.workspace_id),
            "id": str(plan.id),
            "revision": plan.revision,
            "objective": plan.goal,
            "assumptions": plan.assumptions,
            "snapshot": plan.context_snapshot_id,
            "operations": payload,
            "review": [
                [s.title, s.rationale, s.evidence_json, s.risk_level.value]
                for s in sorted(steps, key=lambda s: s.step_order)
            ],
        }
    elif steps and steps[0].plan.revision > 1:
        payload = {
            "revision": steps[0].plan.revision,
            "plan": str(steps[0].plan_id),
            "steps": payload,
        }
    canonical = json.dumps(
        payload, sort_keys=True, separators=(",", ":"), ensure_ascii=True
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()
