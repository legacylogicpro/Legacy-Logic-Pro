from typing import Optional
from models.schemas import InvoiceLineItemSchema, InvoiceSchema


def compute_invoice_totals(items: list[InvoiceLineItemSchema]) -> tuple[float, float, float]:
    """
    Computes invoice subtotal, 18% GST on taxable line items, and grand total.
    """
    subtotal = 0.0
    taxable_subtotal = 0.0

    for item in items:
        item_dict = item.model_dump() if hasattr(item, "model_dump") else item
        qty = float(item_dict.get("quantity", 1.0) or 1.0)
        rate = float(item_dict.get("unit_rate", 0.0) or item_dict.get("rate", 0.0) or 0.0)
        amt = round(qty * rate, 2)
        item_dict["amount"] = amt

        subtotal += amt
        if item_dict.get("is_taxable", True):
            taxable_subtotal += amt

    subtotal = round(subtotal, 2)
    gst_amount = round(taxable_subtotal * 0.18, 2)
    total_amount = round(subtotal + gst_amount, 2)

    return subtotal, gst_amount, total_amount


def generate_next_invoice_number(existing_invoices: list[dict], prefix: str = "MLP-INV") -> str:
    """
    Generates sequential invoice number for workspace e.g. MLP-INV-2026-001.
    """
    import datetime
    year = datetime.date.today().year
    prefix_pattern = f"{prefix}-{year}-"

    max_seq = 0
    for inv in existing_invoices:
        inv_num = str(inv.get("invoice_number", ""))
        if inv_num.startswith(prefix_pattern):
            seq_part = inv_num.replace(prefix_pattern, "").strip()
            if seq_part.isdigit():
                max_seq = max(max_seq, int(seq_part))

    next_seq = str(max_seq + 1).zfill(3)
    return f"{prefix_pattern}{next_seq}"
