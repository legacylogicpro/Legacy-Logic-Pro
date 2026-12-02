-- Migration: 006_compliance_rules.sql
-- Static reference rules for Indian statutory compliance due dates

CREATE TABLE IF NOT EXISTS public.compliance_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  compliance_type TEXT NOT NULL UNIQUE CHECK (compliance_type IN (
    'gstr1',
    'gstr3b',
    'tds_24q',
    'tds_26q',
    'advance_tax',
    'itr',
    'roc_annual_return'
  )),
  title_template TEXT NOT NULL,
  applicability_note TEXT NOT NULL,
  due_day_of_month INT, -- For monthly returns e.g. 11 for GSTR1, 20 for GSTR3B, 7 for TDS payment
  frequency TEXT NOT NULL CHECK (frequency IN ('monthly', 'quarterly', 'annual')),
  fixed_month_dates JSONB, -- For fixed annual/quarterly dates e.g. [{"month": 6, "day": 15}, ...]
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- INDEXES
CREATE INDEX IF NOT EXISTS idx_compliance_rules_type ON public.compliance_rules(compliance_type);

-- ENABLE ROW LEVEL SECURITY
ALTER TABLE public.compliance_rules ENABLE ROW LEVEL SECURITY;

-- RLS POLICIES (Global Reference Data — readable by any authenticated user)
CREATE POLICY compliance_rules_select ON public.compliance_rules
  FOR SELECT USING (auth.role() = 'authenticated');

-- SEED DATA (Standard Indian Due Dates)
INSERT INTO public.compliance_rules (
  compliance_type,
  title_template,
  applicability_note,
  due_day_of_month,
  frequency,
  fixed_month_dates
)
VALUES
  (
    'gstr1',
    'GSTR-1 Outward Supply Return — [Client Name]',
    'Applicable for clients with active GST registration (monthly filing)',
    11,
    'monthly',
    '[]'::jsonb
  ),
  (
    'gstr3b',
    'GSTR-3B Monthly Summary Return — [Client Name]',
    'Applicable for clients with active GST registration (monthly filing)',
    20,
    'monthly',
    '[]'::jsonb
  ),
  (
    'tds_24q',
    'TDS 24Q Quarterly Return (Salary) — [Client Name]',
    'Applicable for clients deducting TDS on Salary (Sec 192)',
    31,
    'quarterly',
    '[{"quarter": "Q1", "month": 7, "day": 31}, {"quarter": "Q2", "month": 10, "day": 31}, {"quarter": "Q3", "month": 1, "day": 31}, {"quarter": "Q4", "month": 5, "day": 31}]'::jsonb
  ),
  (
    'tds_26q',
    'TDS 26Q Quarterly Return (Non-Salary) — [Client Name]',
    'Applicable for clients deducting TDS on Non-Salary payments (194C, 194J, etc.)',
    31,
    'quarterly',
    '[{"quarter": "Q1", "month": 7, "day": 31}, {"quarter": "Q2", "month": 10, "day": 31}, {"quarter": "Q3", "month": 1, "day": 31}, {"quarter": "Q4", "month": 5, "day": 31}]'::jsonb
  ),
  (
    'advance_tax',
    'Advance Tax Installment — [Client Name]',
    'Quarterly advance tax installments (15 Jun, 15 Sep, 15 Dec, 15 Mar)',
    15,
    'quarterly',
    '[{"installment": "Q1 15%", "month": 6, "day": 15}, {"installment": "Q2 45%", "month": 9, "day": 15}, {"installment": "Q3 75%", "month": 12, "day": 15}, {"installment": "Q4 100%", "month": 3, "day": 15}]'::jsonb
  ),
  (
    'itr',
    'Income Tax Return (ITR) Filing — [Client Name]',
    'Annual ITR filing (Non-audit: 31 Jul, Tax Audit: 31 Oct)',
    31,
    'annual',
    '[{"category": "non_audit", "month": 7, "day": 31}, {"category": "tax_audit", "month": 10, "day": 31}]'::jsonb
  ),
  (
    'roc_annual_return',
    'ROC Annual Return & Financials (AOC-4 & MGT-7) — [Client Name]',
    'Applicable for Corporate / LLP entities within 30-60 days of AGM',
    30,
    'annual',
    '[{"form": "AOC-4", "month": 10, "day": 30}, {"form": "MGT-7", "month": 11, "day": 29}]'::jsonb
  )
ON CONFLICT (compliance_type) DO UPDATE
SET
  title_template = EXCLUDED.title_template,
  applicability_note = EXCLUDED.applicability_note,
  due_day_of_month = EXCLUDED.due_day_of_month,
  frequency = EXCLUDED.frequency,
  fixed_month_dates = EXCLUDED.fixed_month_dates;
