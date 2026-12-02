import json
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest

import polars as pl

from app.ai.providers import AICompletion
from app.models.entities import AuditLog, Dataset, PipelineRun, PipelineSchedule
from app.services import pipeline_engine
from test_milestone10_autopilot import (
    actions,
    approve_plan,
    create_plan,
    create_workspace,
    environment,
    preview_plan,
    upload_dataset,
)


def test_retail_workflow_worker_outputs_revisions_and_schedule(
    environment, monkeypatch
):
    client, provider, _, sessions = environment
    workspace, headers = create_workspace(client, "workflow@example.com", "workflow")
    storage = actions.get_storage()
    monkeypatch.setattr(pipeline_engine, "SessionLocal", sessions)
    monkeypatch.setattr(pipeline_engine, "get_storage", lambda: storage)
    csv = (
        "order_id,customer,order_date,region,quantity,unit_price\n"
        "1,A,2026-01-01,East,3,10\n1,A,2026-01-01,East,3,10\n"
        "2,B,2026-01-20,East,2,6\n3,C,2026-01-04,West,-1,4\n4,D,2026-01-04,West,,5\n"
    )
    uploaded = client.post(
        f"/api/v1/workspaces/{workspace}/datasets/upload",
        files={"file": ("orders.csv", csv.encode(), "text/csv")},
        data={"name": "orders"},
        headers=headers,
    )
    assert uploaded.status_code == 201, uploaded.text
    dataset_id = uploaded.json()["id"]
    nodes = [
        {
            "step_key": "bronze",
            "step_type": "SOURCE_DATASET",
            "name": "Raw orders",
            "execution_order": 1,
            "configuration": {"dataset_id": dataset_id},
        }
    ]
    for key, upstream, layer, sql in [
        (
            "valid_orders",
            "bronze",
            "SILVER",
            "SELECT DISTINCT order_id, CAST(order_date AS DATE) AS day, region, quantity*unit_price AS revenue FROM input_rows WHERE quantity > 0",
        ),
        (
            "invalid_orders",
            "bronze",
            "SILVER",
            "SELECT * FROM input_rows WHERE quantity <= 0 OR quantity IS NULL",
        ),
        (
            "monthly_sales",
            "valid_orders",
            "GOLD",
            "SELECT date_trunc('month',day) AS month, region, SUM(revenue) AS revenue FROM input_rows GROUP BY 1,2",
        ),
    ]:
        nodes.append(
            {
                "step_key": key,
                "step_type": "MATERIALIZE",
                "name": key,
                "execution_order": len(nodes) + 1,
                "dependencies": [upstream],
                "configuration": {
                    "input_step": upstream,
                    "target_layer": layer,
                    "output_name": key,
                    "sql": sql,
                },
            }
        )
    steps = [
        {
            "action_key": "create_pipeline",
            "arguments": {
                "name": "Orders workflow",
                "steps": nodes,
                "queue_run": True,
                "schedule": {"cron_expression": "0 9 * * *", "timezone": "UTC"},
            },
        }
    ]
    provider.completion = AICompletion(json.dumps({"steps": steps}), 10, 20)
    url = f"/api/v1/workspaces/{workspace}/ai/autopilot/plans"
    goal = "Clean identical orders, quarantine invalid quantities, aggregate monthly revenue by region and refresh daily at 09:00 UTC."
    draft = client.post(
        url, json={"goal": goal, "dataset_id": dataset_id}, headers=headers
    )
    assert draft.status_code == 201, draft.text
    item = f"{url}/{draft.json()['id']}"
    first = approve_plan(
        client,
        workspace,
        preview_plan(client, workspace, draft.json(), headers),
        headers,
    )
    revised = client.patch(
        item, json={"revision": 1, "goal": goal, "steps": steps}, headers=headers
    )
    assert revised.status_code == 200, revised.text
    assert revised.json()["status"] == "DRAFT"
    assert client.post(item + "/execute", headers=headers).status_code == 409
    preview = preview_plan(client, workspace, revised.json(), headers)
    assert preview["plan_hash"] != first["plan_hash"]
    assert (
        client.get(item + "/revisions").json()[1]["approved_by"] == first["approved_by"]
    )
    approve_plan(client, workspace, preview, headers)
    response = client.post(item + "/execute", headers=headers)
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "RUNNING"
    assert (
        client.post(item + "/execute", headers=headers).json()["steps"]
        == response.json()["steps"]
    )
    run = pipeline_engine.claim_next_job("integration-worker")
    pipeline_engine.execute_pipeline_run(run.id)
    final = client.get(item).json()
    assert final["status"] == "SUCCEEDED", client.get(
        f"/api/v1/workspaces/{workspace}/pipelines/runs/{run.id}/logs"
    ).text
    with sessions() as db:
        assert db.query(PipelineRun).count() == db.query(PipelineSchedule).count() == 1
        for name, count in [
            ("valid_orders", 2),
            ("invalid_orders", 2),
            ("monthly_sales", 1),
        ]:
            output = db.query(Dataset).filter_by(name=name).one()
            with storage.download(output.storage_key) as stream:
                frame = pl.read_parquet(stream)
            assert frame.height == count
            if name == "monthly_sales":
                assert frame["revenue"].to_list() == [42]
                assert frame["region"].to_list() == ["East"]
        events = {
            row.action for row in db.query(AuditLog).filter_by(target_id=final["id"])
        }
        assert {
            "AUTOPILOT_PLAN_APPROVED",
            "AUTOPILOT_WORKFLOW_QUEUED",
            "AUTOPILOT_WORKFLOW_FINISHED",
        } <= events

    # Trigger an actual due occurrence on the same compiled DAG and inspect the new Gold version.
    from datetime import datetime, timedelta, timezone
    from app import worker
    from app.models.entities import DatasetVersion

    monkeypatch.setattr(worker, "SessionLocal", sessions)
    with sessions() as db:
        schedule = db.query(PipelineSchedule).one()
        schedule.next_run_at = datetime.now(timezone.utc).replace(
            tzinfo=None
        ) - timedelta(minutes=1)
        db.commit()
    worker.trigger_due_schedules()
    refreshed = pipeline_engine.claim_next_job("refresh-worker")
    assert refreshed.schedule_id is not None
    pipeline_engine.execute_pipeline_run(refreshed.id)
    with sessions() as db:
        assert db.get(PipelineRun, refreshed.id).status.value == "SUCCEEDED"
        gold = db.query(Dataset).filter_by(name="monthly_sales").one()
        assert db.query(DatasetVersion).filter_by(dataset_id=gold.id).count() == 2


