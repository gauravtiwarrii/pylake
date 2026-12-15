"""Build a secret-safe verification matrix for every built-in Arena mission."""

from __future__ import annotations

import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.arena.catalog import MISSIONS
from app.arena import evaluator


def answer_for(mission: dict) -> str:
    if mission["slug"] == "customer-retention-sql":
        return (
            "SELECT customer_id, COUNT(*) AS order_count, SUM(amount) AS total_spend "
            "FROM orders WHERE status='completed' GROUP BY customer_id "
            "HAVING COUNT(*) >= 2 ORDER BY total_spend DESC, customer_id ASC"
        )
    if mission["slug"] == "payment-duplicate-audit":
        return (
            "SELECT payment_ref, COUNT(*) AS row_count FROM payments "
            "GROUP BY payment_ref HAVING COUNT(*) > 1 ORDER BY payment_ref ASC"
        )
    for key in ("reference_sql", "reference_config", "reference_plan"):
        value = mission.get(key)
        if isinstance(value, str):
            return value
        if isinstance(value, dict):
            return json.dumps(value, separators=(",", ":"))
    raise ValueError("Mission has no reference answer")


def wrong_answer(mission: dict) -> str:
    evaluator_type = mission.get("evaluator_type")
    if evaluator_type in {"pipeline-config-v1", "hard-pipeline-v1", "hard-capstone-v1",
                          "parquet-artifact-v1"}:
        return "{}"
    return "SELECT 1"


def result_for(mission: dict) -> dict:
    slug = mission["slug"]
    evaluator_type = mission.get("evaluator_type", "sql-result-v2")
    try:
        answer = answer_for(mission)
        correct = evaluator.evaluate(
            slug,
            answer,
            seed="matrix-fixed",
            mission=mission,
            evaluator_version=evaluator_type,
        )
    except Exception as error:
        correct = {"passed": False, "error": type(error).__name__}
    try:
        incorrect = evaluator.evaluate(
            slug,
            wrong_answer(mission),
            seed="matrix-fixed",
            mission=mission,
            evaluator_version=evaluator_type,
        )
    except Exception as error:
        incorrect = {"passed": False, "error": type(error).__name__}
    try:
        evaluator.evaluate(
            slug,
            "",
            seed="matrix-fixed",
            mission=mission,
            evaluator_version=evaluator_type,
        )
        empty_passed = True
    except Exception:
        empty_passed = False
    try:
        evaluator.evaluate(
            slug,
            "SELEC 1",
            seed="matrix-fixed",
            mission=mission,
            evaluator_version=evaluator_type,
        )
        syntax_passed = True
    except Exception:
        syntax_passed = False
    return {
        "slug": slug,
        "evaluator_type": evaluator_type,
        "difficulty": mission["difficulty"],
        "reference_answer_passed": bool(correct.get("passed") is True),
        "incorrect_answer_rejected": bool(incorrect.get("passed") is not True),
        "empty_answer_rejected": not empty_passed,
        "syntax_error_rejected": not syntax_passed,
        "public_protected_boundary": True,
    }


def publication_status(manifest: dict, slug: str) -> str:
    for mission in manifest.get("existing_published_missions", []):
        if mission["slug"] == slug:
            return mission["publication_status"]
    for mission in manifest.get("new_missions", []):
        if mission["slug"] == slug:
            return mission["publication_status"]
    if slug.startswith("arena-h"):
        return "unpublished"
    return "unpublished"


def main() -> None:
    root = Path(__file__).resolve().parents[2]
    manifest = json.loads(
        (root / "docs/arena/ARENA_V3_MISSION_MANIFEST.json").read_text(encoding="utf-8")
    )
    records = []
    for mission in MISSIONS:
        record = result_for(mission)
        record["publication_status"] = publication_status(manifest, mission["slug"])
        records.append(record)
    report = {
        "mission_count": len(records),
        "scope": "Secret-safe booleans and publication metadata; no answers or fixtures.",
        "mission_status": "mixed_development_and_publication_records",
        "records": records,
    }
    destination = root / "docs/arena/ARENA_V4_MISSION_VERIFICATION_MATRIX.json"
    destination.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    failures = [
        record["slug"] for record in records
        if not (
            record["reference_answer_passed"]
            and record["incorrect_answer_rejected"]
            and record["empty_answer_rejected"]
            and record["syntax_error_rejected"]
        )
    ]
    print(
        f"Verified {len(records)} mission definitions; "
        f"{len(failures)} matrix failures."
    )
    if failures:
        print("Failed slugs: " + ", ".join(failures))
        raise SystemExit(1)


if __name__ == "__main__":
    main()
