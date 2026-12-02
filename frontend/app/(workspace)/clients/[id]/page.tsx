"use client"

import { useParams } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { format, formatDistanceToNow } from "date-fns"
import { createBrowserSupabaseClient } from "@/lib/supabase/client"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { StatusBadge } from "@/components/shared/StatusBadge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import type { AuditLogRow, ClientRow, LedgerTemplateRow, ProcessingRuleRow } from "@/types"

async function loadClientBundle(id: string) {
  const supabase = createBrowserSupabaseClient()
  const [c, templates, rules, audits] = await Promise.all([
    supabase.from("clients").select("*").eq("id", id).single(),
    supabase.from("ledger_templates").select("*").eq("client_id", id),
    supabase.from("processing_rules").select("*").eq("client_id", id),
    supabase
      .from("audit_logs")
      .select("*")
      .eq("client_id", id)
      .order("created_at", { ascending: false })
      .range(0, 49),
  ])
  if (c.error) throw c.error
  return {
    client: c.data as ClientRow,
    templates: (templates.data ?? []) as LedgerTemplateRow[],
    rules: (rules.data ?? []) as ProcessingRuleRow[],
    audits: (audits.data ?? []) as AuditLogRow[],
  }
}

export default function ClientDetailPage() {
  const params = useParams()
  const id = String(params.id)
  const q = useQuery({ queryKey: ["client-bundle", id], queryFn: () => loadClientBundle(id) })

  if (q.isLoading) {
    return <Skeleton className="h-48 w-full rounded-xl" />
  }
  if (q.isError || !q.data) {
    return <p className="text-rose-600">Client not found.</p>
  }
  const { client, templates, rules, audits } = q.data
  const last = audits[0]

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A]">{client.name}</h1>
          <div className="mt-2 flex flex-wrap gap-2">
            <StatusBadge variant="neutral">
              {(client.entity_type ?? "").replace("_", " ")}
            </StatusBadge>
            <span className="text-sm text-[#64748B]">FY {client.financial_year ?? "—"}</span>
          </div>
        </div>
        <Button variant="outline">Edit</Button>
      </div>

      <Tabs defaultValue="overview" className="w-full flex flex-col space-y-6">
        <div className="w-full border-b border-[#E2E8F0] pb-2">
          <TabsList className="bg-transparent p-0 gap-1 border-b-0">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="templates">Ledger Templates</TabsTrigger>
            <TabsTrigger value="rules">Rules</TabsTrigger>
            <TabsTrigger value="audit">Audit History</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="overview" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm text-[#64748B]">Entries processed (latest)</CardTitle>
              </CardHeader>
              <CardContent className="text-2xl font-bold">
                {last?.output_summary?.entries ?? "—"}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-sm text-[#64748B]">Last run</CardTitle>
              </CardHeader>
              <CardContent className="text-sm">
                {last
                  ? formatDistanceToNow(new Date(last.created_at), { addSuffix: true })
                  : "—"}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-sm text-[#64748B]">Anomalies (latest)</CardTitle>
              </CardHeader>
              <CardContent className="text-2xl font-bold text-amber-700">
                {last?.output_summary?.anomalies ?? 0}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
        <TabsContent value="templates">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Saved templates</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {templates.length === 0 ? (
                <p className="text-sm text-[#64748B]">No templates yet.</p>
              ) : (
                templates.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between rounded-lg border border-[#E2E8F0] px-3 py-2"
                  >
                    <span className="text-sm font-medium">{t.name}</span>
                    {t.is_default ? <StatusBadge variant="success">Default</StatusBadge> : null}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="rules">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Processing rules</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {rules.length === 0 ? (
                <p className="text-sm text-[#64748B]">No rules configured.</p>
              ) : (
                rules.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm"
                  >
                    <span>{r.rule_name}</span>
                    <StatusBadge variant={r.is_active ? "success" : "neutral"}>
                      {r.rule_type}
                    </StatusBadge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="audit">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>File</TableHead>
                <TableHead className="text-right">Entries</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {audits.map((a) => (
                <TableRow key={a.id}>
                  <TableCell>{format(new Date(a.created_at), "dd MMM yyyy HH:mm")}</TableCell>
                  <TableCell>{a.action}</TableCell>
                  <TableCell className="max-w-[200px] truncate">{a.file_name ?? "—"}</TableCell>
                  <TableCell className="text-right font-mono">
                    {a.output_summary?.entries ?? "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TabsContent>
      </Tabs>
    </div>
  )
}
