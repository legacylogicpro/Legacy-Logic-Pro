import type { SupabaseClient } from "@supabase/supabase-js"

export async function logAudit(
  supabase: SupabaseClient,
  row: {
    user_id: string
    workspace_id?: string | null
    client_id?: string | null
    action: string
    file_name?: string | null
    file_type?: string | null
    rules_version?: string | null
    output_summary?: Record<string, number | string | null | undefined> | null
    notes?: string | null
  }
) {
  const { error } = await supabase.from("audit_logs").insert({
    user_id: row.user_id,
    workspace_id: row.workspace_id ?? null,
    client_id: row.client_id ?? null,
    action: row.action,
    file_name: row.file_name ?? null,
    file_type: row.file_type ?? null,
    rules_version: row.rules_version ?? null,
    output_summary: row.output_summary ?? null,
    notes: row.notes ?? null,
  })
  if (error) throw error
}

