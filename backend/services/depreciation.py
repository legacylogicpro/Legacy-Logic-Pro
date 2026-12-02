"""Depreciation Schedule Service under Income Tax Act Written Down Value (WDV) rules."""

from datetime import datetime, date
from typing import Optional
from models.schemas import (
    DepreciationBlockSummary,
    DepreciationResult,
    DepreciationScheduleRow,
)

# Standard IT Act WDV block rates (%)
IT_ACT_BLOCK_RATES: dict[str, float] = {
    "Plant & Machinery": 15.0,
    "Buildings (General)": 10.0,
    "Computers & Software": 40.0,
    "Furniture & Fittings": 10.0,
    "Motor Vehicles": 15.0,
    "Intangible Assets": 25.0,
}


def _parse_date(d_val) -> Optional[date]:
    if isinstance(d_val, date):
        return d_val
    if isinstance(d_val, datetime):
        return d_val.date()
    if isinstance(d_val, str) and d_val.strip():
        try:
            return datetime.strptime(d_val.strip()[:10], "%Y-%m-%d").date()
        except ValueError:
            pass
    return None


def get_fy_bounds(fy_str: Optional[str] = None) -> tuple[date, date, str]:
    """Return start date (April 1), cut-off date for 180 days (October 3), and end date (March 31)."""
    today = date.today()
    current_year = today.year if today.month >= 4 else today.year - 1

    if fy_str:
        try:
            # Handle formats like "2024-25" or "2024-2025" or "2024"
            parts = fy_str.split("-")
            start_yr = int(parts[0])
            current_year = start_yr
        except Exception:
            pass

    fy_label = f"FY {current_year}-{str(current_year + 1)[-2:]}"
    start_date = date(current_year, 4, 1)
    cutoff_180 = date(current_year, 10, 3)  # October 3 cutoff for 180 days
    end_date = date(current_year + 1, 3, 31)

    return start_date, cutoff_180, end_date, fy_label


def compute_depreciation_schedule(
    assets: list[dict],
    financial_year: Optional[str] = None,
) -> DepreciationResult:
    """Compute IT Act WDV Depreciation Schedule for given assets and financial year."""
    start_date, cutoff_180, end_date, fy_label = get_fy_bounds(financial_year)

    rows: list[DepreciationScheduleRow] = []
    block_map: dict[str, DepreciationBlockSummary] = {}

    for asset in assets:
        name = asset.get("asset_name") or asset.get("name") or "Unnamed Asset"
        cat = asset.get("asset_category") or asset.get("category") or "Plant & Machinery"
        raw_rate = asset.get("block_rate")
        block_rate = float(raw_rate) if raw_rate is not None else IT_ACT_BLOCK_RATES.get(cat, 15.0)

        purch_date = _parse_date(asset.get("purchase_date")) or start_date
        purch_val = float(asset.get("purchase_value") or asset.get("cost") or 0.0)
        accum_dep = float(asset.get("accumulated_depreciation") or 0.0)

        # Determine opening WDV and additions in current FY
        if purch_date < start_date:
            opening_wdv = max(0.0, purch_val - accum_dep)
            additions = 0.0
            is_new_addition = False
        elif start_date <= purch_date <= end_date:
            opening_wdv = 0.0
            additions = purch_val
            is_new_addition = True
        else:
            # Purchased after FY end
            continue

        # Check 180 days rule for additions
        if is_new_addition:
            days_used = (end_date - purch_date).days + 1
            if purch_date <= cutoff_180:
                rate_applied = block_rate
            else:
                rate_applied = block_rate / 2.0
        else:
            days_used = 365
            rate_applied = block_rate

        dep_base = opening_wdv + additions
        dep_amount = round(dep_base * (rate_applied / 100.0), 2)
        closing_wdv = round(max(0.0, dep_base - dep_amount), 2)

        row = DepreciationScheduleRow(
            asset_id=asset.get("id"),
            asset_name=name,
            asset_category=cat,
            purchase_date=purch_date.isoformat(),
            purchase_value=purch_val,
            block_rate=block_rate,
            days_used=days_used,
            rate_applied=rate_applied,
            opening_wdv=round(opening_wdv, 2),
            additions=round(additions, 2),
            depreciation_amount=dep_amount,
            closing_wdv=closing_wdv,
        )
        rows.append(row)

        # Aggregate per block
        b_key = f"{cat} ({block_rate}%)"
        if b_key not in block_map:
            block_map[b_key] = DepreciationBlockSummary(
                category=cat,
                block_rate=block_rate,
                opening_wdv=0.0,
                additions=0.0,
                depreciation=0.0,
                closing_wdv=0.0,
                asset_count=0,
            )
        b = block_map[b_key]
        b.opening_wdv += row.opening_wdv
        b.additions += row.additions
        b.depreciation += row.depreciation_amount
        b.closing_wdv += row.closing_wdv
        b.asset_count += 1

    blocks = list(block_map.values())
    for b in blocks:
        b.opening_wdv = round(b.opening_wdv, 2)
        b.additions = round(b.additions, 2)
        b.depreciation = round(b.depreciation, 2)
        b.closing_wdv = round(b.closing_wdv, 2)

    total_dep = sum(r.depreciation_amount for r in rows)

    return DepreciationResult(
        financial_year=fy_label,
        assets=rows,
        blocks=blocks,
        total_depreciation=round(total_dep, 2),
    )
