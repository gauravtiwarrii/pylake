"""V4 candidate evaluator: private, digest-addressed grading assets.

No production approval or catalog publication is implied by registration. Asset
files must be provisioned outside the repository on the trusted worker, never
mounted in learner containers. Existing evaluator versions are unchanged.
"""
import hashlib
import json
import math
import os
import re
from pathlib import Path
from random import Random
from time import monotonic

from app.arena.isolated_runtime import SandboxUnavailable
from app.arena.isolated_sql_evaluator import _policy, _run

EVALUATOR_TYPE = 'private-sql-v4'


def load_asset(mission: dict) -> dict:
    digest = mission.get('grading_asset_sha256', '')
    root = os.getenv('ARENA_PRIVATE_ASSET_DIRECTORY', '')
    if not re.fullmatch('[a-f0-9]{64}', digest) or not root:
        raise SandboxUnavailable('Private grading assets are unavailable.')
    directory = Path(root).resolve()
    path = directory / (digest + '.json')
    try:
        # Deployment owns this directory. No paths are taken from learner code.
        if path.is_symlink() or path.resolve().parent != directory:
            raise ValueError()
        with path.open('rb') as stream:
            encoded = stream.read(1_000_001)
        if len(encoded) > 1_000_000 or hashlib.sha256(encoded).hexdigest() != digest:
            raise ValueError()
        asset = json.loads(encoded)
        if (not isinstance(asset, dict) or set(asset) != {'version', 'mission_slug', 'reference_sql', 'cases'} or
                asset['version'] != 1 or asset['mission_slug'] != mission['slug'] or
                not isinstance(asset['reference_sql'], str) or not 1 <= len(asset['reference_sql']) <= 20_000 or
                not isinstance(asset['cases'], list) or not 8 <= len(asset['cases']) <= 30):
            raise ValueError()
        names = {table['table'] for table in mission['tables']}
        widths = {table['table']: len(table['columns']) for table in mission['tables']}
        for case in asset['cases']:
            if not isinstance(case, dict) or set(case) != names:
                raise ValueError()
            for name, rows in case.items():
                if not isinstance(rows, list) or len(rows) > 2000:
                    raise ValueError()
                for row in rows:
                    if not isinstance(row, list) or len(row) != widths[name]:
                        raise ValueError()
                    if any(not (value is None or type(value) in (str, bool, int, float)) or
                           (type(value) is float and not math.isfinite(value)) for value in row):
                        raise ValueError()
        return asset
    except (OSError, ValueError, TypeError, KeyError):
        raise SandboxUnavailable('Private grading assets are unavailable or invalid.') from None


def equivalent(actual, expected, *, ordered=True, tolerance=0.0):
    """Bounded, duplicate-preserving comparison; booleans are not integers."""
    if type(ordered) is not bool or type(tolerance) not in (int, float) or not 0 <= tolerance <= 0.001:
        raise SandboxUnavailable('Output comparison contract is invalid.')
    if actual[0] != expected[0] or len(actual[1]) != len(expected[1]):
        return False

    def cell(a, b):
        if type(a) in (int, float) and type(b) in (int, float):
            return a == b if tolerance == 0 else math.isclose(a, b, abs_tol=tolerance, rel_tol=0)
        return type(a) is type(b) and a == b

    def row(a, b):
        return len(a) == len(b) and all(cell(x, y) for x, y in zip(a, b))

    if ordered:
        return all(row(a, b) for a, b in zip(actual[1], expected[1]))
    # Approximate equality is not transitive. Greedy removal can reject a
    # valid multiset when an early row has two matches and a later row only one.
    edges = [[j for j, candidate in enumerate(expected[1]) if row(item, candidate)]
             for item in actual[1]]
    owners = {}

    def assign(index):
        # Search alternating paths iteratively: duplicate-heavy valid results
        # can otherwise exhaust Python's recursion limit. Prefer free matches
        # before exploring occupied ones to avoid long duplicate-only chains.
        queue = [index]
        parents = {index: None}
        for current in queue:
            for match in edges[current]:
                if match not in owners:
                    owners[match] = current
                    while parents[current] is not None:
                        previous, previous_match = parents[current]
                        owners[previous_match] = previous
                        current = previous
                    return True
            for match in edges[current]:
                owner = owners[match]
                if owner not in parents:
                    parents[owner] = (current, match)
                    queue.append(owner)
        return False

    return all(assign(index) for index in range(len(edges)))



def _public_cases(mission):
    cases = mission.get('public_cases')
    if not isinstance(cases, list) or not 3 <= len(cases) <= 8:
        raise SandboxUnavailable('Public example contract is unavailable.')
    return cases


def _matches(mission, actual, expected):
    return equivalent(actual, expected, ordered=mission.get('output_ordered', True),
                      tolerance=mission.get('numeric_tolerance', 0.0))


def practice(mission, sql, *, tests):
    from app.arena.evaluator import _query
    started = monotonic()
    query, policy = _query(mission, sql), _policy()
    cases = _public_cases(mission)
    actual = []
    checks = {}
    for index, case in enumerate(cases if tests else cases[:1]):
        output = _run(policy, mission, case['rows'], query)
        actual.append(output)
        if tests:
            checks[f'public_case_{index + 1}'] = _matches(mission, output, (mission['expected_columns'], case['expected_rows']))
    passed = all(checks.values()) if tests else None
    return {'mode': 'tests' if tests else 'run', 'score': None, 'passed': passed,
            'feedback': 'Public examples passed.' if passed else 'Review the public case results.' if tests else 'Public example executed.',
            'criteria': checks, 'columns': actual[0][0], 'rows': actual[0][1],
            'runtime_ms': round((monotonic() - started) * 1000), 'xp_awarded': 0}


def grade(slug, sql, *, seed, mission):
    from app.arena.evaluator import _query
    if slug != mission['slug'] or not isinstance(seed, str) or not 1 <= len(seed) <= 128:
        raise SandboxUnavailable('A revision-bound grading seed is required.')
    asset = load_asset(mission)
    policy, query = _policy(), _query(mission, sql)
    reference = _query(mission, asset['reference_sql'])
    public = practice(mission, sql, tests=True)
    protected = True
    for index, rows in enumerate(asset['cases']):
        fixture = {name: [list(row) for row in values] for name, values in rows.items()}
        for name, values in fixture.items():
            Random(f'{seed}:{index}:{name}').shuffle(values)
        # Reference and learner run in separate disposable containers. The
        # learner receives only its query, schemas and this fixture's rows.
        expected = _run(policy, mission, fixture, reference)
        if expected[0] != mission['expected_columns']:
            raise SandboxUnavailable('Private reference output contract is invalid.')
        actual = _run(policy, mission, fixture, query)
        protected = _matches(mission, actual, expected) and protected
    contract = public['columns'] == mission['expected_columns']
    checks = {'public_example': public['passed'], 'protected_cases': protected,
              'output_contract': contract, 'safe_execution': True}
    score = sum(weight for name, weight in [('public_example', 40), ('protected_cases', 30),
                                           ('output_contract', 20), ('safe_execution', 10)] if checks[name])
    return {'mode': 'submit', 'score': score, 'passed': all(checks.values()),
            'feedback': 'Public and protected checks passed.' if all(checks.values()) else 'Output differs from the mission contract. Review public examples and business boundaries.',
            'criteria': checks, 'columns': public['columns'], 'rows': public['rows'][:50]}
