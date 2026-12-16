"""Write a non-secret inventory of every practice mission; never export answers."""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.arena.catalog import MISSIONS, public_mission


def inventory():
    records = []
    for mission in MISSIONS:
        public = public_mission(mission)
        starter = mission.get('starter_code', '-- Write your solution here.')
        reference = mission.get('reference_sql')
        same = isinstance(reference, str) and starter.strip() == reference.strip()
        for field in ('reference_config', 'reference_plan'):
            if field in mission:
                try:
                    same = same or json.loads(starter) == mission[field]
                except (ValueError, TypeError):
                    pass
        private_keys = {'reference_sql', 'reference_config', 'reference_plan', 'protected_cases',
                        'generator_version', 'expected_rows', 'hint_levels', 'grading_asset_sha256'}
        records.append({
            'slug': mission['slug'], 'version': mission['version'],
            'evaluator': mission.get('evaluator_type', 'sql-result-v2'),
            'difficulty': mission['difficulty'], 'starter_equals_reference': same,
            'public_top_level_private_keys': sorted(private_keys.intersection(public)),
            'public_case_count': len(mission.get('public_cases', [None])),
            'protected_case_count': len(mission['protected_cases']) if mission.get('protected_cases') else
                                    (1 if mission['slug'] in {'payment-duplicate-audit', 'customer-retention-sql'} else 2),
            'ranked_asset_status': 'compromised_public_source_practice_only',
        })
    return {'mission_count': len(records), 'scope': 'Built-in practice catalog; historical database versions not accessed.',
            'limitations': 'Static checks do not prove starters fail semantic evaluation. Existing per-family execution tests and real-container matrices supply separate evidence.',
            'missions': records}


def scan_browser_assets(directory):
    """Exact known-answer scan; metadata only. This is not a semantic proof."""
    files = list(directory.rglob('*.js')) + list(directory.rglob('*.map'))
    if not files:
        raise ValueError('Build the frontend before scanning browser assets.')
    needles = set()
    for mission in MISSIONS:
        for key in ('reference_sql', 'reference_config', 'reference_plan'):
            value = mission.get(key)
            if value is None:
                continue
            literal = value if isinstance(value, str) else json.dumps(value, separators=(',', ':'))
            if len(literal) >= 24:
                needles.update((literal, json.dumps(literal)[1:-1]))
    matches = []
    for path in files:
        content = path.read_text(encoding='utf-8')
        if any(needle in content for needle in needles):
            matches.append(str(path.relative_to(directory)))
    return {'asset_count': len(files), 'known_reference_matches': matches,
            'scope': 'Exact built-in references of at least 24 characters in client JavaScript/source maps only.'}


if __name__ == '__main__':
    destination = Path(__file__).resolve().parents[2] / 'docs/arena/ARENA_V4_CATALOG_AUDIT.json'
    result = inventory()
    if '--browser-assets' in sys.argv:
        result['browser_assets'] = scan_browser_assets(
            Path(__file__).resolve().parents[2] / 'frontend/.next/static')
    destination.write_text(json.dumps(result, indent=2) + '\n', encoding='utf-8')
    print(f"Audited {result['mission_count']} missions; wrote metadata only to {destination.name}.")
    if any(item['starter_equals_reference'] or item['public_top_level_private_keys'] for item in result['missions']):
        raise SystemExit('Starter/public serialization violation detected.')
    if result.get('browser_assets', {}).get('known_reference_matches'):
        raise SystemExit('Known answer found in browser assets.')
