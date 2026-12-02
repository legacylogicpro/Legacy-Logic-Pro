"use client"

import { useQuery } from "@tanstack/react-query"
import { createBrowserSupabaseClient } from "@/lib/supabase/client"
import type { ClientRow } from "@/types"

async function fetchClients(): Promise<ClientRow[]> {
  const supabase = createBrowserSupabaseClient()
  const { data, error } = await supabase
    .from("clients")
    .select("*")
    .order("name")
  if (error) throw error
  return (data ?? []) as ClientRow[]
}

export function useClients() {
  return useQuery({ queryKey: ["clients"], queryFn: fetchClients })
}
