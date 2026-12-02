from models.schemas import ITRComputeRequest, ITRComputeResult


def compute_tax_slab(taxable_income: float) -> float:
    """Individual standard tax slab calculation (New Regime)."""
    income = max(0.0, taxable_income)
    tax = 0.0

    if income <= 300000.0:
        return 0.0

    # Slab 1: 3L to 7L @ 5%
    if income > 300000.0:
        taxable_in_slab = min(income, 700000.0) - 300000.0
        tax += taxable_in_slab * 0.05

    # Slab 2: 7L to 10L @ 10%
    if income > 700000.0:
        taxable_in_slab = min(income, 1000000.0) - 700000.0
        tax += taxable_in_slab * 0.10

    # Slab 3: 10L to 12L @ 15%
    if income > 1000000.0:
        taxable_in_slab = min(income, 1200000.0) - 1000000.0
        tax += taxable_in_slab * 0.15

    # Slab 4: 12L to 15L @ 20%
    if income > 1200000.0:
        taxable_in_slab = min(income, 1500000.0) - 1200000.0
        tax += taxable_in_slab * 0.20

    # Slab 5: Above 15L @ 30%
    if income > 1500000.0:
        taxable_in_slab = income - 1500000.0
        tax += taxable_in_slab * 0.30

    return round(tax, 2)


def compute_itr_working(payload: ITRComputeRequest) -> ITRComputeResult:
    """Pure computational function for ITR working paper."""
    inadmissible_additions = float(payload.depreciation_as_per_books)
    allowable_deductions = float(payload.depreciation_as_per_it_act)

    gross_total_income = max(
        0.0,
        float(payload.net_profit_as_per_pnl) + inadmissible_additions - allowable_deductions
    )

    total_deductions = sum(float(d.amount) for d in payload.deductions)
    taxable_income = max(0.0, gross_total_income - total_deductions)

    tax_payable = compute_tax_slab(taxable_income)
    net_balance_payable = tax_payable - float(payload.advance_tax_paid)

    return ITRComputeResult(
        gross_total_income=round(gross_total_income, 2),
        total_deductions=round(total_deductions, 2),
        taxable_income=round(taxable_income, 2),
        tax_payable=round(tax_payable, 2),
        net_balance_payable=round(net_balance_payable, 2),
    )
