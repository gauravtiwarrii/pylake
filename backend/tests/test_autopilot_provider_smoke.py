"""Opt-in smoke against the deployment's configured provider using synthetic metadata."""

import os

import pytest

from app.ai.drafts import parse_json_object
from app.ai.prompts import AUTOPILOT_PLANNING_V1, build_task_messages
from app.ai.providers import get_provider
from app.core.config import get_settings


@pytest.mark.skipif(
    os.getenv("PYLAKE_PROVIDER_SMOKE") != "1", reason="Live provider smoke is opt-in"
)
def test_configured_provider_returns_profile_plan():
    dataset = "00000000-0000-4000-8000-000000000001"
    settings = get_settings()
    provider = get_provider(settings)
    messages = build_task_messages(
        AUTOPILOT_PLANNING_V1,
        "Return a JSON object with steps. Propose one profile_dataset action using the supplied dataset_id.",
        {
            "datasets": [
                {
                    "id": dataset,
                    "name": "smoke_orders",
                    "columns": [{"name": "id", "type": "Int64"}],
                }
            ]
        },
    )
    value = parse_json_object(provider.complete(messages, settings.ai_max_output_tokens).text)
    assert len(value["steps"]) == 1
    assert value["steps"][0]["action_key"] == "profile_dataset"
    assert value["steps"][0]["arguments"] == {"dataset_id": dataset}
