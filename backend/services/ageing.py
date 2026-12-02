from datetime import date as date_type
from typing import Optional
from models.schemas import AgeingRow, AgeingBucket, AgeingResult


def _get(entry, field, default=None):
    if isinstance(entry, dict):
        return entry.get(field, default)
    return getattr(entry, field, default)


def compute_ageing(
    entries: list,
    as_of_date: Optional[date_type] = None,
    kind: str = "receivables",
) -> AgeingResult:
    if as_of_date is None:
        as_of_date = date_type.today()

    parties: dict[str, dict] = {}

    for e in entries:
        ledger = _get(e, "ledger_head") or "Unknown"
        debit = float(_get(e, "debit") or 0)
        credit = float(_get(e, "credit") or 0)

        if kind == "receivables" and debit <= 0:
            continue
        if kind == "payables" and credit <= 0:
            continue

        amount = debit if kind == "receivables" else credit

        raw_date = _get(e, "date")
        if raw_date:
            try:
                if isinstance(raw_date, str):
                    entry_date = date_type.fromisoformat(raw_date[:10])
                elif isinstance(raw_date, date_type):
                    entry_date = raw_date
                else:
                    entry_date = as_of_date
            except Exception:
                entry_date = as_of_date
        else:
            entry_date = as_of_date

        days = (as_of_date - entry_date).days
        days = max(0, days)

        if ledger not in parties:
            parties[ledger] = {
                "party_name": ledger,
                "ledger_head": ledger,
                "b0": 0.0, "b1": 0.0, "b2": 0.0,
                "b3": 0.0, "b4": 0.0, "b5": 0.0,
            }

        if days <= 30:
            parties[ledger]["b0"] += amount
        elif days <= 60:
            parties[ledger]["b1"] += amount
        elif days <= 90:
            parties[ledger]["b2"] += amount
        elif days <= 180:
            parties[ledger]["b3"] += amount
        elif days <= 365:
            parties[ledger]["b4"] += amount
        else:
            parties[ledger]["b5"] += amount

    rows = []
    for p in parties.values():
        bucket = AgeingBucket(
            days_0_30=p["b0"],
            days_31_60=p["b1"],
            days_61_90=p["b2"],
            days_91_180=p["b3"],
            days_181_365=p["b4"],
            days_over_365=p["b5"],
        )
        total = sum([p["b0"], p["b1"], p["b2"], p["b3"], p["b4"], p["b5"]])
        rows.append(
            AgeingRow(
                party_name=p["party_name"],
                ledger_head=p["ledger_head"],
                buckets=bucket,
                total=round(total, 2),
            )
        )

    rows.sort(key=lambda r: r.total, reverse=True)
    return AgeingResult(kind=kind, as_of=as_of_date, rows=rows)
