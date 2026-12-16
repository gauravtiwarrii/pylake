"""Secret-safe 102-mission verification matrix and public serialization checks."""

from app.arena.catalog import MISSIONS, public_mission
import pytest
from scripts import verify_arena_mission_matrix as matrix


def test_every_mission_has_private_serialization_and_evaluator_matrix():
    assert len(MISSIONS) == 102
    private_keys = {
        "reference_sql", "reference_config", "reference_plan", "protected_cases",
        "expected_rows", "generator_version", "grading_asset_sha256",
    }
    for mission in MISSIONS:
        public = public_mission(mission)
        assert not private_keys.intersection(public)


@pytest.mark.parametrize('error', [matrix.evaluator.ExecutionUnavailable,
                                 matrix.evaluator.ExecutionTimedOut, RuntimeError])
def test_matrix_does_not_count_runtime_failures_as_answer_rejection(monkeypatch, error):
    def evaluate(*args, **kwargs):
        raise error('Private infrastructure detail')
    monkeypatch.setattr(matrix.evaluator, 'evaluate', evaluate)
    record = matrix.result_for(MISSIONS[0])
    assert not record['reference_answer_passed']
    assert not record['incorrect_answer_rejected']
    assert not record['empty_answer_rejected']
    assert not record['syntax_error_rejected']
    assert record['verification_errors']['incorrect'] == error.__name__
    assert 'Private infrastructure detail' not in str(record)


def test_matrix_counts_only_explicit_grading_rejection(monkeypatch):
    def evaluate(slug, content, **kwargs):
        if not content or content == 'SELEC 1':
            raise matrix.evaluator.EvaluationError('Invalid input')
        return {'passed': content == matrix.answer_for(MISSIONS[0])}
    monkeypatch.setattr(matrix.evaluator, 'evaluate', evaluate)
    record = matrix.result_for(MISSIONS[0])
    assert record['reference_answer_passed']
    assert record['incorrect_answer_rejected']
    assert record['empty_answer_rejected']
    assert record['syntax_error_rejected']
    assert record['verification_errors'] == {}
