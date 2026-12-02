CREATE TABLE IF NOT EXISTS public.chapter_via_deductions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
    financial_year VARCHAR(10) NOT NULL DEFAULT '2025-26',
    section VARCHAR(20) NOT NULL, -- '80C', '80D', '80G', etc.
    description TEXT,
    amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.chapter_via_deductions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Workspace members can access chapter_via_deductions"
ON public.chapter_via_deductions FOR ALL
USING (
    workspace_id IN (
        SELECT workspace_id FROM public.workspace_members 
        WHERE user_id = auth.uid() AND is_active = true
    )
);
