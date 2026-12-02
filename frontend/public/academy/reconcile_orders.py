"""Practice with the Academy CSV using Python 3 and the standard library.

Download orders.csv beside this file. Run python reconcile_orders.py to inspect
the delivery volume. Implement valid_counts, then run python reconcile_orders.py
--check to compare your regional order counts with the source contract.
"""
import argparse
import csv
from pathlib import Path


def valid_counts(orders):
    """Return a dict mapping each region to its number of distinct valid orders."""
    # Exercise: ignore blank and nonpositive quantities, then deduplicate order IDs.
    raise NotImplementedError("Implement valid_counts to check your reconciliation.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    with Path(__file__).with_name("orders.csv").open(encoding="utf-8", newline="") as source:
        orders = list(csv.DictReader(source))
    print(f"{len(orders)} delivered rows, {len({r['order_id'] for r in orders})} distinct order IDs")
    if args.check:
        expected = {"East": 2, "West": 1}
        try:
            actual = valid_counts(orders)
        except NotImplementedError as error:
            parser.exit(1, str(error) + "\n")
        if actual != expected:
            parser.exit(1, f"Expected {expected}, received {actual}\n")
        print("Regional counts match.")


if __name__ == "__main__":
    main()
