"""Public catalog and server-side assessment definitions for curriculum version 1."""

import json
from pathlib import Path

from fastapi import HTTPException

CONTENT = Path(__file__).with_name("content")
COURSES = {
    course["slug"]: course
    for path in sorted(CONTENT.glob("*.json"))
    if (course := json.loads(path.read_text(encoding="utf-8")))["status"] == "published"
}
INTRO = "introduction-to-data-engineering"
COUNTS = "reconciling-order-counts"
RECEIVING = "receiving-retail-orders"
PATH = {
    "slug": "data-engineering-foundations",
    "title": "Data Engineering Foundations",
    "summary": "Start with a retail pipeline and continue into order reconciliation.",
    "courses": [INTRO, COUNTS],
}
PATHS = [PATH, {
    "slug": "data-ingestion-engineering",
    "title": "Data Ingestion Engineering",
    "summary": "Receive a retail delivery, inspect the source contract and publish a completeness report.",
    "courses": [RECEIVING],
}]
CHECKS = {INTRO: [0, 1, 2, 0, 1, 2, 0, 1, 2, 0], COUNTS: [1, 2], RECEIVING: [1, 0, 2, 1]}
QUESTIONS = {
    RECEIVING: [
        ("receipt", "A supplier says it sent five rows. Which evidence reconciles the receipt before cleaning?",
         ["Four distinct order IDs", "Five rows in the completed source with the expected columns", "Two groups in Gold"], 1),
        ("representation", "The quantity field contains an empty cell. What should a receiving contract preserve?",
         ["An unknown value distinguishable from a recorded zero", "A zero for every empty cell", "Only rows with a quantity"], 0),
        ("inference", "This week's inferred schema marks a column non-nullable. What may you conclude?",
         ["All future deliveries must populate it", "Every value satisfies its business range", "The inspector found no null in that column of this file"], 2),
        ("denominator", "Two identical receipts both lack quantity. At delivery grain, how much should the missing count increase?",
         ["One because they share an order ID", "Two because both received rows are incomplete", "Zero because neither has a measured quantity"], 1),
        ("coverage", "A region with 30 complete deliveries disappears from a completeness report. Which change restores coverage?",
         ["Group all deliveries before computing the missing count", "Filter to missing quantities before grouping", "Replace the region with the overall total"], 0),
    ],
    INTRO: [
        (
            "grain",
            "A second valid order has the same region, price and quantity as an earlier order. Which field distinguishes them?",
            ["Region", "Order ID", "Unit price"],
            1,
        ),
        (
            "null",
            "One of six source messages has an unknown quantity. What can you report from that fact alone?",
            [
                "The customer bought zero units",
                "The order was cancelled",
                "One quantity needs resolution",
            ],
            2,
        ),
        (
            "retry",
            "A regional total doubled after replaying a delivery. What should you inspect first?",
            [
                "Deduplication at the order grain",
                "The display font",
                "The number of regions",
            ],
            0,
        ),
        (
            "proof",
            "The API accepted a run request. What evidence is still needed before distributing results?",
            [
                "A pipeline title",
                "A completed run and reconciled output",
                "A second submit request",
            ],
            1,
        ),
        (
            "layers",
            "Which artifact should preserve the original delivery for investigation?",
            ["Gold summary", "Edited dashboard export", "Bronze source"],
            2,
        ),
    ],
    COUNTS: [
        (
            "volume",
            "An order is delivered twice. Which measure increases on the retry?",
            ["Distinct orders", "Raw delivery count", "Distinct regions"],
            1,
        ),
        (
            "quality",
            "A region has four rows with quantities 1, 1, null, and 2. The first two rows are the same order. How many valid unique orders remain?",
            ["Two", "Three", "Four"],
            0,
        ),
        (
            "group",
            "The East count is one too high and West one too low. Which check catches the error?",
            ["Grand total", "Number of regions", "Keyed regional comparison"],
            2,
        ),
        (
            "keys",
            "Which key belongs in a distinct order count?",
            ["Unit price", "Order ID", "Region name"],
            1,
        ),
        (
            "metric",
            "Why document the positive-quantity predicate?",
            [
                "It hides errors",
                "It removes the need for tests",
                "It defines which records contribute",
            ],
            2,
        ),
    ],
}
ROWS = [
    (1, "East", 3, 10),
    (1, "East", 3, 10),
    (2, "East", 2, 6),
    (3, "West", 1, 4),
    (4, "West", None, 5),
]
COLUMNS = ["order_id", "region", "quantity", "unit_price"]


def course_for(slug):
    if slug not in COURSES:
        raise HTTPException(404, "Course not found")
    return COURSES[slug]


def lesson_for(slug, lesson_slug):
    for index, lesson in enumerate(course_for(slug)["lessons"]):
        if lesson["slug"] == lesson_slug:
            return index, lesson
    raise HTTPException(404, "Lesson not found")


def exercise(slug):
    course_for(slug)
    if slug == RECEIVING:
        return {
            "metric": "missing_quantity",
            "title": "Audit a retail delivery",
            "brief": "Receive the supplied orders.csv in a dedicated workspace. Publish region and missing_quantity for every region, including those with zero missing quantities. Count delivered rows, including retries.",
            "hint": "COUNT(*) includes every delivered row. COUNT(quantity) includes each row with a recorded quantity, including zero.",
            "requires_upload": True,
        }
    if slug == INTRO:
        return {
            "metric": "revenue",
            "title": "Publish regional revenue",
            "brief": "Return region and revenue. Remove identical delivery retries, exclude missing or nonpositive quantities, then sum quantity times unit_price within each region.",
            "hint": "Deduplicate at the order grain before grouping. Two different orders may have equal line values.",
        }
    return {
        "metric": "valid_orders",
        "title": "Publish the order reconciliation",
        "brief": "Return region and valid_orders. Count distinct order IDs with a positive quantity within each region.",
        "hint": "Apply the validity predicate before counting identities.",
    }


def public_course(slug):
    c = course_for(slug)
    return {
        **c,
        "lab": exercise(slug),
        "assessment": [
            {"id": k, "question": q, "choices": choices}
            for k, q, choices, _ in QUESTIONS[slug]
        ],
        "passing_percent": 80,
        "dataset": {"columns": COLUMNS, "rows": ROWS},
        "prerequisite": INTRO if slug == COUNTS else None,
    }
