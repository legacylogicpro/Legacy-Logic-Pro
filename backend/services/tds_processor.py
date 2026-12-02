"""TDS Return Working Paper Computation Service."""

import re
from datetime import datetime
from typing import Any, Optional
from models.schemas import (
    TDSEntryRow,
    TDSQuarterSummary,
    TDSSectionSummary,
    TDSSummaryResult,
)
from services.trial_balance import _get

# Standard TDS Section Rates Table (Fallback reference)
SECTION_MASTER: dict[str, dict[str, Any]] = {
    "194C": {"description": "Payments to Contractors & Sub-contractors", "rate": 1.0},
    "194J": {"description": "Fees for Professional or Technical Services", "rate": 10.0},
    "194H": {"description": "Commission or Brokerage", "rate": 5.0},
    "194I": {"description": "Rent for Land, Building, or Furniture", "rate": 10.0},
    "194Q": {"description": "Deduction of Tax on Purchase of Goods", "rate": 0.1},
    "192":  {"description": "Salary Payments to Employees", "rate": 10.0},
    "194A": {"description": "Interest Other than Interest on Securities", "rate": 10.0},
    "195":  {"description": "Payments to Non-Resident / Foreign Company", "rate": 20.0},
}


def _get_quarter(date_str: Optional[str]) -> tuple[str, str]:
    """Return quarter key (Q1-Q4) and label based on Indian Financial Year (Apr-Mar)."""
    if not date_str:
        return "Q1", "Q1 (Apr - Jun)"
    try:
        dt = datetime.strptime(str(date_str)[:10], "%Y-%m-%d")
        month = dt.month
        if 4 <= month <= 6:
            return "Q1", "Q1 (Apr - Jun)"
        elif 7 <= month <= 9:
            return "Q2", "Q2 (Jul - Sep)"
        elif 10 <= month <= 12:
            return "Q3", "Q3 (Oct - Dec)"
        else:
            return "Q4", "Q4 (Jan - Mar)"
    except Exception:
        return "Q1", "Q1 (Apr - Jun)"


def _extract_pan(text: str) -> Optional[str]:
    """Extract Indian PAN pattern (5 letters, 4 digits, 1 letter)."""
    if not text:
        return None
    match = re.search(r"\b[A-Z]{5}[0-9]{4}[A-Z]{1}\b", text.upper())
    return match.group(0) if match else None


def _extract_deductee(ledger: str, desc: str, raw: str) -> str:
    """Extract deductee name from entry fields."""
    combined = f"{ledger} {desc} {raw}".strip()
    if " - " in ledger:
        parts = ledger.split(" - ")
        if len(parts) > 1 and "tds" not in parts[1].lower():
            return parts[1].strip()
    
    # Check for 'Paid to XYZ' or 'To XYZ'
    match = re.search(r"(?:paid to|credited to|party:?|deductee:?)\s+([A-Za-z0-9\s\.\&]+)", combined, re.IGNORECASE)
    if match:
        return match.group(1).strip()[:40]

    # Fallback clean ledger head
    clean = re.sub(r"(?i)\b(tds|payable|receivable|section|194c|194j|194h|194i|194q|192|194a|195)\b", "", ledger).strip(" -_:")
    return clean if clean else (ledger or "General Party")


def _detect_section(combined_text: str) -> str:
    """Detect TDS section code from entry text."""
    text_upper = combined_text.upper()
    for sec_code in ["194C", "194J", "194H", "194I", "194Q", "192", "194A", "195"]:
        if sec_code in text_upper:
            return sec_code

    # Keyword heuristics
    if "contract" in combined_text.lower() or "job work" in combined_text.lower():
        return "194C"
    elif "professional" in combined_text.lower() or "audit" in combined_text.lower() or "consultant" in combined_text.lower() or "legal" in combined_text.lower():
        return "194J"
    elif "commission" in combined_text.lower() or "brokerage" in combined_text.lower():
        return "194H"
    elif "rent" in combined_text.lower():
        return "194I"
    elif "salary" in combined_text.lower() or "wages" in combined_text.lower():
        return "192"
    elif "interest" in combined_text.lower():
        return "194A"

    return "194C"  # Default contractor section


