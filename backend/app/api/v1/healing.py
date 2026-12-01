from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.api.v1.workspaces import membership
from app.core.db import get_db
from app.healing.diagnose import diagnose_run
from app.models.entities import Pipeline, PipelineRun, RunStatus, User

router = APIRouter(prefix="/workspaces", tags=["healing"])


@router.get("/{workspace_id}/pipelines/runs/{run_id}/diagnosis")
def get_diagnosis(workspace_id: UUID, run_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    membership(db, workspace_id, user.id)
    run = db.query(PipelineRun).filter(PipelineRun.id == run_id, PipelineRun.workspace_id == workspace_id).first()
    if not run:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pipeline run not found")
    return {"run_id": str(run.id), **diagnose_run(db, run).as_dict()}


@router.get("/{workspace_id}/pipelines/{pipeline_id}/repeated-failures")
def repeated_failures(workspace_id: UUID, pipeline_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    membership(db, workspace_id, user.id)
    pipeline = db.query(Pipeline).filter(Pipeline.id == pipeline_id, Pipeline.workspace_id == workspace_id).first()
    if not pipeline:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pipeline not found")
    runs = db.query(PipelineRun).filter(PipelineRun.pipeline_id == pipeline.id).order_by(PipelineRun.created_at.desc()).limit(50).all()
    streak, classification = [], None
    for run in runs:
        if run.status != RunStatus.FAILED:
            break
        diagnosis = diagnose_run(db, run)
        if classification is None:
            classification = diagnosis.classification
        if diagnosis.classification != classification:
            break
        streak.append({"run_id": str(run.id), "classification": diagnosis.classification, "evidence": diagnosis.evidence})
    return {"pipeline_id": str(pipeline.id), "threshold": 3, "consecutive_failures": len(streak),
        "repeated": len(streak) >= 3, "classification": classification if streak else None, "failures": streak}
