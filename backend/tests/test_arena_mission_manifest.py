"""Keep the reviewed 100-mission publication record aligned with runnable code."""

import json
from collections import Counter
from pathlib import Path

from app.arena.catalog import MISSIONS, public_mission


MANIFEST = Path(__file__).resolve().parents[2] / "docs/arena/ARENA_V3_MISSION_MANIFEST.json"


def test_manifest_matches_development_catalog_and_private_boundary():
    record = json.loads(MANIFEST.read_text(encoding="utf-8"))
    listed = record["new_missions"]
    assert len(listed) == 100
    assert len({item["slug"] for item in listed}) == 100
    assert set(item["mission_id"] for item in listed) == {
        *(f"arena-e{index:03}" for index in range(1, 31)),
        *(f"arena-m{index:03}" for index in range(31, 71)),
        *(f"arena-h{index:03}" for index in range(71, 101)),
    }
    definitions = {mission["slug"]: mission for mission in MISSIONS}
    assert len(definitions) == len(MISSIONS)
    published = [item for item in listed if item["publication_status"] == "published_development"]
    assert len(published) == record["counts"]["published"]
    assert Counter(item["difficulty"] for item in published) == {
        "easy": 30, "medium": 40, "hard": record["counts"]["published"] - 70,
    }
    for item in published:
        mission = definitions[item["slug"]]
        assert mission["evaluator_type"] == item["evaluator_type"]
        assert mission["title"] == item["title"]
        assert mission["business_context"] and mission["requirements"]
        assert (mission.get("tables") or mission.get("table")) and mission["starter_code"]
        assert len(mission["hint_levels"]) == 5
        assert mission["xp_reward"] > 0 and mission["xp_policy"]
        assert mission.get("reference_config") or mission.get("reference_sql") or mission.get("reference_plan")
        public = public_mission(mission)
        assert not {"reference_sql", "reference_config", "reference_plan", "expected_rows",
                    "generator_version", "hint_levels"}.intersection(public)
