"""Parse Excel/CSV from bytes — in-memory only."""

from __future__ import annotations

import re
from io import BytesIO
from typing import Any

import pandas as pd
from openpyxl import load_workbook

HEADER_ALIASES: dict[str, str] = {
    "dr": "debit",
    "cr": "credit",
    "vch no": "voucher_no",
    "vch. no": "voucher_no",
    "voucher no": "voucher_no",
    "voucher number": "voucher_no",
    "particulars": "description",
    "narration": "description",
    "ledger": "ledger_head",
    "ledger head": "ledger_head",
    "account": "ledger_head",
    "gl": "gl_code",
    "gl code": "gl_code",
    "amount": "amount",
}


def _normalize_header(h: str) -> str:
    key = re.sub(r"\s+", " ", str(h).strip().lower())
    return HEADER_ALIASES.get(key, key.replace(" ", "_"))


def _parse_amount(val: Any) -> float | None:
    if val is None or (isinstance(val, float) and pd.isna(val)):
        return None
    if isinstance(val, (int, float)):
        return float(val)
    s = str(val).strip()
    if not s:
        return None
    s = s.replace("₹", "").replace(",", "").strip()
    dr = s.lower().endswith(" dr")
    cr = s.lower().endswith(" cr")
    if dr or cr:
        s = s[:-3].strip()
    try:
        n = float(s)
        if cr:
            return abs(n)
        if dr:
            return abs(n)
        return n
    except ValueError:
        return None


def _detect_header_row(matrix: list[list[Any]], min_nonempty: int = 4) -> int:
    for i, row in enumerate(matrix[:50]):
        nonempty = sum(1 for c in row if c is not None and str(c).strip() != "")
        if nonempty >= min_nonempty:
            return i
    return 0


def parse_excel(file_bytes: bytes, filename: str = "book.xlsx") -> list[dict[str, Any]]:
    name_lower = filename.lower()
    if name_lower.endswith(".xls") and not name_lower.endswith(".xlsx"):
        df = pd.read_excel(BytesIO(file_bytes), engine="xlrd")
        df.columns = [_normalize_header(str(c)) for c in df.columns]
        rows = df.to_dict(orient="records")
        return _coerce_row_amounts(rows)

    wb = load_workbook(filename=BytesIO(file_bytes), read_only=True, data_only=True)
    try:
        ws = wb.active
        matrix: list[list[Any]] = []
        for row in ws.iter_rows(values_only=True):
            matrix.append(list(row))
    finally:
        wb.close()

    if not matrix:
        return []

    hr = _detect_header_row(matrix)
    raw_headers = [str(c or "").strip() for c in matrix[hr]]
    headers = [_normalize_header(h) if h else f"col_{i}" for i, h in enumerate(raw_headers)]

    rows: list[dict[str, Any]] = []
    for data_row in matrix[hr + 1 :]:
        if not any(c is not None and str(c).strip() != "" for c in data_row):
            continue
        d: dict[str, Any] = {}
        for i, h in enumerate(headers):
            val = data_row[i] if i < len(data_row) else None
            d[h] = val
        rows.append(d)

    return _coerce_row_amounts(rows)


def parse_csv(file_bytes: bytes) -> list[dict[str, Any]]:
    df = pd.read_csv(BytesIO(file_bytes))
    df.columns = [_normalize_header(str(c)) for c in df.columns]
    rows = df.to_dict(orient="records")
    return _coerce_row_amounts(rows)


def _coerce_row_amounts(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for r in rows:
        nr = dict(r)
        if "debit" in nr or "credit" in nr:
            nr["debit"] = _parse_amount(nr.get("debit")) or 0.0
            nr["credit"] = _parse_amount(nr.get("credit")) or 0.0
        elif "amount" in nr:
            amt = _parse_amount(nr.get("amount")) or 0.0
            t = str(nr.get("type", "")).lower()
            if t in ("cr", "credit"):
                nr["debit"], nr["credit"] = 0.0, abs(amt)
            elif t in ("dr", "debit"):
                nr["debit"], nr["credit"] = abs(amt), 0.0
            else:
                if amt < 0:
                    nr["debit"], nr["credit"] = abs(amt), 0.0
                else:
                    nr["debit"], nr["credit"] = 0.0, abs(amt)
            nr.pop("amount", None)
        else:
            nr.setdefault("debit", 0.0)
            nr.setdefault("credit", 0.0)
        out.append(nr)
    return out
