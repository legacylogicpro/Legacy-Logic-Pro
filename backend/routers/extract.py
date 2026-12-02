"""Direct extract endpoints for debugging and tooling."""

from fastapi import APIRouter, Depends, File, UploadFile

from services.excel_service import parse_csv, parse_excel
from services.ocr_service import extract_text_from_image, extract_text_from_pdf
from utils.auth import get_current_user

router = APIRouter(prefix="/api/extract", tags=["extract"], dependencies=[Depends(get_current_user)])


@router.post("/pdf-text")
async def extract_pdf_text(file: UploadFile = File(...)) -> dict:
    data = await file.read()
    text = extract_text_from_pdf(data)
    return {"text": text[:50000], "truncated": len(text) > 50000}


@router.post("/image-text")
async def extract_image_text(file: UploadFile = File(...)) -> dict:
    data = await file.read()
    text = extract_text_from_image(data)
    return {"text": text[:50000], "truncated": len(text) > 50000}


@router.post("/excel-rows")
async def extract_excel_rows(file: UploadFile = File(...)) -> dict:
    data = await file.read()
    name = file.filename or "book.xlsx"
    rows = parse_excel(data, name)
    return {"rows": rows[:2000], "count": len(rows)}


@router.post("/csv-rows")
async def extract_csv_rows(file: UploadFile = File(...)) -> dict:
    data = await file.read()
    rows = parse_csv(data)
    return {"rows": rows[:2000], "count": len(rows)}
