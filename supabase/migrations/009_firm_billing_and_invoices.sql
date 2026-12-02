-- Migration: 009_firm_billing_and_invoices.sql
-- Add firm billing profile fields to workspaces and create fee_items, invoices, and invoice_line_items tables

ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS firm_address TEXT,
  ADD COLUMN IF NOT EXISTS firm_gstin TEXT,
  ADD COLUMN IF NOT EXISTS firm_pan TEXT,
  ADD COLUMN IF NOT EXISTS bank_details TEXT;

-- 1. FEE ITEMS (REUSABLE RATE CARD)
CREATE TABLE IF NOT EXISTS public.fee_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  default_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  is_taxable BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. INVOICES
CREATE TABLE IF NOT EXISTS public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  invoice_number TEXT NOT NULL,
  invoice_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'paid', 'overdue', 'cancelled')),
  subtotal NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  gst_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  total_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  notes TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. INVOICE LINE ITEMS
CREATE TABLE IF NOT EXISTS public.invoice_line_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  quantity NUMERIC(10, 2) NOT NULL DEFAULT 1.00,
  rate NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  is_taxable BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- INDEXES
CREATE INDEX IF NOT EXISTS idx_fee_items_workspace ON public.fee_items(workspace_id);
CREATE INDEX IF NOT EXISTS idx_invoices_workspace ON public.invoices(workspace_id);
CREATE INDEX IF NOT EXISTS idx_invoices_client ON public.invoices(client_id);
CREATE INDEX IF NOT EXISTS idx_invoice_lines_invoice ON public.invoice_line_items(invoice_id);

-- ENABLE ROW LEVEL SECURITY
ALTER TABLE public.fee_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_line_items ENABLE ROW LEVEL SECURITY;

-- RLS POLICIES: fee_items
CREATE POLICY fee_items_select ON public.fee_items
  FOR SELECT USING (public.is_workspace_member(workspace_id));

CREATE POLICY fee_items_write ON public.fee_items
  FOR ALL USING (public.get_workspace_role(workspace_id) IN ('firm_owner_admin', 'senior_associate'));

-- RLS POLICIES: invoices
CREATE POLICY invoices_select ON public.invoices
  FOR SELECT USING (public.is_workspace_member(workspace_id));

CREATE POLICY invoices_write ON public.invoices
  FOR ALL USING (public.get_workspace_role(workspace_id) IN ('firm_owner_admin', 'senior_associate'));

-- RLS POLICIES: invoice_line_items
CREATE POLICY invoice_line_items_select ON public.invoice_line_items
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.invoices inv
      WHERE inv.id = invoice_id
      AND public.is_workspace_member(inv.workspace_id)
    )
  );

CREATE POLICY invoice_line_items_write ON public.invoice_line_items
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.invoices inv
      WHERE inv.id = invoice_id
      AND public.get_workspace_role(inv.workspace_id) IN ('firm_owner_admin', 'senior_associate')
    )
  );
