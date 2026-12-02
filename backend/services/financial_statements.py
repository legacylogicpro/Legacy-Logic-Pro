"""Schedule III Financial Statements Service (Balance Sheet & Profit and Loss)."""

from typing import Optional
from models.schemas import (
    BalanceSheetResult,
    FinancialStatementLine,
    FinancialStatementSubGroup,
    ProfitLossResult,
)
from services.trial_balance import compute_trial_balance, _get


def compute_profit_loss(
    entries: list,
    opening_by_key: Optional[dict] = None,
    depreciation_amount: Optional[float] = None,
) -> ProfitLossResult:
    """Compute Schedule III Profit & Loss Statement."""
    tb = compute_trial_balance(entries, opening_by_key)

    revenue_lines: list[FinancialStatementLine] = []
    other_income_lines: list[FinancialStatementLine] = []
    cost_material_lines: list[FinancialStatementLine] = []
    employee_lines: list[FinancialStatementLine] = []
    finance_lines: list[FinancialStatementLine] = []
    other_exp_lines: list[FinancialStatementLine] = []

    for row in tb.rows:
        gl = row.gl_code.strip()
        head = row.ledger_head.strip().lower()

        # Net balance for P&L items: Credits - Debits for Income, Debits - Credits for Expenses
        net_cr = row.period_credit - row.period_debit
        net_dr = row.period_debit - row.period_credit

        line = FinancialStatementLine(
            gl_code=row.gl_code,
            ledger_head=row.ledger_head,
            amount=abs(net_dr) if net_dr != 0 else abs(net_cr),
            entries=row.entries,
        )

        # Categorize by GL range or Ledger Head name
        if gl.startswith("4") or "sales" in head or "revenue" in head:
            if gl.startswith("40") or "sales" in head or "revenue" in head:
                line.amount = net_cr
                revenue_lines.append(line)
            else:
                line.amount = net_cr
                other_income_lines.append(line)
        elif gl.startswith("5") or gl.startswith("6") or "expense" in head or "purchase" in head or "salary" in head:
            line.amount = net_dr
            if "salary" in head or "wage" in head or "employee" in head or gl == "5210":
                employee_lines.append(line)
            elif "interest" in head or "bank charge" in head or "finance" in head:
                finance_lines.append(line)
            elif gl.startswith("50") or gl.startswith("51") or "purchase" in head or "direct" in head:
                cost_material_lines.append(line)
            elif "depreciation" in head:
                # If depreciation is in TB entries, handle unless override passed
                pass
            else:
                other_exp_lines.append(line)

    tot_revenue_ops = sum(l.amount for l in revenue_lines)
    tot_other_inc = sum(l.amount for l in other_income_lines)
    total_rev = tot_revenue_ops + tot_other_inc

    tot_cost_mat = sum(l.amount for l in cost_material_lines)
    tot_employee = sum(l.amount for l in employee_lines)
    tot_finance = sum(l.amount for l in finance_lines)
    tot_other_exp = sum(l.amount for l in other_exp_lines)

    dep_amount = float(depreciation_amount) if depreciation_amount is not None else 0.0

    total_exp = (
        tot_cost_mat
        + tot_employee
        + tot_finance
        + dep_amount
        + tot_other_exp
    )

    profit_before_tax = total_rev - total_exp
    tax_exp = 0.0  # Placeholder for tax expense
    net_profit = profit_before_tax - tax_exp

    sections = [
        FinancialStatementSubGroup(
            name="Revenue from Operations",
            subtotal=round(tot_revenue_ops, 2),
            lines=revenue_lines,
        ),
        FinancialStatementSubGroup(
            name="Other Income",
            subtotal=round(tot_other_inc, 2),
            lines=other_income_lines,
        ),
        FinancialStatementSubGroup(
            name="Cost of Materials / Direct Expenses",
            subtotal=round(tot_cost_mat, 2),
            lines=cost_material_lines,
        ),
        FinancialStatementSubGroup(
            name="Employee Benefit Expenses",
            subtotal=round(tot_employee, 2),
            lines=employee_lines,
        ),
        FinancialStatementSubGroup(
            name="Finance Costs",
            subtotal=round(tot_finance, 2),
            lines=finance_lines,
        ),
        FinancialStatementSubGroup(
            name="Depreciation and Amortization Expense",
            subtotal=round(dep_amount, 2),
            lines=[
                FinancialStatementLine(
                    gl_code="DEP",
                    ledger_head="Depreciation per IT Act Schedule",
                    amount=dep_amount,
                )
            ] if dep_amount > 0 else [],
        ),
        FinancialStatementSubGroup(
            name="Other Expenses",
            subtotal=round(tot_other_exp, 2),
            lines=other_exp_lines,
        ),
    ]

    return ProfitLossResult(
        revenue_from_operations=round(tot_revenue_ops, 2),
        other_income=round(tot_other_inc, 2),
        total_revenue=round(total_rev, 2),
        cost_of_materials=round(tot_cost_mat, 2),
        employee_benefits=round(tot_employee, 2),
        finance_costs=round(tot_finance, 2),
        depreciation_amortization=round(dep_amount, 2),
        other_expenses=round(tot_other_exp, 2),
        total_expenses=round(total_exp, 2),
        profit_before_tax=round(profit_before_tax, 2),
        tax_expense=round(tax_exp, 2),
        net_profit_loss=round(net_profit, 2),
        sections=sections,
    )


