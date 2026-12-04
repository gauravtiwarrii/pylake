"""Generate private synthetic evaluation cases from a server-held seed.

Never return the seed, generated rows, or expected results in API responses.
"""

from decimal import Decimal
from random import Random


def generate_cases(slug: str, seed: str) -> tuple[list[list], list[list]]:
    rng = Random(seed)
    rows = []
    expected = []
    if slug == "customer-retention-sql":
        for index in range(8):
            customer = f"c-{rng.getrandbits(64):016x}"
            count = 1 if index == 0 else rng.randint(2, 5)
            amounts = [rng.randint(100, 25000) for _ in range(count)]
            for number, cents in enumerate(amounts):
                rows.append([f"o-{index}-{number}", customer, "2026-11-01", Decimal(cents) / 100, "completed"])
            # A non-completed order tests filtering even for otherwise qualifying customers.
            rows.append([f"x-{index}", customer, "2026-11-02", Decimal("999.99"), "refunded"])
            if count >= 2:
                expected.append([customer, count, float(Decimal(sum(amounts)) / 100)])
        expected.sort(key=lambda row: (-row[2], row[0]))
    elif slug == "payment-duplicate-audit":
        for index in range(8):
            reference = f"ref-{rng.getrandbits(64):016x}"
            count = 1 if index == 0 else rng.randint(2, 5)
            for number in range(count):
                rows.append([f"p-{index}-{number}", reference, Decimal("12.50"), "2026-11-01 10:00:00"])
            if count > 1:
                expected.append([reference, count])
        expected.sort(key=lambda row: row[0])
    else:
        raise ValueError("No protected case generator for this mission.")
    rng.shuffle(rows)
    return rows, expected
