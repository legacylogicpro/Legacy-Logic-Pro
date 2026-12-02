-- Migration: 004_tds_sections.sql
-- TDS Sections Master & Rate Table

CREATE TABLE IF NOT EXISTS public.tds_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  section_code TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  threshold_limit NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  rate_individual NUMERIC(5, 2) NOT NULL DEFAULT 10.00,
  rate_others NUMERIC(5, 2) NOT NULL DEFAULT 10.00,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- INDEXES
CREATE INDEX IF NOT EXISTS idx_tds_sections_code ON public.tds_sections(section_code);

-- ENABLE ROW LEVEL SECURITY
ALTER TABLE public.tds_sections ENABLE ROW LEVEL SECURITY;

-- RLS POLICIES (Global Reference Data — readable by authenticated users)
CREATE POLICY tds_sections_select ON public.tds_sections
  FOR SELECT USING (auth.role() = 'authenticated');

-- SEED DATA (Common Income Tax Act TDS Sections)
INSERT INTO public.tds_sections (section_code, description, threshold_limit, rate_individual, rate_others)
VALUES
  ('194C', 'Payments to Contractors & Sub-contractors', 30000.00, 1.00, 2.00),
  ('194J', 'Fees for Professional or Technical Services', 30000.00, 10.00, 10.00),
  ('194H', 'Commission or Brokerage', 15000.00, 5.00, 5.00),
  ('194I', 'Rent for Land, Building, or Furniture', 240000.00, 10.00, 10.00),
  ('194Q', 'Deduction of Tax on Purchase of Goods', 5000000.00, 0.10, 0.10),
  ('192',  'Salary Payments to Employees', 300000.00, 10.00, 10.00),
  ('194A', 'Interest Other than Interest on Securities', 50000.00, 10.00, 10.00),
  ('195',  'Payments to Non-Resident / Foreign Company', 0.00, 20.00, 20.00)
ON CONFLICT (section_code) DO UPDATE
SET
  description = EXCLUDED.description,
  threshold_limit = EXCLUDED.threshold_limit,
  rate_individual = EXCLUDED.rate_individual,
  rate_others = EXCLUDED.rate_others;
