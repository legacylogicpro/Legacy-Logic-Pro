import os
import sys
import types

try:
    import pdfplumber
    print(f"pdfplumber {pdfplumber.__version__} available")
except ImportError:
    print("WARNING: pdfplumber not available — PDF fallback disabled")

try:
    import pypdf
    print(f"pypdf {pypdf.__version__} available")
except ImportError:
    print("WARNING: pypdf not available — pypdf fallback disabled")

sys.path.insert(0, os.path.dirname(__file__))

# Alias 'app' package to current directory so all imports work cleanly
app_pkg = types.ModuleType("app")
app_pkg.__path__ = [os.path.dirname(__file__)]
sys.modules["app"] = app_pkg

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import bank_reconciliation, chat, compliance_mis, compute, export, extract, fixed_assets, invoicing, process, workspace

app = FastAPI(title="Legacy Logic Pro API", version="1.0.0", redirect_slashes=False)

# CORS — locked to explicit origins only.
# Set FRONTEND_URL env var in production (e.g. comma-separated list of origins).
# Default development and production origins are always allowed.
_default_origins = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "https://legacylogicpro.me",
    "https://www.legacylogicpro.me",
    "https://legacylogicpro.vercel.app",
]

_allowed_origins = list(_default_origins)
_frontend_env = os.getenv("FRONTEND_URL", "")
if _frontend_env:
    for entry in _frontend_env.split(","):
        cleaned = entry.strip().rstrip("/")
        if cleaned and cleaned not in _allowed_origins:
            _allowed_origins.append(cleaned)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Workspace-Id"],
)

# Extra prefix="/api" removed to fix /api/api/process duplicate route 404 issue
app.include_router(process.router)
app.include_router(extract.router)
app.include_router(compute.router)
app.include_router(fixed_assets.router)
app.include_router(bank_reconciliation.router)
app.include_router(compliance_mis.router)
app.include_router(invoicing.router)
app.include_router(chat.router)
app.include_router(export.router)
app.include_router(workspace.router)


@app.get("/")
def root():
    return {"status": "online"}
