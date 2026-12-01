"""Conservative retry policy for diagnosed pipeline failures."""

RETRYABLE_CLASSIFICATIONS = frozenset({"TIMEOUT", "MISSING_SOURCE"})


def is_retryable(classification: str) -> bool:
    return classification in RETRYABLE_CLASSIFICATIONS
