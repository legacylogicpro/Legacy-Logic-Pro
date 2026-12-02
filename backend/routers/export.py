"""Server-side PDF export via reportlab with audit sign-off support."""

from io import BytesIO

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from models.schemas import ExportRequest, Form16ARequest
from utils.auth import get_current_user
from utils.pdf_fonts import init_pdf_fonts, apply_pdf_styles

router = APIRouter(prefix="/api/export", tags=["export"], dependencies=[Depends(get_current_user)])


@router.post("/pdf")
def export_pdf(req: ExportRequest) -> StreamingResponse:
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

    story.append(Paragraph("<b>Legacy Logic Pro</b>", styles["Title"]))
    story.append(Paragraph("Confidential — For Internal Review", styles["Normal"]))
    story.append(Spacer(1, 0.3 * cm))
    story.append(Paragraph(f"Client: {req.client_name}", styles["Normal"]))
    if req.financial_year:
        story.append(Paragraph(f"Financial Year: {req.financial_year}", styles["Normal"]))
    story.append(Spacer(1, 0.5 * cm))

    if req.watermark_draft:
        story.append(Paragraph('<font color="#DC2626"><b>DRAFT — UNRESOLVED IMBALANCES DETECTED</b></font>', styles["Heading2"]))
        story.append(Spacer(1, 0.3 * cm))

    data = [req.columns] + req.rows
    if req.totals_row:
        data.append(req.totals_row)

    t = Table(data, repeatRows=1)
    t.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F1729")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, -1), font_family),
                ("FONTNAME", (0, 0), (-1, 0), bold_font),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#E2E8F0")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8F9FA")]),
            ]
        )
    )
    story.append(t)

    # Reviewer Sign-off Block
    if req.sign_off:
        story.append(Spacer(1, 1 * cm))
        so = req.sign_off
        sign_off_data = [
            ["REVIEWER SIGN-OFF BLOCK", ""],
            ["Reviewed By:", f"{so.reviewer_name or 'CA Reviewer'} ({so.reviewer_role or 'firm_owner_admin'})"],
            ["Review Timestamp:", so.reviewed_at or "2026-07-21"],
            ["Reviewer Notes:", so.notes or "All flagged items verified."],
        ]
        so_table = Table(sign_off_data, colWidths=[4 * cm, 12 * cm])
        so_table.setStyle(
            TableStyle(
                [
                    ("SPAN", (0, 0), (1, 0)),
                    ("BACKGROUND", (0, 0), (1, 0), colors.HexColor("#EEF2FF")),
                    ("TEXTCOLOR", (0, 0), (1, 0), colors.HexColor("#4338CA")),
                    ("FONTNAME", (0, 0), (-1, -1), font_family),
                    ("FONTNAME", (0, 0), (1, 0), bold_font),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                    ("INNERGRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#E2E8F0")),
                ]
            )
        )
        story.append(so_table)

    def add_page_num(canvas, doc_) -> None:
        canvas.saveState()
        canvas.setFont(font_family, 8)
        canvas.drawCentredString(A4[0] / 2, 1 * cm, f"Page {canvas.getPageNumber()}")
        canvas.restoreState()

    doc.build(story, onFirstPage=add_page_num, onLaterPages=add_page_num)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{req.title}.pdf"'},
    )


