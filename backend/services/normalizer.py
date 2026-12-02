"""Normalize dates, amounts, ledger heads from raw rows or parsed text lines."""

from __future__ import annotations

import logging
import re
from datetime import date, datetime
from typing import Any

from dateutil import parser as date_parser

from models.schemas import Entry

logger = logging.getLogger(__name__)


DATE_PATTERNS = [
    re.compile(r"(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})"),
    re.compile(r"(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{2,4})"),
]


def parse_indian_date(s: str | None) -> date | None:
    if not s or not str(s).strip():
        return None
    raw = str(s).strip()

    # Quick guard: if string is purely numeric and very long,
    # it cannot be a date — skip immediately
    cleaned_digits = raw.replace(" ", "").replace("/", "").replace("-", "")
    if cleaned_digits.isdigit() and len(cleaned_digits) > 8:
        return None

    for pat in DATE_PATTERNS:
        m = pat.search(raw)
        if m:
            try:
                return date_parser.parse(m.group(0), dayfirst=True).date()
            except (ValueError, OverflowError, TypeError):
                continue
    try:
        return date_parser.parse(raw, dayfirst=True).date()
    except (ValueError, OverflowError, TypeError):
        return None


def normalize_amount(val: Any) -> float:
    if val is None:
        return 0.0
    if isinstance(val, (int, float)):
        return float(val)
    s = str(val).replace("₹", "").replace(",", "").strip()
    s = re.sub(r"\s+", "", s)
    if not s:
        return 0.0
    neg = s.startswith("(") and s.endswith(")")
    if neg:
        s = s[1:-1]
    try:
        n = float(s)
        return -abs(n) if neg else n
    except ValueError:
        return 0.0


def title_case_head(s: str | None) -> str | None:
    if not s:
        return None
    t = str(s).strip()
    return t[:1].upper() + t[1:] if t else None


def row_to_entry(row: dict[str, Any], source_file: str) -> Entry:
    d = parse_indian_date(row.get("date"))
    debit = float(row.get("debit") or 0)
    credit = float(row.get("credit") or 0)
    if debit == 0 and credit == 0:
        debit = normalize_amount(row.get("debit_amount"))
        credit = normalize_amount(row.get("credit_amount"))

    vno_raw = row.get("voucher_no")
    vno_str = None
    if vno_raw is not None:
        try:
            import pandas as pd
            if not pd.isna(vno_raw):
                vno_str = str(vno_raw).strip()
        except ImportError:
            vno_str = str(vno_raw).strip()
    if vno_str and vno_str.lower() in ("nan", "none", "null"):
        vno_str = None

    return Entry(
        date=d,
        voucher_no=vno_str or None,
        ledger_head=title_case_head(str(row.get("ledger_head") or row.get("description") or "")),
        gl_code=str(row.get("gl_code") or "").strip() or None,
        debit=abs(debit),
        credit=abs(credit),
        voucher_type=str(row.get("voucher_type") or "").strip().lower() or None,
        description=str(row.get("description") or "").strip() or None,
        source_file=source_file,
        raw_text=str(row),
    )


def text_lines_to_entries(text: str, source_file: str) -> list[Entry]:
    """Heuristic: lines with date-like start and two numbers → voucher row."""
    entries: list[Entry] = []
    for line in text.splitlines():
        try:
            line = line.strip()
            if len(line) < 10:
                continue
            d = parse_indian_date(line[:20])
            nums = re.findall(r"[\d,]+\.?\d*", line)
            if d and len(nums) >= 2:
                try:
                    amounts = [normalize_amount(n) for n in nums[-2:]]
                    debit, credit = abs(amounts[0]), abs(amounts[1])
                    rest = line
                    entries.append(
                        Entry(
                            date=d,
                            voucher_no=None,
                            ledger_head=rest[:120],
                            debit=debit,
                            credit=credit,
                            source_file=source_file,
                            raw_text=line,
                        )
                    )
                except (IndexError, ValueError):
                    continue
        except (OverflowError, Exception) as e:
            logger.warning(
                "Skipping line due to error: %s — %s",
                line[:50] if 'line' in locals() and line else "[empty]",
                e,
            )
            continue
    return entries
