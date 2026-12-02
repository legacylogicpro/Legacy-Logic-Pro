-- 010_uploads_reset_month.sql
-- Monthly upload quota lazy-reset support for workspaces and user profiles

ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS uploads_reset_month TEXT DEFAULT '';

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS uploads_reset_month TEXT DEFAULT '';