@router.post("/form16a")
def export_form16a(req: Form16ARequest) -> StreamingResponse:
    """Generate Form 16A TDS Certificate PDF."""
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

    story.append(Paragraph("<b>FORM NO. 16A</b>", styles["Title"]))
    story.append(Paragraph("<b>Certificate under section 203 of the Income-tax Act, 1961</b>", styles["Normal"]))
    story.append(Paragraph("<font color='#DC2626'><b>DRAFT — VERIFY BEFORE ISSUING (FOR INTERNAL REVIEW ONLY)</b></font>", styles["Heading3"]))
    story.append(Spacer(1, 0.5 * cm))

    # Party details table
    party_cell_style = ParagraphStyle(
        "Form16APartyCell",
        parent=styles["Normal"],
        fontName=font_family,
        fontSize=8,
        leading=11,
    )

    party_info = [
        [
            Paragraph("<b>NAME AND ADDRESS OF DEDUCTOR</b>", party_cell_style),
            Paragraph("<b>NAME AND ADDRESS OF DEDUCTEE</b>", party_cell_style),
        ],
        [
            Paragraph(f"<b>{req.deductor_name}</b><br/>PAN: {req.deductor_pan or 'N/A'}<br/>TAN: {req.deductor_tan or 'N/A'}", party_cell_style),
            Paragraph(f"<b>{req.deductee_name}</b><br/>PAN: {req.deductee_pan or 'N/A'}", party_cell_style),
        ],
        [
            Paragraph(f"<b>Financial Year:</b> {req.financial_year}", party_cell_style),
            Paragraph(f"<b>Period / Quarter:</b> {req.quarter}", party_cell_style),
        ],
        [
            Paragraph(f"<b>TDS Section:</b> {req.section_code}", party_cell_style),
            Paragraph("<b>Certificate Date:</b> 2026-09-22", party_cell_style),
        ],
    ]

    info_table = Table(party_info, colWidths=[8 * cm, 8 * cm])
    info_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F1729")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, -1), font_family),
                ("FONTNAME", (0, 0), (-1, 0), bold_font),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    story.append(info_table)
    story.append(Spacer(1, 0.6 * cm))

    # Payment details table
    story.append(Paragraph("<b>SUMMARY OF PAYMENT AND DEDUCTION OF TAX AT SOURCE</b>", styles["Heading3"]))
    story.append(Spacer(1, 0.2 * cm))

    payment_data = [
        ["Quarter", "Section", "Amount Paid / Credited (₹)", "TDS Deducted (₹)", "Status"],
        [req.quarter, req.section_code, f"{req.amount_paid:,.2f}", f"{req.tds_deducted:,.2f}", "Draft Working Paper"],
        ["Total", "", f"{req.amount_paid:,.2f}", f"{req.tds_deducted:,.2f}", ""],
    ]

    pay_table = Table(payment_data, colWidths=[2.5 * cm, 2.5 * cm, 4.5 * cm, 4 * cm, 3 * cm])
    pay_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E293B")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, -1), font_family),
                ("FONTNAME", (0, 0), (-1, 0), bold_font),
                ("FONTNAME", (0, -1), (-1, -1), bold_font),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#E2E8F0")),
            ]
        )
    )
    story.append(pay_table)
    story.append(Spacer(1, 1 * cm))

    # Declaration block
    declaration = (
        "<b>Verification Declaration:</b><br/>"
        "Certified that a sum of ₹ "
        f"<b>{req.tds_deducted:,.2f}</b> has been deducted and specified in the working paper schedule above.<br/>"
        "<i>Note: This certificate is auto-generated for internal practice audit working papers. "
        "Form 16A for official issue to deductees should be downloaded directly from TRACES portal.</i>"
    )
    story.append(Paragraph(declaration, styles["Normal"]))

    doc.build(story)
    buf.seek(0)
    filename = f"Form16A_{req.deductee_name.replace(' ', '_')}_{req.quarter}.pdf"
    return StreamingResponse(
        buf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


from models.schemas import Form16Request

@router.post("/form16")
def export_form16(req: Form16Request) -> StreamingResponse:
    """Generate Form 16 (Salary) Certificate PDF with Part A & Part B."""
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

    def draw_watermark(canvas, doc):
        canvas.saveState()
        canvas.setFont(bold_font, 16)
        canvas.setFillColor(colors.HexColor("#DC2626"))
        canvas.rotate(45)
        canvas.drawString(150, 100, "DRAFT — VERIFY BEFORE ISSUING (FOR RETURN PREPARATION ONLY)")
        canvas.restoreState()

    styles = getSampleStyleSheet()
    apply_pdf_styles(styles, font_family)
    story: list = []

    # Title & Header
    story.append(Paragraph("<b>FORM NO. 16</b>", styles["Title"]))
    story.append(Paragraph("<b>Certificate under section 203 of the Income-tax Act, 1961 for tax deducted at source on salary</b>", styles["Normal"]))
    story.append(Paragraph("<font color='#DC2626'><b>DRAFT — VERIFY BEFORE ISSUING (FOR RETURN PREPARATION ONLY)</b></font>", styles["Heading3"]))
    story.append(Spacer(1, 0.5 * cm))

    # PART A — Details of Deductor and Deductee
    story.append(Paragraph("<b>PART A — DEDUCTOR & EMPLOYEE DETAILS</b>", styles["Heading3"]))
    part_a_cell_style = ParagraphStyle(
        "Form16PartACell",
        parent=styles["Normal"],
        fontName=font_family,
        fontSize=8,
        leading=11,
    )

    part_a_data = [
        [
            Paragraph("<b>NAME AND ADDRESS OF EMPLOYER / DEDUCTOR</b>", part_a_cell_style),
            Paragraph("<b>NAME AND ADDRESS OF EMPLOYEE</b>", part_a_cell_style),
        ],
        [
            Paragraph("<b>Legacy Logic Pro Practice Client</b><br/>TAN: TANM12345B<br/>PAN: ABCDE1234F", part_a_cell_style),
            Paragraph(f"<b>{req.employee_name}</b><br/>PAN: {req.employee_pan or 'N/A'}", part_a_cell_style),
        ],
        [
            Paragraph(f"<b>Financial Year:</b> {req.financial_year}", part_a_cell_style),
            Paragraph("<b>Assessment Year:</b> 2026-27", part_a_cell_style),
        ],
    ]
    t_part_a = Table(
        part_a_data,
        colWidths=[9 * cm, 9 * cm],
        style=TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F1F5F9")),
                ("FONTNAME", (0, 0), (-1, -1), font_family),
                ("FONTNAME", (0, 0), (-1, 0), bold_font),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        ),
    )
    story.append(t_part_a)
    story.append(Spacer(1, 0.5 * cm))

    # PART B — Salary Breakup & Tax Calculation
    story.append(Paragraph("<b>PART B — DETAILS OF SALARY PAID AND TAX PAYABLE</b>", styles["Heading3"]))
    part_b_data = [
        ["Particulars", "Amount (₹)"],
        ["1. Gross Salary (Sec 17(1))", f"₹ {req.gross_salary:,.2f}"],
        ["2. Standard Deduction (Sec 16(ia))", "₹ 75,000.00"],
        ["3. Gross Total Income", f"₹ {max(0.0, req.gross_salary - 75000.0):,.2f}"],
        ["4. Deductions under Chapter VI-A (Sec 80C)", f"₹ {req.deductions_80c:,.2f}"],
        ["5. Total Taxable Income", f"₹ {max(0.0, max(0.0, req.gross_salary - 75000.0) - req.deductions_80c):,.2f}"],
        ["6. Total Tax Deducted at Source (TDS)", f"₹ {req.tax_deducted:,.2f}"],
    ]
    t_part_b = Table(
        part_b_data,
        colWidths=[12 * cm, 6 * cm],
        style=TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E293B")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, -1), font_family),
                ("FONTNAME", (0, 0), (-1, 0), bold_font),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#E2E8F0")),
                ("ALIGN", (1, 0), (1, -1), "RIGHT"),
            ]
        ),
    )
    story.append(t_part_b)
    story.append(Spacer(1, 0.8 * cm))

    # Verification Declaration
    declaration = (
        "<b>Verification Declaration:</b><br/>"
        "Certified that a sum of ₹ "
        f"<b>{req.tax_deducted:,.2f}</b> has been deducted at source and paid to the credit of the Central Government.<br/>"
        "<i>Note: This document is an internal practice draft generated by Legacy Logic Pro for ITR preparation. "
        "Official Form 16 should be downloaded from the TRACES portal.</i>"
    )
    story.append(Paragraph(declaration, styles["Normal"]))

    doc.build(story, onFirstPage=draw_watermark, onLaterPages=draw_watermark)
    buf.seek(0)
    filename = f"Form16_{req.employee_name.replace(' ', '_')}.pdf"
    return StreamingResponse(
        buf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )



