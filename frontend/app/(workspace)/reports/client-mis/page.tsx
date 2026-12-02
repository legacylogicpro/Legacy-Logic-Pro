"use client"

import { useMemo, useState, useEffect } from "react"
import { ReportErrorBoundary } from "@/components/shared/ReportErrorBoundary"
import { useProcessedEntries } from "@/context/processed-entries"
import { useWorkspace } from "@/context/workspace-context"
import { useSelectedClient } from "@/context/selected-client"
import { EmptyState } from "@/components/shared/EmptyState"
import { formatINR } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ExportMenu } from "@/components/shared/ExportMenu"
import { getClientMisSummary, downloadPdfReport } from "@/lib/api"
import { useQuery } from "@tanstack/react-query"
import { createBrowserSupabaseClient } from "@/lib/supabase/client"
import {
  Activity,
  TrendingUp,
  FileText,
  PieChart,
  FileCheck,
  CheckSquare,
  AlertCircle,
  FileDown,
  Building2,
  Calendar,
  Layers,
} from "lucide-react"
import { toast } from "sonner"
import type { ClientRow, ClientMISSummaryResult, TaskRow } from "@/types"

function ClientMISContent() {
  const { entries } = useProcessedEntries()
  const { workspace } = useWorkspace()
  const { client, setClient } = useSelectedClient()

  const [clientId, setClientId] = useState<string>(client?.id || "all")

  // Fetch workspace clients
  const { data: clients = [] } = useQuery({
    queryKey: ["clients", workspace?.id],
    queryFn: async () => {
      if (!workspace?.id) return []
      const sb = createBrowserSupabaseClient()
      const { data } = await sb
        .from("clients")
        .select("id, name, pan, gstin, entity_type")
        .eq("workspace_id", workspace.id)
        .order("name")
      return (data ?? []) as ClientRow[]
    },
    enabled: !!workspace?.id,
  })

  // Fetch pending compliance tasks for selected client
  const { data: clientTasks = [] } = useQuery({
    queryKey: ["client_tasks", workspace?.id, clientId],
    queryFn: async () => {
      if (!workspace?.id) return []
      const sb = createBrowserSupabaseClient()
      let q = sb.from("tasks").select("*").eq("workspace_id", workspace.id)
      if (clientId && clientId !== "all") {
        q = q.eq("client_id", clientId)
      }
      const { data } = await q.order("due_date", { ascending: true })
      return (data ?? []) as TaskRow[]
    },
    enabled: !!workspace?.id,
  })

  // Filter session entries by client if specified
  const filteredEntries = useMemo(() => {
    if (!clientId || clientId === "all") return entries
    return entries
  }, [entries, clientId])

  // Live MIS calculation
  const { data: mis, isLoading } = useQuery({
    queryKey: ["client_mis", clientId, filteredEntries.length],
    queryFn: async () => {
      return await getClientMisSummary(filteredEntries, clientId !== "all" ? clientId : undefined)
    },
    enabled: true,
  })

  const handleExportPdf = async () => {
    if (!mis) return
    try {
      const activeClientName = clients.find((c) => c.id === clientId)?.name || "All Clients"
      const pdfRows = [
        { Metric: "Current Ratio (CA / CL)", Value: String(mis.ratios.current_ratio), Benchmark: ">= 1.5 (Healthy Liquidity)" },
        { Metric: "Debt to Equity Ratio", Value: String(mis.ratios.debt_equity_ratio), Benchmark: "< 2.0 (Solvent Leverage)" },
        { Metric: "Net Profit Margin (%)", Value: `${mis.ratios.net_profit_margin}%`, Benchmark: "> 10% (Profitable)" },
        { Metric: "Gross Profit Margin (%)", Value: `${mis.ratios.gross_profit_margin}%`, Benchmark: "> 25% (Healthy Margin)" },
        { Metric: "Total Revenue", Value: formatINR(mis.total_revenue), Benchmark: "P&L Performance" },
        { Metric: "Total Expenses", Value: formatINR(mis.total_expenses), Benchmark: "P&L Cost Base" },
        { Metric: "Net Profit / (Loss)", Value: formatINR(mis.net_profit), Benchmark: "Bottom Line" },
        { Metric: "Net GST Output Liability", Value: formatINR(mis.net_gst_liability), Benchmark: "GST Output - Input" },
        { Metric: "Total TDS Deducted", Value: formatINR(mis.total_tds_deducted), Benchmark: "TDS 24Q / 26Q" },
        { Metric: "Pending Compliance Tasks", Value: String(clientTasks.length), Benchmark: "Action Items" },
      ]

      const blob = await downloadPdfReport({
        title: "Client MIS Summary",
        client_name: activeClientName,
        columns: ["Metric", "Value", "Benchmark"],
        rows: pdfRows.map((r) => [r.Metric, r.Value, r.Benchmark]),
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `MIS_Summary_${activeClientName.replace(/\s+/g, "_")}.pdf`
      a.click()
      URL.revokeObjectURL(url)
      toast.success("Client MIS Summary Sheet PDF exported")
    } catch (e: any) {
      toast.error(e.message || "Export failed")
    }
  }

  if (entries.length === 0) {
    return (
      <EmptyState
        title="No Financial Entries Found"
        description="Process trial balance, bank statements, or post vouchers to generate the Client MIS Financial Health Summary."
      />
    )
  }

  const selectedClientInfo = clients.find((c) => c.id === clientId)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Activity className="w-6 h-6 text-primary" /> Client MIS & Financial Health Dashboard
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Single-screen executive summary of key ratios, GST liability, TDS status, and practice compliance.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button variant="outline" onClick={handleExportPdf} className="gap-2">
            <FileDown className="w-4 h-4 text-primary" /> Export MIS Summary Sheet
          </Button>
        </div>
      </div>

      {/* Client Selector Bar */}
      <div className="flex items-center gap-4 bg-muted/40 p-4 rounded-lg border border-border">
        <div className="w-72">
          <label className="text-xs font-semibold text-muted-foreground block mb-1">Select Client</label>
          <Select value={clientId} onValueChange={setClientId}>
            <SelectTrigger>
              <SelectValue placeholder="All Clients Consolidated" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Clients Consolidated</SelectItem>
              {clients.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name} {c.gstin ? `(${c.gstin})` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {selectedClientInfo && (
          <div className="flex items-center gap-4 text-xs text-muted-foreground pl-4 border-l border-border">
            <div>
              <span className="font-semibold text-foreground">PAN:</span> {selectedClientInfo.pan || "N/A"}
            </div>
            <div>
              <span className="font-semibold text-foreground">GSTIN:</span> {selectedClientInfo.gstin || "N/A"}
            </div>
            <div>
              <span className="font-semibold text-foreground">Entity:</span> {selectedClientInfo.entity_type || "Proprietorship"}
            </div>
          </div>
        )}
      </div>

      {/* Key Financial Health Ratios (4 Stat Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-card border border-border p-5 rounded-xl shadow-sm space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Current Ratio</p>
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums truncate text-foreground" title={String(mis?.ratios.current_ratio ?? "0.00")}>{mis?.ratios.current_ratio ?? "0.00"}</p>
            <Badge variant={(mis?.ratios.current_ratio ?? 0) >= 1.2 ? "default" : "destructive"} className="text-[11px] shrink-0">
              {(mis?.ratios.current_ratio ?? 0) >= 1.2 ? "Healthy Liquidity" : "Low Liquidity"}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground truncate">Current Assets / Current Liabilities (Benchmark: &gt;= 1.5)</p>
        </div>

        <div className="bg-card border border-border p-5 rounded-xl shadow-sm space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Debt-Equity Ratio</p>
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums truncate text-foreground" title={String(mis?.ratios.debt_equity_ratio ?? "0.00")}>{mis?.ratios.debt_equity_ratio ?? "0.00"}</p>
            <Badge variant={(mis?.ratios.debt_equity_ratio ?? 0) <= 2.0 ? "default" : "secondary"} className="text-[11px] shrink-0">
              {(mis?.ratios.debt_equity_ratio ?? 0) <= 2.0 ? "Low Debt Risk" : "High Debt"}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground truncate">Total Debt / Total Equity (Benchmark: &lt; 2.0)</p>
        </div>

        <div className="bg-card border border-border p-5 rounded-xl shadow-sm space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Net Profit Margin</p>
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums truncate text-emerald-600 dark:text-emerald-400" title={`${mis?.ratios.net_profit_margin ?? 0}%`}>{mis?.ratios.net_profit_margin ?? 0}%</p>
            <Badge variant={(mis?.ratios.net_profit_margin ?? 0) > 0 ? "default" : "destructive"} className="text-[11px] shrink-0">
              {(mis?.ratios.net_profit_margin ?? 0) > 0 ? "Profitable" : "Loss Making"}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground truncate">Net Profit / Total Revenue</p>
        </div>

        <div className="bg-card border border-border p-5 rounded-xl shadow-sm space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Gross Profit Margin</p>
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums truncate text-sky-600 dark:text-sky-400" title={`${mis?.ratios.gross_profit_margin ?? 0}%`}>{mis?.ratios.gross_profit_margin ?? 0}%</p>
            <Badge variant="outline" className="text-[11px] shrink-0">Gross Margin</Badge>
          </div>
          <p className="text-xs text-muted-foreground truncate">(Revenue - Direct Costs) / Revenue</p>
        </div>
      </div>

      {/* Grid: Financial Performance + Compliance Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* P&L & Balance Sheet Summary Card */}
        <div className="bg-card border border-border rounded-xl p-5 space-y-4 xl:col-span-2">
          <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-primary" /> Financial Performance Summary
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-lg bg-muted/30 border border-border">
              <p className="text-xs text-muted-foreground uppercase tracking-wider font-semibold">Total Revenue</p>
              <p className="text-xl font-bold font-mono tabular-nums truncate text-foreground mt-1" title={formatINR(mis?.total_revenue ?? 0)}>{formatINR(mis?.total_revenue ?? 0)}</p>
            </div>
            <div className="p-4 rounded-lg bg-muted/30 border border-border">
              <p className="text-xs text-muted-foreground uppercase tracking-wider font-semibold">Total Expenses</p>
              <p className="text-xl font-bold font-mono tabular-nums truncate text-[#DC2626] dark:text-rose-400 mt-1" title={formatINR(mis?.total_expenses ?? 0)}>{formatINR(mis?.total_expenses ?? 0)}</p>
            </div>
            <div className="p-4 rounded-lg bg-muted/30 border border-border">
              <p className="text-xs text-muted-foreground uppercase tracking-wider font-semibold">Net Profit / (Loss)</p>
              <p className="text-xl font-bold font-mono tabular-nums truncate text-emerald-600 dark:text-emerald-400 mt-1" title={formatINR(mis?.net_profit ?? 0)}>{formatINR(mis?.net_profit ?? 0)}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div className="p-4 rounded-lg border border-border space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                  <PieChart className="w-4 h-4 text-primary" /> GST Status (Pre-filing)
                </span>
                <Badge variant="outline" className="text-[10px]">GST Module</Badge>
              </div>
              <p className="text-2xl font-bold font-mono tabular-nums truncate text-foreground" title={formatINR(mis?.net_gst_liability ?? 0)}>{formatINR(mis?.net_gst_liability ?? 0)}</p>
              <p className="text-xs text-muted-foreground">Estimated Net Output Liability (Output GST - Input ITC)</p>
            </div>

            <div className="p-4 rounded-lg border border-border space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                  <FileCheck className="w-4 h-4 text-primary" /> TDS Deduction Status
                </span>
                <Badge variant="outline" className="text-[10px]">TDS Module</Badge>
              </div>
              <p className="text-2xl font-bold font-mono tabular-nums truncate text-foreground" title={formatINR(mis?.total_tds_deducted ?? 0)}>{formatINR(mis?.total_tds_deducted ?? 0)}</p>
              <p className="text-xs text-muted-foreground">Total TDS Deducted for 24Q / 26Q Returns</p>
            </div>
          </div>
        </div>

        {/* Pending Practice Compliance Tasks */}
        <div className="bg-card border border-border rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
              <CheckSquare className="w-5 h-5 text-[#4F46E5]" /> Pending Compliance Tasks
            </h2>
            <Badge variant="secondary" className="text-xs font-mono">{clientTasks.length}</Badge>
          </div>

          {clientTasks.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-8">
              No pending compliance tasks for this client. Click "Generate Compliance Tasks" on the Tasks page to auto-schedule statutory deadlines.
            </p>
          ) : (
            <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
              {clientTasks.map((t) => {
                const isOverdue = t.due_date && t.due_date < new Date().toISOString().slice(0, 10) && t.status !== "done"
                return (
                  <div
                    key={t.id}
                    className={`p-3 rounded-lg border text-xs space-y-1 ${
                      isOverdue ? "border-rose-300 bg-rose-50/40" : "border-border bg-muted/20"
                    }`}
                  >
                    <div className="flex items-center justify-between font-medium text-foreground">
                      <span className="truncate">{t.title}</span>
                      {isOverdue && (
                        <span className="text-[10px] font-bold text-[#DC2626] flex items-center gap-1">
                          <AlertCircle className="w-3 h-3" /> Overdue
                        </span>
                      )}
                    </div>
                    {t.due_date && (
                      <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                        <Calendar className="w-3 h-3" /> Due: {new Date(t.due_date).toLocaleDateString("en-IN")}
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default function ClientMISPage() {
  return (
    <ReportErrorBoundary>
      <ClientMISContent />
    </ReportErrorBoundary>
  )
}