def compute_balance_sheet(
    entries: list,
    opening_by_key: Optional[dict] = None,
    depreciation_amount: Optional[float] = None,
) -> BalanceSheetResult:
    """Compute Schedule III Balance Sheet."""
    # First compute P&L to obtain net profit/loss for Equity & Reserves
    pl = compute_profit_loss(entries, opening_by_key, depreciation_amount)
    net_profit = pl.net_profit_loss

    tb = compute_trial_balance(entries, opening_by_key)

    equity_lines: list[FinancialStatementLine] = []
    non_current_liab_lines: list[FinancialStatementLine] = []
    current_liab_lines: list[FinancialStatementLine] = []
    non_current_asset_lines: list[FinancialStatementLine] = []
    current_asset_lines: list[FinancialStatementLine] = []

    for row in tb.rows:
        gl = row.gl_code.strip()
        head = row.ledger_head.strip().lower()

        closing_net_dr = row.closing_debit - row.closing_credit
        closing_net_cr = row.closing_credit - row.closing_debit

        # Skip P&L items (Revenue 4000s, Costs 5000s, Expenses 6000s) unless explicitly GST/TDS payable/receivable
        is_pnl_range = gl.startswith("4") or gl.startswith("5") or gl.startswith("6")
        is_gst_tds = "gst" in head or "tds" in head or "tax" in head
        if is_pnl_range and not is_gst_tds:
            continue

        line = FinancialStatementLine(
            gl_code=row.gl_code,
            ledger_head=row.ledger_head,
            amount=abs(closing_net_dr) if closing_net_dr != 0 else abs(closing_net_cr),
            entries=row.entries,
        )

        # Asset classification (1000s)
        if gl.startswith("1") or "asset" in head or "debtor" in head or "bank" in head or "cash" in head or "receivable" in head:
            line.amount = closing_net_dr
            if gl.startswith("10") or gl.startswith("11") or "fixed" in head or "plant" in head or "machinery" in head or "building" in head:
                non_current_asset_lines.append(line)
            else:
                current_asset_lines.append(line)

        # Equity classification (3000s or 2000/2100 Capital/Reserves)
        elif gl.startswith("3") or gl == "2000" or gl == "2100" or "capital" in head or "reserve" in head:
            line.amount = closing_net_cr
            equity_lines.append(line)

        # Liabilities classification (2000s, 2200s, 2300s, or GST/TDS payable)
        elif gl.startswith("2") or "creditor" in head or "loan" in head or "payable" in head or is_gst_tds:
            line.amount = closing_net_cr
            if gl == "2200" or "long-term" in head or "long term" in head:
                non_current_liab_lines.append(line)
            else:
                current_liab_lines.append(line)

    # Deduct Depreciation from Non-Current Assets if provided
    dep_amount = float(depreciation_amount) if depreciation_amount is not None else 0.0
    if dep_amount > 0:
        non_current_asset_lines.append(
            FinancialStatementLine(
                gl_code="DEP_ACC",
                ledger_head="Less: Accumulated Depreciation (per IT Act Schedule)",
                amount=-dep_amount,
            )
        )

    # Add Net Profit / (Loss) from P&L to Equity (Reserves & Surplus)
    equity_lines.append(
        FinancialStatementLine(
            gl_code="PL_NET",
            ledger_head="Profit & Loss Account (Current Year Net Profit)",
            amount=net_profit,
        )
    )

    tot_equity = sum(l.amount for l in equity_lines)
    tot_nc_liab = sum(l.amount for l in non_current_liab_lines)
    tot_curr_liab = sum(l.amount for l in current_liab_lines)
    tot_eq_liab = tot_equity + tot_nc_liab + tot_curr_liab

    tot_nc_assets = sum(l.amount for l in non_current_asset_lines)
    tot_curr_assets = sum(l.amount for l in current_asset_lines)
    tot_assets = tot_nc_assets + tot_curr_assets

    diff = abs(tot_eq_liab - tot_assets)
    is_balanced = diff <= 0.01

    equity_and_liabilities = [
        FinancialStatementSubGroup(
            name="Shareholders' Funds & Equity",
            subtotal=round(tot_equity, 2),
            lines=equity_lines,
        ),
        FinancialStatementSubGroup(
            name="Non-Current Liabilities",
            subtotal=round(tot_nc_liab, 2),
            lines=non_current_liab_lines,
        ),
        FinancialStatementSubGroup(
            name="Current Liabilities",
            subtotal=round(tot_curr_liab, 2),
            lines=current_liab_lines,
        ),
    ]

    assets = [
        FinancialStatementSubGroup(
            name="Non-Current Assets",
            subtotal=round(tot_nc_assets, 2),
            lines=non_current_asset_lines,
        ),
        FinancialStatementSubGroup(
            name="Current Assets",
            subtotal=round(tot_curr_assets, 2),
            lines=current_asset_lines,
        ),
    ]

    return BalanceSheetResult(
        equity_and_liabilities=equity_and_liabilities,
        assets=assets,
        total_equity_and_liabilities=round(tot_eq_liab, 2),
        total_assets=round(tot_assets, 2),
        imbalance_difference=round(diff, 2),
        is_balanced=is_balanced,
    )


