"""In-memory PDF helpers."""

from io import BytesIO
import logging

import fitz

logger = logging.getLogger(__name__)


def pdf_page_count(file_bytes: bytes, filename: str = "") -> int:
    try:
        doc = fitz.open(stream=file_bytes, filetype="pdf")
        try:
            return doc.page_count
        finally:
            try:
                doc.close()
            except Exception:
                pass
    except OverflowError:
        logger.warning(
            "PDF hex start for %s: %s",
            filename or "file",
            file_bytes[:100].hex(),
        )
        logger.info(
            "Falling back to OCR for %s due to OverflowError",
            filename or "file",
        )
        return 1
    except Exception as exc:
        logger.warning("pdf_page_count: unexpected error (%s) — returning 1", exc)
        return 1


def extract_pdf_text_native(file_bytes: bytes, filename: str = "") -> str:
    """Extract text from PDF using PyMuPDF.

    Returns empty string on OverflowError or any other fitz failure so the
    caller (ocr_service) can fall back to the OCR path automatically.
    """
    try:
        doc = fitz.open(stream=file_bytes, filetype="pdf")
    except OverflowError:
        logger.warning(
            "PDF hex start for %s: %s",
            filename or "file",
            file_bytes[:100].hex(),
        )
        logger.info(
            "Falling back to OCR for %s due to OverflowError",
            filename or "file",
        )
        return ""
    except Exception as exc:
        logger.warning(
            "extract_pdf_text_native: could not open PDF (%s) — will fall back to OCR", exc
        )
        return ""

    parts: list[str] = []
    try:
        count = doc.page_count
        for i in range(count):
            try:
                page = doc.load_page(i)
                parts.append(page.get_text("text") or "")
            except OverflowError:
                logger.warning(
                    "PDF hex start for %s: %s",
                    filename or "file",
                    file_bytes[:100].hex(),
                )
                logger.info(
                    "Falling back to OCR for %s due to OverflowError",
                    filename or "file",
                )
                return ""
            except Exception as exc:
                logger.warning("extract_pdf_text_native: error on page %d (%s) — skipping", i, exc)
    except OverflowError:
        logger.warning(
            "PDF hex start for %s: %s",
            filename or "file",
            file_bytes[:100].hex(),
        )
        logger.info(
            "Falling back to OCR for %s due to OverflowError",
            filename or "file",
        )
        return ""
    finally:
        try:
            doc.close()
        except Exception:
            pass

    return "\n".join(parts)


def pdf_to_images_bytes(file_bytes: bytes, dpi: int = 150) -> list[bytes]:
    from pdf2image import convert_from_bytes

    images = convert_from_bytes(file_bytes, dpi=dpi, fmt="png")
    out: list[bytes] = []
    for im in images:
        buf = BytesIO()
        im.save(buf, format="PNG")
        out.append(buf.getvalue())
    return out
