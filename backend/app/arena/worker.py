"""Run separately from the API: python -m app.arena.worker."""
import logging
import signal
import time

from app.arena.jobs import work_once
from app.core.config import get_settings


def main():
    if get_settings().app_env.lower() not in {"local", "development", "test"}:
        raise RuntimeError("A reviewed production sandbox is required before enabling Arena execution.")
    running = True
    def stop(*_):
        nonlocal running
        running = False
    signal.signal(signal.SIGINT, stop)
    signal.signal(signal.SIGTERM, stop)
    while running:
        try:
            if not work_once():
                time.sleep(1)
        except Exception:
            logging.getLogger("pylake.arena.worker").error("Worker iteration failed; leased work will recover.")
            time.sleep(2)


if __name__ == "__main__":
    main()
