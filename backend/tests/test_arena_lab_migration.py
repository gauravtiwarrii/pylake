from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text

from app.core.config import get_settings


def test_lab_migration_upgrade_empty_downgrade_reupgrade(tmp_path, monkeypatch):
    url = f"sqlite:///{tmp_path / 'arena-lab-migration.db'}"
    monkeypatch.setattr(get_settings(), "database_url", url)
    config = Config("alembic.ini")
    command.upgrade(config, "head")
    engine = create_engine(url)
    assert {"arena_lab_leases", "arena_lab_events"} <= set(inspect(engine).get_table_names())
    with engine.connect() as db:
        triggers = {row[0] for row in db.execute(text(
            "SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'arena_lab_events_no_%'"))}
        assert triggers == {"arena_lab_events_no_update", "arena_lab_events_no_delete"}
        indexes = {row[0] for row in db.execute(text(
            "SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='arena_lab_leases'"))}
        assert "uq_arena_lab_active_attempt" in indexes
    command.downgrade(config, "20261205_0024")
    command.upgrade(config, "head")
    assert {"arena_lab_leases", "arena_lab_events"} <= set(inspect(engine).get_table_names())
    engine.dispose()
