-- Migration: 005_bank_reconciliations.sql
-- Bank Reconciliation Statement (BRS) working-paper tables

CREATE TABLE IF NOT EXISTS public.bank_reconciliations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  bank_ledger_gl_code TEXT NOT NULL,
  bank_ledger_head TEXT NOT NULL DEFAULT '',
  as_of_date DATE NOT NULL,
  balance_as_per_books NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  balance_as_per_bank_statement NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  is_finalized BOOLEAN NOT NULL DEFAULT false,
  finalized_by UUID REFERENCES auth.users(id),
  finalized_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.brs_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reconciliation_id UUID NOT NULL REFERENCES public.bank_reconciliations(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (item_type IN (
    'cheque_issued_not_presented',
    'cheque_deposited_not_cleared',
    'bank_charges_not_recorded',
    'interest_not_recorded',
    'other'
  )),
  description TEXT NOT NULL,
  amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  entry_reference TEXT,
  is_resolved BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- INDEXES
CREATE INDEX IF NOT EXISTS idx_bank_rec_workspace ON public.bank_reconciliations(workspace_id);
CREATE INDEX IF NOT EXISTS idx_bank_rec_client ON public.bank_reconciliations(client_id);
CREATE INDEX IF NOT EXISTS idx_bank_rec_lookup ON public.bank_reconciliations(workspace_id, client_id);
CREATE INDEX IF NOT EXISTS idx_brs_items_rec ON public.brs_items(reconciliation_id);

-- ENABLE ROW LEVEL SECURITY
ALTER TABLE public.bank_reconciliations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brs_items ENABLE ROW LEVEL SECURITY;

-- RLS POLICIES: bank_reconciliations
CREATE POLICY bank_rec_select ON public.bank_reconciliations
  FOR SELECT USING (public.is_workspace_member(workspace_id));

CREATE POLICY bank_rec_insert ON public.bank_reconciliations
  FOR INSERT WITH CHECK (public.get_workspace_role(workspace_id) IN ('firm_owner_admin', 'senior_associate'));

CREATE POLICY bank_rec_update ON public.bank_reconciliations
  FOR UPDATE USING (
    public.get_workspace_role(workspace_id) IN ('firm_owner_admin', 'senior_associate')
    AND is_finalized = false
  );

CREATE POLICY bank_rec_delete ON public.bank_reconciliations
  FOR DELETE USING (public.get_workspace_role(workspace_id) IN ('firm_owner_admin', 'senior_associate'));

-- RLS POLICIES: brs_items (via reconciliation_id join)
CREATE POLICY brs_items_select ON public.brs_items
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.bank_reconciliations br
      WHERE br.id = reconciliation_id
      AND public.is_workspace_member(br.workspace_id)
    )
  );

CREATE POLICY brs_items_insert ON public.brs_items
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.bank_reconciliations br
      WHERE br.id = reconciliation_id
      AND public.get_workspace_role(br.workspace_id) IN ('firm_owner_admin', 'senior_associate')
      AND br.is_finalized = false
    )
  );

CREATE POLICY brs_items_update ON public.brs_items
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM public.bank_reconciliations br
      WHERE br.id = reconciliation_id
      AND public.get_workspace_role(br.workspace_id) IN ('firm_owner_admin', 'senior_associate')
      AND br.is_finalized = false
    )
  );

CREATE POLICY brs_items_delete ON public.brs_items
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.bank_reconciliations br
      WHERE br.id = reconciliation_id
      AND public.get_workspace_role(br.workspace_id) IN ('firm_owner_admin', 'senior_associate')
      AND br.is_finalized = false
    )
  );
