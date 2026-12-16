"""Shared persisted lifecycle; historical SUCCEEDED records remain readable."""
LEASED = ("STARTING", "RUNNING", "EVALUATING")
ACTIVE = ("QUEUED", *LEASED)