@pytest.mark.parametrize("environment", ["concurrent"], indirect=True)
def test_concurrent_submission_worker_failure_and_rejection(environment, monkeypatch):
    client, _, _, sessions = environment
    workspace, headers = create_workspace(
        client, "concurrent@example.com", "concurrent"
    )
    dataset = upload_dataset(client, workspace, headers)
    nodes = [
        {
            "step_key": "source",
            "step_type": "SOURCE_DATASET",
            "name": "Source",
            "execution_order": 1,
            "configuration": {"dataset_id": dataset["id"]},
        },
        {
            "step_key": "quality",
            "step_type": "DATA_QUALITY",
            "name": "Quality",
            "execution_order": 2,
            "configuration": {"table_name": "customers", "max_null_rows": 0},
            "dependencies": ["source"],
        },
    ]
    args = {"name": "Daily checks", "queue_run": True, "steps": nodes}
    plan = create_plan(
        client,
        workspace,
        headers,
        [{"action_key": "create_pipeline", "arguments": args}],
    )
    plan = approve_plan(
        client, workspace, preview_plan(client, workspace, plan, headers), headers
    )
    item = f"/api/v1/workspaces/{workspace}/ai/autopilot/plans/{plan['id']}"
    ready = Barrier(2)

    def submit(_):
        ready.wait(timeout=10)
        return client.post(
            item + "/execute", headers={**headers, "Idempotency-Key": plan["plan_hash"]}
        )

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(submit, [1, 2]))
    assert all(r.status_code == 200 for r in responses)
    assert (
        responses[0].json()["steps"][0]["result_json"]
        == responses[1].json()["steps"][0]["result_json"]
    )
    with sessions() as db:
        assert db.query(PipelineRun).count() == 1
        source = db.query(Dataset).filter_by(name="customers").one()
        key = source.storage_key
    storage = actions.get_storage()
    storage.delete(key)
    monkeypatch.setattr(pipeline_engine, "SessionLocal", sessions)
    monkeypatch.setattr(pipeline_engine, "get_storage", lambda: storage)
    run = pipeline_engine.claim_next_job("worker")
    # Disable retries for this controlled failure.
    with sessions() as db:
        db.get(PipelineRun, run.id).max_retries = 0
        db.commit()
    pipeline_engine.execute_pipeline_run(run.id)
    assert client.get(item).json()["status"] == "FAILED"
    logs = client.get(
        f"/api/v1/workspaces/{workspace}/pipelines/runs/{run.id}/logs"
    ).json()
    assert logs["run"]["failure_class"] == "MISSING_SOURCE"
    assert {s["status"] for s in logs["steps"]} == {"FAILED", "SKIPPED"}


def test_session_clarification_ownership_and_provider_failure(environment, monkeypatch):
    from app.ai.providers import AIProviderError

    client, provider, _, sessions = environment
    workspace, headers = create_workspace(client, "private@example.com", "private")
    prefix = f"/api/v1/workspaces/{workspace}/ai/autopilot"
    session = client.post(prefix + "/sessions", headers=headers).json()
    url = prefix + "/sessions/" + session["id"]
    first = client.post(
        url + "/messages",
        headers=headers,
        json={"message": "Clean my data.", "turn": 0},
    )
    assert first.status_code == 200
    body = first.json()
    assert (
        body["plan_id"] is None and "Which dataset" in body["messages"][-1]["content"]
    )
    assert client.get(prefix + "/plans").json() == []
    calls = []

    def fail(*args):
        calls.append(1)
        raise AIProviderError("private provider details")

    monkeypatch.setattr(provider, "complete", fail)
    response = client.post(
        url + "/messages",
        json={"message": "Only profile customers.", "turn": 1},
        headers=headers,
    )
    assert (
        response.status_code == 502 and "private provider details" not in response.text
    )
    assert len(calls) == 1 and client.get(url).json()["turn"] == 1
    other, other_headers = create_workspace(client, "another@example.com", "another")
    assert (
        client.get(url.replace(workspace, other), headers=other_headers).status_code
        == 404
    )
