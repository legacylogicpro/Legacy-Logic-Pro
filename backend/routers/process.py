"""Multipart document processing — strictly in-memory."""

from __future__ import annotations

import json
import logging
import zipfile
from io import BytesIO
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status

from models.schemas import Entry, ProcessingOptions, ProcessingResponse, ProcessingSummary
from services.anomaly_detector import detect_anomalies
from services.categorizer import apply_template, tag_gst_entries
from services.excel_service import parse_csv, parse_excel
from services.normalizer import row_to_entry, text_lines_to_entries
from services.ocr_service import extract_text_from_image, extract_text_from_pdf, extract_text_from_pdf_with_meta
from utils.auth import AuthenticatedUser, get_current_user
from utils.plan_limits import UserPlanContext, increment_upload_counter, require_upload_quota

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["process"])

IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp", ".tif", ".tiff"}
PDF_EXT = {".pdf"}
EXCEL_EXT = {".xlsx", ".xls"}
CSV_EXT = {".csv"}

MAX_FILE_SIZE = 10 * 1024 * 1024  # 10MB per uploaded file
MAX_ZIP_EXTRACTED_SIZE = 50 * 1024 * 1024  # 50MB uncompressed total
MAX_ZIP_FILE_COUNT = 100  # max files inside ZIP archive
CHUNK_SIZE = 64 * 1024  # 64KB chunks for streaming reads


async def _read_upload(u: UploadFile) -> tuple[str, bytes]:
    """Read an uploaded file in chunks with strict size enforcement to prevent memory exhaustion (DoS)."""
    name = u.filename or "file"

    # Fast header check if content-length is provided
    if u.size is not None and u.size > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File '{name}' exceeds the maximum allowed size of 10MB (header reported {u.size} bytes).",
        )

    content = bytearray()
    while True:
        chunk = await u.read(CHUNK_SIZE)
        if not chunk:
            break
        content.extend(chunk)
        if len(content) > MAX_FILE_SIZE:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"File '{name}' exceeds the maximum allowed upload size of 10MB.",
            )

    return name, bytes(content)


def _ext(name: str) -> str:
    n = name.lower().rsplit(".", 1)
    return f".{n[-1]}" if len(n) > 1 else ""


def _process_zip(data: bytes, errors: list[str]) -> list[Entry]:
    """Extract and process ZIP contents with protection against Zip Bombs and nested archive recursion."""
    entries: list[Entry] = []
    try:
        zf = zipfile.ZipFile(BytesIO(data))
    except Exception as ex:
        errors.append(f"Invalid ZIP file: {ex!r}")
        return entries

    try:
        infolist = zf.infolist()
        total_files = 0
        total_uncompressed_size = 0

        # Preliminary pass over zip metadata
        for info in infolist:
            if info.is_dir():
                continue
            total_files += 1
            total_uncompressed_size += info.file_size

            if total_files > MAX_ZIP_FILE_COUNT:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail=f"ZIP archive contains too many files (exceeds limit of {MAX_ZIP_FILE_COUNT} files).",
                )
            if total_uncompressed_size > MAX_ZIP_EXTRACTED_SIZE:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail=f"ZIP uncompressed size exceeds limit of {MAX_ZIP_EXTRACTED_SIZE // (1024 * 1024)}MB.",
                )

        # Extraction and processing pass with running counters
        running_extracted_size = 0
        for info in infolist:
            if info.is_dir():
                continue

            # Prevent recursive ZIP processing (zip inside zip)
            if _ext(info.filename) == ".zip":
                errors.append(f"{info.filename}: nested ZIP archives are not permitted for security.")
                continue

            with zf.open(info) as inner_file:
                file_bytes = bytearray()
                while True:
                    chunk = inner_file.read(CHUNK_SIZE)
                    if not chunk:
                        break
                    file_bytes.extend(chunk)
                    running_extracted_size += len(chunk)
                    if running_extracted_size > MAX_ZIP_EXTRACTED_SIZE:
                        raise HTTPException(
                            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                            detail="ZIP extraction stopped: uncompressed content exceeded 50MB.",
                        )

            entries.extend(_process_single_file(info.filename, bytes(file_bytes), errors))

    finally:
        zf.close()

    return entries


