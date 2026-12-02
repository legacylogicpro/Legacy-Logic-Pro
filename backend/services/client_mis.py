"""Client MIS Financial Health Summary Service."""

from typing import Optional
from models.schemas import ClientMISSummaryResult, MISRatios
from services.financial_statements import compute_balance_sheet, compute_profit_loss
from services.gst_processor import compute_gst_summary
from services.tds_processor import compute_tds_summary


def compute_client_mis_summary(
    entries: list,
    client_id: Optional[str] = None,
    opening_balances: Optional[dict] = None,
    depreciation_amount: Optional[float] = None,
) -> ClientMISSummaryResult:
    # 1. Compute Phase 1 Balance Sheet & Profit & Loss
    bs = compute_balance_sheet(entries, opening_balances, depreciation_amount)
    pl = compute_profit_loss(entries, opening_balances, depreciation_amount)

    # 2. Extract Current Assets & Current Liabilities from Balance Sheet subgroups
    current_assets = 0.0
    for sub in bs.assets:
        if "current assets" in sub.name.lower():
            current_assets = sub.subtotal

    current_liabilities = 0.0
    total_liabilities = 0.0
    total_equity = 0.0

    for sub in bs.equity_and_liabilities:
        name_l = sub.name.lower()
        if "current liabilities" in name_l:
            current_liabilities = sub.subtotal
            total_liabilities += sub.subtotal
        elif "non-current liabilities" in name_l:
            total_liabilities += sub.subtotal
        elif "equity" in name_l or "shareholders" in name_l:
            total_equity = sub.subtotal

    # 3. Compute Key Ratios
    # Current Ratio = Current Assets / Current Liabilities
    current_ratio = round(current_assets / current_liabilities, 2) if current_liabilities > 0 else (round(current_assets, 2) if current_assets > 0 else 1.0)

    # Debt-Equity Ratio = Total Liabilities (Debt) / Total Equity
    debt_equity_ratio = round(total_liabilities / total_equity, 2) if total_equity > 0 else (round(total_liabilities, 2) if total_liabilities > 0 else 0.0)

    # Net Profit Margin = (Net Profit / Total Revenue) * 100
    net_profit_margin = round((pl.net_profit_loss / pl.total_revenue) * 100, 2) if pl.total_revenue > 0 else 0.0

    # Gross Profit Margin = ((Revenue - Cost of Materials) / Revenue) * 100
    gross_profit = pl.revenue_from_operations - pl.cost_of_materials
    gross_profit_margin = round((gross_profit / pl.revenue_from_operations) * 100, 2) if pl.revenue_from_operations > 0 else 0.0

    # 4. Compute GST & TDS summaries
    gst_res = compute_gst_summary(entries)
    tds_res = compute_tds_summary(entries)

    net_gst = round(gst_res.total_output_gst - gst_res.total_input_gst, 2)

    return ClientMISSummaryResult(
        client_id=client_id,
        ratios=MISRatios(
            current_ratio=current_ratio,
            debt_equity_ratio=debt_equity_ratio,
            net_profit_margin=net_profit_margin,
            gross_profit_margin=gross_profit_margin,
        ),
        total_revenue=pl.total_revenue,
        total_expenses=pl.total_expenses,
        net_profit=pl.net_profit_loss,
        total_assets=bs.total_assets,
        total_liabilities=bs.total_equity_and_liabilities,
        net_gst_liability=net_gst,
        total_tds_deducted=tds_res.total_tds_deducted,
        pending_tasks_count=0,
    )
