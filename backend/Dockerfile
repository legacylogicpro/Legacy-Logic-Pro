FROM python:3.11-slim

RUN apt-get update && apt-get install -y \
    tesseract-ocr \
    tesseract-ocr-eng \
    tesseract-ocr-hin \
    poppler-utils \
    libgl1 \
    fonts-noto-core \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# ModuleNotFoundError fix karne ke liye PYTHONPATH set kiya hai
ENV PYTHONPATH=/

# force rebuild Nov 2026 v2 - pypdf added
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ .

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
  CMD curl -f http://localhost:8000/ || exit 1

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
