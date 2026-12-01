"""Conservative retry policy for diagnosed pipeline failures."""

NON_RETRYABLE_CLASSIFICATIONS = frozenset({"SCHEMA_DRIFT", "PERMISSION_ERROR"})


def is_retryable(classification: str) -> bool:
    """Only positive evidence of a persistent failure blocks another attempt."""
    return classification not in NON_RETRYABLE_CLASSIFICATIONS
