from io import BytesIO
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from models.schemas import CreateInvoiceRequest, FeeItemSchema, InvoiceSchema
from services.invoicing import compute_invoice_totals, generate_next_invoice_number
from utils.auth import WorkspaceMember, get_current_user, get_workspace_member, require_role
from utils.supabase_client import get_supabase

router = APIRouter(prefix="/api", tags=["invoicing"])

# Role gates: only firm_owner_admin and senior_associate can create/write invoices and fee items
_WRITE_ROLES = ["firm_owner_admin", "senior_associate"]


def _get_db():
    try:
        return get_supabase()
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.get("/fee-items", response_model=list[FeeItemSchema])
def get_fee_items(
    member: WorkspaceMember = Depends(get_workspace_member),
) -> list[FeeItemSchema]:
    db = _get_db()
    try:
        res = (
            db.table("fee_items")
            .select("*")
            .eq("workspace_id", member.workspace_id)
            .order("created_at")
            .execute()
        )
        return [FeeItemSchema(**row) for row in (res.data or [])]
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Failed to fetch fee items from database: {str(e)}")


@router.post("/fee-items", response_model=FeeItemSchema)
def create_fee_item(
    fee: FeeItemSchema,
    member: WorkspaceMember = Depends(require_role(_WRITE_ROLES)),
) -> FeeItemSchema:
    db = _get_db()
    try:
        payload = {
            "workspace_id": member.workspace_id,
            "description": fee.description,
            "default_amount": float(fee.default_amount),
            "is_taxable": fee.is_taxable,
        }
        res = db.table("fee_items").insert(payload).execute()
        if not res.data:
            raise HTTPException(status_code=500, detail="Failed to create fee item")
        return FeeItemSchema(**res.data[0])
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Failed to create fee item in database: {str(e)}")


@router.get("/invoices", response_model=list[InvoiceSchema])
def get_invoices(
    client_id: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    member: WorkspaceMember = Depends(get_workspace_member),
) -> list[InvoiceSchema]:
    db = _get_db()
    try:
        query = (
            db.table("invoices")
            .select("*, invoice_line_items(*)")
            .eq("workspace_id", member.workspace_id)
        )
        if client_id:
            query = query.eq("client_id", client_id)
        if status and status != "all":
            query = query.eq("status", status)
        res = query.order("created_at", desc=True).execute()

        results = []
        for row in (res.data or []):
            items = row.pop("invoice_line_items", []) or []
            inv = InvoiceSchema(**row, items=items)
            results.append(inv)
        return results
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Failed to fetch invoices from database: {str(e)}")


@router.post("/invoices", response_model=InvoiceSchema)
def create_invoice(
    req: CreateInvoiceRequest,
    member: WorkspaceMember = Depends(require_role(_WRITE_ROLES)),
) -> InvoiceSchema:
    from datetime import datetime

    db = _get_db()

    items_list = req.items or req.line_items or []
    subtotal, gst_amount, total_amount = compute_invoice_totals(items_list)

    # Generate next invoice number scoped to this workspace
    existing_res = (
        db.table("invoices")
        .select("invoice_number")
        .eq("workspace_id", member.workspace_id)
        .execute()
    )
    existing_inv_list = existing_res.data or []  # already list[dict] with invoice_number key
    inv_num = generate_next_invoice_number(existing_inv_list)

    inv_date = req.invoice_date or datetime.now().strftime("%Y-%m-%d")

    inv_payload = {
        "workspace_id": member.workspace_id,
        "client_id": req.client_id,
        "invoice_number": inv_num,
        "invoice_date": inv_date,
        "due_date": req.due_date,
        "status": "draft",
        "subtotal": float(subtotal),
        "gst_amount": float(gst_amount),
        "total_amount": float(total_amount),
        "notes": req.notes,
        "created_by": member.user_id,
    }

    inv_res = db.table("invoices").insert(inv_payload).execute()
    if not inv_res.data:
        raise HTTPException(status_code=500, detail="Failed to create invoice")

    inv_id = inv_res.data[0]["id"]

    # Insert line items
    line_items = []
    for item in items_list:
        item_d = item.model_dump() if hasattr(item, "model_dump") else dict(item)
        qty = float(item_d.get("quantity", 1.0) or 1.0)
        rate = float(item_d.get("rate", 0.0) or item_d.get("unit_rate", 0.0) or 0.0)
        amount = float(item_d.get("amount", 0.0) or (qty * rate))
        li_payload = {
            "invoice_id": inv_id,
            "description": item_d.get("description", "Service"),
            "quantity": qty,
            "rate": rate,
            "amount": amount,
            "is_taxable": bool(item_d.get("is_taxable", True)),
        }
        line_items.append(li_payload)

    if line_items:
        db.table("invoice_line_items").insert(line_items).execute()

    # Re-fetch the full invoice with items
    full_res = (
        db.table("invoices")
        .select("*, invoice_line_items(*)")
        .eq("id", inv_id)
        .single()
        .execute()
    )
    row = full_res.data
    items_data = row.pop("invoice_line_items", []) or []
    return InvoiceSchema(**row, items=items_data)


