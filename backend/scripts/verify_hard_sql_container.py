"""Opt-in isolated reference matrix for unpublished Hard SQL definitions.

Run only with a locally inspected digest-pinned image and seccomp profile.
This does not register missions or approve production execution.
"""

from __future__ import annotations

import argparse
from pathlib import Path

from app.arena.evaluator import _execute, _query
from app.arena.hard_sql_missions import HARD_SQL_MISSIONS, generate_hard_rows
from app.arena.isolated_runtime import SandboxPolicy, run_sql


def sql_literal(value: object) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, str):
        return "'" + value.replace("'", "''") + "'"
    return str(value)


def hardcoded_public_answer(mission: dict) -> str:
    values = ",".join("(" + ",".join(sql_literal(cell) for cell in row) + ")"
                      for row in mission["expected_rows"])
    columns = ",".join(f'"{name}"' for name in mission["expected_columns"])
    return (f"SELECT v.* FROM (VALUES {values}) AS v({columns}) "
            f"WHERE EXISTS (SELECT 1 FROM {mission['table']})")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--image", required=True)
    parser.add_argument("--seccomp-profile", type=Path, required=True)
    args = parser.parse_args()
    policy = SandboxPolicy(image=args.image,
                           seccomp_profile=args.seccomp_profile.resolve(),
                           timeout_seconds=20)
    checked = 0
    adversarial = 0
    for mission in HARD_SQL_MISSIONS:
        source = {"tables": [{"table": table["table"], "columns": table["columns"]}
                             for table in mission["tables"]]}
        reference = _query(mission, mission["reference_sql"])
        for index, rows in enumerate([
            {table["table"]: table["rows"] for table in mission["tables"]},
            generate_hard_rows(mission["slug"], "isolated-reference:0"),
            generate_hard_rows(mission["slug"], "isolated-reference:1"),
        ]):
            result = run_sql(policy, {"mission": source, "rows": rows, "sql": reference})
            expected_columns, expected_rows = (
                (mission["expected_columns"], mission["expected_rows"]) if index == 0
                else _execute(mission, rows, reference)
            )
            if result != {"columns": expected_columns, "rows": expected_rows}:
                raise AssertionError(f"Isolated reference mismatch: {mission['slug']} case {index}")
            checked += 1
        hardcoded = _query(mission, hardcoded_public_answer(mission))
        public = {table["table"]: table["rows"] for table in mission["tables"]}
        fixture = generate_hard_rows(mission["slug"], "isolated-reference:0")
        public_result = run_sql(policy, {"mission": source, "rows": public, "sql": hardcoded})
        private_result = run_sql(policy, {"mission": source, "rows": fixture, "sql": hardcoded})
        expected_private = _execute(mission, fixture, reference)
        if public_result != {"columns": mission["expected_columns"], "rows": mission["expected_rows"]}:
            raise AssertionError(f"Isolated hardcoded public check failed: {mission['slug']}")
        if private_result == {"columns": expected_private[0], "rows": expected_private[1]}:
            raise AssertionError(f"Isolated hardcoded answer passed private case: {mission['slug']}")
        adversarial += 2
        print(f"{mission['slug']}: public, seeded, and hardcoded checks passed", flush=True)
    print(f"{len(HARD_SQL_MISSIONS)} Hard SQL candidates, {checked} isolated reference cases "
          f"and {adversarial} adversarial cases passed", flush=True)


if __name__ == "__main__":
    main()
