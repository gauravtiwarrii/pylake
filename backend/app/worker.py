"""Pipeline worker process.

Runs continuously, claiming queued pipeline runs and executing them.
Designed to be deployed as a long-lived process (Railway, Docker, bare-metal).

Start with:
    python -m app.worker
"""
import logging
import signal
import socket
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from croniter import croniter
from sqlalchemy.exc import IntegrityError

from app.core.config import get_settings
from app.core.db import SessionLocal, engine
from app.models.entities import PipelineRun, PipelineSchedule, RunStatus, WorkerHeartbeat
from app.services.pipeline_engine import claim_next_job, execute_pipeline_run

logger = logging.getLogger("pylake.worker")

running = True
_stop = threading.Event()  # lets a shutdown signal interrupt a long wait
_BACKOFF_SECONDS = 5  # pause after an unexpected loop-level error


def handle_shutdown(signum, frame):
    global running
    running = False
    _stop.set()
    logger.info("Shutdown signal received; draining current job then stopping")


def trigger_due_schedules() -> None:
    db = SessionLocal()
    try:
        instant = datetime.now(timezone.utc)
        schedules = db.query(PipelineSchedule).filter(
            PipelineSchedule.enabled.is_(True),
            PipelineSchedule.next_run_at.is_not(None),
            PipelineSchedule.next_run_at <= instant.replace(tzinfo=None) + timedelta(hours=14),
        ).all()
        for schedule in schedules:
            try:
                tz = ZoneInfo(schedule.timezone)
            except Exception:
                continue
            # Existing schedule rows store local wall time. Compare in the same zone.
            now = instant.astimezone(tz).replace(tzinfo=None)
            occurrence = schedule.next_run_at.replace(tzinfo=None)
            iterations = 0
            while occurrence and occurrence <= now and iterations < 100:
                existing = db.query(PipelineRun).filter(
                    PipelineRun.schedule_id == schedule.id,
                    PipelineRun.scheduled_at == occurrence,
                ).first()
                if not existing:
                    nested = db.begin_nested()
                    db.add(PipelineRun(
                        pipeline_id=schedule.pipeline_id,
                        schedule_id=schedule.id,
                        scheduled_at=occurrence,
                        workspace_id=schedule.workspace_id,
                        triggered_by=None,
                        status=RunStatus.QUEUED,
                    ))
                    try:
                        db.flush()
                    except IntegrityError:
                        nested.rollback()
                    else:
                        nested.commit()
                schedule.last_run_at = occurrence
                aware = occurrence.replace(tzinfo=tz)
                occurrence = croniter(schedule.cron_expression, aware).get_next(datetime).replace(tzinfo=None)
                iterations += 1
            schedule.next_run_at = occurrence
        db.commit()
    finally:
        db.close()


def seconds_until_next_work(limit: float) -> float:
    """Time until something already known falls due, up to `limit`.

    Covers scheduled runs, automatic retries, and runs whose worker disappeared.
    """
    instant = datetime.now(timezone.utc)
    due: list[datetime] = []
    with SessionLocal() as db:
        queued = db.query(PipelineRun.retry_after).filter(PipelineRun.status == RunStatus.QUEUED).all()
        due += [_aware(retry_after) if retry_after else instant for (retry_after,) in queued]
        claim = timedelta(seconds=get_settings().pipeline_job_claim_seconds)
        claimed = db.query(PipelineRun.claimed_at).filter(
            PipelineRun.status == RunStatus.RUNNING, PipelineRun.claimed_at.is_not(None),
        ).all()
        due += [_aware(claimed_at) + claim for (claimed_at,) in claimed]
        schedules = db.query(PipelineSchedule.next_run_at, PipelineSchedule.timezone).filter(
            PipelineSchedule.enabled.is_(True), PipelineSchedule.next_run_at.is_not(None),
        ).all()
    for next_run_at, zone in schedules:
        try:
            # Schedule rows store local wall time, as in trigger_due_schedules.
            due.append(next_run_at.replace(tzinfo=ZoneInfo(zone)))
        except Exception:
            continue
    if not due:
        return limit
    return min(limit, max(0.0, (min(due) - instant).total_seconds()))


def _aware(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


def _next_wait(quiet_seconds: float) -> float:
    """Seconds to wait before the next check, given how long there has been no work."""
    settings = get_settings()
    poll, idle = settings.pipeline_worker_poll_seconds, settings.worker_idle_poll_seconds
    if idle <= poll or quiet_seconds < settings.pipeline_worker_idle_after_seconds:
        return poll
    return max(poll, seconds_until_next_work(idle))


def _update_heartbeat(worker_id: str, active_job_id=None, status: str = "ONLINE") -> None:
    db = SessionLocal()
    try:
        heartbeat = db.query(WorkerHeartbeat).filter(
            WorkerHeartbeat.worker_id == worker_id
        ).first()
        if not heartbeat:
            heartbeat = WorkerHeartbeat(
                worker_id=worker_id,
                last_seen_at=datetime.now(timezone.utc).replace(tzinfo=None),
                hostname=socket.gethostname(),
            )
            db.add(heartbeat)
        heartbeat.last_seen_at = datetime.now(timezone.utc).replace(tzinfo=None)
        heartbeat.status = status
        heartbeat.active_job_id = active_job_id
        db.commit()
    finally:
        db.close()


def _mark_offline(worker_id: str) -> None:
    db = SessionLocal()
    try:
        heartbeat = db.query(WorkerHeartbeat).filter(
            WorkerHeartbeat.worker_id == worker_id
        ).first()
        if heartbeat:
            heartbeat.status = "SHUTDOWN"
            heartbeat.active_job_id = None
            db.commit()
    finally:
        db.close()


def main() -> None:
    signal.signal(signal.SIGINT, handle_shutdown)
    signal.signal(signal.SIGTERM, handle_shutdown)

    settings = get_settings()
    worker_id = f"pylake-worker-{uuid.uuid4()}"
    hostname = socket.gethostname()

    # Log startup without printing any secret values.
    logger.info(
        "Worker starting: worker_id=%s hostname=%s env=%s poll_interval=%ss idle_poll_interval=%ss",
        worker_id,
        hostname,
        settings.app_env,
        settings.pipeline_worker_poll_seconds,
        settings.worker_idle_poll_seconds,
    )

    last_work = time.monotonic()
    while running:
        try:
            trigger_due_schedules()
            _update_heartbeat(worker_id)

            run = claim_next_job(worker_id)
            if run:
                logger.info("Claimed pipeline run %s", run.id)
                _update_heartbeat(worker_id, active_job_id=run.id)
                execute_pipeline_run(run.id)
                logger.info("Completed pipeline run %s", run.id)
                last_work = time.monotonic()
            else:
                wait = _next_wait(time.monotonic() - last_work)
                if wait > settings.worker_stale_seconds:
                    _update_heartbeat(worker_id, status="SLEEPING")
                    logger.info("No work; next check in %ss", int(wait))
                    engine.dispose()  # hold no connection open while the database sleeps
                _stop.wait(wait)

        except Exception:
            # Log the full traceback but keep the process alive.
            logger.exception(
                "Unhandled exception in worker loop (worker_id=%s); backing off %ss",
                worker_id,
                _BACKOFF_SECONDS,
            )
            _stop.wait(_BACKOFF_SECONDS)

    _mark_offline(worker_id)
    logger.info("Worker stopped cleanly: worker_id=%s", worker_id)


if __name__ == "__main__":
    main()
