import re

PAN_RE = re.compile(r"^[A-Z]{5}[0-9]{4}[A-Z]$")
GSTIN_RE = re.compile(
    r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$"
)


def is_valid_pan(pan: str | None) -> bool:
    if not pan:
        return True
    return bool(PAN_RE.match(pan.strip().upper()))


def is_valid_gstin(gstin: str | None) -> bool:
    if not gstin:
        return True
    return bool(GSTIN_RE.match(gstin.strip().upper()))
