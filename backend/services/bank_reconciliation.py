from datetime import date as date_type
from typing import Optional
from models.schemas import BRSItemSchema, BRSResult


def _get(entry, field, default=None):
    if isinstance(entry, dict):
        return entry.get(field, default)
    return getattr(entry, field, default)


def compute_brs_working(
    entries: list,
    bank_gl_code: str,
    as_of_date: Optional[str] = None,
    bank_statement_balance: float = 0.0,
    manual_items: Optional[list[BRSItemSchema]] = None,
) -> BRSResult:
    if manual_items is None:
        manual_items = []

    # 1. Compute Balance as per Books for specified bank GL code up to as_of_date
    book_balance = 0.0
    bank_head_name = bank_gl_code

    for e in entries:
        gl_code = str(_get(e, "gl_code") or "")
        tags = _get(e, "tags") or []
        voucher_type = str(_get(e, "voucher_type") or "")
        ledger_head = _get(e, "ledger_head") or ""

        # Match bank entry by exact gl_code, tag, or 1200s GL code range
        is_bank_match = (
            gl_code == str(bank_gl_code)
            or "bank" in tags
            or (gl_code.startswith("12") and len(gl_code) == 4)
        )

        if not is_bank_match:
            continue

        if ledger_head and bank_head_name == bank_gl_code:
            bank_head_name = ledger_head

        # Date filtering if as_of_date is provided
        raw_date = _get(e, "date")
        if as_of_date and raw_date:
            try:
                e_date_str = str(raw_date)[:10]
                if e_date_str > str(as_of_date)[:10]:
                    continue
            except Exception:
                pass

        debit = float(_get(e, "debit") or 0.0)
        credit = float(_get(e, "credit") or 0.0)
        book_balance += (debit - credit)

    book_balance = round(book_balance, 2)

    # 2. Categorize and sum reconciling items
    total_cheques_issued_not_presented = 0.0
    total_cheques_deposited_not_cleared = 0.0
    total_bank_charges_not_recorded = 0.0
    total_interest_not_recorded = 0.0
    total_other_adjustments = 0.0

    processed_items: list[BRSItemSchema] = []

    for item in manual_items:
        item_dict = item.model_dump() if hasattr(item, "model_dump") else item
        item_type = _get(item_dict, "item_type", "other")
        amount = float(_get(item_dict, "amount") or 0.0)
        is_resolved = bool(_get(item_dict, "is_resolved", False))

        # Skip resolved items in active reconciliation calculation
        if is_resolved:
            processed_items.append(BRSItemSchema(**item_dict))
            continue

        if item_type == "cheque_issued_not_presented":
            total_cheques_issued_not_presented += amount
        elif item_type == "cheque_deposited_not_cleared":
            total_cheques_deposited_not_cleared += amount
        elif item_type == "bank_charges_not_recorded":
            total_bank_charges_not_recorded += amount
        elif item_type == "interest_not_recorded":
            total_interest_not_recorded += amount
        else:
            total_other_adjustments += amount

        processed_items.append(BRSItemSchema(**item_dict))

    # Reconciled Balance formula:
    # Balance as per Books
    # + Cheques issued but not presented (adds to bank balance)
    # - Cheques deposited but not cleared (deducts from bank balance)
    # - Bank charges not recorded in books
    # + Interest credited by bank not recorded in books
    # +/- Other adjustments
    reconciled_balance = (
        book_balance
        + total_cheques_issued_not_presented
        - total_cheques_deposited_not_cleared
        - total_bank_charges_not_recorded
        + total_interest_not_recorded
        + total_other_adjustments
    )
    reconciled_balance = round(reconciled_balance, 2)

    diff = round(abs(reconciled_balance - bank_statement_balance), 2)
    is_reconciled = diff < 0.01

    if not as_of_date:
        as_of_date = date_type.today().isoformat()

    return BRSResult(
        bank_gl_code=bank_gl_code,
        bank_ledger_head=bank_head_name,
        as_of_date=str(as_of_date)[:10],
        balance_as_per_books=book_balance,
        balance_as_per_bank_statement=round(bank_statement_balance, 2),
        items=processed_items,
        total_cheques_issued_not_presented=round(total_cheques_issued_not_presented, 2),
        total_cheques_deposited_not_cleared=round(total_cheques_deposited_not_cleared, 2),
        total_bank_charges_not_recorded=round(total_bank_charges_not_recorded, 2),
        total_interest_not_recorded=round(total_interest_not_recorded, 2),
        total_other_adjustments=round(total_other_adjustments, 2),
        reconciled_balance=reconciled_balance,
        difference=diff,
        is_reconciled=is_reconciled,
    )
