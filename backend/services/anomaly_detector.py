"""Anomaly detection over accounting entries."""

from __future__ import annotations

import re
from collections import Counter, defaultdict
from datetime import date

from models.schemas import Entry, ProcessingOptions


def _is_weekend(d: date) -> bool:
    return d.weekday() >= 5


def _round_thousands(n: float) -> bool:
    return n > 0 and n % 1000 == 0


def detect_anomalies(entries: list[Entry], options: ProcessingOptions) -> tuple[list[Entry], list[str]]:
    warnings: list[str] = []
    out: list[Entry] = [e.model_copy(deep=True) for e in entries]
    threshold = options.large_voucher_threshold

    # 2. Duplicates — refine signature logic
    if options.flag_duplicates:
        sig_count: Counter[tuple] = Counter()
        for e in out:
            vno = (e.voucher_no or "").strip()
            # If voucher_no exists, use date + voucher_no + amounts
            # If voucher_no is empty, require ledger_head + description + amounts to avoid false duplicate flagging
            if vno:
                sig = (e.date, vno, round(e.debit, 2), round(e.credit, 2))
            else:
                sig = (
                    e.date,
                    "NO_VOUCHER",
                    (e.ledger_head or "").strip().lower(),
                    (e.description or "").strip().lower(),
                    round(e.debit, 2),
                    round(e.credit, 2),
                )
            sig_count[sig] += 1

        for i, e in enumerate(out):
            vno = (e.voucher_no or "").strip()
            if vno:
                sig = (e.date, vno, round(e.debit, 2), round(e.credit, 2))
            else:
                sig = (
                    e.date,
                    "NO_VOUCHER",
                    (e.ledger_head or "").strip().lower(),
                    (e.description or "").strip().lower(),
                    round(e.debit, 2),
                    round(e.credit, 2),
                )

            if sig_count[sig] > 1 and (e.debit > 0 or e.credit > 0):
                e.is_duplicate = True
                e.is_anomaly = True
                reason = "Duplicate entry (same date, voucher, amounts)." if vno else "Duplicate entry (same date, ledger, description, amounts)."
                e.anomaly_reason = reason

    # 1, 3, 4, 7, 8
    gstin_re = re.compile(
        r"[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}"
    )
    for e in out:
        amt = max(e.debit, e.credit)
        if options.anomaly_detection and amt >= threshold:
            e.is_anomaly = True
            e.anomaly_reason = "High-value voucher — manual review recommended."

        if not (e.voucher_no and str(e.voucher_no).strip()):
            if e.debit > 0 or e.credit > 0:
                e.is_anomaly = True
                e.anomaly_reason = "Unposted entry."

        lh = (e.ledger_head or "").lower()
        raw = (e.raw_text or "") + " " + (e.description or "")
        if "cgst" in lh and "sgst" in lh and "igst" in lh:
            e.is_anomaly = True
            e.anomaly_reason = (e.anomaly_reason or "") + " GST mismatch (mixed components)."

        if e.date and options.financial_year_start and options.financial_year_end:
            if not (options.financial_year_start <= e.date <= options.financial_year_end):
                e.is_anomaly = True
                e.anomaly_reason = (e.anomaly_reason or "") + " Date outside financial year."

        if e.date and _is_weekend(e.date) and (e.voucher_type or "") in ("bank", "contra"):
            e.is_anomaly = True
            e.anomaly_reason = (e.anomaly_reason or "") + " Bank entry on weekend."

        if amt >= 250_000 and ("sales" in lh or "sale" in lh):
            if not gstin_re.search(raw.upper()):
                e.is_anomaly = True
                e.anomaly_reason = (e.anomaly_reason or "") + " Missing GSTIN on high-value supply."

    # 5. Per source_file batch imbalance
    by_file: dict[str | None, list[Entry]] = defaultdict(list)
    for e in out:
        by_file[e.source_file].append(e)
    for fname, group in by_file.items():
        sdr = sum(x.debit for x in group)
        scr = sum(x.credit for x in group)
        if abs(sdr - scr) > 0.01 and len(group) > 1:
            warnings.append(
                f"Arithmetic imbalance in batch {fname or 'unknown'}: debit {sdr:.2f} vs credit {scr:.2f}."
            )

    # 6. Round number bias
    nonzero = [e for e in out if e.debit > 0 or e.credit > 0]
    if nonzero:
        roundish = sum(1 for e in nonzero if _round_thousands(max(e.debit, e.credit)))
        if roundish / len(nonzero) > 0.4:
            warnings.append(
                "Unusual concentration of round-number entries — data may be estimated."
            )

    return out, warnings