@router.post("/tally-xml")
def export_tally_xml(body: dict) -> StreamingResponse:
    """Export session entries to Tally Prime compatible Vouchers XML format."""
    entries = body.get("entries", [])
    
    # Group entries by voucher_no & date
    grouped_vouchers: dict[str, list] = {}
    for e in entries:
        vno = str(e.get("voucher_no") or "VCH-000").strip()
        vdate = str(e.get("date") or "2026-04-01").strip()
        key = f"{vdate}_{vno}"
        if key not in grouped_vouchers:
            grouped_vouchers[key] = []
        grouped_vouchers[key].append(e)

    xml_lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<ENVELOPE>',
        '  <HEADER>',
        '    <TALLYREQUEST>Import Data</TALLYREQUEST>',
        '  </HEADER>',
        '  <BODY>',
        '    <IMPORTDATA>',
        '      <REQUESTDESC>',
        '        <REPORTNAME>Vouchers</REPORTNAME>',
        '        <STATICVARIABLES>',
        '          <SVCURRENTCOMPANY>Legacy Logic Pro Client</SVCURRENTCOMPANY>',
        '        </STATICVARIABLES>',
        '      </REQUESTDESC>',
        '      <REQUESTDATA>',
    ]

    for key, v_entries in grouped_vouchers.items():
        first = v_entries[0]
        v_no = first.get("voucher_no") or "VCH-000"
        raw_date = str(first.get("date") or "2026-04-01").replace("-", "")[:8]
        v_type_raw = str(first.get("voucher_type") or "journal").lower()

        tally_vtype_map = {
          "payment": "Payment",
          "receipt": "Receipt",
          "journal": "Journal",
          "sales": "Sales",
          "purchase": "Purchase",
          "contra": "Contra",
        }
        tally_vtype = tally_vtype_map.get(v_type_raw, "Journal")
        narration = str(first.get("description") or first.get("narration") or "Voucher Entry via Legacy Logic Pro").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

        xml_lines.append(f'        <TALLYMESSAGE xmlns:UDF="TallyUDF">')
        xml_lines.append(f'          <VOUCHER VCHTYPE="{tally_vtype}" ACTION="Create">')
        xml_lines.append(f'            <DATE>{raw_date}</DATE>')
        xml_lines.append(f'            <VOUCHERTYPENAME>{tally_vtype}</VOUCHERTYPENAME>')
        xml_lines.append(f'            <VOUCHERNUMBER>{v_no}</VOUCHERNUMBER>')
        xml_lines.append(f'            <NARRATION>{narration}</NARRATION>')
        xml_lines.append(f'            <AFFECTSSTOCK>No</AFFECTSSTOCK>')

        for line in v_entries:
            ledger_name = str(line.get("ledger_head") or "General Ledger").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
            dr = float(line.get("debit") or 0.0)
            cr = float(line.get("credit") or 0.0)

            if dr > 0:
                xml_lines.append('            <ALLLEDGERENTRIES.LIST>')
                xml_lines.append(f'              <LEDGERNAME>{ledger_name}</LEDGERNAME>')
                xml_lines.append('              <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>')
                xml_lines.append(f'              <AMOUNT>-{dr:.2f}</AMOUNT>')
                xml_lines.append('            </ALLLEDGERENTRIES.LIST>')
            if cr > 0:
                xml_lines.append('            <ALLLEDGERENTRIES.LIST>')
                xml_lines.append(f'              <LEDGERNAME>{ledger_name}</LEDGERNAME>')
                xml_lines.append('              <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>')
                xml_lines.append(f'              <AMOUNT>{cr:.2f}</AMOUNT>')
                xml_lines.append('            </ALLLEDGERENTRIES.LIST>')

        xml_lines.append('          </VOUCHER>')
        xml_lines.append('        </TALLYMESSAGE>')

    xml_lines.extend([
        '      </REQUESTDATA>',
        '    </IMPORTDATA>',
        '  </BODY>',
        '</ENVELOPE>',
    ])

    xml_content = "\n".join(xml_lines)
    buf = BytesIO(xml_content.encode("utf-8"))

    return StreamingResponse(
        buf,
        media_type="application/xml",
        headers={"Content-Disposition": 'attachment; filename="Tally_Vouchers_Export.xml"'},
    )

