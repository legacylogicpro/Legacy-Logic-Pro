# Legacy Logic Pro ⚖️🤖

> **Document Intelligence & Practice Automation for Indian Chartered Accountant (CA) Firms**

**Legacy Logic Pro** is an enterprise-grade, end-to-end Chartered Accountancy (CA) practice management and automated financial document processing platform. Built for modern practitioners, solo CAs, and growing accounting firms, it delivers in-memory bank statement & ledger extraction, automated GST/TDS processing, Schedule III financial statement generation, tax computations, and client practice workflows under strict multi-tenant Row Level Security (RLS).

---

## ⚡ Core Features & Capabilities

### 1. In-Memory Document Intelligence & OCR Pipeline
- **Zero-Storage Privacy Strategy:** Accounting documents are processed directly in-memory and never persisted to public storage buckets.
- **Multi-Format Extraction:** PDF bank statements, Excel ledgers (.xlsx, .xls), CSV, ZIP archives, and scanned invoice images (.png, .jpg).
- **Engine Architecture:** High-speed PyMuPDF extraction with automatic fallback to `pdf2image` + `Tesseract OCR` for scanned receipts and malformed bank PDFs (including signed integer overflow tolerance for complex bank exports).
- **AI Co-pilot (Groq Llama 3.3 70B):** Context-aware conversational assistant that queries parsed financial records, identifies anomalies, calculates net GST liabilities, and answers practitioner queries in real-time.

### 2. Statutory Reports & Financial Analysis
- **Trial Balance:** Period ledger balance validation with debit/credit balancing checks.
- **Balance Sheet (Schedule III):** Automated preparation of non-current assets, current assets, equity, and liabilities.
- **Profit & Loss Statement:** Revenue from operations, cost of materials, finance costs, and profit calculations.
- **Comparative Financial Statements:** Side-by-side multi-period comparison for ratio analysis and trend detection.
- **Depreciation Schedules:** Dual calculation under Companies Act, 2013 (useful life) and Income Tax Act, 1961 (block of assets).
- **ITR Computation:** Income from business/profession, house property, capital gains, other sources, Chapter VI-A deductions, and tax liability calculations under Old vs. New tax regimes.
- **GST Pre-Filing Analysis:** Outward/inward supply reconciliation, reverse charge (RCM), ITC eligibility, and GSTR mismatch flagging.
- **TDS Compliance & Working:** Section-wise TDS analysis (194C, 194J, 194I, 194Q, etc.) with threshold alerts.
- **Bank Book & Cash Book:** Dual-column journal view with running balances.
- **Bank Reconciliation Statement (BRS):** Cheque in transit, uncredited deposits, and ledger vs. bank balance reconciliation.
- **Debtors / Creditors Ageing:** 0–30, 31–60, 61–90, and >90 days overdue buckets.
- **Client MIS & Practice Metrics:** Summary dashboards with cross-client performance indicators.

### 3. Practice Management & Compliance Calendar
- **Task Management:** Deadlines, review cycles, and status tracking tailored for audit and filing deadlines.
- **Statutory Compliance Tracking:** GST returns (GSTR-1, GSTR-3B), Advance Tax, TDS returns (24Q, 26Q), and ROC annual filings.
- **Rules Engine:** Custom accounting rules for head reclassification, anomaly detection, and entry tagging.
- **Firm Invoicing & Revenue:** Professional tax invoice generation with ReportLab PDF exports, GSTIN calculation, fee schedules, and ₹ (INR) currency rendering.
- **Immutable Audit Trail:** Strict audit logging of all processing actions, exports, uploads, and ledger modifications.

---

## 🏛️ System Architecture

```
┌────────────────────────────────────────────────────────┐
│              Next.js 14 Frontend (React)              │
│  - Editorial CA Fintech UI (Lora Serif + Inter Sans)   │
│  - Tailwind CSS + Shadcn UI + Framer Motion            │
│  - TanStack React Query + React Hook Form              │
└───────────────────────────┬────────────────────────────┘
                            │
              REST / Auth (Bearer Token / ES256)
                            │
┌───────────────────────────▼────────────────────────────┐
│              FastAPI Backend (Python 3.11)             │
│  - In-Memory OCR & Document Parsing (PyMuPDF / Tesseract)│
│  - Financial Computations (Pandas / OpenPyXL)          │
│  - ReportLab PDF Generation (Schedule III & Invoices)  │
│  - Groq LLM API Integration (Llama 3.3 70B)            │
└───────────────────────────┬────────────────────────────┘
                            │
              PostgreSQL Connection & JWT Verification
                            │
┌───────────────────────────▼────────────────────────────┐
│              Supabase Cloud (PostgreSQL 15)            │
│  - Multi-Tenant Row Level Security (RLS)               │
│  - Practice Workspaces & Team Roles                    │
│  - Audit Logs, Ledgers, Rules & Client Data            │
└────────────────────────────────────────────────────────┘
```

