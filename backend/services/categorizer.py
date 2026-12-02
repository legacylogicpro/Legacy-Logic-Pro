"""Apply ledger template mappings and voucher type hints."""

from __future__ import annotations

from typing import Any

from models.schemas import Entry


def apply_template(entries: list[Entry], mappings: dict[str, Any] | None) -> tuple[list[Entry], int]:
    if not mappings:
        return entries, 0
    corrected = 0
    out: list[Entry] = []
    raw_to_gl: dict[str, str] = {}
    raw_to_code: dict[str, str] = {}
    for raw, target in mappings.items():
        if isinstance(target, dict):
            raw_to_gl[str(raw).strip().lower()] = str(
                target.get("gl_head") or target.get("glHead") or target.get("ledger") or raw
            )
            gl_code = target.get("gl_code") or target.get("glCode") or target.get("gl")
            if gl_code:
                raw_to_code[str(raw).strip().lower()] = str(gl_code)
        else:
            raw_to_gl[str(raw).strip().lower()] = str(target)

    for e in entries:
        ne = e.model_copy(deep=True)
        key = (ne.ledger_head or "").strip().lower()
        if key and key in raw_to_gl:
            ne.ledger_head = raw_to_gl[key]
            corrected += 1
        if key and key in raw_to_code:
            ne.gl_code = raw_to_code[key]
        out.append(ne)
    return out, corrected


def tag_gst_entries(entries: list[Entry]) -> list[Entry]:
    gst_kw = ("gst", "igst", "cgst", "sgst", "itc", "output", "input tax")
    out: list[Entry] = []
    for e in entries:
        ne = e.model_copy(deep=True)
        lh = (ne.ledger_head or "").lower()
        if any(k in lh for k in gst_kw):
            tags = list(ne.tags)
            if "gst_outward" in lh or "output" in lh:
                tags.append("gst_outward")
            elif "inward" in lh or "itc" in lh or "input" in lh:
                tags.append("gst_inward")
                tags.append("itc_eligible")
            else:
                tags.append("gst_outward")
            ne.tags = list(dict.fromkeys(tags))
        out.append(ne)
    return out