@router.patch("/invoices/{invoice_id}", response_model=InvoiceSchema)
def update_invoice_status(
    invoice_id: str,
    payload: dict,
    member: WorkspaceMember = Depends(require_role(_WRITE_ROLES)),
) -> InvoiceSchema:
    db = _get_db()

    # Verify the invoice belongs to this workspace
    check = (
        db.table("invoices")
        .select("id, workspace_id")
        .eq("id", invoice_id)
        .eq("workspace_id", member.workspace_id)
        .maybe_single()
        .execute()
    )
    if not check.data:
        raise HTTPException(status_code=404, detail="Invoice not found")

    update_fields = {}
    if "status" in payload:
        update_fields["status"] = payload["status"]
    if "notes" in payload:
        update_fields["notes"] = payload["notes"]

    if update_fields:
        db.table("invoices").update(update_fields).eq("id", invoice_id).execute()

    full_res = (
        db.table("invoices")
        .select("*, invoice_line_items(*)")
        .eq("id", invoice_id)
        .single()
        .execute()
    )
    row = full_res.data
    items_data = row.pop("invoice_line_items", []) or []
    return InvoiceSchema(**row, items=items_data)


@router.post("/invoices/{invoice_id}/pdf")
def generate_invoice_pdf(
    invoice_id: str,
    member: WorkspaceMember = Depends(get_workspace_member),
) -> StreamingResponse:
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.lib.units import cm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    db = _get_db()
    res = (
        db.table("invoices")
        .select("*, invoice_line_items(*)")
        .eq("id", invoice_id)
        .eq("workspace_id", member.workspace_id)
        .maybe_single()
        .execute()
    )

    client_name = "Practice Client"
    client_pan = "N/A"
    client_gstin = "N/A"

    if res.data:
        target_inv = dict(res.data)
        target_inv["items"] = target_inv.pop("invoice_line_items", []) or []
        # Attempt to lookup client name and tax details if client_id exists
        if target_inv.get("client_id"):
            try:
                c_res = (
                    db.table("clients")
                    .select("name, pan, gstin")
                    .eq("id", target_inv["client_id"])
                    .maybe_single()
                    .execute()
                )
                if c_res and c_res.data:
                    client_name = c_res.data.get("name") or client_name
                    client_pan = c_res.data.get("pan") or client_pan
                    client_gstin = c_res.data.get("gstin") or client_gstin
            except Exception:
                pass
    else:
        # Fallback preview for non-existent invoice
        target_inv = {
            "invoice_number": "MLP-INV-2026-001",
            "invoice_date": "2026-09-22",
            "due_date": "2026-10-07",
            "subtotal": 75000.0,
            "gst_amount": 13500.0,
            "total_amount": 88500.0,
            "notes": "Thank you for your business. Payment due within 15 days.",
            "items": [
                {"description": "Statutory Audit Fee FY24-25", "quantity": 1, "rate": 75000.0, "amount": 75000.0, "is_taxable": True}
            ],
        }

    from utils.pdf_fonts import init_pdf_fonts, apply_pdf_styles

    font_family = init_pdf_fonts()
    bold_font = f"{font_family}-Bold" if font_family == "NotoSans" else "Helvetica-Bold"

    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        rightMargin=1.5 * cm,
        leftMargin=1.5 * cm,
        topMargin=1.5 * cm,
        bottomMargin=1.5 * cm,
    )
    styles = getSampleStyleSheet()
    apply_pdf_styles(styles, font_family)
    story: list = []

    story.append(Paragraph("<b>TAX INVOICE</b>", styles["Title"]))
    story.append(Paragraph("<b>Legacy Logic Pro Chartered Accountants Practice Firm</b>", styles["Heading2"]))
    story.append(Paragraph("101 Practice Chambers, Financial District, Mumbai - 400001<br/>GSTIN: 27AAAAA0000A1Z5 | PAN: AAAAA0000A", styles["Normal"]))
    story.append(Spacer(1, 0.5 * cm))

    from reportlab.lib.styles import ParagraphStyle

    cell_style = ParagraphStyle(
        "InvoiceHeaderCell",
        parent=styles["Normal"],
        fontName=font_family,
        fontSize=9,
        leading=13,
        textColor=colors.HexColor("#1E293B"),
    )
    cell_right_style = ParagraphStyle(
        "InvoiceHeaderCellRight",
        parent=cell_style,
        alignment=2,  # Align right
    )

    client_block = (
        f"<b>INVOICE TO:</b><br/>"
        f"<b>{client_name}</b><br/>"
        f"PAN: {client_pan}<br/>"
        f"GSTIN: {client_gstin}"
    )
    invoice_block = (
        f"<b>INVOICE NO:</b> {target_inv['invoice_number']}<br/>"
        f"<b>DATE:</b> {target_inv['invoice_date']}<br/>"
        f"<b>DUE DATE:</b> {target_inv.get('due_date') or 'N/A'}"
    )

    header_data = [
        [
            Paragraph(client_block, cell_style),
            Paragraph(invoice_block, cell_right_style),
        ]
    ]
    story.append(
        Table(
            header_data,
            colWidths=[9 * cm, 9 * cm],
            style=TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F8FAFC")),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E2E8F0")),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("TOPPADDING", (0, 0), (-1, -1), 8),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                    ("LEFTPADDING", (0, 0), (-1, -1), 10),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                ]
            ),
        )
    )
    story.append(Spacer(1, 0.5 * cm))

    table_data = [["Particulars / Service Description", "Qty", "Rate (₹)", "Amount (₹)"]]
    for item in target_inv.get("items", []):
        table_data.append([
            item.get("description", "Service"),
            str(item.get("quantity", 1)),
            f"₹ {float(item.get('rate', 0)):,.2f}",
            f"₹ {float(item.get('amount', 0)):,.2f}",
        ])

    table_data.append(["Subtotal", "", "", f"₹ {float(target_inv['subtotal']):,.2f}"])
    table_data.append(["GST @ 18% (Professional Services)", "", "", f"₹ {float(target_inv['gst_amount']):,.2f}"])
    table_data.append(["TOTAL AMOUNT PAYABLE", "", "", f"₹ {float(target_inv['total_amount']):,.2f}"])

    story.append(
        Table(
            table_data,
            colWidths=[9 * cm, 2 * cm, 3.5 * cm, 3.5 * cm],
            style=TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, -1), font_family),
                    ("FONTNAME", (0, 0), (-1, 0), bold_font),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                    ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
                    ("FONTNAME", (0, -1), (-1, -1), bold_font),
                    ("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#F1F5F9")),
                ]
            ),
        )
    )
    story.append(Spacer(1, 0.8 * cm))

    pay_notes = (
        "<b>Payment Instructions &amp; Bank Account Details:</b><br/>"
        "Account Name: Legacy Logic Pro CA Firm<br/>"
        "Bank: HDFC Bank | Account No: 50200012345678 | IFSC: HDFC0000123<br/>"
        f"<i>Notes: {target_inv.get('notes') or 'Payment due within credit period.'}</i>"
    )
    story.append(Paragraph(pay_notes, styles["Normal"]))

    doc.build(story)
    buf.seek(0)
    filename = f"Invoice_{target_inv['invoice_number']}.pdf"
    return StreamingResponse(
        buf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
