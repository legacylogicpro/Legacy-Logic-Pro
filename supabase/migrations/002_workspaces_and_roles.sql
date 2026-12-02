-- Legacy Logic Pro — Workspaces, 3-Role RBAC, Tasks & Persistent Reviews
-- Roles: firm_owner_admin, senior_associate, junior_associate

-- 1. USER PROFILES TABLE
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  email TEXT,
  plan TEXT NOT NULL DEFAULT 'starter',
  uploads_used_this_month INT NOT NULL DEFAULT 0,
  plan_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. WORKSPACES TABLE
CREATE TABLE IF NOT EXISTS public.workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'starter',
  seat_limit INT NOT NULL DEFAULT 3,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- 3. WORKSPACE MEMBERS TABLE
CREATE TABLE IF NOT EXISTS public.workspace_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('firm_owner_admin', 'senior_associate', 'junior_associate')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  invited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  invited_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT unique_workspace_user UNIQUE (workspace_id, user_id)
);

-- 4. ADD WORKSPACE_ID TO EXISTING TABLES
ALTER TABLE public.clients 
  ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE;

ALTER TABLE public.ledger_templates 
  ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE;

ALTER TABLE public.compliance_checklists 
  ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE;

ALTER TABLE public.audit_logs 
  ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE;

ALTER TABLE public.processing_rules 
  ADD COLUMN IF NOT EXISTS workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE;

-- 5. TASKS TABLE (PRACTICE WORKFLOW)
CREATE TABLE IF NOT EXISTS public.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  client_id UUID REFERENCES public.clients(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  assignee_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  due_date DATE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'done', 'overdue')),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. PERSISTENT ENTRY REVIEWS TABLE
CREATE TABLE IF NOT EXISTS public.entry_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  client_id UUID REFERENCES public.clients(id) ON DELETE CASCADE,
  entry_signature TEXT NOT NULL,
  is_reviewed BOOLEAN NOT NULL DEFAULT true,
  reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewer_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT unique_workspace_client_entry UNIQUE (workspace_id, client_id, entry_signature)
);

-- INDEXES
CREATE INDEX IF NOT EXISTS idx_workspace_members_user ON public.workspace_members(user_id);
CREATE INDEX IF NOT EXISTS idx_workspace_members_workspace ON public.workspace_members(workspace_id);
CREATE INDEX IF NOT EXISTS idx_clients_workspace ON public.clients(workspace_id);
CREATE INDEX IF NOT EXISTS idx_audit_workspace ON public.audit_logs(workspace_id);
CREATE INDEX IF NOT EXISTS idx_tasks_workspace ON public.tasks(workspace_id);
CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON public.tasks(assignee_user_id);
CREATE INDEX IF NOT EXISTS idx_entry_reviews_lookup ON public.entry_reviews(workspace_id, client_id);

-- 7. BACKFILL FUNCTION FOR EXISTING USERS & CLIENTS
DO $$
DECLARE
  u RECORD;
  w_id UUID;
