from typing import Optional
from models.schemas import TrialBalanceRow, TrialBalanceResult


def _get(entry, field, default=None):
    if isinstance(entry, dict):
        return entry.get(field, default)
    return getattr(entry, field, default)


def compute_trial_balance(
    entries: list,
    opening_by_key: Optional[dict] = None,
) -> TrialBalanceResult:
    opening_by_key = opening_by_key or {}
    groups: dict[str, dict] = {}

    for e in entries:
        gl = (_get(e, "gl_code") or "").strip()
        ledger = (_get(e, "ledger_head") or "Unknown")
        key = gl if gl else ledger

        if key not in groups:
            groups[key] = {
                "gl_code": gl or "—",
                "ledger_head": ledger,
                "period_debit": 0.0,
                "period_credit": 0.0,
                "entries": [],
            }
        groups[key]["period_debit"] += float(_get(e, "debit") or 0)
        groups[key]["period_credit"] += float(_get(e, "credit") or 0)
        groups[key]["entries"].append(e if isinstance(e, dict) else e.__dict__)

    rows = []
    total_period_debit = 0.0
    total_period_credit = 0.0
    total_closing_debit = 0.0
    total_closing_credit = 0.0

    for key, g in groups.items():
        ob = opening_by_key.get(key, {})
        op_dr = float(ob.get("opening_debit", 0))
        op_cr = float(ob.get("opening_credit", 0))

        cl_dr = max(0.0, op_dr + g["period_debit"] - g["period_credit"])
        cl_cr = max(0.0, op_cr + g["period_credit"] - g["period_debit"])

        imbalanced = abs(
            (op_dr + g["period_debit"]) - (op_cr + g["period_credit"])
        ) > 0.01 and g["gl_code"] not in ("—",)

        rows.append(
            TrialBalanceRow(
                gl_code=g["gl_code"],
                ledger_head=g["ledger_head"],
                opening_debit=op_dr,
                opening_credit=op_cr,
                period_debit=g["period_debit"],
                period_credit=g["period_credit"],
                closing_debit=cl_dr,
                closing_credit=cl_cr,
                imbalanced=imbalanced,
                entries=g["entries"],
            )
        )
        total_period_debit += g["period_debit"]
        total_period_credit += g["period_credit"]
        total_closing_debit += cl_dr
        total_closing_credit += cl_cr

    rows.sort(key=lambda r: r.gl_code)

    return TrialBalanceResult(
        rows=rows,
        totals={
            "period_debit": round(total_period_debit, 2),
            "period_credit": round(total_period_credit, 2),
            "closing_debit": round(total_closing_debit, 2),
            "closing_credit": round(total_closing_credit, 2),
            "total_debit": round(total_period_debit, 2),
            "total_credit": round(total_period_credit, 2),
        },
        imbalance_difference=round(abs(total_period_debit - total_period_credit), 2),
    )