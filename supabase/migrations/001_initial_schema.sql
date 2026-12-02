-- Legacy Logic Pro — initial schema with RLS
-- Users are managed by Supabase Auth only.

CREATE TABLE public.clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  firm_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  pan TEXT,
  gstin TEXT,
  entity_type TEXT,
  contact_email TEXT,
  contact_phone TEXT,
  financial_year TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.ledger_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mappings JSONB NOT NULL DEFAULT '{}'::jsonb,
  voucher_types JSONB,
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.compliance_checklists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  file_name TEXT,
  file_type TEXT,
  rules_version TEXT,
  output_summary JSONB,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.processing_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  rule_name TEXT NOT NULL,
  rule_type TEXT NOT NULL,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_clients_firm_user ON public.clients(firm_user_id);
CREATE INDEX idx_ledger_templates_client ON public.ledger_templates(client_id);
CREATE INDEX idx_compliance_client ON public.compliance_checklists(client_id);
CREATE INDEX idx_audit_user ON public.audit_logs(user_id);
CREATE INDEX idx_audit_client ON public.audit_logs(client_id);
CREATE INDEX idx_audit_created ON public.audit_logs(created_at DESC);
CREATE INDEX idx_processing_rules_client ON public.processing_rules(client_id);

ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.compliance_checklists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.processing_rules ENABLE ROW LEVEL SECURITY;

-- clients: owner only
CREATE POLICY clients_select ON public.clients
  FOR SELECT USING (firm_user_id = auth.uid());
CREATE POLICY clients_insert ON public.clients
  FOR INSERT WITH CHECK (firm_user_id = auth.uid());
CREATE POLICY clients_update ON public.clients
  FOR UPDATE USING (firm_user_id = auth.uid());
CREATE POLICY clients_delete ON public.clients
  FOR DELETE USING (firm_user_id = auth.uid());

-- ledger_templates: via client ownership
CREATE POLICY ledger_templates_all ON public.ledger_templates
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.clients c
      WHERE c.id = client_id AND c.firm_user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.clients c
      WHERE c.id = client_id AND c.firm_user_id = auth.uid()
    )
  );

-- compliance_checklists
CREATE POLICY compliance_all ON public.compliance_checklists
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.clients c
      WHERE c.id = client_id AND c.firm_user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.clients c
      WHERE c.id = client_id AND c.firm_user_id = auth.uid()
    )
  );

-- audit_logs: user can read/write own rows
CREATE POLICY audit_select ON public.audit_logs
  FOR SELECT USING (user_id = auth.uid());
CREATE POLICY audit_insert ON public.audit_logs
  FOR INSERT WITH CHECK (user_id = auth.uid());
-- Immutable: no update/delete for normal users (optional strictness)
CREATE POLICY audit_no_update ON public.audit_logs
  FOR UPDATE USING (false);
CREATE POLICY audit_no_delete ON public.audit_logs
  FOR DELETE USING (false);

-- processing_rules
CREATE POLICY processing_rules_all ON public.processing_rules
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.clients c
      WHERE c.id = client_id AND c.firm_user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.clients c
      WHERE c.id = client_id AND c.firm_user_id = auth.uid()
    )
  );

-- updated_at trigger for clients
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER clients_updated_at
  BEFORE UPDATE ON public.clients
  FOR EACH ROW EXECUTE PROCEDURE public.set_updated_at();
