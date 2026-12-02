from models.schemas import GSTSummary, GSTMonthly, GSTBreakupRow


def _get(entry, field, default=None):
    if isinstance(entry, dict):
        return entry.get(field, default)
    return getattr(entry, field, default)


def compute_gst_summary(entries: list) -> GSTSummary:
    total_output = 0.0
    total_input = 0.0
    eligible_itc = 0.0
    ineligible_itc = 0.0

    monthly: dict[str, dict] = {}
    breakup: dict[str, dict] = {}

    for e in entries:
        tags = _get(e, "tags") or []
        if isinstance(tags, str):
            tags = [tags]

        debit = float(_get(e, "debit") or 0)
        credit = float(_get(e, "credit") or 0)
        amount = credit if credit > 0 else debit

        raw_date = _get(e, "date") or ""
        if raw_date:
            try:
                month = str(raw_date)[:7]
            except Exception:
                month = "Unknown"
        else:
            month = "Unknown"

        ledger = (_get(e, "ledger_head") or "").lower()

        is_output = (
            "gst_outward" in tags
            or "output gst" in ledger
            or "output cgst" in ledger
            or "output sgst" in ledger
            or "output igst" in ledger
        )
        is_input = (
            "gst_inward" in tags
            or "input gst" in ledger
            or "input cgst" in ledger
            or "input sgst" in ledger
            or "input igst" in ledger
            or "itc" in ledger
        )
        is_itc = "itc_eligible" in tags or "itc" in ledger
        is_ineligible = "itc_ineligible" in tags

        if month not in monthly:
            monthly[month] = {"output_gst": 0.0, "input_gst": 0.0}
        if month not in breakup:
            breakup[month] = {
                "igst_outward": 0.0, "cgst_outward": 0.0, "sgst_outward": 0.0,
                "igst_inward": 0.0, "cgst_inward": 0.0, "sgst_inward": 0.0,
            }

        if is_output:
            total_output += amount
            monthly[month]["output_gst"] += amount
            if "igst" in ledger:
                breakup[month]["igst_outward"] += amount
            elif "cgst" in ledger:
                breakup[month]["cgst_outward"] += amount
            elif "sgst" in ledger:
                breakup[month]["sgst_outward"] += amount

        if is_input:
            total_input += amount
            monthly[month]["input_gst"] += amount
            if "igst" in ledger:
                breakup[month]["igst_inward"] += amount
            elif "cgst" in ledger:
                breakup[month]["cgst_inward"] += amount
            elif "sgst" in ledger:
                breakup[month]["sgst_inward"] += amount

        if is_itc:
            eligible_itc += amount
        if is_ineligible:
            ineligible_itc += amount

    monthly_list = [
        GSTMonthly(month=m, output_gst=v["output_gst"], input_gst=v["input_gst"])
        for m, v in sorted(monthly.items())
    ]

    breakup_list = [
        GSTBreakupRow(
            period=m,
            igst_outward=v["igst_outward"],
            cgst_outward=v["cgst_outward"],
            sgst_outward=v["sgst_outward"],
            igst_inward=v["igst_inward"],
            cgst_inward=v["cgst_inward"],
            sgst_inward=v["sgst_inward"],
            net_igst=v["igst_outward"] - v["igst_inward"],
            net_cgst=v["cgst_outward"] - v["cgst_inward"],
            net_sgst=v["sgst_outward"] - v["sgst_inward"],
        )
        for m, v in sorted(breakup.items())
    ]

    return GSTSummary(
        total_output_gst=round(total_output, 2),
        total_input_gst=round(total_input, 2),
        net_liability=round(total_output - eligible_itc, 2),
        eligible_itc=round(eligible_itc, 2),
        ineligible_itc=round(ineligible_itc, 2),
        donut={
            "Outward GST": round(total_output, 2),
            "Inward GST": round(total_input, 2),
            "ITC": round(eligible_itc, 2),
        },
        monthly=monthly_list,
        breakup=breakup_list,
    )