"""OCR and PDF text extraction — all in-memory with robust fallback."""

import logging
from io import BytesIO

from PIL import Image, ImageFilter, ImageOps

from utils.pdf_utils import extract_pdf_text_native, pdf_page_count, pdf_to_images_bytes

logger = logging.getLogger(__name__)


def _preprocess_image(image_bytes: bytes) -> bytes:
    im = Image.open(BytesIO(image_bytes)).convert("L")
    im = ImageOps.autocontrast(im)
    im = im.filter(ImageFilter.MedianFilter(size=3))
    buf = BytesIO()
    im.save(buf, format="PNG")
    return buf.getvalue()


def _do_ocr(image_obj: Image.Image, lang: str = "eng+hin") -> str:
    import pytesseract

    try:
        return pytesseract.image_to_string(image_obj, lang=lang, config="--oem 3 --psm 6")
    except Exception:
        # Fallback to English only if Hindi language data (hin.traineddata) is missing on host
        return pytesseract.image_to_string(image_obj, lang="eng", config="--oem 3 --psm 6")


def extract_text_from_image(image_bytes: bytes, lang: str = "eng+hin") -> str:
    processed = _preprocess_image(image_bytes)
    return _do_ocr(Image.open(BytesIO(processed)), lang=lang)


def extract_text_from_pdf_with_meta(file_bytes: bytes, filename: str = "") -> tuple[str, bool]:
    """Extract text from a PDF, returning (text, used_ocr).

    Strategy:
    1. Try PyMuPDF native extraction.
       - On OverflowError (malformed bank PDFs) or any fitz crash,
         extract_pdf_text_native() logs INFO and returns "" so we fall straight to OCR.
    2. If average chars-per-page >= 50, the native text is good — return (text, False).
    3. Otherwise fall back to pdf2image → Tesseract OCR path, returning (ocr_text, True).
    """
    text = ""
    had_overflow = False
    try:
        text = extract_pdf_text_native(file_bytes, filename=filename)
    except OverflowError:
        had_overflow = True
        logger.warning(
            "PDF hex start for %s: %s",
            filename or "file",
            file_bytes[:100].hex(),
        )
        logger.info("Falling back to OCR for %s due to OverflowError", filename or "file")
        text = ""
    except Exception as exc:
        logger.warning("extract_text_from_pdf: native extraction failed (%s)", exc)
        text = ""

    pages = 1
    try:
        pages = max(pdf_page_count(file_bytes, filename=filename), 1)
    except OverflowError:
        had_overflow = True
        logger.warning(
            "PDF hex start for %s: %s",
            filename or "file",
            file_bytes[:100].hex(),
        )
        logger.info("Falling back to OCR for %s due to OverflowError", filename or "file")
        pages = 1
    except Exception:
        pages = 1

    avg = len(text.strip()) / pages
    if avg >= 50 and not had_overflow:
        return text, False

    # Second fallback: pdfplumber for digitally generated PDFs that fail PyMuPDF (e.g. HDFC bank statements)
    try:
        import pdfplumber
        with pdfplumber.open(BytesIO(file_bytes)) as pdf:
            plumber_text = "\n".join(page.extract_text() or "" for page in pdf.pages)
        if plumber_text.strip():
            logger.info("Successfully extracted text using pdfplumber fallback for %s", filename or "file")
            return plumber_text, False
    except Exception as e:
        logger.warning("pdfplumber also failed: %s", e)

    # Third fallback: pypdf for PDFs that fail both PyMuPDF and pdfplumber
    try:
        from pypdf import PdfReader
        reader = PdfReader(BytesIO(file_bytes))
        pypdf_text = "\n".join(
            page.extract_text() or "" for page in reader.pages
        )
        if pypdf_text.strip():
            logger.info(
                "pypdf extracted %d chars from %s",
                len(pypdf_text),
                filename or "file",
            )
            return pypdf_text, False
    except Exception as e:
        logger.warning("pypdf failed for %s: %s", filename or "file", e)

    # Fourth fallback: Tesseract OCR (last resort for scanned/image PDFs)
    logger.info("Falling back to OCR for %s (avg_chars_per_page=%.1f)", filename or "file", avg)
    combined: list[str] = []
    try:
        image_pages = pdf_to_images_bytes(file_bytes)
    except Exception as exc:
        logger.warning(
            "extract_text_from_pdf: pdf_to_images_bytes failed (%s) — returning native text", exc
        )
        return text, False

    for png in image_pages:
        try:
            processed = _preprocess_image(png)
            ocr_text = _do_ocr(Image.open(BytesIO(processed)), lang="eng+hin")
            combined.append(ocr_text)
        except Exception as exc:
            logger.warning("extract_text_from_pdf: OCR failed for a page (%s) — skipping", exc)

    return "\n".join(combined), True


def extract_text_from_pdf(file_bytes: bytes, filename: str = "") -> str:
    text, _ = extract_text_from_pdf_with_meta(file_bytes, filename=filename)
    return text
