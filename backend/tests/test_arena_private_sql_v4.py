"""Synthetic contracts only; no ranked grading assets belong in this repository."""
import hashlib
import json
import os

import pytest

from app.arena import evaluator, private_sql_evaluator as private
from app.arena.catalog import public_mission
from app.arena.isolated_runtime import SandboxUnavailable


@pytest.fixture
def candidate(tmp_path, monkeypatch):
    mission = {'slug': 'private-contract-test', 'version': 1, 'evaluator_type': 'private-sql-v4',
               'tables': [{'table': 'source', 'columns': [{'name': 'n', 'type': 'INTEGER'}], 'rows': [[1]]}],
               'expected_columns': ['n'], 'public_cases': [
                   {'rows': {'source': rows}, 'expected_rows': rows} for rows in ([[1]], [], [[2], [2]])],
               'starter_code': '-- Write the query', 'output_ordered': True}
    asset = {'version': 1, 'mission_slug': mission['slug'], 'reference_sql': 'SELECT n FROM source ORDER BY n',
             'cases': [{'source': rows} for rows in ([], [[None]], [[-1], [0]], [[2], [2]], [[9]], [[100]], [[-7]], [[3], [4]])]}
    encoded = json.dumps(asset).encode()
    digest = hashlib.sha256(encoded).hexdigest()
    (tmp_path / (digest + '.json')).write_bytes(encoded)
    mission['grading_asset_sha256'] = digest
    monkeypatch.setenv('ARENA_PRIVATE_ASSET_DIRECTORY', str(tmp_path))
    return mission


def test_private_assets_are_digest_pinned_and_never_serialized(candidate, tmp_path):
    assert len(private.load_asset(candidate)['cases']) == 8
    public = public_mission(candidate)
    assert 'grading_asset_sha256' not in public
    assert 'reference_sql' not in json.dumps(public)
    assert public['public_cases'] == candidate['public_cases']
    (tmp_path / (candidate['grading_asset_sha256'] + '.json')).write_text('{}')
    with pytest.raises(SandboxUnavailable):
        private.load_asset(candidate)


def test_public_examples_do_not_load_private_assets(candidate, monkeypatch):
    monkeypatch.setattr(private, '_policy', lambda: None)
    monkeypatch.setattr(private, '_run', lambda _policy, _mission, rows, sql: (['n'], rows['source']))
    monkeypatch.setattr(private, 'load_asset', lambda *_: pytest.fail('public run loaded private assets'))
    result = evaluator.practice(candidate, 'SELECT n FROM source', tests=True, evaluator_version='private-sql-v4')
    assert result['passed'] and len(result['criteria']) == 3 and result['xp_awarded'] == 0


def test_comparison_preserves_nulls_duplicates_order_and_boolean_types():
    assert private.equivalent((['n'], [[None], [2], [2]]), (['n'], [[2], [None], [2]]), ordered=False)
    assert not private.equivalent((['n'], [[2], [2]]), (['n'], [[2], [3]]), ordered=False)
    assert not private.equivalent((['n'], [[True]]), (['n'], [[1]]))
    assert not private.equivalent((['n'], [[1], [2]]), (['n'], [[2], [1]]))
    assert private.equivalent((['n'], [[1.000001]]), (['n'], [[1.0]]), tolerance=0.00001)
    assert not private.equivalent((['wrong'], [[1]]), (['n'], [[1]]))


@pytest.mark.skipif(not os.getenv('ARENA_SQL_SANDBOX_IMAGE'), reason='requires real digest-pinned SQL sandbox')
def test_real_private_reference_and_wrong_answer(candidate):
    correct = evaluator.evaluate(candidate['slug'], 'SELECT n FROM source ORDER BY n', seed='fixed-private-contract',
                                 mission=candidate, evaluator_version='private-sql-v4')
    assert correct['passed'] and correct['score'] == 100
    wrong = evaluator.evaluate(candidate['slug'], 'SELECT 1 AS n FROM source', seed='fixed-private-contract',
                               mission=candidate, evaluator_version='private-sql-v4')
    assert not wrong['passed'] and not wrong['criteria']['protected_cases']
    assert 'fixed-private-contract' not in json.dumps(correct)


def test_unordered_tolerance_uses_complete_duplicate_preserving_matching():
    actual = (['n'], [[0.0005], [0.0]])
    expected = (['n'], [[0.0], [0.001]])
    assert private.equivalent(actual, expected, ordered=False, tolerance=0.0006)
    assert private.equivalent(expected, actual, ordered=False, tolerance=0.0006)
    assert not private.equivalent((['n'], [[0.0], [0.0]]), expected,
                                  ordered=False, tolerance=0.0006)


def test_unordered_duplicate_heavy_results_do_not_require_recursive_matching():
    actual = (['n'], [[0.0005]] * 1100)
    expected = (['n'], [[0.0]] * 1100)
    assert private.equivalent(actual, expected, ordered=False, tolerance=0.0006)
    expected[1][-1] = [0.002]
    assert not private.equivalent(actual, expected, ordered=False, tolerance=0.0006)
