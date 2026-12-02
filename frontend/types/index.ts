export type EntityType =
  | "proprietorship"
  | "partnership"
  | "pvt_ltd"
  | "llp"
  | "trust"
  | "huf"
  | "aop"
  | "others"

export type UserRole = "firm_owner_admin" | "senior_associate" | "junior_associate"

export interface WorkspaceRow {
  id: string
  name: string
  plan: string
  seat_limit: number
  created_at: string
  created_by: string | null
}

export interface WorkspaceMemberRow {
  id: string
  workspace_id: string
  user_id: string
  role: UserRole
  is_active: boolean
  invited_at: string
  joined_at: string
  invited_by: string | null
  email?: string | null
  full_name?: string | null
}

export interface TaskRow {
  id: string
  workspace_id: string
  client_id: string | null
  title: string
  description: string | null
  assignee_user_id: string | null
  due_date: string | null
  status: "pending" | "in_progress" | "done" | "overdue"
  created_by: string | null
  created_at: string
}

export interface EntryReviewRow {
  id: string
  workspace_id: string
  client_id: string
  entry_signature: string
  is_reviewed: boolean
  reviewed_by: string | null
  reviewed_at: string
  reviewer_notes: string | null
  created_at: string
}

export interface ClientRow {
  id: string
  firm_user_id: string
  workspace_id?: string | null
  name: string
  pan: string | null
  gstin: string | null
  entity_type: EntityType | string | null
  contact_email: string | null
  contact_phone: string | null
  financial_year: string | null
  notes: string | null
  created_at: string
  updated_at: string
}

export interface LedgerTemplateRow {
  id: string
  client_id: string
  workspace_id?: string | null
  name: string
  mappings: Record<string, string | Record<string, unknown>>
  voucher_types: Record<string, string> | null
  is_default: boolean
  created_at: string
}

export interface ProcessingRuleRow {
  id: string
  client_id: string
  workspace_id?: string | null
  rule_name: string
  rule_type: "validation" | "auto_correct" | "gst_check" | "voucher_match" | string
  config: Record<string, unknown>
  is_active: boolean
  created_at: string
}

export interface AuditLogRow {
  id: string
  user_id: string | null
  workspace_id?: string | null
  client_id: string | null
  action: string
  file_name: string | null
  file_type: string | null
  rules_version: string | null
  output_summary: {
    entries?: number
    errors?: number
    warnings?: number
    anomalies?: number
  } | null
  notes: string | null
  created_at: string
}

export interface Entry {
  date: string | null
  voucher_no: string | null
  ledger_head: string | null
  gl_code: string | null
  glCode?: string | null
  gl?: string | null
  debit: number
  credit: number
  voucher_type: string | null
  tags: string[]
  is_duplicate: boolean
  is_anomaly: boolean
  anomaly_reason: string | null
  source_file: string | null
  raw_text: string | null
  description?: string | null
  is_reviewed?: boolean
  reviewed_by?: string | null
  reviewer_notes?: string | null
}

export interface ProcessingSummary {
  total_entries: number
  auto_corrected: number
  duplicates: number
  anomalies: number
  gst_entries: number
}

export interface ProcessingResponse {
  entries: Entry[]
  summary: ProcessingSummary
  errors: string[]
  warnings: string[]
}

export interface TrialBalanceRow {
  gl_code: string
  ledger_head: string
  opening_debit: number
  opening_credit: number
  period_debit: number
  period_credit: number
  closing_debit: number
  closing_credit: number
  imbalanced: boolean
  opening_warning: boolean
  entries: Entry[]
}

export interface TrialBalanceResult {
  rows: TrialBalanceRow[]
  totals: Record<string, number>
  imbalance_difference: number
}

export interface GSTSummary {
  total_output_gst: number
  total_input_gst: number
  net_liability: number
  eligible_itc: number
  ineligible_itc: number
  donut: Record<string, number>
  monthly: { month: string; output_gst: number; input_gst: number }[]
  breakup: {
    period: string
    igst_outward: number
    cgst_outward: number
    sgst_outward: number
    igst_inward: number
    cgst_inward: number
    sgst_inward: number
    net_igst: number
    net_cgst: number
    net_sgst: number
  }[]
}

