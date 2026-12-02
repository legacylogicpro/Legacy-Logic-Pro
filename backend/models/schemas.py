from datetime import date as date_type, datetime
from typing import Any, Optional, Union, List
from pydantic import BaseModel, Field, field_validator


class Entry(BaseModel):
    model_config = {"extra": "allow"}

    date: Union[date_type, None] = None
    voucher_no: Optional[str] = None
    ledger_head: Optional[str] = None
    gl_code: Optional[str] = None
    debit: float = 0.0
    credit: float = 0.0
    voucher_type: Optional[str] = None
    tags: list = Field(default_factory=list)
    is_duplicate: bool = False
    is_anomaly: bool = False
    anomaly_reason: Optional[str] = None
    source_file: Optional[str] = None
    raw_text: Optional[str] = None
    description: Optional[str] = None
    is_reviewed: bool = False
    reviewed_by: Optional[str] = None
    reviewer_notes: Optional[str] = None


class ProcessingSummary(BaseModel):
    total_entries: int = 0
    auto_corrected: int = 0
    duplicates: int = 0
    anomalies: int = 0
    gst_entries: int = 0


class ProcessingOptions(BaseModel):
    auto_correct_columns: bool = False
    flag_duplicates: bool = True
    separate_gst: bool = True
    anomaly_detection: bool = True
    use_ai: bool = False
    large_voucher_threshold: float = 500000.0
    financial_year_start: Union[date_type, None] = None
    financial_year_end: Union[date_type, None] = None


class ProcessingResponse(BaseModel):
    entries: list = Field(default_factory=list)
    summary: ProcessingSummary = Field(default_factory=ProcessingSummary)
    errors: list = Field(default_factory=list)
    warnings: list = Field(default_factory=list)


class TrialBalanceRow(BaseModel):
    gl_code: str
    ledger_head: str
    opening_debit: float = 0.0
    opening_credit: float = 0.0
    period_debit: float = 0.0
    period_credit: float = 0.0
    closing_debit: float = 0.0
    closing_credit: float = 0.0
    imbalanced: bool = False
    opening_warning: bool = False
    entries: list = Field(default_factory=list)


class TrialBalanceTotals(BaseModel):
    period_debit: float = 0.0
    period_credit: float = 0.0
    closing_debit: float = 0.0
    closing_credit: float = 0.0
    total_debit: float = 0.0
    total_credit: float = 0.0


class TrialBalanceResult(BaseModel):
    rows: list = Field(default_factory=list)
    totals: dict = Field(default_factory=dict)
    imbalance_difference: float = 0.0


class GSTMonthly(BaseModel):
    month: str
    output_gst: float = 0.0
    input_gst: float = 0.0


class GSTBreakupRow(BaseModel):
    period: str
    igst_outward: float = 0.0
    cgst_outward: float = 0.0
    sgst_outward: float = 0.0
    igst_inward: float = 0.0
    cgst_inward: float = 0.0
    sgst_inward: float = 0.0
    net_igst: float = 0.0
    net_cgst: float = 0.0
    net_sgst: float = 0.0


class GSTSummary(BaseModel):
    total_output_gst: float = 0.0
    total_input_gst: float = 0.0
    net_liability: float = 0.0
    eligible_itc: float = 0.0
    ineligible_itc: float = 0.0
    donut: dict = Field(default_factory=dict)
    monthly: list = Field(default_factory=list)
    breakup: list = Field(default_factory=list)


class AgeingBucket(BaseModel):
    days_0_30: float = 0.0
    days_31_60: float = 0.0
    days_61_90: float = 0.0
    days_91_180: float = 0.0
    days_181_365: float = 0.0
    days_over_365: float = 0.0


class AgeingRow(BaseModel):
    party_name: str
    ledger_head: str
    buckets: AgeingBucket = Field(default_factory=AgeingBucket)
    total: float = 0.0
    children: list = Field(default_factory=list)


class AgeingResult(BaseModel):
    kind: str = "receivables"
    as_of: Union[date_type, None] = None
    rows: list = Field(default_factory=list)


class ReviewerSignOff(BaseModel):
    reviewer_name: Optional[str] = None
    reviewer_role: Optional[str] = None
    reviewed_at: Optional[str] = None
    notes: Optional[str] = None


class ExportRequest(BaseModel):
    title: str
    client_name: str
    financial_year: Optional[str] = None
    columns: list = Field(default_factory=list)
    rows: list = Field(default_factory=list)
    totals_row: Optional[list] = None
    watermark_draft: bool = False
    sign_off: Optional[ReviewerSignOff] = None


class TrialBalanceRequest(BaseModel):
    entries: list = Field(default_factory=list)
    opening_by_key: Optional[dict] = None


class ComputeGSTRequest(BaseModel):
    entries: list = Field(default_factory=list)