from models.schemas import (
    ComparativeLineItem,
    ComparativeStatementsRequest,
    ComparativeStatementsResult,
    ComparativeSubGroup,
)

def compute_comparative_statements(
    payload: ComparativeStatementsRequest
) -> ComparativeStatementsResult:
    """Computes side-by-side comparative Balance Sheet and P&L across multiple financial periods with variances."""
    if not payload.periods:
        return ComparativeStatementsResult()

    period_labels = [p.period_label for p in payload.periods]

    # Compute P&L and Balance Sheet for each period
    pl_by_period = {}
    bs_by_period = {}

    for p in payload.periods:
        label = p.period_label
        pl_res = compute_profit_loss(p.entries, p.opening_balances, p.depreciation_amount)
        bs_res = compute_balance_sheet(p.entries, p.opening_balances, p.depreciation_amount)
        pl_by_period[label] = pl_res
        bs_by_period[label] = bs_res

    # 1. Build Comparative P&L Subgroups
    comp_pl_subgroups: list[ComparativeSubGroup] = []

    # Get sample subgroup names from first period
    first_pl = pl_by_period[period_labels[0]]
    for sg in first_pl.sections:
        sg_name = sg.name
        subtotals: dict[str, float] = {}

        # Collect subtotals per period
        for label in period_labels:
            sub = next((s for s in pl_by_period[label].sections if s.name == sg_name), None)
            subtotals[label] = sub.subtotal if sub else 0.0

        # Collect unique lines across periods
        lines_map: dict[str, dict] = {}
        for label in period_labels:
            sub = next((s for s in pl_by_period[label].sections if s.name == sg_name), None)
            if sub:
                for line in sub.lines:
                    gl = line.gl_code
                    if gl not in lines_map:
                        lines_map[gl] = {
                            "gl_code": gl,
                            "ledger_head": line.ledger_head,
                            "amounts": {},
                        }
                    lines_map[gl]["amounts"][label] = line.amount

        # Construct ComparativeLineItems
        comp_lines: list[ComparativeLineItem] = []
        for gl, item in lines_map.items():
            amounts = {}
            for label in period_labels:
                amounts[label] = round(item["amounts"].get(label, 0.0), 2)

            # Compute variance between last and first period if multiple periods exist
            if len(period_labels) >= 2:
                p1_val = amounts[period_labels[0]]
                p_last_val = amounts[period_labels[-1]]
                var_amt = round(p_last_val - p1_val, 2)
                var_pct = round((var_amt / p1_val) * 100, 2) if p1_val != 0 else 0.0
            else:
                var_amt = 0.0
                var_pct = 0.0

            comp_lines.append(
                ComparativeLineItem(
                    gl_code=item["gl_code"],
                    ledger_head=item["ledger_head"],
                    amounts_by_period=amounts,
                    variance_amount=var_amt,
                    variance_percentage=var_pct,
                )
            )

        comp_pl_subgroups.append(
            ComparativeSubGroup(
                name=sg_name,
                subtotals_by_period=subtotals,
                lines=comp_lines,
            )
        )

    # 2. Build Comparative Balance Sheet Subgroups (Equity/Liabilities & Assets)
    comp_bs_eq_liab: list[ComparativeSubGroup] = []
    comp_bs_assets: list[ComparativeSubGroup] = []

    first_bs = bs_by_period[period_labels[0]]

    def process_bs_groups(source_attr: str) -> list[ComparativeSubGroup]:
        result_subgroups = []
        first_groups = getattr(first_bs, source_attr)
        for sg in first_groups:
            sg_name = sg.name
            subtotals: dict[str, float] = {}

            for label in period_labels:
                sub = next((s for s in getattr(bs_by_period[label], source_attr) if s.name == sg_name), None)
                subtotals[label] = sub.subtotal if sub else 0.0

            lines_map: dict[str, dict] = {}
            for label in period_labels:
                sub = next((s for s in getattr(bs_by_period[label], source_attr) if s.name == sg_name), None)
                if sub:
                    for line in sub.lines:
                        gl = line.gl_code
                        if gl not in lines_map:
                            lines_map[gl] = {
                                "gl_code": gl,
                                "ledger_head": line.ledger_head,
                                "amounts": {},
                            }
                        lines_map[gl]["amounts"][label] = line.amount

            comp_lines: list[ComparativeLineItem] = []
            for gl, item in lines_map.items():
                amounts = {}
                for label in period_labels:
                    amounts[label] = round(item["amounts"].get(label, 0.0), 2)

                if len(period_labels) >= 2:
                    p1_val = amounts[period_labels[0]]
                    p_last_val = amounts[period_labels[-1]]
                    var_amt = round(p_last_val - p1_val, 2)
                    var_pct = round((var_amt / p1_val) * 100, 2) if p1_val != 0 else 0.0
                else:
                    var_amt = 0.0
                    var_pct = 0.0

                comp_lines.append(
                    ComparativeLineItem(
                        gl_code=item["gl_code"],
                        ledger_head=item["ledger_head"],
                        amounts_by_period=amounts,
                        variance_amount=var_amt,
                        variance_percentage=var_pct,
                    )
                )

            result_subgroups.append(
                ComparativeSubGroup(
                    name=sg_name,
                    subtotals_by_period=subtotals,
                    lines=comp_lines,
                )
            )
        return result_subgroups

    comp_bs_eq_liab = process_bs_groups("equity_and_liabilities")
    comp_bs_assets = process_bs_groups("assets")

    # Trend KPIs across periods (Revenue, Net Profit, Total Assets)
    trend_kpis: dict[str, dict[str, float]] = {
        "revenue": {lbl: pl_by_period[lbl].total_revenue for lbl in period_labels},
        "net_profit": {lbl: pl_by_period[lbl].net_profit_loss for lbl in period_labels},
        "total_assets": {lbl: bs_by_period[lbl].total_assets for lbl in period_labels},
    }

    return ComparativeStatementsResult(
        period_labels=period_labels,
        balance_sheet={
            "equity_and_liabilities": comp_bs_eq_liab,
            "assets": comp_bs_assets,
        },
        profit_and_loss=comp_pl_subgroups,
        trend_kpis=trend_kpis,
    )