export interface AgeingRow {
  party_name: string
  ledger_head: string
  buckets: {
    days_0_30: number
    days_31_60: number
    days_61_90: number
    days_91_180: number
    days_181_365: number
    days_over_365: number
  }
  total: number
  children: AgeingRow[]
}

export interface FinancialStatementLine {
  gl_code: string
  ledger_head: string
  amount: number
  entries: Entry[]
}

export interface FinancialStatementSubGroup {
  name: string
  subtotal: number
  lines: FinancialStatementLine[]
}

export interface BalanceSheetResult {
  equity_and_liabilities: FinancialStatementSubGroup[]
  assets: FinancialStatementSubGroup[]
  total_equity_and_liabilities: number
  total_assets: number
  imbalance_difference: number
  is_balanced: boolean
}

export interface ProfitLossResult {
  revenue_from_operations: number
  other_income: number
  total_revenue: number
  cost_of_materials: number
  employee_benefits: number
  finance_costs: number
  depreciation_amortization: number
  other_expenses: number
  total_expenses: number
  profit_before_tax: number
  tax_expense: number
  net_profit_loss: number
  sections: FinancialStatementSubGroup[]
}

export interface FixedAssetRow {
  id?: string
  workspace_id?: string
  client_id: string
  asset_name: string
  asset_category: string
  purchase_date: string
  purchase_value: number
  block_rate: number
  accumulated_depreciation?: number
  created_at?: string
}

export interface DepreciationScheduleRow {
  asset_id?: string
  asset_name: string
  asset_category: string
  purchase_date: string
  purchase_value: number
  block_rate: number
  days_used: number
  rate_applied: number
  opening_wdv: number
  additions: number
  depreciation_amount: number
  closing_wdv: number
}

export interface DepreciationBlockSummary {
  category: string
  block_rate: number
  opening_wdv: number
  additions: number
  depreciation: number
  closing_wdv: number
  asset_count: number
}

export interface DepreciationResult {
  financial_year: string
  assets: DepreciationScheduleRow[]
  blocks: DepreciationBlockSummary[]
  total_depreciation: number
}

export interface TDSEntryRow {
  entry_id?: string
  date: string
  quarter: string
  deductee_name: string
  deductee_pan?: string | null
  section_code: string
  section_description: string
  amount_paid: number
  tds_rate: number
  tds_deducted: number
  tds_as_per_rate: number
  difference: number
  is_mismatch: boolean
  voucher_no?: string | null
  ledger_head?: string | null
}

export interface TDSSectionSummary {
  section_code: string
  description: string
  deductee_count: number
  total_amount_paid: number
  total_tds_deducted: number
  total_tds_as_per_rate: number
  difference: number
  mismatch_count: number
}

export interface TDSQuarterSummary {
  quarter: string
  label: string
  total_deducted: number
  total_as_per_rate: number
  entry_count: number
}

export interface TDSSummaryResult {
  total_tds_deducted: number
  total_tds_as_per_rate: number
  mismatch_count: number
  quarterly: TDSQuarterSummary[]
  sections: TDSSectionSummary[]
  q24_rows: TDSEntryRow[]
  q26_rows: TDSEntryRow[]
}

export interface Form16APayload {
  deductor_name: string
  deductor_pan?: string | null
  deductor_tan?: string | null
  deductee_name: string
  deductee_pan?: string | null
  section_code: string
  financial_year?: string | null
  quarter: string
  amount_paid: number
  tds_deducted: number
}

export interface BRSItem {
  id?: string
  reconciliation_id?: string
  item_type: "cheque_issued_not_presented" | "cheque_deposited_not_cleared" | "bank_charges_not_recorded" | "interest_not_recorded" | "other"
  description: string
  amount: number
  entry_reference?: string
  is_resolved: boolean
  created_at?: string
}

export interface BankReconciliation {
  id?: string
  workspace_id?: string
  client_id?: string
  bank_ledger_gl_code: string
  bank_ledger_head?: string
  as_of_date: string
  balance_as_per_books: number
  balance_as_per_bank_statement: number
  is_finalized: boolean
  finalized_by?: string
  finalized_at?: string
  created_by?: string
  created_at?: string
  updated_at?: string
  items: BRSItem[]
}

