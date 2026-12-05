from alembic.config import Config
from sqlalchemy import create_engine, inspect, text

from alembic import command
from app.core.config import get_settings


def test_competition_migration_upgrade_empty_downgrade_reupgrade(tmp_path, monkeypatch):
    url = f"sqlite:///{tmp_path / 'arena-competition-migration.db'}"
    monkeypatch.setattr(get_settings(), "database_url", url)
    config = Config("alembic.ini")
    command.upgrade(config, "head")
    engine = create_engine(url)
    tables = set(inspect(engine).get_table_names())
    assert {"arena_competitions", "arena_competition_entries"} <= tables
    with engine.connect() as db:
        triggers = {row[0] for row in db.execute(text(
            "SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'arena_competition%_no_%'"
        ))}
        assert triggers == {
            "arena_competitions_no_update", "arena_competitions_no_delete",
            "arena_competition_entries_no_update", "arena_competition_entries_no_delete",
        }
    command.downgrade(config, "20261205_0025")
    assert "arena_competitions" not in set(inspect(engine).get_table_names())
    command.upgrade(config, "head")
    assert {"arena_competitions", "arena_competition_entries"} <= set(inspect(engine).get_table_names())
    engine.dispose()
