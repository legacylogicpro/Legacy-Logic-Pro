"""Compliance Calendar Task Generation Service."""

from datetime import date as date_type, datetime, timedelta
from typing import Any, Optional


def _get(entry, field, default=None):
    if isinstance(entry, dict):
        return entry.get(field, default)
    return getattr(entry, field, default)


# Static reference rule fallback
STATIC_COMPLIANCE_RULES = [
    {
        "compliance_type": "gstr1",
        "title": "GSTR-1 Outward Supply Return — {client_name}",
        "due_day": 11,
        "frequency": "monthly",
    },
    {
        "compliance_type": "gstr3b",
        "title": "GSTR-3B Monthly Summary Return — {client_name}",
        "due_day": 20,
        "frequency": "monthly",
    },
    {
        "compliance_type": "tds_24q",
        "title": "TDS 24Q Quarterly Return (Salary) — {client_name}",
        "due_day": 31,
        "frequency": "quarterly",
    },
    {
        "compliance_type": "tds_26q",
        "title": "TDS 26Q Quarterly Return (Non-Salary) — {client_name}",
        "due_day": 31,
        "frequency": "quarterly",
    },
    {
        "compliance_type": "advance_tax",
        "title": "Advance Tax Installment — {client_name}",
        "due_day": 15,
        "frequency": "quarterly",
    },
    {
        "compliance_type": "itr",
        "title": "Income Tax Return (ITR) Filing — {client_name}",
        "due_day": 31,
        "frequency": "annual",
    },
    {
        "compliance_type": "roc_annual_return",
        "title": "ROC Annual Return (AOC-4 & MGT-7) — {client_name}",
        "due_day": 30,
        "frequency": "annual",
    },
    {
        "compliance_type": "roc_dir3_kyc",
        "title": "DIR-3 KYC Annual Director Verification — {client_name}",
        "due_day": 30,
        "frequency": "annual",
    },
    {
        "compliance_type": "roc_dpt3",
        "title": "DPT-3 Return of Deposits / Loans — {client_name}",
        "due_day": 30,
        "frequency": "annual",
    },
    {
        "compliance_type": "roc_adt1",
        "title": "ADT-1 Auditor Appointment Notice — {client_name}",
        "due_day": 15,
        "frequency": "annual",
    },
]


def determine_client_applicability(client: dict, entries: list) -> list[str]:
    """
    Determine applicable compliance types for a client based on:
    1. Client profile attributes (gstin, pan, entity_type)
    2. Entries activity (has GST tags -> gstr1/gstr3b, has TDS tags -> tds_24q/tds_26q)
    """
    applicable = set()
    gstin = _get(client, "gstin") or ""
    entity_type = str(_get(client, "entity_type") or "").lower()

    # Rule 1: GSTIN present or GST tags in entries
    has_gst_activity = False
    has_tds_salary_activity = False
    has_tds_non_salary_activity = False

    for e in entries:
        tags = _get(e, "tags") or []
        if isinstance(tags, str):
            tags = [tags]
        vtype = str(_get(e, "voucher_type") or "").lower()
        ledger = str(_get(e, "ledger_head") or "").lower()

        if any("gst" in t.lower() for t in tags) or vtype == "gst" or "gst" in ledger:
            has_gst_activity = True

        if any("tds" in t.lower() for t in tags) or vtype == "tds" or "tds" in ledger:
            if "salary" in ledger or "192" in ledger:
                has_tds_salary_activity = True
            else:
                has_tds_non_salary_activity = True

    if gstin or has_gst_activity:
        applicable.add("gstr1")
        applicable.add("gstr3b")

    if has_tds_salary_activity:
        applicable.add("tds_24q")
    if has_tds_non_salary_activity or not has_tds_salary_activity:
        # Default TDS 26Q for general business clients
        applicable.add("tds_26q")

    # Advance Tax & ITR apply to all business clients
    applicable.add("advance_tax")
    applicable.add("itr")

    # ROC Compliance Rules apply ONLY to Private Limited / Company / LLP entities
    is_corporate = any(k in entity_type for k in ["pvt", "private", "ltd", "limited", "llp", "company"]) or entity_type == ""
    if is_corporate:
        applicable.add("roc_annual_return")
        applicable.add("roc_dir3_kyc")
        applicable.add("roc_dpt3")
        applicable.add("roc_adt1")

    return list(applicable)


def generate_compliance_tasks_for_workspace(
    clients: list[dict],
    existing_tasks: list[dict],
    workspace_id: str,
    target_month_date: Optional[date_type] = None,
) -> tuple[list[dict], int]:
    """
    Generates compliance task payloads for clients in a workspace for current + next month.
    Ensures idempotency (skips tasks that already exist for client + compliance_type + month).
    """
    if target_month_date is None:
        target_month_date = date_type.today()

    current_year = target_month_date.year
    current_month = target_month_date.month

    # Next month calculation
    if current_month == 12:
        next_month_year = current_year + 1
        next_month = 1
    else:
        next_month_year = current_year
        next_month = current_month + 1

    target_periods = [
        (current_year, current_month),
        (next_month_year, next_month),
    ]

    new_tasks = []
    created_count = 0

    # Build lookup of existing tasks by (client_id, normalized_title_prefix, due_date)
    existing_keys = set()
    for t in existing_tasks:
        c_id = _get(t, "client_id")
        title = _get(t, "title") or ""
        due = str(_get(t, "due_date") or "")[:10]
        if c_id and title:
            # Extract key prefix (e.g. GSTR-3B)
            prefix = title.split(" — ")[0] if " — " in title else title
            existing_keys.add((str(c_id), prefix.strip(), due))

    for client in clients:
        client_id = str(_get(client, "id"))
        client_name = _get(client, "name") or "Client"
        client_entries = _get(client, "entries") or []

        applicable_types = determine_client_applicability(client, client_entries)

        for rule in STATIC_COMPLIANCE_RULES:
            c_type = rule["compliance_type"]
            if c_type not in applicable_types:
                continue

            for year, month in target_periods:
                month_str = f"{year}-{month:02d}"
                due_day = rule["due_day"]

                # Adjust due day if month has fewer days (e.g. Feb 31 -> Feb 28)
                if month in [4, 6, 9, 11] and due_day > 30:
                    effective_due_day = 30
                elif month == 2:
                    is_leap = (year % 4 == 0 and year % 100 != 0) or (year % 400 == 0)
                    effective_due_day = 29 if is_leap else 28
                else:
                    effective_due_day = min(due_day, 31)

                due_date_str = f"{year}-{month:02d}-{effective_due_day:02d}"

                # Title template replacement
                task_title = rule["title"].format(client_name=client_name)
                title_prefix = task_title.split(" — ")[0].strip()

                # Idempotency check
                key = (client_id, title_prefix, due_date_str)
                if key in existing_keys:
                    continue

                existing_keys.add(key)
                created_count += 1

                task_payload = {
                    "workspace_id": workspace_id,
                    "client_id": client_id,
                    "title": f"[Compliance] {task_title} ({month_str})",
                    "description": f"Automated statutory compliance task generated for {month_str}. Due by {due_date_str}.",
                    "due_date": due_date_str,
                    "status": "pending",
                }
                new_tasks.append(task_payload)

    return new_tasks, created_count