def _process_single_file(name: str, data: bytes, errors: list[str]) -> list[Entry]:
    """Process a single non-zip file buffer."""
    ext = _ext(name)
    entries: list[Entry] = []
    try:
        if ext in PDF_EXT:
            text, used_ocr = extract_text_from_pdf_with_meta(data, filename=name)
            parsed_entries = text_lines_to_entries(text, name)
            if used_ocr and len(parsed_entries) == 0:
                logger.warning(
                    "OCR returned raw text: %s",
                    text[:300] if text else "[empty OCR text]",
                )
            entries.extend(parsed_entries)
        elif ext in IMAGE_EXT:
            text = extract_text_from_image(data)
            entries.extend(text_lines_to_entries(text, name))
        elif ext in EXCEL_EXT:
            rows = parse_excel(data, name)
            entries.extend(row_to_entry(r, name) for r in rows)
        elif ext in CSV_EXT:
            rows = parse_csv(data)
            entries.extend(row_to_entry(r, name) for r in rows)
        else:
            errors.append(f"Unsupported type for {name}")
    except Exception as ex:  # noqa: BLE001
        logger.exception("Error processing file %s", name)
        errors.append(f"{name}: {ex!r}")
    return entries


def _process_one(name: str, data: bytes, errors: list[str]) -> list[Entry]:
    """Process an uploaded file, delegating ZIPs to _process_zip with Zip Bomb protections."""
    ext = _ext(name)
    if ext == ".zip":
        return _process_zip(data, errors)
    return _process_single_file(name, data, errors)


@router.post("/process", response_model=ProcessingResponse)
async def process_files(
    files: list[UploadFile] = File(default_factory=list),
    client_id: str = Form(""),
    template_id: str = Form(""),
    options: str = Form("{}"),
    template_mappings: str = Form("{}"),
    ctx: UserPlanContext = Depends(require_upload_quota),
) -> ProcessingResponse:
    current_user: AuthenticatedUser = ctx.user
    opts = ProcessingOptions.model_validate(json.loads(options or "{}"))
    mappings_raw: dict[str, Any] = json.loads(template_mappings or "{}")
    errors: list[str] = []
    warnings: list[str] = []
    all_entries: list[Entry] = []

    if not files:
        return ProcessingResponse(
            entries=[],
            summary=ProcessingSummary(),
            errors=["No files uploaded"],
            warnings=[],
        )

    for u in files[:20]:
        try:
            name, data = await _read_upload(u)
            all_entries.extend(_process_one(name, data, errors))
        except HTTPException:
            raise
        except Exception as exc:
            fname = u.filename or "unknown"
            logger.exception("process_files: unexpected error while reading or processing upload %s", fname)
            errors.append(f"{fname}: {exc!r}")

    auto_corrected = 0
    if mappings_raw:
        all_entries, auto_corrected = apply_template(all_entries, mappings_raw)

    if opts.separate_gst:
        all_entries = tag_gst_entries(all_entries)

    all_entries, warn_anom = detect_anomalies(all_entries, opts)
    warnings.extend(warn_anom)

    duplicates = sum(1 for e in all_entries if e.is_duplicate)
    anomalies = sum(1 for e in all_entries if e.is_anomaly)
    gst_entries = sum(1 for e in all_entries if any("gst" in t for t in e.tags))

    summary = ProcessingSummary(
        total_entries=len(all_entries),
        auto_corrected=auto_corrected,
        duplicates=duplicates,
        anomalies=anomalies,
        gst_entries=gst_entries,
    )

    # Atomically record successful upload consumption (best-effort; never blocks response)
    increment_upload_counter(ctx.user.id, count=len(files))

    return ProcessingResponse(entries=all_entries, summary=summary, errors=errors, warnings=warnings)
