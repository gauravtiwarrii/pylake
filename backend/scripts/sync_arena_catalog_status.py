"""Sync the roadmap catalog's evidence columns from the reviewed JSON manifest."""

import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
manifest = json.loads((ROOT / "docs/arena/ARENA_V3_MISSION_MANIFEST.json").read_text(encoding="utf-8"))
entries = {item["slug"]: item for item in manifest["new_missions"]}
if len(entries) != 100:
    raise SystemExit("The Arena V3 manifest must contain 100 unique missions.")

catalog_path = ROOT / "docs/arena/ARENA_V3_MISSION_CATALOG.md"
lines = catalog_path.read_text(encoding="utf-8").splitlines()
seen = set()
updated = []
for line in lines:
    if not line.startswith("| `arena-"):
        updated.append(line)
        continue
    cells = line.split("|")
    slug = cells[1].strip().strip("`")
    if slug not in entries or len(cells) != 10 or slug in seen:
        raise SystemExit(f"Unexpected catalog row: {slug}")
    seen.add(slug)
    item = entries[slug]
    if (item["implementation_status"] == "implemented"
            and item["test_status"].startswith("passed")
            and item["publication_status"] == "published_development"
            and cells[5].strip().strip("`") == item["evaluator_type"]
            and cells[6].strip() == "Implemented" and cells[7].strip().startswith("Passed")
            and cells[8].strip() == "Development catalog"):
        updated.append(line)
        continue
    cells[5] = f" `{item['evaluator_type']}` "
    cells[6] = " Implemented " if item["implementation_status"] == "implemented" else " Not started "
    cells[7] = " Passed grading matrix " if item["test_status"].startswith("passed") else " Not run "
    cells[8] = " Development catalog " if item["publication_status"] == "published_development" else " Not published "
    updated.append("|".join(cells))

if seen != set(entries):
    raise SystemExit(f"Catalog and manifest differ: {sorted(set(entries) - seen)}")
catalog_path.write_text("\n".join(updated) + "\n", encoding="utf-8")
print(f"Synchronized {len(seen)} Arena V3 catalog rows.")
