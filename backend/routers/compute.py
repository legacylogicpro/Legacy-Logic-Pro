"""Compute trial balance, GST, ageing, balance sheet, profit-loss, depreciation."""

from fastapi import APIRouter, Depends

from models.schemas import (
    AgeingResult,
    BalanceSheetRequest,
    BalanceSheetResult,
    ComputeAgeingRequest,
    ComputeDepreciationRequest,
    ComputeGSTRequest,
    ComputeTDSRequest,
    DepreciationResult,
    ProfitLossRequest,
    ProfitLossResult,
    TDSSummaryResult,
    TrialBalanceRequest,
    TrialBalanceResult,
)
from services.ageing import compute_ageing
from services.depreciation import compute_depreciation_schedule
from services.financial_statements import compute_balance_sheet, compute_profit_loss
from services.gst_processor import compute_gst_summary
from services.tds_processor import compute_tds_summary
from services.trial_balance import compute_trial_balance
from utils.auth import AuthenticatedUser, get_current_user

router = APIRouter(prefix="/api/compute", tags=["compute"], dependencies=[Depends(get_current_user)])


@router.post("/trial-balance", response_model=TrialBalanceResult)
def post_trial_balance(body: TrialBalanceRequest) -> TrialBalanceResult:
    opening: dict[str, dict[str, float]] | None = None
    if body.opening_by_key:
        opening = {
            k: {"opening_debit": float(v.get("debit", 0)), "opening_credit": float(v.get("credit", 0))}
            for k, v in body.opening_by_key.items()
        }
    return compute_trial_balance(body.entries, opening)


@router.post("/gst", response_model=dict)
def post_gst(body: ComputeGSTRequest) -> dict:
    return compute_gst_summary(body.entries).model_dump()


@router.post("/ageing", response_model=AgeingResult)
def post_ageing(body: ComputeAgeingRequest) -> AgeingResult:
    return compute_ageing(body.entries, body.as_of_date, body.kind)


@router.post("/balance-sheet", response_model=BalanceSheetResult)
def post_balance_sheet(body: BalanceSheetRequest) -> BalanceSheetResult:
    opening: dict[str, dict[str, float]] | None = None
    if body.opening_by_key:
        opening = {
            k: {"opening_debit": float(v.get("debit", 0)), "opening_credit": float(v.get("credit", 0))}
            for k, v in body.opening_by_key.items()
        }
    return compute_balance_sheet(body.entries, opening)


@router.post("/profit-loss", response_model=ProfitLossResult)
def post_profit_loss(body: ProfitLossRequest) -> ProfitLossResult:
    opening: dict[str, dict[str, float]] | None = None
    if body.opening_by_key:
        opening = {
            k: {"opening_debit": float(v.get("debit", 0)), "opening_credit": float(v.get("credit", 0))}
            for k, v in body.opening_by_key.items()
        }
    return compute_profit_loss(body.entries, opening, body.depreciation_amount)


@router.post("/depreciation", response_model=DepreciationResult)
def post_depreciation(body: ComputeDepreciationRequest) -> DepreciationResult:
    return compute_depreciation_schedule(body.assets, body.financial_year)


@router.post("/tds", response_model=TDSSummaryResult)
def post_tds(body: ComputeTDSRequest) -> TDSSummaryResult:
    return compute_tds_summary(body.entries)


from services.bank_reconciliation import compute_brs_working
from models.schemas import ComputeBRSRequest, BRSResult

@router.post("/brs", response_model=BRSResult)
def post_brs(body: ComputeBRSRequest) -> BRSResult:
    return compute_brs_working(
        entries=body.entries,
        bank_gl_code=body.bank_gl_code,
        as_of_date=body.as_of_date,
        bank_statement_balance=body.bank_statement_balance,
        manual_items=body.manual_items,
    )


from services.itr_computation import compute_itr_working
from models.schemas import ITRComputeRequest, ITRComputeResult

@router.post("/itr-working", response_model=ITRComputeResult)
def post_itr_working(body: ITRComputeRequest) -> ITRComputeResult:
    return compute_itr_working(body)


from services.financial_statements import compute_comparative_statements
from models.schemas import ComparativeStatementsRequest, ComparativeStatementsResult

@router.post("/comparative-statements", response_model=ComparativeStatementsResult)
def post_comparative_statements(body: ComparativeStatementsRequest) -> ComparativeStatementsResult:
    return compute_comparative_statements(body)




