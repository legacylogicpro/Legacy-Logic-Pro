-- Migration: 003_fixed_assets.sql
-- Fixed Assets table for Depreciation Schedule (Income Tax Act rates)

CREATE TABLE IF NOT EXISTS public.fixed_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  asset_name TEXT NOT NULL,
  asset_category TEXT NOT NULL,
  purchase_date DATE NOT NULL,
  purchase_value NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  block_rate NUMERIC(5, 2) NOT NULL DEFAULT 15.00,
  accumulated_depreciation NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- INDEXES
CREATE INDEX IF NOT EXISTS idx_fixed_assets_workspace ON public.fixed_assets(workspace_id);
CREATE INDEX IF NOT EXISTS idx_fixed_assets_client ON public.fixed_assets(client_id);
CREATE INDEX IF NOT EXISTS idx_fixed_assets_lookup ON public.fixed_assets(workspace_id, client_id);

-- ENABLE ROW LEVEL SECURITY
ALTER TABLE public.fixed_assets ENABLE ROW LEVEL SECURITY;

-- RLS POLICIES
CREATE POLICY fixed_assets_select ON public.fixed_assets
  FOR SELECT USING (public.is_workspace_member(workspace_id));

CREATE POLICY fixed_assets_insert ON public.fixed_assets
  FOR INSERT WITH CHECK (public.get_workspace_role(workspace_id) IN ('firm_owner_admin', 'senior_associate'));

CREATE POLICY fixed_assets_update ON public.fixed_assets
  FOR UPDATE USING (public.get_workspace_role(workspace_id) IN ('firm_owner_admin', 'senior_associate'));

CREATE POLICY fixed_assets_delete ON public.fixed_assets
  FOR DELETE USING (public.get_workspace_role(workspace_id) IN ('firm_owner_admin', 'senior_associate'));
