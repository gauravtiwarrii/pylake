"""Per-evaluation cancellation, without changing immutable evaluator contracts."""
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Callable

_cancelled: ContextVar[Callable[[], bool]] = ContextVar("arena_cancelled", default=lambda: False)


def execution_cancelled() -> bool:
    return _cancelled.get()()


@contextmanager
def execution_scope(cancelled: Callable[[], bool]):
    token = _cancelled.set(cancelled)
    try:
        yield
    finally:
        _cancelled.reset(token)
