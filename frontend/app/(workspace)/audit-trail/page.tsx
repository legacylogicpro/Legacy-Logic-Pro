"use client"

import { Fragment, useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { format } from "date-fns"
import { createBrowserSupabaseClient } from "@/lib/supabase/client"
import { useAuth } from "@/hooks/useAuth"
import type { AuditLogRow, ClientRow } from "@/types"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { DateRangePicker } from "@/components/shared/DateRangePicker"
import { ExportMenu } from "@/components/shared/ExportMenu"
import { exportAuditTrailExcel } from "@/lib/exporters"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

import { useWorkspace } from "@/context/workspace-context"

async function loadAudit(userId: string, workspaceId?: string) {
  const supabase = createBrowserSupabaseClient()
  let query = supabase
    .from("audit_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500)
  if (workspaceId) {
    query = query.eq("workspace_id", workspaceId)
  } else {
    query = query.eq("user_id", userId)
  }
  const { data, error } = await query
  if (error) throw error
  return (data ?? []) as AuditLogRow[]
}

async function loadClients(userId: string, workspaceId?: string): Promise<ClientRow[]> {
  const supabase = createBrowserSupabaseClient()
  let query = supabase.from("clients").select("*").order("name")
  if (workspaceId) {
    query = query.eq("workspace_id", workspaceId)
  } else {
    query = query.eq("firm_user_id", userId)
  }
  const { data, error } = await query
  if (error) throw error
  return (data ?? []) as ClientRow[]
}

export default function AuditTrailPage() {
  const { user } = useAuth()
  const { workspace } = useWorkspace()
  const [from, setFrom] = useState<Date | undefined>()
  const [to, setTo] = useState<Date | undefined>()
  const [action, setAction] = useState<string>("all")
  const [clientFilter, setClientFilter] = useState<string>("all")
  const [expanded, setExpanded] = useState<string | null>(null)

  const q = useQuery({
    queryKey: ["audit", user?.id, workspace?.id],
    queryFn: () => loadAudit(user!.id, workspace?.id),
    enabled: !!user?.id,
  })
  const cq = useQuery({
    queryKey: ["clients", user?.id, workspace?.id],
    queryFn: () => loadClients(user!.id, workspace?.id),
    enabled: !!user?.id,
  })

  const nameById = useMemo(() => {
    const m = new Map<string, string>()
    for (const c of cq.data ?? []) m.set(c.id, c.name)
    return m
  }, [cq.data])

  const filtered = useMemo(() => {
    let rows = q.data ?? []
    if (from) {
      const t = from.getTime()
      rows = rows.filter((r) => new Date(r.created_at).getTime() >= t)
    }
    if (to) {
      const t = to.getTime() + 86400000
      rows = rows.filter((r) => new Date(r.created_at).getTime() < t)
    }
    if (action !== "all") rows = rows.filter((r) => r.action === action)
    if (clientFilter !== "all") rows = rows.filter((r) => r.client_id === clientFilter)
    return rows
  }, [q.data, from, to, action, clientFilter])

  if (!user) return <Skeleton className="h-40 w-full" />

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <h1 className="text-2xl font-bold">Audit Trail</h1>
        <ExportMenu
          onExcel={() =>
            exportAuditTrailExcel(
              workspace?.name || "Workspace",
              filtered,
              nameById
            )
          }
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <DateRangePicker from={from} to={to} onFromChange={setFrom} onToChange={setTo} />
        <Select value={action} onValueChange={(v) => setAction(v ?? "all")}>
          <SelectTrigger className="w-[160px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {["all", "upload", "process", "export", "map_ledger"].map((a) => (
              <SelectItem key={a} value={a}>
                {a}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={clientFilter} onValueChange={(v) => setClientFilter(v ?? "all")}>
          <SelectTrigger className="w-[200px]">
            <SelectValue placeholder="Client" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All clients</SelectItem>
            {(cq.data ?? []).map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="overflow-x-auto rounded-md border bg-white">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>Client</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>File</TableHead>
              <TableHead className="text-right">Entries</TableHead>
              <TableHead className="text-right">Errors</TableHead>
              <TableHead className="text-right">Warnings</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((r) => (
              <Fragment key={r.id}>
                <TableRow
                  className="cursor-pointer"
                  onClick={() => setExpanded(expanded === r.id ? null : r.id)}
                >
                  <TableCell className="whitespace-nowrap">
                    {format(new Date(r.created_at), "dd MMM yyyy HH:mm")}
                  </TableCell>
                  <TableCell>{r.client_id ? nameById.get(r.client_id) ?? "—" : "—"}</TableCell>
                  <TableCell>{r.action}</TableCell>
                  <TableCell className="max-w-[180px] truncate">{r.file_name ?? "—"}</TableCell>
                  <TableCell className="text-right font-mono">
                    {r.output_summary?.entries ?? "—"}
                  </TableCell>
                  <TableCell className="text-right font-mono text-rose-600">
                    {r.output_summary?.errors ?? 0}
                  </TableCell>
                  <TableCell className="text-right font-mono">
                    {r.output_summary?.warnings ?? 0}
                  </TableCell>
                </TableRow>
                {expanded === r.id && (
                  <TableRow>
                    <TableCell colSpan={7}>
                      <Card>
                        <CardContent className="pt-4">
                          <pre className="max-h-60 overflow-auto text-xs">
                            {JSON.stringify(r.output_summary, null, 2)}
                          </pre>
                        </CardContent>
                      </Card>
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