BEGIN
  -- Backfill user_profiles for any auth.user missing a profile
  INSERT INTO public.user_profiles (id, email, plan)
  SELECT id, email, 'starter'
  FROM auth.users
  ON CONFLICT (id) DO NOTHING;

  -- Backfill workspace for each user who owns clients or exists in auth
  FOR u IN SELECT id, email FROM auth.users LOOP
    IF NOT EXISTS (SELECT 1 FROM public.workspace_members WHERE user_id = u.id) THEN
      INSERT INTO public.workspaces (name, plan, seat_limit, created_by)
      VALUES (COALESCE(SPLIT_PART(u.email, '@', 1), 'My') || '''s Firm', 'starter', 3, u.id)
      RETURNING id INTO w_id;

      INSERT INTO public.workspace_members (workspace_id, user_id, role, is_active)
      VALUES (w_id, u.id, 'firm_owner_admin', true);

      -- Backfill workspace_id on user's existing clients
      UPDATE public.clients
      SET workspace_id = w_id
      WHERE firm_user_id = u.id AND workspace_id IS NULL;

      -- Backfill workspace_id on audit_logs
      UPDATE public.audit_logs
      SET workspace_id = w_id
      WHERE user_id = u.id AND workspace_id IS NULL;
    END IF;
  END LOOP;

  -- Backfill child tables from parent client's workspace_id
  UPDATE public.ledger_templates lt
  SET workspace_id = c.workspace_id
  FROM public.clients c
  WHERE lt.client_id = c.id AND lt.workspace_id IS NULL;

  UPDATE public.compliance_checklists cc
  SET workspace_id = c.workspace_id
  FROM public.clients c
  WHERE cc.client_id = c.id AND cc.workspace_id IS NULL;

  UPDATE public.processing_rules pr
  SET workspace_id = c.workspace_id
  FROM public.clients c
  WHERE pr.client_id = c.id AND pr.workspace_id IS NULL;
END $$;

-- 8. HELPER SECURITY FUNCTIONS
CREATE OR REPLACE FUNCTION public.is_workspace_member(w_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = w_id
      AND user_id = auth.uid()
      AND is_active = true
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.get_workspace_role(w_id UUID)
RETURNS TEXT AS $$
DECLARE
  r TEXT;
BEGIN
  SELECT role INTO r FROM public.workspace_members
  WHERE workspace_id = w_id
    AND user_id = auth.uid()
    AND is_active = true;
  RETURN r;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 9. ENABLE ROW LEVEL SECURITY
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entry_reviews ENABLE ROW LEVEL SECURITY;

-- 10. RLS POLICIES

-- user_profiles: read/update self
CREATE POLICY user_profiles_select ON public.user_profiles
  FOR SELECT USING (id = auth.uid());
CREATE POLICY user_profiles_update ON public.user_profiles
  FOR UPDATE USING (id = auth.uid());
CREATE POLICY user_profiles_insert ON public.user_profiles
  FOR INSERT WITH CHECK (id = auth.uid());

-- workspaces
CREATE POLICY workspaces_select ON public.workspaces
  FOR SELECT USING (public.is_workspace_member(id));
CREATE POLICY workspaces_update ON public.workspaces
  FOR UPDATE USING (public.get_workspace_role(id) = 'firm_owner_admin');

-- workspace_members
CREATE POLICY workspace_members_select ON public.workspace_members
  FOR SELECT USING (public.is_workspace_member(workspace_id) OR user_id = auth.uid());
CREATE POLICY workspace_members_insert ON public.workspace_members
  FOR INSERT WITH CHECK (public.get_workspace_role(workspace_id) = 'firm_owner_admin');
CREATE POLICY workspace_members_update ON public.workspace_members
  FOR UPDATE USING (public.get_workspace_role(workspace_id) = 'firm_owner_admin');
CREATE POLICY workspace_members_delete ON public.workspace_members
  FOR DELETE USING (public.get_workspace_role(workspace_id) = 'firm_owner_admin');

-- DROP OLD POLICIES ON CLIENTS & CHILD TABLES TO REPLACE WITH WORKSPACE POLICIES
DROP POLICY IF EXISTS clients_select ON public.clients;
DROP POLICY IF EXISTS clients_insert ON public.clients;
DROP POLICY IF EXISTS clients_update ON public.clients;
DROP POLICY IF EXISTS clients_delete ON public.clients;

CREATE POLICY clients_select ON public.clients
  FOR SELECT USING (public.is_workspace_member(workspace_id));
CREATE POLICY clients_insert ON public.clients
  FOR INSERT WITH CHECK (public.get_workspace_role(workspace_id) IN ('firm_owner_admin', 'senior_associate'));
CREATE POLICY clients_update ON public.clients
  FOR UPDATE USING (public.get_workspace_role(workspace_id) IN ('firm_owner_admin', 'senior_associate'));
CREATE POLICY clients_delete ON public.clients
  FOR DELETE USING (public.get_workspace_role(workspace_id) = 'firm_owner_admin');

-- ledger_templates
DROP POLICY IF EXISTS ledger_templates_all ON public.ledger_templates;
CREATE POLICY ledger_templates_select ON public.ledger_templates
  FOR SELECT USING (public.is_workspace_member(workspace_id));
CREATE POLICY ledger_templates_write ON public.ledger_templates
  FOR ALL USING (public.get_workspace_role(workspace_id) IN ('firm_owner_admin', 'senior_associate'))
  WITH CHECK (public.get_workspace_role(workspace_id) IN ('firm_owner_admin', 'senior_associate'));

-- compliance_checklists
DROP POLICY IF EXISTS compliance_all ON public.compliance_checklists;
CREATE POLICY compliance_select ON public.compliance_checklists
  FOR SELECT USING (public.is_workspace_member(workspace_id));
CREATE POLICY compliance_write ON public.compliance_checklists
  FOR ALL USING (public.get_workspace_role(workspace_id) IN ('firm_owner_admin', 'senior_associate'))
  WITH CHECK (public.get_workspace_role(workspace_id) IN ('firm_owner_admin', 'senior_associate'));

-- processing_rules
DROP POLICY IF EXISTS processing_rules_all ON public.processing_rules;
CREATE POLICY processing_rules_select ON public.processing_rules
  FOR SELECT USING (public.is_workspace_member(workspace_id));
CREATE POLICY processing_rules_write ON public.processing_rules
  FOR ALL USING (public.get_workspace_role(workspace_id) IN ('firm_owner_admin', 'senior_associate'))
  WITH CHECK (public.get_workspace_role(workspace_id) IN ('firm_owner_admin', 'senior_associate'));

-- audit_logs: workspace scoped, strictly immutable
DROP POLICY IF EXISTS audit_select ON public.audit_logs;
DROP POLICY IF EXISTS audit_insert ON public.audit_logs;
CREATE POLICY audit_select ON public.audit_logs
  FOR SELECT USING (public.is_workspace_member(workspace_id));
CREATE POLICY audit_insert ON public.audit_logs
  FOR INSERT WITH CHECK (public.is_workspace_member(workspace_id));

-- tasks
CREATE POLICY tasks_select ON public.tasks
  FOR SELECT USING (public.is_workspace_member(workspace_id));
CREATE POLICY tasks_insert ON public.tasks
  FOR INSERT WITH CHECK (public.get_workspace_role(workspace_id) IN ('firm_owner_admin', 'senior_associate'));
CREATE POLICY tasks_update ON public.tasks
  FOR UPDATE USING (
    public.get_workspace_role(workspace_id) IN ('firm_owner_admin', 'senior_associate') OR assignee_user_id = auth.uid()
  );
CREATE POLICY tasks_delete ON public.tasks
  FOR DELETE USING (public.get_workspace_role(workspace_id) IN ('firm_owner_admin', 'senior_associate'));

-- entry_reviews
CREATE POLICY entry_reviews_select ON public.entry_reviews
  FOR SELECT USING (public.is_workspace_member(workspace_id));
CREATE POLICY entry_reviews_write ON public.entry_reviews
  FOR ALL USING (public.get_workspace_role(workspace_id) IN ('firm_owner_admin', 'senior_associate'))
  WITH CHECK (public.get_workspace_role(workspace_id) IN ('firm_owner_admin', 'senior_associate'));