class ComputeAgeingRequest(BaseModel):
    entries: list = Field(default_factory=list)
    as_of_date: Union[date_type, None] = None
    kind: str = "receivables"


class AuditLogEntry(BaseModel):
    user_id: Optional[str] = None
    workspace_id: Optional[str] = None
    client_id: Optional[str] = None
    action: str
    file_name: Optional[str] = None
    file_type: Optional[str] = None
    rules_version: Optional[str] = None
    output_summary: Optional[dict] = None
    notes: Optional[str] = None

    @field_validator("user_id", "client_id", "workspace_id", mode="before")
    @classmethod
    def empty_to_none(cls, v: Any) -> Any:
        if v == "":
            return None
        return v


# Workspace & Role Models (3 Roles)
class WorkspaceSchema(BaseModel):
    id: str
    name: str
    plan: str = "starter"
    seat_limit: int = 3
    created_at: Optional[str] = None
    created_by: Optional[str] = None


class WorkspaceMemberSchema(BaseModel):
    id: str
    workspace_id: str
    user_id: str
    role: str  # "firm_owner_admin" | "senior_associate" | "junior_associate"
    is_active: bool = True
    email: Optional[str] = None
    full_name: Optional[str] = None
    joined_at: Optional[str] = None


class TaskSchema(BaseModel):
    id: Optional[str] = None
    workspace_id: str
    client_id: Optional[str] = None
    title: str
    description: Optional[str] = None
    assignee_user_id: Optional[str] = None
    due_date: Optional[str] = None
    status: str = "pending"  # "pending" | "in_progress" | "done" | "overdue"
    created_by: Optional[str] = None
    created_at: Optional[str] = None


class EntryReviewSchema(BaseModel):
    id: Optional[str] = None
    workspace_id: str
    client_id: str
    entry_signature: str
    is_reviewed: bool = True
    reviewed_by: Optional[str] = None
    reviewed_at: Optional[str] = None
    reviewer_notes: Optional[str] = None


# Financial Statements & Depreciation Schemas
class BalanceSheetRequest(BaseModel):
    entries: list = Field(default_factory=list)
    opening_by_key: Optional[dict] = None


class ProfitLossRequest(BaseModel):
    entries: list = Field(default_factory=list)
    opening_by_key: Optional[dict] = None
    depreciation_amount: Optional[float] = None


class FinancialStatementLine(BaseModel):
    gl_code: str
    ledger_head: str
    amount: float = 0.0
    entries: list = Field(default_factory=list)


class FinancialStatementSubGroup(BaseModel):
    name: str
    subtotal: float = 0.0
    lines: list[FinancialStatementLine] = Field(default_factory=list)


class BalanceSheetResult(BaseModel):
    equity_and_liabilities: list[FinancialStatementSubGroup] = Field(default_factory=list)
    assets: list[FinancialStatementSubGroup] = Field(default_factory=list)
    total_equity_and_liabilities: float = 0.0
    total_assets: float = 0.0
    imbalance_difference: float = 0.0
    is_balanced: bool = True


class ProfitLossResult(BaseModel):
    revenue_from_operations: float = 0.0
    other_income: float = 0.0
    total_revenue: float = 0.0
    cost_of_materials: float = 0.0
    employee_benefits: float = 0.0
    finance_costs: float = 0.0
    depreciation_amortization: float = 0.0
    other_expenses: float = 0.0
    total_expenses: float = 0.0
    profit_before_tax: float = 0.0
    tax_expense: float = 0.0
    net_profit_loss: float = 0.0
    sections: list[FinancialStatementSubGroup] = Field(default_factory=list)


class FixedAssetSchema(BaseModel):
    id: Optional[str] = None
    workspace_id: str
    client_id: str
    asset_name: str
    asset_category: str
    purchase_date: str
    purchase_value: float = 0.0
    block_rate: float = 15.0
    accumulated_depreciation: float = 0.0
    created_at: Optional[str] = None


class DepreciationScheduleRow(BaseModel):
    asset_id: Optional[str] = None
    asset_name: str
    asset_category: str
    purchase_date: str
    purchase_value: float = 0.0
    block_rate: float = 15.0
    days_used: int = 365
    rate_applied: float = 15.0
    opening_wdv: float = 0.0
    additions: float = 0.0
    depreciation_amount: float = 0.0
    closing_wdv: float = 0.0


class DepreciationBlockSummary(BaseModel):
    category: str
    block_rate: float = 15.0
    opening_wdv: float = 0.0
    additions: float = 0.0
    depreciation: float = 0.0
    closing_wdv: float = 0.0
    asset_count: int = 0


class DepreciationResult(BaseModel):
    financial_year: str = ""
    assets: list[DepreciationScheduleRow] = Field(default_factory=list)
    blocks: list[DepreciationBlockSummary] = Field(default_factory=list)
    total_depreciation: float = 0.0


