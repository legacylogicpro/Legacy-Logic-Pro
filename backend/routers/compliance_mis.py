from fastapi import APIRouter, Depends, HTTPException, Query
from models.schemas import (
    ClientMISRequest,
    ClientMISSummaryResult,
    GenerateComplianceTasksRequest,
    GenerateComplianceTasksResponse,
)
from services.client_mis import compute_client_mis_summary
from services.compliance_calendar import generate_compliance_tasks_for_workspace
from utils.auth import get_current_user

router = APIRouter(prefix="/api", tags=["compliance-mis"], dependencies=[Depends(get_current_user)])


@router.post("/compliance/generate-tasks", response_model=GenerateComplianceTasksResponse)
def generate_compliance_tasks(body: GenerateComplianceTasksRequest) -> GenerateComplianceTasksResponse:
    if not body.workspace_id:
        raise HTTPException(status_code=400, detail="workspace_id is required")

    new_tasks, count = generate_compliance_tasks_for_workspace(
        clients=body.clients,
        existing_tasks=body.existing_tasks,
        workspace_id=body.workspace_id,
    )

    return GenerateComplianceTasksResponse(
        created_count=count,
        tasks=new_tasks,
    )


@router.post("/mis/client-summary", response_model=ClientMISSummaryResult)
def get_client_mis_summary(body: ClientMISRequest) -> ClientMISSummaryResult:
    return compute_client_mis_summary(
        entries=body.entries,
        client_id=body.client_id,
        opening_balances=body.opening_balances,
        depreciation_amount=body.depreciation_amount,
    )
