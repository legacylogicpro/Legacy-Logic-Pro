"""PDF font registration utility ensuring Unicode glyphs like ₹ (U+20B9) render properly."""

import os
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.styles import StyleSheet1

_FONT_REGISTERED = False

def init_pdf_fonts() -> str:
    """Register NotoSans TTF fonts with ReportLab if available.
    
    Returns the family name to use ('NotoSans' if loaded, otherwise falls back to 'Helvetica').
    """
    global _FONT_REGISTERED
    if _FONT_REGISTERED:
        return "NotoSans"

    # Search candidates: local backend/fonts directory first, then standard Linux system paths
    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    local_fonts = os.path.join(base_dir, "fonts")
    
    candidates = [
        (
            os.path.join(local_fonts, "NotoSans-Regular.ttf"),
            os.path.join(local_fonts, "NotoSans-Bold.ttf")
        ),
        (
            "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
            "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf"
        ),
        (
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
        ),
        (
            "/usr/share/fonts/truetype/freefont/FreeSans.ttf",
            "/usr/share/fonts/truetype/freefont/FreeSansBold.ttf"
        ),
    ]

    for reg_path, bold_path in candidates:
        if os.path.exists(reg_path):
            try:
                pdfmetrics.registerFont(TTFont("NotoSans", reg_path))
                if os.path.exists(bold_path):
                    pdfmetrics.registerFont(TTFont("NotoSans-Bold", bold_path))
                else:
                    pdfmetrics.registerFont(TTFont("NotoSans-Bold", reg_path))
                pdfmetrics.registerFontFamily("NotoSans", normal="NotoSans", bold="NotoSans-Bold")
                _FONT_REGISTERED = True
                return "NotoSans"
            except Exception as e:
                print(f"[Warning] Failed to register font {reg_path}: {e}")

    return "Helvetica"


def apply_pdf_styles(styles: StyleSheet1, font_name: str = "NotoSans") -> None:
    """Update all standard styles in a stylesheet to use the registered font."""
    bold_name = f"{font_name}-Bold" if font_name == "NotoSans" else "Helvetica-Bold"
    for s in styles.byName.values():
        if getattr(s, "fontName", "") in ("Helvetica", "NotoSans"):
            s.fontName = font_name
        elif getattr(s, "fontName", "") in ("Helvetica-Bold", "NotoSans-Bold"):
            s.fontName = bold_name
