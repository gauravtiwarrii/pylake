"""Owner-scoped Arena practice pathways backed by immutable grading evidence.

These internal learning milestones are not employment qualifications. Only
passing, 100-point versioned submissions for missions in the current published
catalog count. Replays and republished versions count once per mission slug.
"""

from __future__ import annotations

from collections import defaultdict
from typing import Annotated

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.arena.models import ArenaAttempt, ArenaMissionVersion, ArenaSubmission
from app.arena.router import _available_missions
from app.core.db import get_db
from app.models.entities import User

router = APIRouter(prefix="/arena", tags=["engineering arena career"])
DB = Annotated[Session, Depends(get_db)]
Learner = Annotated[User, Depends(get_current_user)]

_PATHWAYS = (
    ("foundation", "Foundation practice", "Junior Engineer practice",
     {"easy_missions": 3, "unassisted_missions": 1}),
    ("practitioner", "Applied data engineering", "Data Engineer practice",
     {"medium_missions": 3, "skill_categories": 2, "unassisted_medium_missions": 1}),
    ("cross_domain", "Cross-domain engineering", "Senior Engineer practice",
     {"medium_missions": 8, "skill_categories": 3, "unassisted_medium_missions": 3}),
)


def _evidence(db: Session, user_id, published: dict[str, dict]) -> list[dict]:
    if not published:
        return []
    rows = (
        db.query(
            ArenaSubmission.id, ArenaSubmission.created_at, ArenaSubmission.assisted,
            ArenaSubmission.hint_level, ArenaSubmission.result["score"].as_integer(),
            ArenaMissionVersion.slug, ArenaMissionVersion.version,
        )
        .join(ArenaAttempt, ArenaSubmission.attempt_id == ArenaAttempt.id)
        .join(ArenaMissionVersion, ArenaSubmission.mission_version_id == ArenaMissionVersion.id)
        .filter(
            ArenaAttempt.user_id == user_id,
            ArenaAttempt.status == "COMPLETED",
            ArenaAttempt.mission_slug == ArenaMissionVersion.slug,
            ArenaAttempt.mission_version == ArenaMissionVersion.version,
            ArenaSubmission.evaluator_version == ArenaMissionVersion.evaluator_version,
            ArenaSubmission.result["passed"].as_boolean().is_(True),
            ArenaSubmission.result["score"].as_integer() == 100,
            ArenaMissionVersion.slug.in_(published),
        )
        .all()
    )
    best: dict[str, dict] = {}
    for submission_id, created_at, assisted, hint_level, score, slug, version in rows:
        mission = published[slug]
        item = {
            "submission_id": submission_id, "mission_slug": slug,
            "mission_version": version, "title": mission["title"],
            "skill_category": mission["category"],
            "difficulty_rank": mission["difficulty_rank"],
            "score": score, "assisted": bool(assisted or hint_level),
            "verified_at": created_at,
        }
        previous = best.get(slug)
        # An independent solve is stronger evidence than an assisted one.
        # Stable tie-breaking makes replay and response order deterministic.
        if previous is None or (item["assisted"], item["verified_at"], str(item["submission_id"])) < (
            previous["assisted"], previous["verified_at"], str(previous["submission_id"])
        ):
            best[slug] = item
    return sorted(best.values(), key=lambda item: (item["difficulty_rank"], item["mission_slug"]))


def _next_mission(published: dict[str, dict], evidence: list[dict],
                  first_unmet: dict | None) -> dict | None:
    completed = {item["mission_slug"] for item in evidence}
    candidates = [mission for slug, mission in published.items() if slug not in completed]
    if not candidates:
        return None
    covered = {item["skill_category"] for item in evidence}
    missing = {criterion["id"] for criterion in first_unmet["requirements"] if not criterion["met"]} if first_unmet else set()

    def priority(mission):
        rank = mission["difficulty_rank"]
        if "easy_missions" in missing:
            desired = 1 if rank == 1 else 0
        elif "medium_missions" in missing or "unassisted_medium_missions" in missing:
            desired = 1 if rank >= 3 else 0
        else:
            desired = 1
        novel_category = mission["category"] not in covered
        return (-desired, -int(novel_category and "skill_categories" in missing), rank,
                mission["title"].casefold(), mission["slug"])

    selected = min(candidates, key=priority)
    return {key: selected[key] for key in ("slug", "version", "title", "category", "difficulty_rank")}


def _progress(published: dict[str, dict], evidence: list[dict]) -> dict:
    by_category: dict[str, int] = defaultdict(int)
    available_by_category: dict[str, int] = defaultdict(int)
    for mission in published.values():
        available_by_category[mission["category"]] += 1
    for item in evidence:
        by_category[item["skill_category"]] += 1
    counts = {
        "easy_missions": sum(item["difficulty_rank"] == 1 for item in evidence),
        "medium_missions": sum(item["difficulty_rank"] >= 3 for item in evidence),
        "unassisted_missions": sum(not item["assisted"] for item in evidence),
        "unassisted_medium_missions": sum(
            item["difficulty_rank"] >= 3 and not item["assisted"] for item in evidence
        ),
        "skill_categories": len(by_category),
    }
    pathways = []
    for key, title, role_focus, requirements in _PATHWAYS:
        checks = [{"id": criterion, "required": minimum, "actual": counts[criterion],
                   "remaining": max(0, minimum - counts[criterion]), "met": counts[criterion] >= minimum}
                  for criterion, minimum in requirements.items()]
        pathways.append({"id": key, "title": title, "role_focus": role_focus,
                         "supporting_mission_count": counts["easy_missions" if key == "foundation" else "medium_missions"],
                         "ready_for_practice": all(item["met"] for item in checks),
                         "requirements": checks})
    first_unmet = next((path for path in pathways if not path["ready_for_practice"]), None)
    return {
        "basis": "Passing, 100-point versioned Arena submissions for currently published missions; one result per mission.",
        "scope": "Internal practice pathways only; no employment, certification, or hiring claim.",
        "verified_mission_count": len(evidence),
        "available_mission_count": len(published),
        "counts": counts,
        "skill_coverage": [
            {"category": category, "verified_missions": by_category[category],
             "available_missions": available_by_category[category]}
            for category in sorted(available_by_category)
        ],
        "pathways": pathways,
        "next_mission": _next_mission(published, evidence, first_unmet),
        "evidence": evidence,
    }


@router.get("/career")
def career_progress(response: Response, db: DB, user: Learner):
    response.headers["Cache-Control"] = "private, no-store"
    published = {mission["slug"]: mission for mission in _available_missions(db)}
    return _progress(published, _evidence(db, user.id, published))
