"""Secret-safe 102-mission verification matrix and public serialization checks."""

from app.arena.catalog import MISSIONS, public_mission


def test_every_mission_has_private_serialization_and_evaluator_matrix():
    assert len(MISSIONS) == 102
    private_keys = {
        "reference_sql", "reference_config", "reference_plan", "protected_cases",
        "expected_rows", "generator_version", "grading_asset_sha256",
    }
    for mission in MISSIONS:
        public = public_mission(mission)
        assert not private_keys.intersection(public)
