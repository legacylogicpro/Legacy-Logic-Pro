-- Migration: 008_roc_compliance_and_entity_type.sql
-- Ensure entity_type column exists on clients table and seed ROC compliance rules

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS entity_type TEXT NOT NULL DEFAULT 'company';

-- Seed ROC / MCA Compliance Rules in public.compliance_rules table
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
    'roc_dir3_kyc',
    'DIR-3 KYC Annual Director Verification — [Client Name]',
    'Applicable for all Directors holding DIN in Company / LLP (Due 30th September)',
    30,
    'annual',
    '[{"event": "DIR-3 KYC", "month": 9, "day": 30}]'::jsonb
  ),
  (
    'roc_dpt3',
    'DPT-3 Return of Deposits / Outstanding Debt — [Client Name]',
    'Applicable for Companies having outstanding loan/deposit balances (Due 30th June)',
    30,
    'annual',
    '[{"event": "DPT-3 Filing", "month": 6, "day": 30}]'::jsonb
  ),
  (
    'roc_adt1',
    'ADT-1 Auditor Appointment Notice — [Client Name]',
    'Applicable for Companies within 15 days of AGM auditor appointment',
    15,
    'annual',
    '[{"event": "ADT-1 Notice", "month": 10, "day": 15}]'::jsonb
  )
ON CONFLICT (compliance_type) DO UPDATE
SET
  title_template = EXCLUDED.title_template,
  applicability_note = EXCLUDED.applicability_note,
  due_day_of_month = EXCLUDED.due_day_of_month,
  frequency = EXCLUDED.frequency,
  fixed_month_dates = EXCLUDED.fixed_month_dates;
