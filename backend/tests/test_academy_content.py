"""Validate published course dependencies, guides, assessment keys and media in CI."""
import json
import re
from pathlib import Path

from app.academy.curriculum import CHECKS, CONTENT, COURSES, PATHS, QUESTIONS

FRONTEND = Path(__file__).resolve().parents[2] / "frontend"
COMPONENTS = FRONTEND / "components" / "academy"


def test_published_inventory():
    documents = [json.loads(p.read_text(encoding="utf-8")) for p in CONTENT.glob("*.json")]
    published = [c["slug"] for c in documents if c["status"] == "published"]
    assert len(published) == len(set(published))
    assert set(published) == set(CHECKS) == set(QUESTIONS)
    assert {slug for path in PATHS for slug in path["courses"]} == set(published)
    assert len({p["slug"] for p in PATHS}) == len(PATHS)
    guide_source = (COMPONENTS / "guides.ts").read_text(encoding="utf-8")
    guides = {"/docs/" + slug for slug in re.findall(r'\bslug: "([\w-]+)"', guide_source)}
    for slug, course in COURSES.items():
        seen = set()
        assert course["version"] >= 1 and course["lessons"]
        assert len(CHECKS[slug]) == len(course["lessons"])
        for lesson, answer in zip(course["lessons"], CHECKS[slug], strict=True):
            assert lesson["slug"] not in seen
            assert not lesson["prerequisite"] or lesson["prerequisite"] in seen
            seen.add(lesson["slug"])
            assert lesson["reference"] in guides
            for key in ("title", "module", "objective", "intro", "body", "example_sql", "expected",
                        "exercise", "pitfall", "walkthrough", "summary", "production"):
                assert lesson[key], (slug, lesson["slug"], key)
            assert lesson["minutes"] > 0 and lesson["check"]["question"]
            assert len(set(lesson["check"]["choices"])) == 3 and 0 <= answer < 3
            assert lesson.get("diagram") in (None, "delivery-completeness")
        bank = QUESTIONS[slug]
        assert len({q[0] for q in bank}) == len(bank)
        assert all(question and len(set(choices)) == 3 and 0 <= key < 3
                   for _, question, choices, key in bank)


def test_registered_screens_are_published_and_annotated():
    screens = json.loads((COMPONENTS / "ingestion-screens.json").read_text(encoding="utf-8"))
    assert screens and len({s["id"] for s in screens}) == len(screens)
    assert [s["step"] for s in screens] == list(range(1, len(screens) + 1))
    for shot in screens:
        assert shot["lesson"] in {lesson["slug"] for lesson in COURSES[shot["course"]]["lessons"]}
        assert shot["alt"] and shot["title"] and shot["route"] and shot["version"] > 0
        assert shot["src"].startswith("/academy/ingestion/") and ".." not in shot["src"]
        assert "{theme}" in shot["src"]
        for theme in ("dark", "light"):
            image = FRONTEND / "public" / shot["src"].replace("{theme}", theme).lstrip("/")
            assert image.read_bytes().startswith(b"\xff\xd8")
        assert shot["marks"]
        for mark in shot["marks"]:
            assert mark["label"] and mark["width"] > 0 and mark["height"] > 0
            assert 0 <= mark["x"] < mark["x"] + mark["width"] <= shot["width"] + 1
            assert 0 <= mark["y"] < mark["y"] + mark["height"] <= shot["height"] + 1