class ComputeDepreciationRequest(BaseModel):
    assets: list[dict] = Field(default_factory=list)
    financial_year: Optional[str] = None


# TDS Return & Form 16A Schemas
class TDSSectionSchema(BaseModel):
    id: Optional[str] = None
    section_code: str
    description: str
    threshold_limit: float = 0.0
    rate_individual: float = 10.0
    rate_others: float = 10.0
    is_active: bool = True


class TDSEntryRow(BaseModel):
    entry_id: Optional[str] = None
    date: str = ""
    quarter: str = "Q1"  # Q1, Q2, Q3, Q4
    deductee_name: str = "Unknown Deductee"
    deductee_pan: Optional[str] = None
    section_code: str = "194C"
    section_description: str = ""
    amount_paid: float = 0.0
    tds_rate: float = 0.0
    tds_deducted: float = 0.0
    tds_as_per_rate: float = 0.0
    difference: float = 0.0
    is_mismatch: bool = False
    voucher_no: Optional[str] = None
    ledger_head: Optional[str] = None


class TDSSectionSummary(BaseModel):
    section_code: str
    description: str
    deductee_count: int = 0
    total_amount_paid: float = 0.0
    total_tds_deducted: float = 0.0
    total_tds_as_per_rate: float = 0.0
    difference: float = 0.0
    mismatch_count: int = 0


class TDSQuarterSummary(BaseModel):
    quarter: str
    label: str
    total_deducted: float = 0.0
    total_as_per_rate: float = 0.0
    entry_count: int = 0


class TDSSummaryResult(BaseModel):
    total_tds_deducted: float = 0.0
    total_tds_as_per_rate: float = 0.0
    mismatch_count: int = 0
    quarterly: list[TDSQuarterSummary] = Field(default_factory=list)
    sections: list[TDSSectionSummary] = Field(default_factory=list)
    q24_rows: list[TDSEntryRow] = Field(default_factory=list)  # Salary (192)
    q26_rows: list[TDSEntryRow] = Field(default_factory=list)  # Non-salary (194C, 194J, etc.)


class ComputeTDSRequest(BaseModel):
    entries: list = Field(default_factory=list)


class Form16ARequest(BaseModel):
    deductor_name: str
    deductor_pan: Optional[str] = None
    deductor_tan: Optional[str] = None
    deductee_name: str
    deductee_pan: Optional[str] = None
    section_code: str
    financial_year: Optional[str] = "2024-25"
    quarter: str = "Q1"
    amount_paid: float = 0.0
    tds_deducted: float = 0.0


# Bank Reconciliation Statement (BRS) Schemas
class BRSItemSchema(BaseModel):
    id: Optional[str] = None
    reconciliation_id: Optional[str] = None
    item_type: str  # cheque_issued_not_presented, cheque_deposited_not_cleared, bank_charges_not_recorded, interest_not_recorded, other
    description: str
    amount: float = 0.0
    entry_reference: Optional[str] = None
    is_resolved: bool = False
    created_at: Optional[str] = None


class BankReconciliationSchema(BaseModel):
    id: Optional[str] = None
    workspace_id: Optional[str] = None
    client_id: Optional[str] = None
    bank_ledger_gl_code: str
    bank_ledger_head: Optional[str] = ""
    as_of_date: str
    balance_as_per_books: float = 0.0
    balance_as_per_bank_statement: float = 0.0
    is_finalized: bool = False
    finalized_by: Optional[str] = None
    finalized_at: Optional[str] = None
    created_by: Optional[str] = None
    created_at: Optional[str] = None
    updated_at: Optional[str] = None
    items: list[BRSItemSchema] = Field(default_factory=list)


class ComputeBRSRequest(BaseModel):
    entries: list = Field(default_factory=list)
    bank_gl_code: str
    as_of_date: Optional[str] = None
    bank_statement_balance: float = 0.0
    manual_items: list[BRSItemSchema] = Field(default_factory=list)


class BRSResult(BaseModel):
    bank_gl_code: str
    bank_ledger_head: str
    as_of_date: str
    balance_as_per_books: float
    balance_as_per_bank_statement: float
    items: list[BRSItemSchema] = Field(default_factory=list)
    total_cheques_issued_not_presented: float = 0.0
    total_cheques_deposited_not_cleared: float = 0.0
    total_bank_charges_not_recorded: float = 0.0
    total_interest_not_recorded: float = 0.0
    total_other_adjustments: float = 0.0
    reconciled_balance: float = 0.0
    difference: float = 0.0
    is_reconciled: bool = False


# Phase 5: Compliance & Client MIS Schemas
class GenerateComplianceTasksRequest(BaseModel):
    workspace_id: str
    clients: list[dict] = Field(default_factory=list)
    existing_tasks: list[dict] = Field(default_factory=list)