export interface BRSResult {
  bank_gl_code: string
  bank_ledger_head: string
  as_of_date: string
  balance_as_per_books: number
  balance_as_per_bank_statement: number
  items: BRSItem[]
  total_cheques_issued_not_presented: number
  total_cheques_deposited_not_cleared: number
  total_bank_charges_not_recorded: number
  total_interest_not_recorded: number
  total_other_adjustments: number
  reconciled_balance: number
  difference: number
  is_reconciled: boolean
}

export interface MISRatios {
  current_ratio: number
  debt_equity_ratio: number
  net_profit_margin: number
  gross_profit_margin: number
}

export interface ClientMISSummaryResult {
  client_id?: string | null
  ratios: MISRatios
  total_revenue: number
  total_expenses: number
  net_profit: number
  total_assets: number
  total_liabilities: number
  net_gst_liability: number
  total_tds_deducted: number
  pending_tasks_count: number
}

export interface GenerateComplianceTasksPayload {
  workspace_id: string
  clients: any[]
  existing_tasks: any[]
}

export interface GenerateComplianceTasksResponse {
  created_count: number
  tasks: any[]
}

export interface DeductionItem {
  id?: string
  section: string
  description?: string
  amount: number
}

export interface ITRComputePayload {
  client_id: string
  financial_year: string
  net_profit_as_per_pnl: number
  depreciation_as_per_books: number
  depreciation_as_per_it_act: number
  deductions: DeductionItem[]
  advance_tax_paid: number
}

export interface ITRComputeResult {
  gross_total_income: number
  total_deductions: number
  taxable_income: number
  tax_payable: number
  net_balance_payable: number
}

export interface Form16Payload {
  employee_name: string
  employee_pan?: string | null
  gross_salary: number
  deductions_80c: number
  tax_deducted: number
  financial_year: string
}

export interface PeriodEntriesBatch {
  period_label: string
  entries: Entry[]
  opening_balances?: Record<string, number>
  depreciation_amount?: number
}

export interface ComparativeLineItem {
  gl_code: string
  ledger_head: string
  amounts_by_period: Record<string, number>
  variance_amount: number
  variance_percentage: number
}

export interface ComparativeSubGroup {
  name: string
  subtotals_by_period: Record<string, number>
  lines: ComparativeLineItem[]
}

export interface ComparativeStatementsPayload {
  periods: PeriodEntriesBatch[]
}

export interface ComparativeStatementsResult {
  period_labels: string[]
  balance_sheet: {
    equity_and_liabilities: ComparativeSubGroup[]
    assets: ComparativeSubGroup[]
  }
  profit_and_loss: ComparativeSubGroup[]
  trend_kpis: {
    revenue: Record<string, number>
    net_profit: Record<string, number>
    total_assets: Record<string, number>
  }
}
export interface FeeItem {
  id: string
  workspace_id?: string
  description: string
  default_amount: number
  is_taxable: boolean
  created_at?: string
}

export interface InvoiceLineItem {
  id?: string
  invoice_id?: string
  description: string
  quantity: number
  rate: number
  unit_rate?: number
  amount: number
  is_taxable: boolean
}

export type InvoiceStatus = "draft" | "sent" | "paid" | "overdue" | "cancelled"

export interface Invoice {
  id: string
  workspace_id: string
  client_id: string
  client_name?: string | null
  invoice_number: string
  invoice_date: string
  due_date?: string | null
  status: InvoiceStatus
  subtotal: number
  gst_amount: number
  gst_tax?: number
  total_amount: number
  notes?: string | null
  items: InvoiceLineItem[]
  line_items?: InvoiceLineItem[]
  created_at?: string
  updated_at?: string
}

export interface CreateInvoiceRequest {
  client_id: string
  invoice_date?: string
  due_date?: string
  notes?: string
  line_items: {
    fee_item_id?: string
    description: string
    quantity: number
    unit_rate: number
    is_taxable?: boolean
  }[]
}