def compute_tds_summary(entries: list) -> TDSSummaryResult:
    """Compute TDS Working Summary from processed voucher entries."""
    q24_rows: list[TDSEntryRow] = []
    q26_rows: list[TDSEntryRow] = []

    sec_summary_map: dict[str, dict] = {}
    q_summary_map: dict[str, dict] = {
        "Q1": {"quarter": "Q1", "label": "Q1 (Apr - Jun)", "deducted": 0.0, "computed": 0.0, "count": 0},
        "Q2": {"quarter": "Q2", "label": "Q2 (Jul - Sep)", "deducted": 0.0, "computed": 0.0, "count": 0},
        "Q3": {"quarter": "Q3", "label": "Q3 (Oct - Dec)", "deducted": 0.0, "computed": 0.0, "count": 0},
        "Q4": {"quarter": "Q4", "label": "Q4 (Jan - Mar)", "deducted": 0.0, "computed": 0.0, "count": 0},
    }

    tot_deducted = 0.0
    tot_computed = 0.0
    mismatch_count = 0

    for e in entries:
        tags = _get(e, "tags") or []
        if isinstance(tags, str):
            tags = [tags]

        ledger = _get(e, "ledger_head") or ""
        gl = _get(e, "gl_code") or ""
        desc = _get(e, "description") or ""
        raw = _get(e, "raw_text") or ""
        v_type = _get(e, "voucher_type") or ""
        combined = f"{ledger} {gl} {desc} {raw} {v_type} {' '.join(tags)}".lower()

        # Identify TDS entry
        is_tds = (
            "tds" in tags
            or "tds" in v_type.lower()
            or "tds" in combined
            or gl == "6200"
            or gl == "6210"
            or any(s in combined for s in ["194c", "194j", "194h", "194i", "194q", "192", "194a", "195"])
            or "tax deducted" in combined
        )

        if not is_tds:
            continue

        debit = float(_get(e, "debit") or 0)
        credit = float(_get(e, "credit") or 0)
        date_str = _get(e, "date") or ""

        q_key, q_label = _get_quarter(date_str)
        sec_code = _detect_section(combined)
        sec_meta = SECTION_MASTER.get(sec_code, {"description": "TDS Section", "rate": 10.0})

        rate = sec_meta["rate"]
        deductee = _extract_deductee(ledger, desc, raw)
        pan = _extract_pan(f"{desc} {raw}")

        # Amount paid and TDS deducted
        if gl in ("6200", "6210") or "tds" in ledger.lower():
            tds_deducted = credit if credit > 0 else debit
            # Estimate gross amount paid using rate if not specified
            amount_paid = round(tds_deducted / (rate / 100.0), 2) if rate > 0 else tds_deducted * 10
        else:
            amount_paid = debit if debit > 0 else credit
            tds_deducted = round(amount_paid * (rate / 100.0), 2)

        tds_as_per_rate = round(amount_paid * (rate / 100.0), 2)
        diff = round(abs(tds_deducted - tds_as_per_rate), 2)
        is_mismatch = diff > 1.0

        if is_mismatch:
            mismatch_count += 1

        row = TDSEntryRow(
            entry_id=_get(e, "voucher_no") or f"tds_{len(q24_rows) + len(q26_rows) + 1}",
            date=date_str,
            quarter=q_key,
            deductee_name=deductee,
            deductee_pan=pan,
            section_code=sec_code,
            section_description=sec_meta["description"],
            amount_paid=amount_paid,
            tds_rate=rate,
            tds_deducted=tds_deducted,
            tds_as_per_rate=tds_as_per_rate,
            difference=diff,
            is_mismatch=is_mismatch,
            voucher_no=_get(e, "voucher_no"),
            ledger_head=ledger,
        )

        if sec_code == "192":
            q24_rows.append(row)
        else:
            q26_rows.append(row)

        tot_deducted += tds_deducted
        tot_computed += tds_as_per_rate

        # Update section summary
        if sec_code not in sec_summary_map:
            sec_summary_map[sec_code] = {
                "section_code": sec_code,
                "description": sec_meta["description"],
                "deductee_count": 0,
                "total_amount_paid": 0.0,
                "total_tds_deducted": 0.0,
                "total_tds_as_per_rate": 0.0,
                "difference": 0.0,
                "mismatch_count": 0,
            }
        sm = sec_summary_map[sec_code]
        sm["deductee_count"] += 1
        sm["total_amount_paid"] += amount_paid
        sm["total_tds_deducted"] += tds_deducted
        sm["total_tds_as_per_rate"] += tds_as_per_rate
        sm["difference"] += diff
        if is_mismatch:
            sm["mismatch_count"] += 1

        # Update quarter summary
        qm = q_summary_map[q_key]
        qm["deducted"] += tds_deducted
        qm["computed"] += tds_as_per_rate
        qm["count"] += 1

    sec_summary_list = [
        TDSSectionSummary(
            section_code=v["section_code"],
            description=v["description"],
            deductee_count=v["deductee_count"],
            total_amount_paid=round(v["total_amount_paid"], 2),
            total_tds_deducted=round(v["total_tds_deducted"], 2),
            total_tds_as_per_rate=round(v["total_tds_as_per_rate"], 2),
            difference=round(v["difference"], 2),
            mismatch_count=v["mismatch_count"],
        )
        for k, v in sorted(sec_summary_map.items())
    ]

    q_summary_list = [
        TDSQuarterSummary(
            quarter=v["quarter"],
            label=v["label"],
            total_deducted=round(v["deducted"], 2),
            total_as_per_rate=round(v["computed"], 2),
            entry_count=v["count"],
        )
        for k, v in sorted(q_summary_map.items())
    ]

    return TDSSummaryResult(
        total_tds_deducted=round(tot_deducted, 2),
        total_tds_as_per_rate=round(tot_computed, 2),
        mismatch_count=mismatch_count,
        quarterly=q_summary_list,
        sections=sec_summary_list,
        q24_rows=q24_rows,
        q26_rows=q26_rows,
    )