---

## 🛠️ Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | [Next.js 14 (App Router)](https://nextjs.org/), TypeScript, [Tailwind CSS](https://tailwindcss.com/), Radix UI / Shadcn, [Framer Motion](https://www.framer.com/motion/), [Lucide Icons](https://lucide.dev/), `date-fns` |
| **Backend** | [FastAPI](https://fastapi.tiangolo.com/), Python 3.11, [Pydantic v2](https://docs.pydantic.dev/), [Pandas](https://pandas.pydata.org/), [OpenPyXL](https://openpyxl.readthedocs.io/), [ReportLab](https://www.reportlab.com/) |
| **OCR & Parsing** | [PyMuPDF (fitz)](https://pymupdf.readthedocs.io/), [pdf2image](https://pypi.org/project/pdf2image/), [pytesseract](https://pypi.org/project/pytesseract/), [Pillow](https://python-pillow.org/) |
| **AI / LLM** | [Groq Cloud API](https://groq.com/) (Llama-3.3-70b-versatile) |
| **Database & Auth**| [Supabase](https://supabase.com/) (PostgreSQL 15, GoTrue Auth, Row Level Security) |
| **Fonts & Design** | Lora (Editorial Serif for Headings/Brand), Inter (Body UI), JetBrains Mono (Financial Tabular Data) |

---

## 📁 Repository Structure

```
legacylogicpro/
├── backend/
│   ├── main.py                     # FastAPI entrypoint & CORS middleware
│   ├── models/
│   │   └── schemas.py              # Pydantic request/response schemas
│   ├── routers/
│   │   ├── bank_reconciliation.py  # BRS endpoints
│   │   ├── chat.py                 # Groq AI assistant chat streaming
│   │   ├── compliance_mis.py       # MIS reporting & statutory compliance
│   │   ├── compute.py              # Financial computations
│   │   ├── export.py               # Excel and CSV export generation
│   │   ├── extract.py              # Document extraction endpoints
│   │   ├── fixed_assets.py         # Fixed asset & depreciation routers
│   │   ├── invoicing.py            # Practice billing & ReportLab PDF generator
│   │   ├── process.py              # Core multi-file in-memory processor
│   │   └── workspace.py            # Workspace multi-tenant management
│   ├── services/
│   │   ├── ageing.py               # Ageing analysis engine
│   │   ├── anomaly_detector.py     # Rule-based and statistical anomaly detection
│   │   ├── bank_reconciliation.py  # BRS algorithms
│   │   ├── categorizer.py          # Intelligent ledger head categorizer
│   │   ├── client_mis.py           # Client metrics compiler
│   │   ├── compliance_calendar.py  # ROC, GST, and TDS deadline calculator
│   │   ├── depreciation.py         # Dual depreciation (Companies Act & IT Act)
│   │   ├── excel_service.py        # OpenPyXL ledger parser & exporter
│   │   ├── financial_statements.py # Balance Sheet & P&L compiler
│   │   ├── gst_processor.py        # GST mismatch & 3B/1 analyzer
│   │   ├── invoicing.py            # Invoice number generation & calculations
│   │   ├── itr_computation.py      # Indian Income Tax computation service
│   │   ├── normalizer.py           # Narration & ledger string cleaner
│   │   ├── ocr_service.py          # PyMuPDF + Tesseract fallback OCR service
│   │   └── tds_processor.py        # TDS section & threshold validator
│   └── utils/
│       ├── auth.py                 # Supabase JWT token verification
│       ├── pdf_fonts.py            # ReportLab NotoSans font registration (₹ symbol support)
│       ├── pdf_utils.py            # In-memory fitz helpers with OverflowError recovery
│       ├── plan_limits.py          # Starter, Pro, and Elite subscription limits
│       └── supabase_client.py      # Supabase connection utility
├── frontend/
│   ├── app/
│   │   ├── (auth)/
│   │   │   ├── sign-in/            # Asymmetrical split-screen editorial sign-in
│   │   │   └── reset-password/     # Password reset flow
│   │   ├── (workspace)/
│   │   │   ├── dashboard/          # Command-center KPI strip & activity stream
│   │   │   ├── upload/             # In-memory document upload & Groq AI toggle
│   │   │   ├── voucher-entry/      # Quick voucher recording
│   │   │   ├── clients/            # Client practice portfolio
│   │   │   ├── tasks/              # Practice task & statutory return tracker
│   │   │   ├── billing/invoices/   # CA practice fee invoicing & PDF exports
│   │   │   ├── ledger-map/         # Standard chart of accounts mapping
│   │   │   ├── rules-engine/       # Custom practice tagging rules
│   │   │   ├── audit-trail/        # Immutable system logs
│   │   │   ├── settings/           # Practice & workspace profile
│   │   │   └── reports/            # 11 statutory & analytical reports
│   │   ├── globals.css             # Tailwind token definitions
│   │   └── layout.tsx              # Root layout with font imports (Lora + Inter)
│   ├── components/                 # Reusable UI components & layouts
│   └── lib/                        # Supabase client, exporters & helpers
└── supabase/
    ├── migrations/                 # Multi-tenant schema, RLS policies, tables
    └── seed.sql                    # Initial practice seeds & statutory categories
```

---

## 🚀 Quickstart Guide

### Prerequisites
- **Node.js** (v18.x or v20.x)
- **Python** (v3.11 or v3.12)
- **Tesseract OCR** installed on host (for scanned image parsing)
- **Supabase Project** (URL, Anon Key, and Service Role Key)
- **Groq API Key** (for AI Assistant functionality)

---

### 1. Database Setup (Supabase)
Run the migration scripts located in `supabase/migrations/` sequentially inside your Supabase SQL Editor:
```bash
001_initial_schema.sql
002_workspaces_and_roles.sql
003_fixed_assets.sql
004_tds_sections.sql
005_bank_reconciliations.sql
006_compliance_rules.sql
007_chapter_via_deductions.sql
008_roc_compliance_and_entity_type.sql
009_firm_billing_and_invoices.sql
```

---

### 2. Backend Setup (FastAPI & Azure Container Apps)

1. Navigate to the `backend` directory:
   ```bash
   cd backend
   ```
2. Create and activate a virtual environment:
   ```bash
   python -m venv venv
   # Windows:
   .\venv\Scripts\activate
   # Linux/macOS:
   source venv/bin/activate
   ```
3. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
4. Configure environment variables in `backend/.env`:
   ```env
   SUPABASE_URL=https://your-supabase-project.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
   SUPABASE_JWT_SECRET=your-supabase-jwt-secret
   GROQ_API_KEY=gsk_your_groq_api_key
   FRONTEND_URL=https://legacylogicpro.vercel.app,https://www.legacylogicpro.me,https://legacylogicpro.me
   PORT=8000
   ```
5. Run the FastAPI development server:
   ```bash
   uvicorn main:app --reload --port 8000
   ```

---

## 🚢 Deployment Guide

### Backend: Azure Container Apps (Migrated from Railway)
The backend container is continuously deployed to **Azure Container Apps** via GitHub Actions:
- **Architecture**: Dockerized FastAPI container packaged via GitHub Actions and published to GitHub Container Registry (`ghcr.io`).
- **CI/CD Workflow**: [`.github/workflows/azure-deploy.yml`](.github/workflows/azure-deploy.yml) automatically triggers on any push to `main` modifying `backend/**` or workflow files.
- **Resource Details & Setup**: Step-by-step Azure CLI setup, service principal configuration, and environment variables are documented in [`azure-setup.md`](azure-setup.md).
- **Manual Redeploy**: Can be triggered anytime via GitHub repository **Actions → Deploy Backend to Azure Container Apps → Run workflow**.

### Frontend: Vercel
The frontend Next.js application is deployed on Vercel:
- **Build Command**: `npm run build`
- **Output Directory**: Next.js default (`.next`)
- **Required Environment Variables**:
  - `NEXT_PUBLIC_SUPABASE_URL`: Supabase URL
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`: Supabase public anon key
  - `NEXT_PUBLIC_API_URL`: Points to your Azure Container App FQDN (`https://legacy-logic-pro-backend.<random>.azurecontainerapps.io`)

---

### 3. Frontend Setup (Next.js)

1. Navigate to the `frontend` directory:
   ```bash
   cd frontend
   ```
2. Install packages:
   ```bash
   npm install
   ```
3. Configure environment variables in `frontend/.env.local`:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://your-supabase-project.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
   NEXT_PUBLIC_API_URL=http://localhost:8000
   ```
4. Start the Next.js development server:
   ```bash
   npm run dev
   ```
5. Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🔒 Security & Privacy

- **Row Level Security (RLS):** All database tables are strictly partitioned by `workspace_id`. Firm owners, partners, paid staff, and audit reviewers only access records explicitly assigned to their tenant.
- **In-Memory File Processing:** Uploaded files are evaluated directly in byte streams across memory buffers and discarded immediately after parsing.
- **Audit Trails:** Every document extraction, manual ledger classification, and report download generates an immutable event log with user IDs, timestamps, and metadata.

---

## 📜 License & Compliance

Designed specifically to comply with ICAI professional guidelines, Indian statutory formats (Companies Act, 2013 Schedule III, Income Tax Act, 1961, and CGST/SGST Rules).

Copyright © 2026 **Legacy Logic Pro**. All rights reserved.
