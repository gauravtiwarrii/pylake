import csv
import hashlib
import json
import tempfile
import unittest
from pathlib import Path

import duckdb
import yaml

from generate_datasets import generate


class DatasetGeneratorTests(unittest.TestCase):
    def test_dataset_cards_assign_each_previewable_file_to_a_single_config(self):
        root = Path(__file__).parent
        for dataset_name in (
            "Synthetic-Data-Engineering",
            "Engineering-Arena-Benchmark",
            "Data-Quality-Benchmark",
            "SQL-Challenges",
        ):
            repository = root / dataset_name
            card = (repository / "README.md").read_text(encoding="utf-8")
            metadata = yaml.safe_load(card.split("---", 2)[1])
            configs = metadata["configs"]
            declared_paths = []
            for config in configs:
                for data_file in config["data_files"]:
                    paths = data_file["path"]
                    declared_paths.extend(paths if isinstance(paths, list) else [paths])
            actual_paths = sorted(
                path.relative_to(repository).as_posix()
                for path in (repository / "data").rglob("*")
                if path.is_file() and path.suffix.lower() in {".csv", ".jsonl"}
            )
            self.assertEqual(len(declared_paths), len(set(declared_paths)), dataset_name)
            self.assertEqual(sorted(declared_paths), actual_paths, dataset_name)

    def test_quality_fixture_contains_expected_issues(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            generate(root, "Data-Quality-Benchmark")
            data = root / "Data-Quality-Benchmark" / "data"
            with (data / "corrupted_orders.csv").open(newline="", encoding="utf-8") as handle:
                rows = list(csv.DictReader(handle))
            self.assertEqual(len(rows), 41)
            self.assertEqual(sum(row["quantity"] == "" for row in rows), 2)
            self.assertEqual(sum(float(row["quantity"] or 0) < 0 for row in rows), 1)
            self.assertEqual(sum(row["region"] == "" for row in rows), 1)
            self.assertEqual(rows[5], rows[-1])
            manifest = json.loads((data / "MANIFEST.json").read_text(encoding="utf-8"))
            self.assertEqual(manifest["seed"], 20261203)
            self.assertEqual(manifest["row_counts"]["corrupted_orders.csv"], 41)

    def test_all_generated_artifacts_are_reproducible(self):
        with tempfile.TemporaryDirectory() as first, tempfile.TemporaryDirectory() as second:
            generate(Path(first))
            generate(Path(second))
            hashes = []
            for root in (Path(first), Path(second)):
                hashes.append({
                    path.relative_to(root).as_posix(): hashlib.sha256(path.read_bytes()).hexdigest()
                    for path in root.rglob("*")
                    if path.is_file()
                })
            self.assertEqual(hashes[0], hashes[1])

    def test_sql_benchmark_has_eight_solved_challenges_and_fixture(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            generate(root, "SQL-Challenges")
            data = root / "SQL-Challenges" / "data"
            challenges = [
                json.loads(line)
                for line in (data / "sql_challenges.jsonl").read_text(encoding="utf-8").splitlines()
            ]
            self.assertEqual(len(challenges), 8)
            self.assertTrue(all(item.get("solution_sql") and item.get("expected") for item in challenges))
            with (data / "retail_orders.csv").open(newline="", encoding="utf-8") as handle:
                self.assertEqual(len(list(csv.DictReader(handle))), 21)

    def test_every_sql_solution_matches_its_expected_rows(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            generate(root, "SQL-Challenges")
            data = root / "SQL-Challenges" / "data"
            challenges = [
                json.loads(line)
                for line in (data / "sql_challenges.jsonl").read_text(encoding="utf-8").splitlines()
            ]
            connection = duckdb.connect(":memory:")
            connection.execute(
                "CREATE TABLE orders AS SELECT * FROM read_csv_auto(?)",
                [str(data / "retail_orders.csv")],
            )
            try:
                for challenge in challenges:
                    result = connection.execute(challenge["solution_sql"])
                    columns = [column[0] for column in result.description]
                    actual = [dict(zip(columns, row)) for row in result.fetchall()]
                    self.assertEqual(len(actual), len(challenge["expected"]), challenge["id"])
                    for actual_row, expected_row in zip(actual, challenge["expected"]):
                        self.assertEqual(actual_row.keys(), expected_row.keys(), challenge["id"])
                        for column, expected in expected_row.items():
                            actual_value = actual_row[column]
                            if isinstance(expected, (int, float)):
                                self.assertAlmostEqual(float(actual_value), expected, places=2, msg=challenge["id"])
                            else:
                                self.assertEqual(actual_value, expected, challenge["id"])
            finally:
                connection.close()


if __name__ == "__main__":
    unittest.main()