class GenerateComplianceTasksResponse(BaseModel):
    created_count: int
    tasks: list[dict] = Field(default_factory=list)


class MISRatios(BaseModel):
    current_ratio: float = 0.0
    debt_equity_ratio: float = 0.0
    net_profit_margin: float = 0.0
    gross_profit_margin: float = 0.0


class ClientMISRequest(BaseModel):
    entries: list = Field(default_factory=list)
    client_id: Optional[str] = None
    opening_balances: Optional[dict] = None
    depreciation_amount: Optional[float] = None


class ClientMISSummaryResult(BaseModel):
    client_id: Optional[str] = None
    ratios: MISRatios
    total_revenue: float = 0.0
    total_expenses: float = 0.0
    net_profit: float = 0.0
    total_assets: float = 0.0
    total_liabilities: float = 0.0
    net_gst_liability: float = 0.0
    total_tds_deducted: float = 0.0
    pending_tasks_count: int = 0


# Phase 6: ITR Computation & Form 16 Schemas
class DeductionItem(BaseModel):
    id: Optional[str] = None
    section: str
    description: Optional[str] = None
    amount: float = 0.0


class ITRComputeRequest(BaseModel):
    client_id: str
    financial_year: str = "2025-26"
    net_profit_as_per_pnl: float = 0.0
    depreciation_as_per_books: float = 0.0
    depreciation_as_per_it_act: float = 0.0
    deductions: list[DeductionItem] = Field(default_factory=list)
    advance_tax_paid: float = 0.0


class ITRComputeResult(BaseModel):
    gross_total_income: float = 0.0
    total_deductions: float = 0.0
    taxable_income: float = 0.0
    tax_payable: float = 0.0
    net_balance_payable: float = 0.0


class Form16Request(BaseModel):
    employee_name: str
    employee_pan: Optional[str] = None
    gross_salary: float = 0.0
    deductions_80c: float = 0.0
    tax_deducted: float = 0.0
    financial_year: str = "2025-26"


# Phase 7: Multi-Year Comparative Statements Schemas
class PeriodEntriesBatch(BaseModel):
    period_label: str
    entries: list = Field(default_factory=list)
    opening_balances: Optional[dict] = None
    depreciation_amount: Optional[float] = None


class ComparativeLineItem(BaseModel):
    gl_code: str
    ledger_head: str
    amounts_by_period: dict[str, float] = Field(default_factory=dict)
    variance_amount: float = 0.0
    variance_percentage: float = 0.0


class ComparativeSubGroup(BaseModel):
    name: str
    subtotals_by_period: dict[str, float] = Field(default_factory=dict)
    lines: list[ComparativeLineItem] = Field(default_factory=list)


class ComparativeStatementsRequest(BaseModel):
    periods: list[PeriodEntriesBatch] = Field(default_factory=list)


class ComparativeStatementsResult(BaseModel):
    period_labels: list[str] = Field(default_factory=list)
    balance_sheet: dict[str, list[ComparativeSubGroup]] = Field(default_factory=dict)
    profit_and_loss: list[ComparativeSubGroup] = Field(default_factory=list)
    trend_kpis: dict[str, dict[str, float]] = Field(default_factory=dict)


# Phase 8: Professional Fee Billing & Invoicing Schemas
class FeeItemSchema(BaseModel):
    id: Optional[str] = None
    workspace_id: Optional[str] = None
    description: str
    default_amount: float = 0.0
    is_taxable: bool = True
    created_at: Optional[str] = None


class InvoiceLineItemSchema(BaseModel):
    id: Optional[str] = None
    invoice_id: Optional[str] = None
    description: str
    quantity: float = 1.0
    rate: float = 0.0
    unit_rate: Optional[float] = None
    amount: float = 0.0
    is_taxable: bool = True


class InvoiceSchema(BaseModel):
    id: Optional[str] = None
    workspace_id: str
    client_id: str
    invoice_number: str
    invoice_date: str
    due_date: Optional[str] = None
    status: str = "draft"  # draft, sent, paid, overdue, cancelled
    subtotal: float = 0.0
    gst_amount: float = 0.0
    total_amount: float = 0.0
    notes: Optional[str] = None
    created_by: Optional[str] = None
    created_at: Optional[str] = None
    updated_at: Optional[str] = None
    items: list[InvoiceLineItemSchema] = Field(default_factory=list)
    client_name: Optional[str] = None


class CreateInvoiceRequest(BaseModel):
    workspace_id: Optional[str] = None
    client_id: str
    invoice_date: Optional[str] = None
    due_date: Optional[str] = None
    notes: Optional[str] = None
    items: list[InvoiceLineItemSchema] = Field(default_factory=list)
    line_items: list[InvoiceLineItemSchema] = Field(default_factory=list)